import crypto from 'node:crypto';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { hashAccountPassword } from '../lib/authSession.ts';
import {
  assertResendConfigured,
  maskEmailAddress,
  sendAccountPasswordResetOtpEmail,
  sendVaultPasswordResetOtpEmail,
} from '../lib/emailService.ts';
import { hashVaultPassword } from '../lib/sensitiveVault.ts';
import { AppHttpError, isAppHttpError, isTransientDbError, logDbError } from './errors.ts';
import { assertFormOwner, recordSensitiveFileAccessLogDb } from './formsAndSubmissions.ts';
import { db } from './index.ts';
import { forms, passwordResetOtps, users } from './schema.ts';
import { serializeUser } from './usersAndTeams.ts';

type OtpPurpose = 'account_reset' | 'vault_reset';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const IP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const IP_REQUEST_MAX = 12;
const IP_CONFIRM_WINDOW_MS = 15 * 60 * 1000;
const IP_CONFIRM_MAX = 20;

const accountEmailCooldownTracker = new Map<string, number>();
const ipRequestTracker = new Map<string, { count: number; resetAt: number }>();
const ipConfirmTracker = new Map<string, { count: number; resetAt: number }>();

let passwordResetSchemaEnsured = false;

export async function ensurePasswordResetSchemaDb(): Promise<void> {
  if (passwordResetSchemaEnsured) return;
  try {
    const existing = await db.execute(
      sql`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'password_reset_otps' LIMIT 1`,
    );
    if (existing.rows && existing.rows.length > 0) {
      passwordResetSchemaEnsured = true;
      return;
    }
    await db.execute(
      sql`CREATE TABLE IF NOT EXISTS password_reset_otps (
        id text PRIMARY KEY,
        purpose text NOT NULL,
        uid text NOT NULL,
        scope_id text NOT NULL DEFAULT '',
        target_email text NOT NULL,
        otp_salt text NOT NULL,
        otp_hash text NOT NULL,
        attempts integer NOT NULL DEFAULT 0,
        max_attempts integer NOT NULL DEFAULT 5,
        expires_at timestamp with time zone NOT NULL,
        consumed_at timestamp with time zone,
        request_ip text NOT NULL DEFAULT '',
        created_at timestamp with time zone NOT NULL DEFAULT now()
      )`,
    );
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS password_reset_otps_lookup_idx ON password_reset_otps (purpose, uid, scope_id, created_at)`,
    );
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS password_reset_otps_email_idx ON password_reset_otps (purpose, target_email, created_at)`,
    );
    passwordResetSchemaEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    passwordResetSchemaEnsured = true;
  }
}

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpCode(
  otp: string,
  salt: string,
  purpose: OtpPurpose,
  uid: string,
  scopeId: string,
): string {
  const contextSalt = `${salt}:${purpose}:${uid}:${scopeId}`;
  return crypto.scryptSync(otp, contextSalt, 32).toString('hex');
}

