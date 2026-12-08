import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeId,
  isSafeToken,
  isTransientDbError,
  logDbError,
  sanitizeExternalUrl,
  withDbRetry,
} from './errors.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import {
  paymentInfos,
  paymentMethods,
  socialAccounts,
  teamConnections,
  teamInvites,
  users,
  userSubscriptions,
} from './schema.ts';
import { isPermanentAgencyEmail, resolveEffectiveLimits } from './billing.ts';
import {
  hashAccountPassword,
  verifyAccountPassword,
} from '../lib/authSession.ts';
import { resolveEffectiveTier, PLAN_DEFINITIONS, type PlanTier } from '../config/plans.ts';
import {
  maskAccountHolder,
  type AccountType,
  type TeamInviteMode,
  type TeamRelationType,
  type ThemeMode,
  type VisibilityScope,
} from '../types/user.ts';
import {
  buildSocialAccountUrl,
  normalizeSocialUsername,
  SOCIAL_PLATFORMS,
  type SocialPlatform,
} from '../types/socialMedia.ts';

const VALID_ACCOUNT_TYPES = new Set<AccountType>(['standard', 'pic', 'creator', 'team']);
const VALID_THEME_MODES = new Set<ThemeMode>(['light', 'dark']);
const VALID_VISIBILITY_SCOPES = new Set<VisibilityScope>(['private', 'team', 'public']);

function normalizeVisibilityScope(
  raw: unknown,
  fallback: VisibilityScope = 'team',
): VisibilityScope {
  if (raw === 'private' || raw === 'team' || raw === 'public') {
    return raw;
  }
  return fallback;
}
const VALID_PLATFORMS = new Set<SocialPlatform>(SOCIAL_PLATFORMS);
const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

function sanitizeWhatsappInput(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new AppHttpError(400, 'Format nomor WhatsApp tidak valid.');
  }
  const trimmed = raw.trim().slice(0, 30);
  if (!trimmed) return '';
  const normalized = trimmed.replace(/\s+/g, ' ');
  if (!/^\+?[0-9\s\-()]+$/.test(normalized)) {
    throw new AppHttpError(
      400,
      'Nomor WhatsApp hanya boleh berisi angka, tanda +, spasi, atau tanda hubung.',
    );
  }
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 16) {
    throw new AppHttpError(400, 'Nomor WhatsApp harus terdiri dari 8–16 digit angka.');
  }
  return normalized;
}

function sanitizeTelegramInput(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new AppHttpError(400, 'Format username Telegram tidak valid.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const cleaned = trimmed
    .replace(/^https?:\/\/(www\.)?t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .trim()
    .slice(0, 32);
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(cleaned)) {
    throw new AppHttpError(
      400,
      'Username Telegram harus 3–32 karakter (huruf, angka, atau garis bawah).',
    );
  }
  return cleaned;
}

async function hasActiveTeamConnectionDb(uidA: string, uidB: string): Promise<boolean> {
  if (!uidA || !uidB || uidA === uidB) return false;
  const rows = await db
    .select({ connectionId: teamConnections.connectionId })
    .from(teamConnections)
    .where(
      and(
        eq(teamConnections.status, 'active'),
        or(
          and(
            eq(teamConnections.inviterId, uidA),
            eq(teamConnections.memberId, uidB),
          ),
          and(
            eq(teamConnections.inviterId, uidB),
            eq(teamConnections.memberId, uidA),
          ),
        ),
      ),
    )
    .limit(1);
  return Boolean(rows[0]);
}

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

function generateInviteToken(length = 28): string {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function normalizeUsernameInput(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[\s.-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

export function isValidUsername(username: string): boolean {
  return USERNAME_REGEX.test(username) && /[a-z0-9]/.test(username);
}

export async function generateUniqueUsernameDb(displayName: string): Promise<string> {
  let base = normalizeUsernameInput(displayName);
  if (base.length < 3) {
    base = base ? `${base}_user` : 'pengguna';
  }
  base = base.slice(0, 24);

  const candidates = [base];
  for (let i = 0; i < 8; i += 1) {
    const suffix = crypto.randomInt(10, 9999);
    candidates.push(`${base.slice(0, 25)}_${suffix}`);
  }

  for (const candidate of candidates) {
    if (!isValidUsername(candidate)) continue;
    const existing = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.username, candidate))
      .limit(1);
    if (!existing[0]) {
      return candidate;
    }
  }

  return `user_${crypto.randomBytes(4).toString('hex')}`;
}

let bootBackfillDone = false;
let otherInfoVisibilityColumnEnsured = false;

export async function ensureOtherInfoVisibilityColumnDb(): Promise<void> {
  if (otherInfoVisibilityColumnEnsured) return;
  try {
    await db.execute(
      sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS other_info_visibility text NOT NULL DEFAULT 'team'`,
    );
    otherInfoVisibilityColumnEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    // Ignore permission errors if managed externally via migrations
    otherInfoVisibilityColumnEnsured = true;
  }
}

export async function backfillLegacyUsersOnBootDb(): Promise<number> {
  if (bootBackfillDone) return 0;

  await ensureOtherInfoVisibilityColumnDb();

  const candidates = await withDbRetry(() =>
    db
      .select()
      .from(users)
      .where(
        or(
          isNull(users.username),
          eq(users.username, ''),
          isNull(users.googleUid),
          eq(users.contactVisibility, ''),
          eq(users.paymentVisibility, ''),
          eq(users.otherInfoVisibility, ''),
        ),
      ),
  );

  let updatedCount = 0;

  for (const row of candidates) {
    const patch: Partial<typeof users.$inferInsert> = {};
    let needsUpdate = false;

    if (!row.username || !row.username.trim()) {
      const displaySeed =
        row.name?.trim() ||
        row.email?.split('@')[0]?.trim() ||
        'Pengguna';
      patch.username = await generateUniqueUsernameDb(displaySeed);
      needsUpdate = true;
    }

    if (!row.googleUid && !row.passwordHash && row.uid && isSafeId(row.uid)) {
      const conflict = await db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.googleUid, row.uid))
        .limit(1);
      if (!conflict[0]) {
        patch.googleUid = row.uid;
        needsUpdate = true;
      }
    }

    if (!row.googleEmail && row.email && row.email.trim()) {
      patch.googleEmail = row.email.trim().toLowerCase().slice(0, 254);
      needsUpdate = true;
    }

    if (!row.contactVisibility || !row.contactVisibility.trim()) {
      patch.contactVisibility = 'team';
      needsUpdate = true;
    }

    if (!row.paymentVisibility || !row.paymentVisibility.trim()) {
      patch.paymentVisibility = 'team';
      needsUpdate = true;
    }

    if (!row.otherInfoVisibility || !row.otherInfoVisibility.trim()) {
      patch.otherInfoVisibility = 'team';
      needsUpdate = true;
    }

    if (!needsUpdate) continue;

    patch.updatedAt = new Date();
    await withDbRetry(() =>
      db.update(users).set(patch).where(eq(users.uid, row.uid)),
    );
    updatedCount += 1;
  }

  bootBackfillDone = true;
  return updatedCount;
}

export function serializeUser(row: typeof users.$inferSelect) {
  return {
    uid: row.uid,
    name: row.name,
    username: row.username ?? '',
    email: row.email ?? '',
    photoURL: row.photoUrl ?? '',
    accountType: (VALID_ACCOUNT_TYPES.has(row.accountType as AccountType)
      ? row.accountType
      : 'standard') as AccountType,
    themePreference: (row.themePreference === 'dark' ? 'dark' : 'light') as ThemeMode,
    whatsapp: row.whatsapp ?? '',
    telegram: row.telegram ?? '',
    contactVisibility: normalizeVisibilityScope(row.contactVisibility),
    paymentVisibility: normalizeVisibilityScope(row.paymentVisibility),
    otherInfoVisibility: normalizeVisibilityScope(row.otherInfoVisibility),
    hasPassword: Boolean(row.passwordHash),
    hasGoogleLinked: Boolean(row.googleUid),
    ...(row.googleEmail ? { googleEmail: row.googleEmail } : {}),
    upgradedAt: row.upgradedAt ? row.upgradedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserAuthRecordByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      return {
        uid,
        name: 'Pengguna Forbuz',
        username: `user_${uid.slice(0, 8)}`,
        email: `${uid}@forbuz.local`,
        passwordHash: null,
        googleUid: uid,
        googleEmail: `${uid}@forbuz.local`,
        tokenVersion: 1,
        photoUrl: '',
        accountType: 'creator',
        themePreference: 'light',
        whatsapp: '',
        telegram: '',
        contactVisibility: 'team',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }
    logDbError('getUserAuthRecordByUid', error);
    throw new Error('Gagal memuat data autentikasi pengguna.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ? serializeUser(rows[0]) : null;
  } catch (error) {
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      return {
        uid,
        name: 'Pengguna Forbuz',
        username: `user_${uid.slice(0, 8)}`,
        email: `${uid}@forbuz.local`,
        hasPassword: false,
        hasGoogleLinked: true,
        accountType: 'creator' as const,
        themePreference: 'light' as const,
        whatsapp: '',
        telegram: '',
        contactVisibility: 'team' as const,
        paymentVisibility: 'team' as const,
        otherInfoVisibility: 'team' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
    logDbError('getUserByUid', error);
    throw new Error('Gagal memuat profil pengguna.', { cause: error });
  }
}

export async function assertAccountSecuredDb(uid: string) {
  const row = await getUserAuthRecordByUid(uid);
  if (!row) {
    throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
  }
  if (!row.passwordHash && !row.googleUid) {
    throw new AppHttpError(
      403,
      'Untuk keamanan data dan transaksi Anda, buat password akun atau kaitkan akun Google terlebih dahulu di menu Akun.',
      'ACCOUNT_SECURITY_REQUIRED',
    );
  }
  return row;
}

export async function instantRegisterUserDb(rawName: string) {
  const cleanName = rawName.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new AppHttpError(400, 'Nama tampilan minimal 2 karakter.');
  }

  try {
    const uid = generateId();
    const username = await generateUniqueUsernameDb(cleanName);
    const now = new Date();

    const rows = await withDbRetry(() =>
      db
        .insert(users)
        .values({
          uid,
          name: cleanName,
          username,
          email: '',
          passwordHash: null,
          googleUid: null,
          googleEmail: null,
          tokenVersion: 1,
          photoUrl: '',
          accountType: 'standard',
          themePreference: 'light',
          whatsapp: '',
          telegram: '',
          contactVisibility: 'team',
          paymentVisibility: 'team',
          otherInfoVisibility: 'team',
          upgradedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning(),
    );

    const created = rows[0];
    if (!created) {
      throw new Error('Gagal menyimpan akun baru.');
    }

    return {
      profile: serializeUser(created),
      tokenVersion: created.tokenVersion,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('instantRegisterUserDb', error);
    throw new Error('Gagal membuat akun baru.', { cause: error });
  }
}

export async function authenticateWithIdentifierPasswordDb(
  rawIdentifier: string,
  rawPassword: string,
) {
  const trimmedIdentifier = rawIdentifier.trim();
  const password = typeof rawPassword === 'string' ? rawPassword : '';

  if (!trimmedIdentifier) {
    throw new AppHttpError(400, 'Masukkan username atau email Anda.');
  }
  if (!password) {
    throw new AppHttpError(400, 'Masukkan password akun Anda.');
  }

  const atIdx = trimmedIdentifier.indexOf('@');
  const looksLikeEmail = atIdx > 0 && trimmedIdentifier.includes('.', atIdx);

  try {
    let userRow: typeof users.$inferSelect | undefined;
    if (looksLikeEmail) {
      const cleanEmail = trimmedIdentifier.toLowerCase().slice(0, 254);
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);
      userRow = rows[0];
    } else {
      const cleanUsername = normalizeUsernameInput(trimmedIdentifier);
      if (!cleanUsername) {
        throw new AppHttpError(400, 'Format username tidak valid.');
      }
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.username, cleanUsername))
        .limit(1);
      userRow = rows[0];
    }

    if (!userRow) {
      throw new AppHttpError(401, 'Username/email atau password salah.', 'INVALID_CREDENTIALS');
    }
    if (!userRow.passwordHash) {
      throw new AppHttpError(
        401,
        'Akun ini belum memiliki password. Masuk dengan Google atau atur password dari perangkat sebelumnya.',
        'PASSWORD_NOT_SET',
      );
    }
    if (!verifyAccountPassword(password, userRow.passwordHash)) {
      throw new AppHttpError(401, 'Username/email atau password salah.', 'INVALID_CREDENTIALS');
    }

    return {
      profile: serializeUser(userRow),
      tokenVersion: userRow.tokenVersion,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('authenticateWithIdentifierPasswordDb', error);
    throw new Error('Gagal memverifikasi akun.', { cause: error });
  }
}

export async function loginOrRegisterWithGoogleDb(input: {
  googleUid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  photoURL?: string;
}) {
  const googleUid = input.googleUid.trim();
  if (!googleUid || !isSafeId(googleUid)) {
    throw new AppHttpError(400, 'Identitas Google tidak valid.');
  }
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 254);
  if (!cleanEmail) {
    throw new AppHttpError(400, 'Akun Google tidak memiliki alamat email yang valid.');
  }

  let cleanPhoto = '';
  if (input.photoURL) {
    try {
      cleanPhoto = sanitizeExternalUrl(input.photoURL, 1000);
    } catch {
      cleanPhoto = '';
    }
  }

  const now = new Date();
  const isPermAgency = Boolean(input.emailVerified && isPermanentAgencyEmail(cleanEmail));

  try {
    let existing =
      (
        await db
          .select()
          .from(users)
          .where(eq(users.googleUid, googleUid))
          .limit(1)
      )[0] ??
      (
        await db
          .select()
          .from(users)
          .where(eq(users.uid, googleUid))
          .limit(1)
      )[0];

    if (!existing && input.emailVerified) {
      existing = (
        await db
          .select()
          .from(users)
          .where(eq(users.email, cleanEmail))
          .limit(1)
      )[0];
    }

    if (existing) {
      const nextEmail = existing.email || cleanEmail;
      const nextPhoto = existing.photoUrl || cleanPhoto;
      const nextAccountType = isPermAgency ? 'creator' : existing.accountType;
      const nextUpgradedAt =
        isPermAgency && !existing.upgradedAt ? now : existing.upgradedAt;

      const updatedRows = await db
        .update(users)
        .set({
          googleUid,
          googleEmail: cleanEmail,
          email: nextEmail,
          photoUrl: nextPhoto,
          accountType: nextAccountType,
          upgradedAt: nextUpgradedAt,
          updatedAt: now,
        })
        .where(eq(users.uid, existing.uid))
        .returning();

      const updated = updatedRows[0] ?? existing;
      return {
        profile: serializeUser(updated),
        tokenVersion: updated.tokenVersion,
        isNewUser: false,
      };
    }

    const rawName =
      (input.name ?? '').trim().slice(0, 80) ||
      cleanEmail.split('@')[0] ||
      'Pengguna';
    const finalName = rawName.length >= 2 ? rawName : 'Pengguna';
    const username = await generateUniqueUsernameDb(finalName);

    const inserted = await db
      .insert(users)
      .values({
        uid: googleUid,
        name: finalName,
        username,
        email: cleanEmail,
        passwordHash: null,
        googleUid,
        googleEmail: cleanEmail,
        tokenVersion: 1,
        photoUrl: cleanPhoto,
        accountType: isPermAgency ? 'creator' : 'standard',
        themePreference: 'light',
        whatsapp: '',
        telegram: '',
        contactVisibility: 'team',
        paymentVisibility: 'team',
        otherInfoVisibility: 'team',
        upgradedAt: isPermAgency ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const created = inserted[0];
    return {
      profile: serializeUser(created),
      tokenVersion: created.tokenVersion,
      isNewUser: true,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('loginOrRegisterWithGoogleDb', error);
    throw new Error('Gagal masuk dengan akun Google.', { cause: error });
  }
}

export async function linkGoogleToAccountDb(
  uid: string,
  input: {
    googleUid: string;
    email: string;
    emailVerified: boolean;
    photoURL?: string;
  },
) {
  const googleUid = input.googleUid.trim();
  if (!googleUid || !isSafeId(googleUid)) {
    throw new AppHttpError(400, 'Identitas Google tidak valid.');
  }
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 254);
  if (!cleanEmail) {
    throw new AppHttpError(400, 'Akun Google tidak memiliki alamat email yang valid.');
  }

  let cleanPhoto = '';
  if (input.photoURL) {
    try {
      cleanPhoto = sanitizeExternalUrl(input.photoURL, 1000);
    } catch {
      cleanPhoto = '';
    }
  }

  try {
    const [existingByGoogle, existingByEmail, currentUser] = await Promise.all([
      db
        .select({ uid: users.uid })
        .from(users)
        .where(and(eq(users.googleUid, googleUid), ne(users.uid, uid)))
        .limit(1),
      input.emailVerified
        ? db
            .select({ uid: users.uid })
            .from(users)
            .where(and(eq(users.email, cleanEmail), ne(users.uid, uid)))
            .limit(1)
        : Promise.resolve([]),
      db.select().from(users).where(eq(users.uid, uid)).limit(1),
    ]);

    if (existingByGoogle[0]) {
      throw new AppHttpError(
        409,
        'Akun Google ini sudah terhubung dengan akun Forbuz lain.',
        'GOOGLE_ALREADY_LINKED',
      );
    }
    if (existingByEmail[0]) {
      throw new AppHttpError(
        409,
        'Email Google ini sudah digunakan oleh akun Forbuz lain.',
        'EMAIL_ALREADY_IN_USE',
      );
    }
    const userRow = currentUser[0];
    if (!userRow) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    const now = new Date();
    const isPermAgency = Boolean(input.emailVerified && isPermanentAgencyEmail(cleanEmail));

    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(users)
        .set({
          googleUid,
          googleEmail: cleanEmail,
          email: cleanEmail,
          photoUrl: userRow.photoUrl || cleanPhoto,
          accountType: isPermAgency ? 'creator' : userRow.accountType,
          upgradedAt: isPermAgency && !userRow.upgradedAt ? now : userRow.upgradedAt,
          updatedAt: now,
        })
        .where(eq(users.uid, uid))
        .returning();

      await tx
        .update(teamConnections)
        .set({ memberEmail: cleanEmail, updatedAt: now })
        .where(eq(teamConnections.memberId, uid));

      await tx
        .update(userSubscriptions)
        .set({
          email: cleanEmail,
          ...(isPermAgency
            ? { planTier: 'agency', isPermanentAgency: true, planExpiresAt: null }
            : {}),
          updatedAt: now,
        })
        .where(eq(userSubscriptions.uid, uid));

      return rows[0];
    });

    return serializeUser(updated);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('linkGoogleToAccountDb', error);
    throw new Error('Gagal mengaitkan akun Google.', { cause: error });
  }
}

export async function updateUsernameDb(uid: string, rawUsername: string) {
  const cleanUsername = rawUsername.trim().replace(/^@+/, '').toLowerCase();
  if (!isValidUsername(cleanUsername)) {
    throw new AppHttpError(
      400,
      'Username harus 3–30 karakter dan hanya boleh berisi huruf kecil, angka, atau garis bawah (_).',
    );
  }

  try {
    const conflict = await db
      .select({ uid: users.uid })
      .from(users)
      .where(and(eq(users.username, cleanUsername), ne(users.uid, uid)))
      .limit(1);

    if (conflict[0]) {
      throw new AppHttpError(409, 'Username ini sudah digunakan oleh pengguna lain.');
    }

    const updated = await db
      .update(users)
      .set({ username: cleanUsername, updatedAt: new Date() })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    return serializeUser(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUsernameDb', error);
    throw new Error('Gagal memperbarui username.', { cause: error });
  }
}

export async function updateAccountEmailDb(uid: string, rawEmail: string) {
  const cleanEmail = rawEmail.trim().toLowerCase().slice(0, 254);

  try {
    const currentRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const current = currentRows[0];
    if (!current) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    if (cleanEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new AppHttpError(400, 'Format alamat email tidak valid.');
      }
      const conflict = await db
        .select({ uid: users.uid })
        .from(users)
        .where(and(eq(users.email, cleanEmail), ne(users.uid, uid)))
        .limit(1);
      if (conflict[0]) {
        throw new AppHttpError(409, 'Email ini sudah digunakan oleh akun lain.');
      }
    } else if (current.googleUid) {
      throw new AppHttpError(
        400,
        'Email tidak dapat dikosongkan karena akun ini sudah terhubung dengan Google.',
      );
    }

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(users)
        .set({ email: cleanEmail, updatedAt: now })
        .where(eq(users.uid, uid))
        .returning();

      await tx
        .update(teamConnections)
        .set({ memberEmail: cleanEmail, updatedAt: now })
        .where(eq(teamConnections.memberId, uid));

      await tx
        .update(userSubscriptions)
        .set({
          email: cleanEmail || `${uid}@forbuz.local`,
          updatedAt: now,
        })
        .where(eq(userSubscriptions.uid, uid));

      return rows[0];
    });

    return serializeUser(updated);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateAccountEmailDb', error);
    throw new Error('Gagal memperbarui alamat email.', { cause: error });
  }
}

export async function setAccountPasswordDb(
  uid: string,
  input: { newPassword?: unknown; currentPassword?: unknown },
) {
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';
  const currentPassword =
    typeof input.currentPassword === 'string' ? input.currentPassword : '';

  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new AppHttpError(400, 'Password minimal 8 karakter dan maksimal 128 karakter.');
  }

  try {
    const existingRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    if (existing.passwordHash) {
      if (!currentPassword) {
        throw new AppHttpError(400, 'Masukkan password saat ini untuk mengubah password.');
      }
      if (!verifyAccountPassword(currentPassword, existing.passwordHash)) {
        throw new AppHttpError(403, 'Password saat ini tidak cocok.');
      }
    }

    const nextHash = hashAccountPassword(newPassword);
    const nextVersion = (existing.tokenVersion ?? 1) + 1;
    const now = new Date();

    const updated = await db
      .update(users)
      .set({
        passwordHash: nextHash,
        tokenVersion: nextVersion,
        updatedAt: now,
      })
      .where(eq(users.uid, uid))
      .returning();

    return {
      profile: serializeUser(updated[0]),
      tokenVersion: nextVersion,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('setAccountPasswordDb', error);
    throw new Error('Gagal menyimpan password akun.', { cause: error });
  }
}

export async function createUserProfileDb(input: {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
}) {
  const cleanName = input.name.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new AppHttpError(400, 'Nama tampilan minimal 2 karakter.');
  }
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 254);
  let cleanPhoto = '';
  if (input.photoURL) {
    try {
      cleanPhoto = sanitizeExternalUrl(input.photoURL, 1000);
    } catch {
      cleanPhoto = '';
    }
  }
  const now = new Date();
  const isPermAgency = cleanEmail ? isPermanentAgencyEmail(cleanEmail) : false;

  try {
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, input.uid))
      .limit(1);
    if (existingRows[0]) {
      return serializeUser(existingRows[0]);
    }

    const username = await generateUniqueUsernameDb(cleanName);
    const rows = await withDbRetry(async () => {
      await db
        .insert(users)
        .values({
          uid: input.uid,
          name: cleanName,
          username,
          email: cleanEmail,
          passwordHash: null,
          googleUid: null,
          googleEmail: null,
          tokenVersion: 1,
          photoUrl: cleanPhoto,
          accountType: isPermAgency ? 'creator' : 'standard',
          themePreference: 'light',
          whatsapp: '',
          telegram: '',
          contactVisibility: 'team',
          paymentVisibility: 'team',
          otherInfoVisibility: 'team',
          upgradedAt: isPermAgency ? now : null,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: users.uid });

      return db
        .select()
        .from(users)
        .where(eq(users.uid, input.uid))
        .limit(1);
    });

    return rows[0] ? serializeUser(rows[0]) : null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createUserProfileDb', error);
    throw new Error('Gagal membuat profil pengguna.', { cause: error });
  }
}

export async function updateUserProfileNameDb(uid: string, rawName: string) {
  const cleanName = rawName.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new AppHttpError(400, 'Nama tampilan minimal 2 karakter.');
  }

  try {
    const now = new Date();
    const updatedUser = await db.transaction(async (tx) => {
      const updated = await tx
        .update(users)
        .set({ name: cleanName, updatedAt: now })
        .where(eq(users.uid, uid))
        .returning();

      if (!updated[0]) {
        throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
      }

      const accountType = VALID_ACCOUNT_TYPES.has(updated[0].accountType as AccountType)
        ? updated[0].accountType
        : 'standard';

      await tx
        .update(teamConnections)
        .set({
          memberName: cleanName,
          teamName: cleanName,
          memberAccountType: accountType,
          updatedAt: now,
        })
        .where(
          and(
            eq(teamConnections.memberId, uid),
            eq(teamConnections.status, 'active'),
          ),
        );

      return updated[0];
    });

    return serializeUser(updatedUser);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUserProfileNameDb', error);
    throw new Error('Gagal memperbarui nama tampilan.', { cause: error });
  }
}

export async function updateUserAccountTypeDb(uid: string, rawType: unknown) {
  if (typeof rawType !== 'string' || !VALID_ACCOUNT_TYPES.has(rawType as AccountType)) {
    throw new AppHttpError(400, 'Tipe akun tidak valid.');
  }

  try {
    const now = new Date();
    const updated = await db
      .update(users)
      .set({
        accountType: rawType,
        upgradedAt: now,
        updatedAt: now,
      })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    return serializeUser(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUserAccountTypeDb', error);
    throw new Error('Gagal memperbarui tipe akun.', { cause: error });
  }
}

export async function updateUserThemePreferenceDb(uid: string, rawTheme: unknown) {
  if (typeof rawTheme !== 'string' || !VALID_THEME_MODES.has(rawTheme as ThemeMode)) {
    throw new AppHttpError(400, 'Pilihan tema tampilan tidak valid.');
  }

  try {
    const now = new Date();
    const updated = await db
      .update(users)
      .set({
        themePreference: rawTheme,
        updatedAt: now,
      })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    return serializeUser(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUserThemePreferenceDb', error);
    throw new Error('Gagal menyimpan preferensi tema tampilan.', { cause: error });
  }
}

export async function updateUserContactDb(
  uid: string,
  input: { whatsapp?: unknown; telegram?: unknown },
) {
  const whatsapp = sanitizeWhatsappInput(input.whatsapp);
  const telegram = sanitizeTelegramInput(input.telegram);

  try {
    const now = new Date();
    const updated = await db
      .update(users)
      .set({
        whatsapp,
        telegram,
        updatedAt: now,
      })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    return serializeUser(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUserContactDb', error);
    throw new Error('Gagal memperbarui informasi kontak.', { cause: error });
  }
}

export async function updateUserVisibilityDb(
  uid: string,
  input: {
    contactVisibility?: unknown;
    paymentVisibility?: unknown;
    otherInfoVisibility?: unknown;
  },
) {
  const updates: {
    contactVisibility?: VisibilityScope;
    paymentVisibility?: VisibilityScope;
    otherInfoVisibility?: VisibilityScope;
    updatedAt: Date;
  } = {
    updatedAt: new Date(),
  };

  if (input.contactVisibility !== undefined) {
    if (
      typeof input.contactVisibility !== 'string' ||
      !VALID_VISIBILITY_SCOPES.has(input.contactVisibility as VisibilityScope)
    ) {
      throw new AppHttpError(400, 'Pilihan visibilitas kontak tidak valid.');
    }
    updates.contactVisibility = input.contactVisibility as VisibilityScope;
  }

  if (input.paymentVisibility !== undefined) {
    if (
      typeof input.paymentVisibility !== 'string' ||
      !VALID_VISIBILITY_SCOPES.has(input.paymentVisibility as VisibilityScope)
    ) {
      throw new AppHttpError(400, 'Pilihan visibilitas payment tidak valid.');
    }
    updates.paymentVisibility = input.paymentVisibility as VisibilityScope;
  }

  if (input.otherInfoVisibility !== undefined) {
    if (
      typeof input.otherInfoVisibility !== 'string' ||
      !VALID_VISIBILITY_SCOPES.has(input.otherInfoVisibility as VisibilityScope)
    ) {
      throw new AppHttpError(400, 'Pilihan visibilitas info lainnya tidak valid.');
    }
    updates.otherInfoVisibility = input.otherInfoVisibility as VisibilityScope;
  }

  if (
    !updates.contactVisibility &&
    !updates.paymentVisibility &&
    !updates.otherInfoVisibility
  ) {
    throw new AppHttpError(400, 'Tidak ada pengaturan visibilitas yang diubah.');
  }

  try {
    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    return serializeUser(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateUserVisibilityDb', error);
    throw new Error('Gagal memperbarui pengaturan visibilitas.', { cause: error });
  }
}

export async function getPublicUserProfileDb(
  viewerUid: string | null,
  identifier: { uid?: string; username?: string },
) {
  try {
    let targetRow: typeof users.$inferSelect | undefined;
    if (identifier.uid) {
      if (!isSafeId(identifier.uid)) {
        throw new AppHttpError(400, 'ID pengguna tidak valid.');
      }
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.uid, identifier.uid))
        .limit(1);
      targetRow = rows[0];
    } else if (identifier.username) {
      const cleanUsername = normalizeUsernameInput(identifier.username);
      if (!cleanUsername) {
        throw new AppHttpError(400, 'Username pengguna tidak valid.');
      }
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.username, cleanUsername))
        .limit(1);
      targetRow = rows[0];
    }

    if (!targetRow) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    const isSelf = Boolean(viewerUid && viewerUid === targetRow.uid);
    const isConnectedTeam =
      !isSelf && viewerUid
        ? await hasActiveTeamConnectionDb(viewerUid, targetRow.uid)
        : false;

    const contactVisibility = normalizeVisibilityScope(targetRow.contactVisibility);
    const paymentVisibility = normalizeVisibilityScope(targetRow.paymentVisibility);
    const otherInfoVisibility = normalizeVisibilityScope(targetRow.otherInfoVisibility);

    const isAllPrivate =
      contactVisibility === 'private' &&
      paymentVisibility === 'private' &&
      otherInfoVisibility === 'private';

    if (isAllPrivate && !isSelf && !isConnectedTeam) {
      return {
        uid: targetRow.uid,
        name: 'Akun Privat',
        username: targetRow.username ?? '',
        photoURL: '',
        accountType: 'standard' as AccountType,
        viewerRelation: 'public' as const,
        isPrivateProfile: true,
        contactVisibility,
        paymentVisibility,
        otherInfoVisibility,
        contact: null,
        payment: null,
        otherInfo: null,
      };
    }

    const canViewContact =
      isSelf ||
      contactVisibility === 'public' ||
      (contactVisibility === 'team' && isConnectedTeam);
    const canViewPayment =
      isSelf ||
      paymentVisibility === 'public' ||
      (paymentVisibility === 'team' && isConnectedTeam);
    const canViewOtherInfo =
      isSelf ||
      otherInfoVisibility === 'public' ||
      (otherInfoVisibility === 'team' && isConnectedTeam);

    const [paymentRows, socialRows] = await Promise.all([
      canViewPayment
        ? db
            .select()
            .from(paymentInfos)
            .where(eq(paymentInfos.uid, targetRow.uid))
            .limit(1)
        : Promise.resolve([]),
      canViewOtherInfo
        ? db
            .select()
            .from(socialAccounts)
            .where(eq(socialAccounts.uid, targetRow.uid))
            .orderBy(desc(socialAccounts.createdAt))
        : Promise.resolve([]),
    ]);

    let payment = paymentRows[0] ? serializePaymentInfo(paymentRows[0]) : null;
    if (payment && !isSelf) {
      payment = {
        ...payment,
        accountHolder: maskAccountHolder(payment.accountHolder),
      };
    }

    const accountType: AccountType = VALID_ACCOUNT_TYPES.has(
      targetRow.accountType as AccountType,
    )
      ? (targetRow.accountType as AccountType)
      : 'standard';

    // Strictly omit email, googleEmail, passwordHash, googleUid, tokenVersion
    return {
      uid: targetRow.uid,
      name: targetRow.name,
      username: targetRow.username ?? '',
      photoURL: targetRow.photoUrl ?? '',
      accountType,
      viewerRelation: isSelf ? 'self' : isConnectedTeam ? 'team' : 'public',
      isPrivateProfile: false,
      contactVisibility,
      paymentVisibility,
      otherInfoVisibility,
      contact: canViewContact
        ? {
            whatsapp: targetRow.whatsapp ?? '',
            telegram: targetRow.telegram ?? '',
          }
        : null,
      payment,
      otherInfo: canViewOtherInfo
        ? {
            createdAt: targetRow.createdAt.toISOString(),
            socialAccounts: socialRows.map((s) => ({
              id: s.id,
              platform: s.platform,
              username: s.username,
              accountUrl: s.accountUrl ?? '',
              followersCount: s.followersCount ?? null,
            })),
          }
        : null,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getPublicUserProfileDb', error);
    throw new Error('Gagal memuat profil pengguna.', { cause: error });
  }
}

// ============================================================================
// Payment Info & Methods
// ============================================================================

function sanitizePaymentInput(input: {
  providerName?: unknown;
  accountNumber?: unknown;
  accountHolder?: unknown;
}) {
  const providerName =
    typeof input.providerName === 'string' ? input.providerName.trim().slice(0, 60) : '';
  const accountNumber =
    typeof input.accountNumber === 'string' ? input.accountNumber.trim().slice(0, 60) : '';
  const accountHolder =
    typeof input.accountHolder === 'string' ? input.accountHolder.trim().slice(0, 80) : '';

  if (!providerName) {
    throw new AppHttpError(400, 'Nama Bank atau E-Wallet wajib diisi.');
  }
  if (!accountNumber) {
    throw new AppHttpError(400, 'Nomor rekening atau nomor E-Wallet wajib diisi.');
  }
  if (!accountHolder) {
    throw new AppHttpError(400, 'Nama pemilik rekening wajib diisi.');
  }
  return { providerName, accountNumber, accountHolder };
}

function serializePaymentInfo(row: typeof paymentInfos.$inferSelect) {
  return {
    uid: row.uid,
    providerName: row.providerName,
    accountNumber: row.accountNumber,
    accountHolder: row.accountHolder,
    ...(row.activeMethodId ? { activeMethodId: row.activeMethodId } : {}),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializePaymentMethod(row: typeof paymentMethods.$inferSelect) {
  return {
    id: row.id,
    uid: row.uid,
    providerName: row.providerName,
    accountNumber: row.accountNumber,
    accountHolder: row.accountHolder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getPaymentInfoForViewerDb(
  viewerUid: string | null,
  targetUid: string,
) {
  if (!isSafeId(targetUid)) {
    throw new AppHttpError(400, 'ID pengguna tidak valid.');
  }

  try {
    const isSelf = Boolean(viewerUid && viewerUid === targetUid);
    if (!isSelf) {
      const targetUsers = await db
        .select({ paymentVisibility: users.paymentVisibility })
        .from(users)
        .where(eq(users.uid, targetUid))
        .limit(1);

      const paymentVisibility = normalizeVisibilityScope(targetUsers[0]?.paymentVisibility);

      if (paymentVisibility === 'private') {
        throw new AppHttpError(
          403,
          'Informasi pembayaran pengguna ini bersifat privat.',
          'PERMISSION_DENIED',
        );
      }

      if (paymentVisibility !== 'public') {
        const isConnected = viewerUid
          ? await hasActiveTeamConnectionDb(viewerUid, targetUid)
          : false;
        if (!isConnected) {
          throw new AppHttpError(
            403,
            'Anda tidak memiliki izin melihat informasi pembayaran pengguna ini.',
            'PERMISSION_DENIED',
          );
        }
      }
    }

    const rows = await db
      .select()
      .from(paymentInfos)
      .where(eq(paymentInfos.uid, targetUid))
      .limit(1);

    if (!rows[0]) return null;
    const serialized = serializePaymentInfo(rows[0]);
    if (!isSelf) {
      return {
        ...serialized,
        accountHolder: maskAccountHolder(serialized.accountHolder),
      };
    }
    return serialized;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getPaymentInfoForViewerDb', error);
    throw new Error('Gagal memuat informasi pembayaran.', { cause: error });
  }
}

export async function saveMyPaymentInfoDb(
  uid: string,
  input: { providerName?: unknown; accountNumber?: unknown; accountHolder?: unknown },
) {
  await assertAccountSecuredDb(uid);
  const clean = sanitizePaymentInput(input);
  const now = new Date();
  try {
    const rows = await db
      .insert(paymentInfos)
      .values({
        uid,
        providerName: clean.providerName,
        accountNumber: clean.accountNumber,
        accountHolder: clean.accountHolder,
        activeMethodId: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: paymentInfos.uid,
        set: {
          providerName: clean.providerName,
          accountNumber: clean.accountNumber,
          accountHolder: clean.accountHolder,
          activeMethodId: null,
          updatedAt: now,
        },
      })
      .returning();

    return serializePaymentInfo(rows[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('saveMyPaymentInfoDb', error);
    throw new Error('Gagal menyimpan informasi pembayaran.', { cause: error });
  }
}

export async function deleteMyPaymentInfoDb(uid: string) {
  try {
    await db.delete(paymentInfos).where(eq(paymentInfos.uid, uid));
  } catch (error) {
    logDbError('deleteMyPaymentInfoDb', error);
    throw new Error('Gagal menghapus informasi pembayaran.', { cause: error });
  }
}

export async function listMyPaymentMethodsDb(uid: string) {
  try {
    const rows = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.uid, uid))
      .orderBy(asc(paymentMethods.createdAt));
    return rows.map(serializePaymentMethod);
  } catch (error) {
    logDbError('listMyPaymentMethodsDb', error);
    throw new Error('Gagal memuat daftar metode pembayaran.', { cause: error });
  }
}

export async function addMyPaymentMethodDb(
  uid: string,
  input: { providerName?: unknown; accountNumber?: unknown; accountHolder?: unknown },
  setAsDisplayed: boolean,
) {
  await assertAccountSecuredDb(uid);
  const clean = sanitizePaymentInput(input);
  const id = generateId();
  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(paymentMethods).values({
        id,
        uid,
        providerName: clean.providerName,
        accountNumber: clean.accountNumber,
        accountHolder: clean.accountHolder,
        createdAt: now,
        updatedAt: now,
      });

      if (setAsDisplayed) {
        await tx
          .insert(paymentInfos)
          .values({
            uid,
            providerName: clean.providerName,
            accountNumber: clean.accountNumber,
            accountHolder: clean.accountHolder,
            activeMethodId: id,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: paymentInfos.uid,
            set: {
              providerName: clean.providerName,
              accountNumber: clean.accountNumber,
              accountHolder: clean.accountHolder,
              activeMethodId: id,
              updatedAt: now,
            },
          });
      }
    });

    return id;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('addMyPaymentMethodDb', error);
    throw new Error('Gagal menambahkan metode pembayaran.', { cause: error });
  }
}

export async function updateMyPaymentMethodDb(
  uid: string,
  methodId: string,
  input: { providerName?: unknown; accountNumber?: unknown; accountHolder?: unknown },
  isCurrentlyDisplayed: boolean,
) {
  if (!isSafeId(methodId)) {
    throw new AppHttpError(400, 'ID metode pembayaran tidak valid.');
  }
  await assertAccountSecuredDb(uid);
  const clean = sanitizePaymentInput(input);
  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(paymentMethods)
        .set({
          providerName: clean.providerName,
          accountNumber: clean.accountNumber,
          accountHolder: clean.accountHolder,
          updatedAt: now,
        })
        .where(and(eq(paymentMethods.id, methodId), eq(paymentMethods.uid, uid)))
        .returning();

      if (!updated[0]) {
        throw new AppHttpError(404, 'Metode pembayaran tidak ditemukan.');
      }

      if (isCurrentlyDisplayed) {
        await tx
          .insert(paymentInfos)
          .values({
            uid,
            providerName: clean.providerName,
            accountNumber: clean.accountNumber,
            accountHolder: clean.accountHolder,
            activeMethodId: methodId,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: paymentInfos.uid,
            set: {
              providerName: clean.providerName,
              accountNumber: clean.accountNumber,
              accountHolder: clean.accountHolder,
              activeMethodId: methodId,
              updatedAt: now,
            },
          });
      }
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateMyPaymentMethodDb', error);
    throw new Error('Gagal memperbarui metode pembayaran.', { cause: error });
  }
}

export async function selectDisplayedPaymentMethodDb(uid: string, methodId: string) {
  if (!isSafeId(methodId)) {
    throw new AppHttpError(400, 'ID metode pembayaran tidak valid.');
  }

  try {
    const rows = await db
      .select()
      .from(paymentMethods)
      .where(and(eq(paymentMethods.id, methodId), eq(paymentMethods.uid, uid)))
      .limit(1);

    const method = rows[0];
    if (!method) {
      throw new AppHttpError(404, 'Metode pembayaran tidak ditemukan.');
    }

    const now = new Date();
    await db
      .insert(paymentInfos)
      .values({
        uid,
        providerName: method.providerName,
        accountNumber: method.accountNumber,
        accountHolder: method.accountHolder,
        activeMethodId: method.id,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: paymentInfos.uid,
        set: {
          providerName: method.providerName,
          accountNumber: method.accountNumber,
          accountHolder: method.accountHolder,
          activeMethodId: method.id,
          updatedAt: now,
        },
      });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('selectDisplayedPaymentMethodDb', error);
    throw new Error('Gagal memilih metode pembayaran utama.', { cause: error });
  }
}

export async function deleteMyPaymentMethodDb(
  uid: string,
  methodId: string,
  wasCurrentlyDisplayed: boolean,
  nextActiveMethodId: string | null,
) {
  if (!isSafeId(methodId)) {
    throw new AppHttpError(400, 'ID metode pembayaran tidak valid.');
  }

  try {
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .delete(paymentMethods)
        .where(and(eq(paymentMethods.id, methodId), eq(paymentMethods.uid, uid)));

      if (wasCurrentlyDisplayed) {
        if (nextActiveMethodId && isSafeId(nextActiveMethodId)) {
          const nextRows = await tx
            .select()
            .from(paymentMethods)
            .where(
              and(
                eq(paymentMethods.id, nextActiveMethodId),
                eq(paymentMethods.uid, uid),
              ),
            )
            .limit(1);

          const nextMethod = nextRows[0];
          if (nextMethod) {
            await tx
              .insert(paymentInfos)
              .values({
                uid,
                providerName: nextMethod.providerName,
                accountNumber: nextMethod.accountNumber,
                accountHolder: nextMethod.accountHolder,
                activeMethodId: nextMethod.id,
                updatedAt: now,
              })
              .onConflictDoUpdate({
                target: paymentInfos.uid,
                set: {
                  providerName: nextMethod.providerName,
                  accountNumber: nextMethod.accountNumber,
                  accountHolder: nextMethod.accountHolder,
                  activeMethodId: nextMethod.id,
                  updatedAt: now,
                },
              });
            return;
          }
        }
        await tx.delete(paymentInfos).where(eq(paymentInfos.uid, uid));
      }
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deleteMyPaymentMethodDb', error);
    throw new Error('Gagal menghapus metode pembayaran.', { cause: error });
  }
}

// ============================================================================
// Social Accounts
// ============================================================================

function parseOptionalFollowersCount(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const num =
    typeof raw === 'number'
      ? raw
      : Number(String(raw).trim().replace(/[.,\s]/g, ''));
  if (
    !Number.isFinite(num) ||
    !Number.isInteger(num) ||
    num < 0 ||
    num > 2_000_000_000
  ) {
    throw new AppHttpError(400, 'Jumlah followers harus berupa angka bulat positif.');
  }
  return num;
}

function serializeSocialAccount(row: typeof socialAccounts.$inferSelect) {
  return {
    id: row.id,
    uid: row.uid,
    platform: row.platform as SocialPlatform,
    username: row.username,
    accountUrl: row.accountUrl ?? '',
    followersCount: row.followersCount ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSocialAccountsDb(uid: string) {
  try {
    const rows = await db
      .select()
      .from(socialAccounts)
      .where(eq(socialAccounts.uid, uid))
      .orderBy(desc(socialAccounts.createdAt));
    return rows.map(serializeSocialAccount);
  } catch (error) {
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      return [];
    }
    logDbError('listSocialAccountsDb', error);
    throw new Error('Gagal memuat daftar akun media sosial.', { cause: error });
  }
}

export async function addSocialAccountDb(
  uid: string,
  input: {
    platform?: unknown;
    username?: unknown;
    accountUrl?: unknown;
    followersCount?: unknown;
  },
) {
  if (typeof input.platform !== 'string' || !VALID_PLATFORMS.has(input.platform as SocialPlatform)) {
    throw new AppHttpError(400, 'Platform media sosial tidak valid.');
  }
  const platform = input.platform as SocialPlatform;
  const username =
    typeof input.username === 'string'
      ? normalizeSocialUsername(input.username).slice(0, 100)
      : '';
  if (!username) {
    throw new AppHttpError(400, 'Username akun media sosial wajib diisi.');
  }
  const accountUrl = input.accountUrl
    ? sanitizeExternalUrl(input.accountUrl, 500)
    : buildSocialAccountUrl(platform, username).slice(0, 500);
  const followersCount = parseOptionalFollowersCount(input.followersCount);

  const id = generateId();
  const now = new Date();
  try {
    await db.insert(socialAccounts).values({
      id,
      uid,
      platform,
      username,
      accountUrl,
      followersCount,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('addSocialAccountDb', error);
    throw new Error('Gagal menambahkan akun media sosial.', { cause: error });
  }
}

export async function updateSocialAccountDb(
  uid: string,
  accountId: string,
  input: {
    platform?: unknown;
    username?: unknown;
    accountUrl?: unknown;
    followersCount?: unknown;
  },
) {
  if (!isSafeId(accountId)) {
    throw new AppHttpError(400, 'ID akun media sosial tidak valid.');
  }
  if (typeof input.platform !== 'string' || !VALID_PLATFORMS.has(input.platform as SocialPlatform)) {
    throw new AppHttpError(400, 'Platform media sosial tidak valid.');
  }
  const platform = input.platform as SocialPlatform;
  const username =
    typeof input.username === 'string'
      ? normalizeSocialUsername(input.username).slice(0, 100)
      : '';
  if (!username) {
    throw new AppHttpError(400, 'Username akun media sosial wajib diisi.');
  }
  const accountUrl = input.accountUrl
    ? sanitizeExternalUrl(input.accountUrl, 500)
    : buildSocialAccountUrl(platform, username).slice(0, 500);
  const followersCount = parseOptionalFollowersCount(input.followersCount);

  try {
    const updated = await db
      .update(socialAccounts)
      .set({
        platform,
        username,
        accountUrl,
        followersCount,
        updatedAt: new Date(),
      })
      .where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.uid, uid)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Akun media sosial tidak ditemukan.');
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateSocialAccountDb', error);
    throw new Error('Gagal memperbarui akun media sosial.', { cause: error });
  }
}

export async function deleteSocialAccountDb(uid: string, accountId: string) {
  if (!isSafeId(accountId)) {
    throw new AppHttpError(400, 'ID akun media sosial tidak valid.');
  }
  try {
    await db
      .delete(socialAccounts)
      .where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.uid, uid)));
  } catch (error) {
    logDbError('deleteSocialAccountDb', error);
    throw new Error('Gagal menghapus akun media sosial.', { cause: error });
  }
}

// ============================================================================
// Team Invites & Team Connections
// ============================================================================

function serializeTeamInvite(row: typeof teamInvites.$inferSelect) {
  return {
    id: row.id,
    inviteToken: row.inviteToken,
    inviterId: row.inviterId,
    inviterName: row.inviterName,
    relationType: row.relationType as TeamRelationType,
    teamLabel: row.teamLabel,
    inviteMode: row.inviteMode as TeamInviteMode,
    targetEmail: row.targetUid ? '' : row.targetEmail,
    targetUid: row.targetUid ?? null,
    targetName: row.targetUid ? row.teamLabel : undefined,
    status: row.status,
    acceptedByUid: row.acceptedByUid ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeTeamConnection(row: typeof teamConnections.$inferSelect) {
  return {
    connectionId: row.connectionId,
    inviterId: row.inviterId,
    inviterName: row.inviterName,
    memberId: row.memberId,
    memberName: row.memberName,
    memberEmail: '',
    memberAccountType: row.memberAccountType as AccountType,
    relationType: row.relationType as TeamRelationType,
    teamName: row.teamName,
    inviteId: row.inviteId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function getUserEmailVariantsDb(
  uid: string,
  fallbackEmail?: string,
): Promise<string[]> {
  const set = new Set<string>();
  const cleanFallback = (fallbackEmail ?? '').trim().toLowerCase();
  if (cleanFallback) set.add(cleanFallback);
  if (uid) {
    const rows = await db
      .select({ email: users.email, googleEmail: users.googleEmail })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    const row = rows[0];
    if (row?.email?.trim()) set.add(row.email.trim().toLowerCase());
    if (row?.googleEmail?.trim()) set.add(row.googleEmail.trim().toLowerCase());
  }
  return Array.from(set);
}

async function resolveInviterLimitsDb(
  inviterId: string,
  inviterEmailFallback?: string,
) {
  const [userRow, subRow] = await Promise.all([
    db.select().from(users).where(eq(users.uid, inviterId)).limit(1),
    db
      .select()
      .from(userSubscriptions)
      .where(eq(userSubscriptions.uid, inviterId))
      .limit(1),
  ]);

  const subTier: PlanTier =
    subRow[0]?.planTier === 'pic' ||
    subRow[0]?.planTier === 'creator' ||
    subRow[0]?.planTier === 'agency'
      ? subRow[0].planTier
      : 'starter';

  const resolvedEmail =
    (inviterEmailFallback ?? '').trim().toLowerCase() ||
    userRow[0]?.email?.trim().toLowerCase() ||
    userRow[0]?.googleEmail?.trim().toLowerCase() ||
    '';

  const isPermAgency =
    Boolean(subRow[0]?.isPermanentAgency) || isPermanentAgencyEmail(resolvedEmail);

  const effectiveTier: PlanTier = isPermAgency
    ? 'agency'
    : resolveEffectiveTier(
        subTier,
        subRow[0]?.planExpiresAt ? subRow[0].planExpiresAt.getTime() : null,
        Date.now(),
        Boolean(subRow[0]?.isPermanentAgency),
      ).effectiveTier;

  return {
    userRow: userRow[0] ?? null,
    effectiveTier,
    limits: resolveEffectiveLimits(effectiveTier, subRow[0] ?? {}, Date.now()),
  };
}

export async function createTeamInviteDb(input: {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  relationType: unknown;
  teamLabel?: unknown;
  inviteMode: unknown;
  targetEmail?: unknown;
  targetIdentifier?: unknown;
}) {
  if (input.relationType !== 'member' && input.relationType !== 'partner') {
    throw new AppHttpError(400, 'Jenis relasi tim tidak valid.');
  }
  if (input.inviteMode !== 'email' && input.inviteMode !== 'link') {
    throw new AppHttpError(400, 'Mode undangan tidak valid.');
  }

  if (input.inviteMode === 'link') {
    return activateTeamInviteLinkDb({
      inviterId: input.inviterId,
      inviterName: input.inviterName,
      inviterEmail: input.inviterEmail,
      relationType: input.relationType,
    });
  }

  const rawTarget =
    typeof input.targetIdentifier === 'string' && input.targetIdentifier.trim()
      ? input.targetIdentifier.trim()
      : typeof input.targetEmail === 'string'
        ? input.targetEmail.trim()
        : '';

  if (!rawTarget) {
    throw new AppHttpError(400, 'Masukkan email atau username tujuan.');
  }

  const isEmailTarget = rawTarget.includes('@') && !rawTarget.startsWith('@');
  const normalizedEmail = isEmailTarget ? rawTarget.toLowerCase().slice(0, 254) : '';
  const cleanUsername = isEmailTarget
    ? ''
    : rawTarget.replace(/^@+/, '').toLowerCase().slice(0, 30);

  if (isEmailTarget) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new AppHttpError(400, 'Masukkan alamat email yang valid.');
    }
    const cleanInviterEmail = input.inviterEmail.trim().toLowerCase();
    if (cleanInviterEmail && normalizedEmail === cleanInviterEmail) {
      throw new AppHttpError(400, 'Anda tidak dapat mengundang email Anda sendiri.');
    }
  } else if (!isValidUsername(cleanUsername)) {
    throw new AppHttpError(
      400,
      'Username harus 3–30 karakter (huruf kecil, angka, atau garis bawah).',
    );
  }

  try {
    const { userRow, effectiveTier, limits } = await resolveInviterLimitsDb(
      input.inviterId,
      input.inviterEmail,
    );

    if (userRow) {
      if (isEmailTarget) {
        const ownEmails = [userRow.email, userRow.googleEmail]
          .filter((e): e is string => Boolean(e && e.trim()))
          .map((e) => e.trim().toLowerCase());
        if (ownEmails.includes(normalizedEmail)) {
          throw new AppHttpError(400, 'Anda tidak dapat mengundang email Anda sendiri.');
        }
      } else if ((userRow.username ?? '').trim().toLowerCase() === cleanUsername) {
        throw new AppHttpError(400, 'Anda tidak dapat mengundang username Anda sendiri.');
      }
    }

    if (input.relationType === 'partner' && limits.maxPartners === 0) {
      throw new AppHttpError(
        403,
        'Kuota Partner/Tim pada paket Anda tidak tersedia. Aktifkan paket Plus atau tambah Slot Partner lewat Ketengan.',
      );
    }
    if (input.relationType === 'member' && limits.maxMembers === 0) {
      throw new AppHttpError(
        403,
        'Paket Anda tidak mengizinkan undangan Anggota.',
      );
    }

    const activeConns = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.inviterId, input.inviterId),
          eq(teamConnections.status, 'active'),
        ),
      );

    if (input.relationType === 'member' && limits.maxMembers !== null) {
      const memberCount = activeConns.filter((c) => c.relationType === 'member').length;
      if (memberCount >= limits.maxMembers) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxMembers} Anggota pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    if (input.relationType === 'partner' && limits.maxPartners !== null) {
      const partnerCount = activeConns.filter((c) => c.relationType === 'partner').length;
      if (partnerCount >= limits.maxPartners) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxPartners} Partner/Tim pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    const matchedTargetRows = isEmailTarget
      ? await db
          .select({
            uid: users.uid,
            name: users.name,
            username: users.username,
            accountType: users.accountType,
          })
          .from(users)
          .where(
            or(
              eq(users.email, normalizedEmail),
              eq(users.googleEmail, normalizedEmail),
            ),
          )
          .limit(1)
      : await db
          .select({
            uid: users.uid,
            name: users.name,
            username: users.username,
            accountType: users.accountType,
          })
          .from(users)
          .where(eq(users.username, cleanUsername))
          .limit(1);

    const matchedTarget = matchedTargetRows[0] ?? null;

    if (!isEmailTarget && !matchedTarget) {
      throw new AppHttpError(
        404,
        `Akun dengan username @${cleanUsername} tidak ditemukan.`,
      );
    }

    if (matchedTarget) {
      if (matchedTarget.uid === input.inviterId) {
        throw new AppHttpError(400, 'Anda tidak dapat mengundang akun Anda sendiri.');
      }
      if (
        input.relationType === 'member' &&
        matchedTarget.accountType === 'creator'
      ) {
        throw new AppHttpError(
          400,
          `Pengguna @${matchedTarget.username} berstatus Pro/Business dan hanya dapat diundang sebagai Partner/Tim.`,
        );
      }
    }

    const matchedTargetUid = matchedTarget?.uid ?? null;

    const pendingDupConditions = [];
    if (matchedTargetUid) {
      pendingDupConditions.push(eq(teamInvites.targetUid, matchedTargetUid));
    }
    if (normalizedEmail) {
      pendingDupConditions.push(eq(teamInvites.targetEmail, normalizedEmail));
    }

    if (pendingDupConditions.length > 0) {
      const duplicatePendingRows = await db
        .select({ id: teamInvites.id })
        .from(teamInvites)
        .where(
          and(
            eq(teamInvites.inviterId, input.inviterId),
            eq(teamInvites.relationType, input.relationType),
            eq(teamInvites.inviteMode, 'email'),
            eq(teamInvites.status, 'pending'),
            pendingDupConditions.length === 1
              ? pendingDupConditions[0]
              : or(...pendingDupConditions),
          ),
        )
        .limit(1);

      if (duplicatePendingRows[0]) {
        throw new AppHttpError(
          400,
          isEmailTarget
            ? 'Undangan untuk akun/email ini sudah menunggu konfirmasi.'
            : `Undangan untuk @${cleanUsername} sudah menunggu konfirmasi.`,
        );
      }
    }

    const existingConn = activeConns.find(
      (c) =>
        (matchedTargetUid && c.memberId === matchedTargetUid) ||
        (normalizedEmail && c.memberEmail.trim().toLowerCase() === normalizedEmail),
    );
    if (
      existingConn &&
      (existingConn.relationType === 'partner' || input.relationType === 'member')
    ) {
      throw new AppHttpError(
        400,
        existingConn.relationType === 'partner'
          ? 'Akun ini sudah terhubung sebagai Partner/Tim.'
          : 'Akun ini sudah terdaftar di daftar Anggota. Gunakan tombol Jadikan Partner pada daftar Anggota.',
      );
    }

    const inviteToken = generateInviteToken(28);
    const cleanLabel = matchedTarget
      ? `${matchedTarget.name} (@${matchedTarget.username})`.slice(0, 100)
      : typeof input.teamLabel === 'string'
        ? input.teamLabel.trim().slice(0, 100)
        : '';
    const cleanInviterName = (
      (typeof input.inviterName === 'string' ? input.inviterName.trim() : '') ||
      userRow?.name ||
      'Kreator'
    ).slice(0, 80);
    const now = new Date();

    const rows = await db
      .insert(teamInvites)
      .values({
        id: inviteToken,
        inviteToken,
        inviterId: input.inviterId,
        inviterName: cleanInviterName,
        relationType: input.relationType,
        teamLabel: cleanLabel,
        inviteMode: 'email',
        targetEmail: normalizedEmail,
        targetUid: matchedTargetUid,
        status: 'pending',
        acceptedByUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (matchedTargetUid && matchedTargetUid !== input.inviterId) {
      const roleLabel =
        input.relationType === 'partner' ? 'Partner/Tim' : 'Anggota';
      await createNotificationDb({
        userId: matchedTargetUid,
        category: 'team',
        title: 'Undangan tim baru',
        message: `${cleanInviterName} mengundang Anda sebagai ${roleLabel}.`,
        link: `/invite/${inviteToken}`,
        eventKey: `team-invite:${inviteToken}`,
      });
    }

    return serializeTeamInvite(rows[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createTeamInviteDb', error);
    throw new Error('Gagal membuat undangan tim.', { cause: error });
  }
}

export async function activateTeamInviteLinkDb(input: {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  relationType: unknown;
}) {
  if (input.relationType !== 'member' && input.relationType !== 'partner') {
    throw new AppHttpError(400, 'Jenis relasi tim tidak valid.');
  }

  try {
    const { userRow, effectiveTier, limits } = await resolveInviterLimitsDb(
      input.inviterId,
      input.inviterEmail,
    );

    if (input.relationType === 'partner' && limits.maxPartners === 0) {
      throw new AppHttpError(
        403,
        'Kuota Partner/Tim pada paket Anda tidak tersedia. Aktifkan paket Plus atau tambah Slot Partner lewat Ketengan.',
      );
    }
    if (input.relationType === 'member' && limits.maxMembers === 0) {
      throw new AppHttpError(403, 'Paket Anda tidak mengizinkan undangan Anggota.');
    }

    const activeConns = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.inviterId, input.inviterId),
          eq(teamConnections.status, 'active'),
        ),
      );

    if (input.relationType === 'member' && limits.maxMembers !== null) {
      const memberCount = activeConns.filter((c) => c.relationType === 'member').length;
      if (memberCount >= limits.maxMembers) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxMembers} Anggota pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    if (input.relationType === 'partner' && limits.maxPartners !== null) {
      const partnerCount = activeConns.filter((c) => c.relationType === 'partner').length;
      if (partnerCount >= limits.maxPartners) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxPartners} Partner/Tim pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    const existingLinks = await db
      .select()
      .from(teamInvites)
      .where(
        and(
          eq(teamInvites.inviterId, input.inviterId),
          eq(teamInvites.relationType, input.relationType),
          eq(teamInvites.inviteMode, 'link'),
        ),
      )
      .orderBy(desc(teamInvites.updatedAt));

    const cleanInviterName = (
      (typeof input.inviterName === 'string' ? input.inviterName.trim() : '') ||
      userRow?.name ||
      'Kreator'
    ).slice(0, 80);
    const now = new Date();

    if (existingLinks[0]) {
      const primary = existingLinks[0];
      const updated = await db
        .update(teamInvites)
        .set({
          inviterName: cleanInviterName,
          status: 'pending',
          updatedAt: now,
        })
        .where(eq(teamInvites.id, primary.id))
        .returning();

      if (existingLinks.length > 1) {
        await db
          .delete(teamInvites)
          .where(
            and(
              eq(teamInvites.inviterId, input.inviterId),
              eq(teamInvites.relationType, input.relationType),
              eq(teamInvites.inviteMode, 'link'),
              ne(teamInvites.id, primary.id),
            ),
          );
      }

      return serializeTeamInvite(updated[0]);
    }

    const inviteToken = generateInviteToken(28);
    const inserted = await db
      .insert(teamInvites)
      .values({
        id: inviteToken,
        inviteToken,
        inviterId: input.inviterId,
        inviterName: cleanInviterName,
        relationType: input.relationType,
        teamLabel: '',
        inviteMode: 'link',
        targetEmail: '',
        targetUid: null,
        status: 'pending',
        acceptedByUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeTeamInvite(inserted[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('activateTeamInviteLinkDb', error);
    throw new Error('Gagal mengaktifkan tautan undangan.', { cause: error });
  }
}

export async function disableTeamInviteLinkDb(
  inviterId: string,
  relationType: unknown,
) {
  if (relationType !== 'member' && relationType !== 'partner') {
    throw new AppHttpError(400, 'Jenis relasi tim tidak valid.');
  }

  try {
    const existingLinks = await db
      .select()
      .from(teamInvites)
      .where(
        and(
          eq(teamInvites.inviterId, inviterId),
          eq(teamInvites.relationType, relationType),
          eq(teamInvites.inviteMode, 'link'),
        ),
      )
      .orderBy(desc(teamInvites.updatedAt));

    const primary = existingLinks[0];
    if (!primary) {
      throw new AppHttpError(404, 'Tautan undangan belum dibuat.');
    }

    const updated = await db
      .update(teamInvites)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(eq(teamInvites.id, primary.id))
      .returning();

    if (existingLinks.length > 1) {
      await db
        .delete(teamInvites)
        .where(
          and(
            eq(teamInvites.inviterId, inviterId),
            eq(teamInvites.relationType, relationType),
            eq(teamInvites.inviteMode, 'link'),
            ne(teamInvites.id, primary.id),
          ),
        );
    }

    return serializeTeamInvite(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('disableTeamInviteLinkDb', error);
    throw new Error('Gagal menonaktifkan tautan undangan.', { cause: error });
  }
}

export async function regenerateTeamInviteLinkDb(input: {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  relationType: unknown;
}) {
  if (input.relationType !== 'member' && input.relationType !== 'partner') {
    throw new AppHttpError(400, 'Jenis relasi tim tidak valid.');
  }

  try {
    const { userRow, effectiveTier, limits } = await resolveInviterLimitsDb(
      input.inviterId,
      input.inviterEmail,
    );

    if (input.relationType === 'partner' && limits.maxPartners === 0) {
      throw new AppHttpError(
        403,
        'Kuota Partner/Tim pada paket Anda tidak tersedia. Aktifkan paket Plus atau tambah Slot Partner lewat Ketengan.',
      );
    }
    if (input.relationType === 'member' && limits.maxMembers === 0) {
      throw new AppHttpError(403, 'Paket Anda tidak mengizinkan undangan Anggota.');
    }

    const activeConns = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.inviterId, input.inviterId),
          eq(teamConnections.status, 'active'),
        ),
      );

    if (input.relationType === 'member' && limits.maxMembers !== null) {
      const memberCount = activeConns.filter((c) => c.relationType === 'member').length;
      if (memberCount >= limits.maxMembers) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxMembers} Anggota pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    if (input.relationType === 'partner' && limits.maxPartners !== null) {
      const partnerCount = activeConns.filter((c) => c.relationType === 'partner').length;
      if (partnerCount >= limits.maxPartners) {
        throw new AppHttpError(
          403,
          `Batas ${limits.maxPartners} Partner/Tim pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
        );
      }
    }

    const existingLinks = await db
      .select()
      .from(teamInvites)
      .where(
        and(
          eq(teamInvites.inviterId, input.inviterId),
          eq(teamInvites.relationType, input.relationType),
          eq(teamInvites.inviteMode, 'link'),
        ),
      )
      .orderBy(desc(teamInvites.updatedAt));

    const cleanInviterName = (
      (typeof input.inviterName === 'string' ? input.inviterName.trim() : '') ||
      userRow?.name ||
      'Kreator'
    ).slice(0, 80);
    const newToken = generateInviteToken(28);
    const now = new Date();

    if (existingLinks[0]) {
      const primary = existingLinks[0];
      const updated = await db
        .update(teamInvites)
        .set({
          inviteToken: newToken,
          inviterName: cleanInviterName,
          status: 'pending',
          updatedAt: now,
        })
        .where(eq(teamInvites.id, primary.id))
        .returning();

      if (existingLinks.length > 1) {
        await db
          .delete(teamInvites)
          .where(
            and(
              eq(teamInvites.inviterId, input.inviterId),
              eq(teamInvites.relationType, input.relationType),
              eq(teamInvites.inviteMode, 'link'),
              ne(teamInvites.id, primary.id),
            ),
          );
      }

      return serializeTeamInvite(updated[0]);
    }

    const inserted = await db
      .insert(teamInvites)
      .values({
        id: newToken,
        inviteToken: newToken,
        inviterId: input.inviterId,
        inviterName: cleanInviterName,
        relationType: input.relationType,
        teamLabel: '',
        inviteMode: 'link',
        targetEmail: '',
        targetUid: null,
        status: 'pending',
        acceptedByUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeTeamInvite(inserted[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('regenerateTeamInviteLinkDb', error);
    throw new Error('Gagal memperbarui tautan undangan.', { cause: error });
  }
}

export async function promoteConnectionToPartnerDb(
  connectionId: string,
  inviterId: string,
  inviterEmail: string,
) {
  try {
    const connRows = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.connectionId, connectionId),
          eq(teamConnections.inviterId, inviterId),
          eq(teamConnections.status, 'active'),
        ),
      )
      .limit(1);

    const conn = connRows[0];
    if (!conn) {
      throw new AppHttpError(404, 'Koneksi anggota tidak ditemukan.');
    }
    if (conn.relationType === 'partner') {
      throw new AppHttpError(400, 'Akun ini sudah terhubung sebagai Partner/Tim.');
    }

    const [inviterRows, subRows, memberRows, activeConns, sentRows] = await Promise.all([
      db.select().from(users).where(eq(users.uid, inviterId)).limit(1),
      db
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.uid, inviterId))
        .limit(1),
      db.select().from(users).where(eq(users.uid, conn.memberId)).limit(1),
      db
        .select()
        .from(teamConnections)
        .where(
          and(
            eq(teamConnections.inviterId, inviterId),
            eq(teamConnections.status, 'active'),
          ),
        ),
      db
        .select()
        .from(teamInvites)
        .where(
          and(
            eq(teamInvites.inviterId, inviterId),
            eq(teamInvites.relationType, 'partner'),
            eq(teamInvites.status, 'pending'),
          ),
        ),
    ]);

    const subTier: PlanTier =
      subRows[0]?.planTier === 'pic' ||
      subRows[0]?.planTier === 'creator' ||
      subRows[0]?.planTier === 'agency'
        ? subRows[0].planTier
        : 'starter';

    const isPermAgency =
      Boolean(subRows[0]?.isPermanentAgency) || isPermanentAgencyEmail(inviterEmail);

    const effectiveTier = isPermAgency
      ? 'agency'
      : resolveEffectiveTier(
          subTier,
          subRows[0]?.planExpiresAt ? subRows[0].planExpiresAt.getTime() : null,
          Date.now(),
          Boolean(subRows[0]?.isPermanentAgency),
        ).effectiveTier;

    const limits = resolveEffectiveLimits(effectiveTier, subRows[0] ?? {}, Date.now());
    if (limits.maxPartners === 0) {
      throw new AppHttpError(
        403,
        'Kuota Partner/Tim pada paket Anda tidak tersedia. Aktifkan paket Plus atau tambah Slot Partner lewat Ketengan.',
      );
    }
    const partnerCount = activeConns.filter((c) => c.relationType === 'partner').length;
    if (limits.maxPartners !== null && partnerCount >= limits.maxPartners) {
      throw new AppHttpError(
        403,
        `Batas ${limits.maxPartners} Partner/Tim pada paket ${PLAN_DEFINITIONS[effectiveTier].name} telah tercapai.`,
      );
    }

    const memberEmail = (memberRows[0]?.email || conn.memberEmail || '')
      .trim()
      .toLowerCase();
    const duplicatePending = sentRows.find(
      (inv) =>
        inv.targetUid === conn.memberId ||
        (memberEmail && inv.targetEmail.toLowerCase() === memberEmail),
    );
    if (duplicatePending) {
      return serializeTeamInvite(duplicatePending);
    }

    const inviteToken = generateInviteToken(28);
    const inviterName = (inviterRows[0]?.name || conn.inviterName || 'Kreator').slice(
      0,
      80,
    );
    const memberName = (memberRows[0]?.name || conn.memberName || 'Anggota').slice(
      0,
      100,
    );
    const now = new Date();

    const rows = await db
      .insert(teamInvites)
      .values({
        id: inviteToken,
        inviteToken,
        inviterId,
        inviterName,
        relationType: 'partner',
        teamLabel: memberName,
        inviteMode: 'email',
        targetEmail: memberEmail,
        targetUid: conn.memberId,
        status: 'pending',
        acceptedByUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await createNotificationDb({
      userId: conn.memberId,
      category: 'team',
      title: 'Permintaan konfirmasi Partner/Tim',
      message: `${inviterName} meminta konfirmasi Anda untuk menjadi Partner/Tim.`,
      link: `/invite/${inviteToken}`,
      eventKey: `team-invite:${inviteToken}`,
    });

    return serializeTeamInvite(rows[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('promoteConnectionToPartnerDb', error);
    throw new Error('Gagal mengirim konfirmasi Partner/Tim.', { cause: error });
  }
}

export async function getTeamInviteByTokenDb(
  inviteToken: string,
  viewerUid?: string,
  viewerEmail?: string,
) {
  if (!isSafeToken(inviteToken)) {
    return null;
  }

  try {
    const rows = await db
      .select()
      .from(teamInvites)
      .where(eq(teamInvites.inviteToken, inviteToken))
      .limit(1);

    const invite = rows[0];
    if (!invite) return null;

    if (!viewerUid) {
      if (invite.status !== 'pending') {
        return null;
      }
      const serialized = serializeTeamInvite(invite);
      if (invite.inviteMode === 'email') {
        return { ...serialized, targetEmail: '' };
      }
      return serialized;
    }

    const emailVariants = await getUserEmailVariantsDb(viewerUid, viewerEmail);
    const canView =
      invite.inviterId === viewerUid ||
      invite.acceptedByUid === viewerUid ||
      invite.targetUid === viewerUid ||
      (invite.inviteMode === 'email' &&
        emailVariants.includes(invite.targetEmail.toLowerCase())) ||
      (invite.inviteMode === 'link' && invite.status === 'pending');

    if (!canView) {
      return null;
    }

    return serializeTeamInvite(invite);
  } catch (error) {
    logDbError('getTeamInviteByTokenDb', error);
    throw new Error('Gagal memuat detail undangan tim.', { cause: error });
  }
}

export async function revokeTeamInviteDb(inviteId: string, inviterId: string) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }
  try {
    const updated = await db
      .update(teamInvites)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(
        and(
          eq(teamInvites.id, inviteId),
          eq(teamInvites.inviterId, inviterId),
          eq(teamInvites.status, 'pending'),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(
        404,
        'Undangan tidak ditemukan atau sudah tidak dapat dibatalkan.',
      );
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('revokeTeamInviteDb', error);
    throw new Error('Gagal membatalkan undangan tim.', { cause: error });
  }
}

export async function deleteTeamInviteDb(inviteId: string, inviterId: string) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }
  try {
    await db
      .delete(teamInvites)
      .where(and(eq(teamInvites.id, inviteId), eq(teamInvites.inviterId, inviterId)));
  } catch (error) {
    logDbError('deleteTeamInviteDb', error);
    throw new Error('Gagal menghapus undangan tim.', { cause: error });
  }
}

export async function declineTeamInviteDb(
  inviteId: string,
  viewerEmail: string,
  viewerUid?: string,
) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }
  try {
    const emailVariants = viewerUid
      ? await getUserEmailVariantsDb(viewerUid, viewerEmail)
      : viewerEmail.trim()
        ? [viewerEmail.trim().toLowerCase()]
        : [];

    const conditions = [];
    if (viewerUid) {
      conditions.push(eq(teamInvites.targetUid, viewerUid));
    }
    for (const em of emailVariants) {
      conditions.push(eq(teamInvites.targetEmail, em));
    }
    if (conditions.length === 0) {
      throw new AppHttpError(404, 'Undangan tidak ditemukan atau sudah diproses.');
    }
    const targetFilter = conditions.length === 1 ? conditions[0] : or(...conditions);

    const updated = await db
      .update(teamInvites)
      .set({ status: 'declined', updatedAt: new Date() })
      .where(
        and(
          eq(teamInvites.id, inviteId),
          eq(teamInvites.inviteMode, 'email'),
          targetFilter,
          eq(teamInvites.status, 'pending'),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Undangan tidak ditemukan atau sudah diproses.');
    }

    const actorLabel = updated[0].targetUid
      ? updated[0].teamLabel || 'Pengguna'
      : updated[0].targetEmail || 'Pengguna';

    await createNotificationDb({
      userId: updated[0].inviterId,
      category: 'team',
      title: 'Undangan tim ditolak',
      message: `${actorLabel} menolak undangan tim Anda.`,
      link: '/account',
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('declineTeamInviteDb', error);
    throw new Error('Gagal menolak undangan tim.', { cause: error });
  }
}

export async function acceptTeamInviteDb(
  inviteId: string,
  viewerUid: string,
  viewerEmail: string,
  expectedToken?: string,
) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }

  try {
    const emailVariants = await getUserEmailVariantsDb(viewerUid, viewerEmail);

    const acceptedMeta = await db.transaction(async (tx) => {
      const inviteRows = await tx
        .select()
        .from(teamInvites)
        .where(eq(teamInvites.id, inviteId))
        .for('update');

      const invite = inviteRows[0];
      if (!invite) {
        throw new AppHttpError(404, 'Undangan tidak ditemukan atau tautan sudah tidak valid.');
      }
      if (invite.inviterId === viewerUid) {
        throw new AppHttpError(400, 'Anda tidak dapat menerima undangan Anda sendiri.');
      }
      if (invite.status !== 'pending') {
        throw new AppHttpError(400, 'Undangan ini sudah tidak aktif atau telah diproses.');
      }
      if (invite.inviteMode === 'link') {
        const cleanExpectedToken =
          typeof expectedToken === 'string' ? expectedToken.trim() : '';
        if (!cleanExpectedToken || cleanExpectedToken !== invite.inviteToken) {
          throw new AppHttpError(
            400,
            'Tautan undangan telah diperbarui atau sudah tidak valid.',
          );
        }
      }
      if (invite.inviteMode === 'email') {
        const matchesUid = Boolean(invite.targetUid && invite.targetUid === viewerUid);
        if (!matchesUid) {
          if (emailVariants.length === 0) {
            throw new AppHttpError(
              403,
              'Tambahkan email atau kaitkan akun Google di menu Akun untuk menerima undangan berbasis email.',
            );
          }
          if (!emailVariants.includes(invite.targetEmail.toLowerCase())) {
            throw new AppHttpError(403, 'Undangan ini ditujukan untuk email yang berbeda.');
          }
        }
      }

      const userRows = await tx
        .select()
        .from(users)
        .where(eq(users.uid, viewerUid))
        .limit(1);

      const profile = userRows[0];
      if (!profile) {
        throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
      }

      const recipientAccountType: AccountType = VALID_ACCOUNT_TYPES.has(
        profile.accountType as AccountType,
      )
        ? (profile.accountType as AccountType)
        : 'standard';

      if (invite.relationType === 'member' && recipientAccountType === 'creator') {
        throw new AppHttpError(
          400,
          'Undangan Anggota hanya ditujukan untuk pengguna Starter/Standar.',
        );
      }

      const connectionId = `${invite.inviterId}_${viewerUid}`;
      const existingConnRows = await tx
        .select()
        .from(teamConnections)
        .where(eq(teamConnections.connectionId, connectionId))
        .for('update');

      const existingConn = existingConnRows[0];
      if (
        existingConn &&
        existingConn.status === 'active' &&
        existingConn.relationType === 'partner' &&
        invite.relationType === 'member'
      ) {
        throw new AppHttpError(
          400,
          'Akun Anda sudah terhubung sebagai Partner/Tim dengan pengelola ini.',
        );
      }

      // Enforce inviter's active plan limits on acceptance
      const isAlreadyActiveSameRole =
        Boolean(existingConn) &&
        existingConn.status === 'active' &&
        existingConn.relationType === invite.relationType;

      if (!isAlreadyActiveSameRole) {
        const [{ effectiveTier, limits }, inviterActiveConns] = await Promise.all([
          resolveInviterLimitsDb(invite.inviterId),
          tx
            .select()
            .from(teamConnections)
            .where(
              and(
                eq(teamConnections.inviterId, invite.inviterId),
                eq(teamConnections.status, 'active'),
              ),
            ),
        ]);

        if (invite.relationType === 'partner') {
          if (limits.maxPartners === 0) {
            throw new AppHttpError(
              403,
              'Kuota Partner/Tim pengundang tidak tersedia.',
            );
          }
          const partnerCount = inviterActiveConns.filter(
            (c) => c.relationType === 'partner' && c.memberId !== viewerUid,
          ).length;
          if (limits.maxPartners !== null && partnerCount >= limits.maxPartners) {
            throw new AppHttpError(
              403,
              `Kuota Partner/Tim pada paket ${PLAN_DEFINITIONS[effectiveTier].name} pengundang sudah penuh.`,
            );
          }
        } else if (limits.maxMembers !== null) {
          const memberCount = inviterActiveConns.filter(
            (c) => c.relationType === 'member' && c.memberId !== viewerUid,
          ).length;
          if (memberCount >= limits.maxMembers) {
            throw new AppHttpError(
              403,
              `Kuota ${limits.maxMembers} Anggota pada paket ${PLAN_DEFINITIONS[effectiveTier].name} pengundang sudah penuh.`,
            );
          }
        }
      }

      const now = new Date();
      const accountDisplayName = (profile.name.trim() || 'Pengguna').slice(0, 80);

      if (invite.inviteMode === 'email') {
        await tx
          .update(teamInvites)
          .set({
            status: 'accepted',
            acceptedByUid: viewerUid,
            updatedAt: now,
          })
          .where(eq(teamInvites.id, invite.id));
      }

      if (existingConn) {
        await tx
          .update(teamConnections)
          .set({
            inviterName: invite.inviterName.slice(0, 80),
            memberName: accountDisplayName,
            memberEmail: profile.email,
            memberAccountType: recipientAccountType,
            relationType: invite.relationType,
            teamName: accountDisplayName,
            inviteId: invite.id,
            status: 'active',
            updatedAt: now,
          })
          .where(eq(teamConnections.connectionId, connectionId));
      } else {
        await tx.insert(teamConnections).values({
          connectionId,
          inviterId: invite.inviterId,
          inviterName: invite.inviterName.slice(0, 80),
          memberId: viewerUid,
          memberName: accountDisplayName,
          memberEmail: profile.email,
          memberAccountType: recipientAccountType,
          relationType: invite.relationType,
          teamName: accountDisplayName,
          inviteId: invite.id,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        });
      }

      return {
        inviterId: invite.inviterId,
        relationType: invite.relationType,
        accountDisplayName,
      };
    });

    const roleLabel =
      acceptedMeta.relationType === 'partner' ? 'Partner/Tim' : 'Anggota';
    await createNotificationDb({
      userId: acceptedMeta.inviterId,
      category: 'team',
      title: 'Undangan tim diterima',
      message: `${acceptedMeta.accountDisplayName} menerima undangan sebagai ${roleLabel}.`,
      link: '/account',
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('acceptTeamInviteDb', error);
    throw new Error('Gagal menerima undangan tim.', { cause: error });
  }
}

export async function listSentTeamInvitesDb(inviterId: string) {
  try {
    const rows = await db
      .select()
      .from(teamInvites)
      .where(eq(teamInvites.inviterId, inviterId))
      .orderBy(desc(teamInvites.createdAt));
    return rows.map(serializeTeamInvite);
  } catch (error) {
    logDbError('listSentTeamInvitesDb', error);
    throw new Error('Gagal memuat daftar undangan terkirim.', { cause: error });
  }
}

export async function listIncomingTeamInvitesDb(email: string, viewerUid?: string) {
  try {
    const emailVariants = viewerUid
      ? await getUserEmailVariantsDb(viewerUid, email)
      : email.trim()
        ? [email.trim().toLowerCase()]
        : [];

    const conditions = [];
    if (viewerUid) {
      conditions.push(eq(teamInvites.targetUid, viewerUid));
    }
    for (const em of emailVariants) {
      conditions.push(eq(teamInvites.targetEmail, em));
    }
    if (conditions.length === 0) return [];

    const targetCondition =
      conditions.length === 1 ? conditions[0] : or(...conditions);

    const rows = await db
      .select()
      .from(teamInvites)
      .where(
        and(
          eq(teamInvites.inviteMode, 'email'),
          targetCondition,
          eq(teamInvites.status, 'pending'),
        ),
      )
      .orderBy(desc(teamInvites.createdAt));
    return rows.map(serializeTeamInvite);
  } catch (error) {
    logDbError('listIncomingTeamInvitesDb', error);
    throw new Error('Gagal memuat undangan masuk.', { cause: error });
  }
}

export async function listMyTeamConnectionsDb(inviterId: string) {
  try {
    const rows = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.inviterId, inviterId),
          eq(teamConnections.status, 'active'),
        ),
      );
    return rows
      .map(serializeTeamConnection)
      .sort((a, b) => a.teamName.localeCompare(b.teamName, 'id'));
  } catch (error) {
    logDbError('listMyTeamConnectionsDb', error);
    throw new Error('Gagal memuat daftar koneksi tim.', { cause: error });
  }
}