function verifyOtpCode(
  otp: string,
  row: {
    otpSalt: string;
    otpHash: string;
    purpose: string;
    uid: string;
    scopeId: string;
  },
): boolean {
  if (!/^\d{6}$/.test(otp)) return false;
  try {
    const expected = Buffer.from(row.otpHash, 'hex');
    const actual = crypto.scryptSync(
      otp,
      `${row.otpSalt}:${row.purpose}:${row.uid}:${row.scopeId}`,
      expected.length,
    );
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function checkSlidingCounter(
  map: Map<string, { count: number; resetAt: number }>,
  key: string,
  windowMs: number,
  maxHits: number,
  errorMessage: string,
): void {
  const cleanKey = key.trim() || 'unknown';
  const now = Date.now();
  if (map.size > 5000) {
    for (const [k, v] of map.entries()) {
      if (v.resetAt <= now) map.delete(k);
    }
  }
  const existing = map.get(cleanKey);
  if (!existing || existing.resetAt <= now) {
    map.set(cleanKey, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (existing.count >= maxHits) {
    const waitMinutes = Math.max(1, Math.ceil((existing.resetAt - now) / 60_000));
    throw new AppHttpError(429, `${errorMessage} Coba lagi dalam ${waitMinutes} menit.`);
  }
  existing.count += 1;
}

function checkAccountEmailCooldown(cleanEmail: string): void {
  const now = Date.now();
  if (accountEmailCooldownTracker.size > 5000) {
    for (const [k, expiresAt] of accountEmailCooldownTracker.entries()) {
      if (expiresAt <= now) accountEmailCooldownTracker.delete(k);
    }
  }
  const until = accountEmailCooldownTracker.get(cleanEmail) ?? 0;
  if (until > now) {
    const remainingSec = Math.max(1, Math.ceil((until - now) / 1000));
    throw new AppHttpError(
      429,
      `Tunggu ${remainingSec} detik sebelum mengirim ulang kode OTP.`,
    );
  }
  accountEmailCooldownTracker.set(cleanEmail, now + OTP_RESEND_COOLDOWN_MS);
}

async function pruneOldOtpsBestEffort(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db.delete(passwordResetOtps).where(lt(passwordResetOtps.expiresAt, cutoff));
  } catch {
    // Best-effort cleanup only
  }
}

export async function requestAccountPasswordResetOtpDb(input: {
  email: string;
  requestIp?: string;
}): Promise<{
  ok: true;
  maskedEmail: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
}> {
  assertResendConfigured();
  await ensurePasswordResetSchemaDb();

  const cleanEmail = (typeof input.email === 'string' ? input.email : '')
    .trim()
    .toLowerCase()
    .slice(0, 254);

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new AppHttpError(400, 'Masukkan alamat email yang valid.');
  }

  const requestIp = (input.requestIp || '').trim().slice(0, 80);
  checkSlidingCounter(
    ipRequestTracker,
    `acct-req:${requestIp}`,
    IP_REQUEST_WINDOW_MS,
    IP_REQUEST_MAX,
    'Terlalu banyak permintaan kode OTP.',
  );
  checkAccountEmailCooldown(cleanEmail);

  try {
    const matchedUsers = await db
      .select({
        uid: users.uid,
        name: users.name,
        email: users.email,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail}`)
      .limit(1);

    const user = matchedUsers[0];
    if (!user) {
      return {
        ok: true,
        maskedEmail: maskEmailAddress(cleanEmail),
        cooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      };
    }

    const otpCode = generateSixDigitOtp();
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashOtpCode(otpCode, otpSalt, 'account_reset', user.uid, '');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    const otpId = generateId();

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(passwordResetOtps.purpose, 'account_reset'),
            eq(passwordResetOtps.uid, user.uid),
            isNull(passwordResetOtps.consumedAt),
          ),
        );

      await tx.insert(passwordResetOtps).values({
        id: otpId,
        purpose: 'account_reset',
        uid: user.uid,
        scopeId: '',
        targetEmail: cleanEmail,
        otpSalt,
        otpHash,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt,
        consumedAt: null,
        requestIp,
        createdAt: now,
      });
    });

    try {
      await sendAccountPasswordResetOtpEmail({
        to: cleanEmail,
        recipientName: user.name,
        otpCode,
        expiresMinutes: Math.floor(OTP_TTL_MS / 60_000),
      });
    } catch (sendErr) {
      accountEmailCooldownTracker.delete(cleanEmail);
      await db
        .update(passwordResetOtps)
        .set({ consumedAt: new Date() })
        .where(eq(passwordResetOtps.id, otpId))
        .catch(() => {});
      throw sendErr;
    }

    void pruneOldOtpsBestEffort();

    return {
      ok: true,
      maskedEmail: maskEmailAddress(cleanEmail),
      cooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    accountEmailCooldownTracker.delete(cleanEmail);
    logDbError('requestAccountPasswordResetOtpDb', error);
    throw new Error('Gagal memproses permintaan kode OTP reset password.', {
      cause: error,
    });
  }
}

export async function confirmAccountPasswordResetOtpDb(input: {
  email: string;
  otp: string;
  newPassword: string;
  requestIp?: string;
}) {
  await ensurePasswordResetSchemaDb();

  const cleanEmail = (typeof input.email === 'string' ? input.email : '')
    .trim()
    .toLowerCase()
    .slice(0, 254);
  const cleanOtp = (typeof input.otp === 'string' ? input.otp : '').trim();
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new AppHttpError(400, 'Masukkan alamat email yang valid.');
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new AppHttpError(400, 'Kode OTP harus terdiri dari 6 digit angka.');
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new AppHttpError(400, 'Password baru harus antara 8 hingga 128 karakter.');
  }

  const requestIp = (input.requestIp || '').trim().slice(0, 80);
  checkSlidingCounter(
    ipConfirmTracker,
    `acct-confirm:${requestIp}`,
    IP_CONFIRM_WINDOW_MS,
    IP_CONFIRM_MAX,
    'Terlalu banyak percobaan verifikasi OTP.',
  );

  try {
    const matchedUsers = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${cleanEmail}`)
      .limit(1);

    const user = matchedUsers[0];
    if (!user) {
      throw new AppHttpError(400, 'Kode OTP tidak valid atau sudah kedaluwarsa.');
    }

    const otpRows = await db
      .select()
      .from(passwordResetOtps)
      .where(
        and(
          eq(passwordResetOtps.purpose, 'account_reset'),
          eq(passwordResetOtps.uid, user.uid),
          isNull(passwordResetOtps.consumedAt),
        ),
      )
      .orderBy(desc(passwordResetOtps.createdAt))
      .limit(1);

    const otpRow = otpRows[0];
    const now = new Date();
    if (!otpRow || otpRow.expiresAt.getTime() <= now.getTime()) {
      throw new AppHttpError(400, 'Kode OTP tidak valid atau sudah kedaluwarsa.');
    }

    if (otpRow.attempts >= otpRow.maxAttempts) {
      await db
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(eq(passwordResetOtps.id, otpRow.id));
      throw new AppHttpError(
        429,
        'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
      );
    }

    const matched = verifyOtpCode(cleanOtp, otpRow);
    if (!matched) {
      const nextAttempts = otpRow.attempts + 1;
      const exhausted = nextAttempts >= otpRow.maxAttempts;
      await db
        .update(passwordResetOtps)
        .set({
          attempts: nextAttempts,
          ...(exhausted ? { consumedAt: now } : {}),
        })
        .where(eq(passwordResetOtps.id, otpRow.id));

      if (exhausted) {
        throw new AppHttpError(
          429,
          'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
        );
      }
      const remaining = Math.max(0, otpRow.maxAttempts - nextAttempts);
      throw new AppHttpError(
        400,
        `Kode OTP salah. Sisa percobaan: ${remaining}.`,
      );
    }

    const nextHash = hashAccountPassword(newPassword);
    const nextVersion = (user.tokenVersion ?? 1) + 1;

    const updatedUser = await db.transaction(async (tx) => {
      const consumed = await tx
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(passwordResetOtps.id, otpRow.id),
            isNull(passwordResetOtps.consumedAt),
          ),
        )
        .returning({ id: passwordResetOtps.id });

      if (!consumed[0]) {
        throw new AppHttpError(400, 'Kode OTP sudah digunakan atau kedaluwarsa.');
      }

      const updatedRows = await tx
        .update(users)
        .set({
          passwordHash: nextHash,
          tokenVersion: nextVersion,
          updatedAt: now,
        })
        .where(eq(users.uid, user.uid))
        .returning();

      return updatedRows[0];
    });

    if (!updatedUser) {
      throw new AppHttpError(404, 'Profil pengguna tidak ditemukan.');
    }

    accountEmailCooldownTracker.delete(cleanEmail);

    return {
      profile: serializeUser(updatedUser),
      tokenVersion: updatedUser.tokenVersion,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('confirmAccountPasswordResetOtpDb', error);
    throw new Error('Gagal mereset password akun.', { cause: error });
  }
}

export async function requestVaultPasswordResetOtpDb(input: {
  formId: string;
  ownerId: string;
  callerEmail?: string;
  requestIp?: string;
}): Promise<{
  ok: true;
  maskedEmail: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
}> {
  assertResendConfigured();
  await ensurePasswordResetSchemaDb();

  const ownedForm = await assertFormOwner(input.formId, input.ownerId);
  const requestIp = (input.requestIp || '').trim().slice(0, 80);

  checkSlidingCounter(
    ipRequestTracker,
    `vault-req:${input.ownerId}:${requestIp}`,
    IP_REQUEST_WINDOW_MS,
    IP_REQUEST_MAX,
    'Terlalu banyak permintaan kode OTP brankas.',
  );

  try {
    const userRows = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.uid, input.ownerId))
      .limit(1);

    const ownerEmail = (userRows[0]?.email || input.callerEmail || '')
      .trim()
      .toLowerCase();

    if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      throw new AppHttpError(
        400,
        'Akun Anda belum memiliki email. Tambahkan email atau kaitkan akun Google di menu Akun terlebih dahulu untuk mereset password brankas.',
      );
    }

    const latestRows = await db
      .select({ createdAt: passwordResetOtps.createdAt })
      .from(passwordResetOtps)
      .where(
        and(
          eq(passwordResetOtps.purpose, 'vault_reset'),
          eq(passwordResetOtps.uid, input.ownerId),
          eq(passwordResetOtps.scopeId, input.formId),
          isNull(passwordResetOtps.consumedAt),
        ),
      )
      .orderBy(desc(passwordResetOtps.createdAt))
      .limit(1);

    const latest = latestRows[0];
    const now = new Date();
    if (latest) {
      const elapsedMs = now.getTime() - latest.createdAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const remainingSec = Math.max(
          1,
          Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000),
        );
        throw new AppHttpError(
          429,
          `Tunggu ${remainingSec} detik sebelum mengirim ulang kode OTP.`,
        );
      }
    }

    const otpCode = generateSixDigitOtp();
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashOtpCode(
      otpCode,
      otpSalt,
      'vault_reset',
      input.ownerId,
      input.formId,
    );
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    const otpId = generateId();

    await db.transaction(async (tx) => {
      await tx
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(passwordResetOtps.purpose, 'vault_reset'),
            eq(passwordResetOtps.uid, input.ownerId),
            eq(passwordResetOtps.scopeId, input.formId),
            isNull(passwordResetOtps.consumedAt),
          ),
        );

      await tx.insert(passwordResetOtps).values({
        id: otpId,
        purpose: 'vault_reset',
        uid: input.ownerId,
        scopeId: input.formId,
        targetEmail: ownerEmail,
        otpSalt,
        otpHash,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt,
        consumedAt: null,
        requestIp,
        createdAt: now,
      });
    });

    try {
      await sendVaultPasswordResetOtpEmail({
        to: ownerEmail,
        recipientName: userRows[0]?.name || ownedForm.ownerName,
        formTitle: ownedForm.title,
        otpCode,
        expiresMinutes: Math.floor(OTP_TTL_MS / 60_000),
      });
    } catch (sendErr) {
      await db
        .update(passwordResetOtps)
        .set({ consumedAt: new Date() })
        .where(eq(passwordResetOtps.id, otpId))
        .catch(() => {});
      throw sendErr;
    }

    void pruneOldOtpsBestEffort();

    return {
      ok: true,
      maskedEmail: maskEmailAddress(ownerEmail),
      cooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('requestVaultPasswordResetOtpDb', error);
    throw new Error('Gagal mengirim kode OTP reset password brankas.', {
      cause: error,
    });
  }
}