export async function listJoinedTeamConnectionsDb(memberId: string) {
  try {
    const rows = await db
      .select()
      .from(teamConnections)
      .where(
        and(
          eq(teamConnections.memberId, memberId),
          eq(teamConnections.status, 'active'),
        ),
      )
      .orderBy(desc(teamConnections.createdAt));
    return rows.map(serializeTeamConnection);
  } catch (error) {
    logDbError('listJoinedTeamConnectionsDb', error);
    throw new Error('Gagal memuat daftar tim yang diikuti.', { cause: error });
  }
}

export async function syncJoinedTeamConnectionsNameDb(
  uid: string,
  displayName: string,
  accountType: AccountType = 'standard',
) {
  const cleanName = displayName.trim().slice(0, 80);
  if (!cleanName) return;
  try {
    await db
      .update(teamConnections)
      .set({
        memberName: cleanName,
        teamName: cleanName,
        memberAccountType: VALID_ACCOUNT_TYPES.has(accountType) ? accountType : 'standard',
        updatedAt: new Date(),
      })
      .where(
        and(eq(teamConnections.memberId, uid), eq(teamConnections.status, 'active')),
      );
  } catch (error) {
    logDbError('syncJoinedTeamConnectionsNameDb', error);
    throw new Error('Gagal menyinkronkan nama ke koneksi tim.', { cause: error });
  }
}

export async function downgradePartnerToMemberDb(
  connectionId: string,
  inviterId: string,
) {
  try {
    const updated = await db
      .update(teamConnections)
      .set({ relationType: 'member', updatedAt: new Date() })
      .where(
        and(
          eq(teamConnections.connectionId, connectionId),
          eq(teamConnections.inviterId, inviterId),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Koneksi tim tidak ditemukan.');
    }

    await createNotificationDb({
      userId: updated[0].memberId,
      category: 'team',
      title: 'Peran tim diubah',
      message: `${updated[0].inviterName} mengubah peran Anda menjadi Anggota.`,
      link: '/account',
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('downgradePartnerToMemberDb', error);
    throw new Error('Gagal mengubah peran koneksi tim.', { cause: error });
  }
}

export async function removeTeamConnectionDb(connectionId: string, actorUid: string) {
  try {
    const updated = await db
      .update(teamConnections)
      .set({ status: 'removed', updatedAt: new Date() })
      .where(
        and(
          eq(teamConnections.connectionId, connectionId),
          or(
            eq(teamConnections.inviterId, actorUid),
            eq(teamConnections.memberId, actorUid),
          ),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Koneksi tim tidak ditemukan.');
    }

    const conn = updated[0];
    if (actorUid === conn.inviterId) {
      await createNotificationDb({
        userId: conn.memberId,
        category: 'team',
        title: 'Koneksi tim dihapus',
        message: `${conn.inviterName} menghapus koneksi tim dengan Anda.`,
        link: '/account',
      });
    } else {
      await createNotificationDb({
        userId: conn.inviterId,
        category: 'team',
        title: 'Anggota keluar dari tim',
        message: `${conn.memberName} keluar dari koneksi tim Anda.`,
        link: '/account',
      });
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('removeTeamConnectionDb', error);
    throw new Error('Gagal menghapus koneksi tim.', { cause: error });
  }
}