export async function confirmVaultPasswordResetOtpDb(input: {
  formId: string;
  ownerId: string;
  otp: string;
  newPassword: string;
  callerEmail?: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  await ensurePasswordResetSchemaDb();

  const cleanOtp = (typeof input.otp === 'string' ? input.otp : '').trim();
  const cleanNew = typeof input.newPassword === 'string' ? input.newPassword : '';

  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new AppHttpError(400, 'Kode OTP harus terdiri dari 6 digit angka.');
  }
  if (cleanNew.length < 8 || cleanNew.length > 128) {
    throw new AppHttpError(400, 'Password baru brankas harus antara 8 hingga 128 karakter.');
  }

  const ownedForm = await assertFormOwner(input.formId, input.ownerId);

  checkSlidingCounter(
    ipConfirmTracker,
    `vault-confirm:${input.ownerId}:${input.formId}`,
    IP_CONFIRM_WINDOW_MS,
    IP_CONFIRM_MAX,
    'Terlalu banyak percobaan reset password brankas.',
  );

  try {
    const otpRows = await db
      .select()
      .from(passwordResetOtps)
      .where(
        and(
          eq(passwordResetOtps.purpose, 'vault_reset'),
          eq(passwordResetOtps.uid, input.ownerId),
          eq(passwordResetOtps.scopeId, input.formId),
          isNull(passwordResetOtps.consumedAt),
        ),
      )
      .orderBy(desc(passwordResetOtps.createdAt))
      .limit(1);

    const otpRow = otpRows[0];
    const now = new Date();
    if (!otpRow || otpRow.expiresAt.getTime() <= now.getTime()) {
      throw new AppHttpError(400, 'Kode OTP tidak valid atau sudah kedaluwarsa.');
    }

    if (otpRow.attempts >= otpRow.maxAttempts) {
      await db
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(eq(passwordResetOtps.id, otpRow.id));
      throw new AppHttpError(
        429,
        'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
      );
    }

    const matched = verifyOtpCode(cleanOtp, otpRow);
    if (!matched) {
      const nextAttempts = otpRow.attempts + 1;
      const exhausted = nextAttempts >= otpRow.maxAttempts;
      await db
        .update(passwordResetOtps)
        .set({
          attempts: nextAttempts,
          ...(exhausted ? { consumedAt: now } : {}),
        })
        .where(eq(passwordResetOtps.id, otpRow.id));

      if (exhausted) {
        throw new AppHttpError(
          429,
          'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.',
        );
      }
      const remaining = Math.max(0, otpRow.maxAttempts - nextAttempts);
      throw new AppHttpError(
        400,
        `Kode OTP salah. Sisa percobaan: ${remaining}.`,
      );
    }

    const nextHash = hashVaultPassword(cleanNew);
    const nextVersion = (ownedForm.sensitiveVaultVersion ?? 1) + 1;

    await db.transaction(async (tx) => {
      const consumed = await tx
        .update(passwordResetOtps)
        .set({ consumedAt: now })
        .where(
          and(
            eq(passwordResetOtps.id, otpRow.id),
            isNull(passwordResetOtps.consumedAt),
          ),
        )
        .returning({ id: passwordResetOtps.id });

      if (!consumed[0]) {
        throw new AppHttpError(400, 'Kode OTP sudah digunakan atau kedaluwarsa.');
      }

      await tx
        .update(forms)
        .set({
          sensitiveVaultPasswordHash: nextHash,
          sensitiveVaultVersion: nextVersion,
          sensitiveVaultUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(forms.id, input.formId));
    });

    void recordSensitiveFileAccessLogDb({
      formId: input.formId,
      actorUid: input.ownerId,
      actorEmail: otpRow.targetEmail || input.callerEmail || '',
      action: 'password_reset',
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    return {
      hasSensitiveVaultPassword: true,
      sensitiveVaultUpdatedAt: now.toISOString(),
      batchGroupId: ownedForm.batchGroupId ?? null,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('confirmVaultPasswordResetOtpDb', error);
    throw new Error('Gagal mereset password brankas.', { cause: error });
  }
}
