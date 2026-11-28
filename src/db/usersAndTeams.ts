import crypto from 'node:crypto';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeId,
  isSafeToken,
  sanitizeExternalUrl,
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
import { isPermanentAgencyEmail } from './billing.ts';
import { resolveEffectiveTier, PLAN_DEFINITIONS, type PlanTier } from '../config/plans.ts';
import {
  maskAccountHolder,
  type AccountType,
  type TeamInviteMode,
  type TeamRelationType,
} from '../types/user.ts';
import {
  buildSocialAccountUrl,
  normalizeSocialUsername,
  SOCIAL_PLATFORMS,
  type SocialPlatform,
} from '../types/socialMedia.ts';

const VALID_ACCOUNT_TYPES = new Set<AccountType>(['standard', 'pic', 'creator', 'team']);
const VALID_PLATFORMS = new Set<SocialPlatform>(SOCIAL_PLATFORMS);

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

export function serializeUser(row: typeof users.$inferSelect) {
  return {
    uid: row.uid,
    name: row.name,
    email: row.email,
    photoURL: row.photoUrl ?? '',
    accountType: (VALID_ACCOUNT_TYPES.has(row.accountType as AccountType)
      ? row.accountType
      : 'standard') as AccountType,
    upgradedAt: row.upgradedAt ? row.upgradedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ? serializeUser(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Gagal memuat profil pengguna.', { cause: error });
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
  if (cleanEmail.length < 3) {
    throw new AppHttpError(400, 'Alamat email tidak valid.');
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
  const isPermAgency = isPermanentAgencyEmail(cleanEmail);

  try {
    await db
      .insert(users)
      .values({
        uid: input.uid,
        name: cleanName,
        email: cleanEmail,
        photoUrl: cleanPhoto,
        accountType: isPermAgency ? 'creator' : 'standard',
        upgradedAt: isPermAgency ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: users.uid });

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.uid, input.uid))
      .limit(1);

    return rows[0] ? serializeUser(rows[0]) : null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in createUserProfileDb:', error);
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
    console.error('Database query failed in updateUserProfileNameDb:', error);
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
    console.error('Database query failed in updateUserAccountTypeDb:', error);
    throw new Error('Gagal memperbarui tipe akun.', { cause: error });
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

export async function getPaymentInfoForViewerDb(viewerUid: string, targetUid: string) {
  if (!isSafeId(targetUid)) {
    throw new AppHttpError(400, 'ID pengguna tidak valid.');
  }

  try {
    if (viewerUid !== targetUid) {
      const connId = `${viewerUid}_${targetUid}`;
      const connRows = await db
        .select()
        .from(teamConnections)
        .where(
          and(
            eq(teamConnections.connectionId, connId),
            eq(teamConnections.status, 'active'),
          ),
        )
        .limit(1);

      if (!connRows[0]) {
        throw new AppHttpError(
          403,
          'Anda tidak memiliki izin melihat informasi pembayaran pengguna ini.',
          'PERMISSION_DENIED',
        );
      }
    }

    const rows = await db
      .select()
      .from(paymentInfos)
      .where(eq(paymentInfos.uid, targetUid))
      .limit(1);

    if (!rows[0]) return null;
    const serialized = serializePaymentInfo(rows[0]);
    if (viewerUid !== targetUid) {
      return {
        ...serialized,
        accountHolder: maskAccountHolder(serialized.accountHolder),
      };
    }
    return serialized;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in getPaymentInfoForViewerDb:', error);
    throw new Error('Gagal memuat informasi pembayaran.', { cause: error });
  }
}

export async function saveMyPaymentInfoDb(
  uid: string,
  input: { providerName?: unknown; accountNumber?: unknown; accountHolder?: unknown },
) {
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
    console.error('Database query failed in saveMyPaymentInfoDb:', error);
    throw new Error('Gagal menyimpan informasi pembayaran.', { cause: error });
  }
}

export async function deleteMyPaymentInfoDb(uid: string) {
  try {
    await db.delete(paymentInfos).where(eq(paymentInfos.uid, uid));
  } catch (error) {
    console.error('Database query failed in deleteMyPaymentInfoDb:', error);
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
    console.error('Database query failed in listMyPaymentMethodsDb:', error);
    throw new Error('Gagal memuat daftar metode pembayaran.', { cause: error });
  }
}

export async function addMyPaymentMethodDb(
  uid: string,
  input: { providerName?: unknown; accountNumber?: unknown; accountHolder?: unknown },
  setAsDisplayed: boolean,
) {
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
    console.error('Database query failed in addMyPaymentMethodDb:', error);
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
    console.error('Database query failed in updateMyPaymentMethodDb:', error);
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
    console.error('Database query failed in selectDisplayedPaymentMethodDb:', error);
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
    console.error('Database query failed in deleteMyPaymentMethodDb:', error);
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
    console.error('Database query failed in listSocialAccountsDb:', error);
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
    console.error('Database query failed in addSocialAccountDb:', error);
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
    console.error('Database query failed in updateSocialAccountDb:', error);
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
    console.error('Database query failed in deleteSocialAccountDb:', error);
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
    targetEmail: row.targetEmail,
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
    memberEmail: row.memberEmail,
    memberAccountType: row.memberAccountType as AccountType,
    relationType: row.relationType as TeamRelationType,
    teamName: row.teamName,
    inviteId: row.inviteId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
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
}) {
  if (input.relationType !== 'member' && input.relationType !== 'partner') {
    throw new AppHttpError(400, 'Jenis relasi tim tidak valid.');
  }
  if (input.inviteMode !== 'email' && input.inviteMode !== 'link') {
    throw new AppHttpError(400, 'Mode undangan tidak valid.');
  }

  const normalizedEmail =
    input.inviteMode === 'email' && typeof input.targetEmail === 'string'
      ? input.targetEmail.trim().toLowerCase().slice(0, 254)
      : '';

  if (input.inviteMode === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new AppHttpError(400, 'Masukkan alamat email Google yang valid.');
    }
    if (normalizedEmail === input.inviterEmail.trim().toLowerCase()) {
      throw new AppHttpError(400, 'Anda tidak dapat mengundang email Anda sendiri.');
    }
  }

  try {
    const [userRow, subRow] = await Promise.all([
      db.select().from(users).where(eq(users.uid, input.inviterId)).limit(1),
      db
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.uid, input.inviterId))
        .limit(1),
    ]);

    const subTier: PlanTier =
      subRow[0]?.planTier === 'pic' ||
      subRow[0]?.planTier === 'creator' ||
      subRow[0]?.planTier === 'agency'
        ? subRow[0].planTier
        : 'starter';

    const isPermAgency =
      Boolean(subRow[0]?.isPermanentAgency) ||
      isPermanentAgencyEmail(input.inviterEmail);

    const effectiveTier = isPermAgency
      ? 'agency'
      : resolveEffectiveTier(
          subTier,
          subRow[0]?.planExpiresAt ? subRow[0].planExpiresAt.getTime() : null,
          Date.now(),
          Boolean(subRow[0]?.isPermanentAgency),
        ).effectiveTier;

    const limits = PLAN_DEFINITIONS[effectiveTier].limits;

    if (input.relationType === 'partner' && limits.maxPartners === 0) {
      throw new AppHttpError(
        403,
        'Paket Starter tidak dapat mengundang partner. Aktifkan PIC Pass untuk mengundang partner.',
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

    const inviteToken = generateInviteToken(28);
    const cleanLabel =
      typeof input.teamLabel === 'string' ? input.teamLabel.trim().slice(0, 100) : '';
    const cleanInviterName = (
      (typeof input.inviterName === 'string' ? input.inviterName.trim() : '') ||
      userRow[0]?.name ||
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
        inviteMode: input.inviteMode,
        targetEmail: normalizedEmail,
        status: 'pending',
        acceptedByUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (input.inviteMode === 'email' && normalizedEmail) {
      const targetUsers = await db
        .select({ uid: users.uid })
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);

      const targetUser = targetUsers[0];
      if (targetUser && targetUser.uid !== input.inviterId) {
        const roleLabel =
          input.relationType === 'partner' ? 'Partner/Tim' : 'Anggota';
        await createNotificationDb({
          userId: targetUser.uid,
          category: 'team',
          title: 'Undangan tim baru',
          message: `${cleanInviterName} mengundang Anda sebagai ${roleLabel}.`,
          link: '/account',
        });
      }
    }

    return serializeTeamInvite(rows[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in createTeamInviteDb:', error);
    throw new Error('Gagal membuat undangan tim.', { cause: error });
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

    const normalizedViewerEmail = (viewerEmail ?? '').trim().toLowerCase();
    const canView =
      invite.inviterId === viewerUid ||
      invite.acceptedByUid === viewerUid ||
      (invite.inviteMode === 'email' && invite.targetEmail === normalizedViewerEmail) ||
      (invite.inviteMode === 'link' && invite.status === 'pending');

    if (!canView) {
      return null;
    }

    return serializeTeamInvite(invite);
  } catch (error) {
    console.error('Database query failed in getTeamInviteByTokenDb:', error);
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
    console.error('Database query failed in revokeTeamInviteDb:', error);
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
    console.error('Database query failed in deleteTeamInviteDb:', error);
    throw new Error('Gagal menghapus undangan tim.', { cause: error });
  }
}

export async function declineTeamInviteDb(inviteId: string, viewerEmail: string) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }
  const normalized = viewerEmail.trim().toLowerCase();
  try {
    const updated = await db
      .update(teamInvites)
      .set({ status: 'declined', updatedAt: new Date() })
      .where(
        and(
          eq(teamInvites.id, inviteId),
          eq(teamInvites.inviteMode, 'email'),
          eq(teamInvites.targetEmail, normalized),
          eq(teamInvites.status, 'pending'),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Undangan tidak ditemukan atau sudah diproses.');
    }

    await createNotificationDb({
      userId: updated[0].inviterId,
      category: 'team',
      title: 'Undangan tim ditolak',
      message: `${updated[0].targetEmail || 'Pengguna'} menolak undangan tim Anda.`,
      link: '/account',
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in declineTeamInviteDb:', error);
    throw new Error('Gagal menolak undangan tim.', { cause: error });
  }
}

export async function acceptTeamInviteDb(
  inviteId: string,
  viewerUid: string,
  viewerEmail: string,
) {
  if (!isSafeToken(inviteId)) {
    throw new AppHttpError(400, 'ID undangan tidak valid.');
  }
  const normalizedViewerEmail = viewerEmail.trim().toLowerCase();

  try {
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
      if (
        invite.inviteMode === 'email' &&
        invite.targetEmail.toLowerCase() !== normalizedViewerEmail
      ) {
        throw new AppHttpError(403, 'Undangan ini ditujukan untuk email yang berbeda.');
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
          'Undangan Anggota hanya ditujukan untuk pengguna non-Kreator.',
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
          'Akun Anda sudah terhubung sebagai Partner/Tim dengan Kreator ini.',
        );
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
    console.error('Database query failed in acceptTeamInviteDb:', error);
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
    console.error('Database query failed in listSentTeamInvitesDb:', error);
    throw new Error('Gagal memuat daftar undangan terkirim.', { cause: error });
  }
}

export async function listIncomingTeamInvitesDb(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];
  try {
    const rows = await db
      .select()
      .from(teamInvites)
      .where(
        and(
          eq(teamInvites.inviteMode, 'email'),
          eq(teamInvites.targetEmail, normalized),
          eq(teamInvites.status, 'pending'),
        ),
      )
      .orderBy(desc(teamInvites.createdAt));
    return rows.map(serializeTeamInvite);
  } catch (error) {
    console.error('Database query failed in listIncomingTeamInvitesDb:', error);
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
    console.error('Database query failed in listMyTeamConnectionsDb:', error);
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
    console.error('Database query failed in listJoinedTeamConnectionsDb:', error);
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
    console.error('Database query failed in syncJoinedTeamConnectionsNameDb:', error);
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
    console.error('Database query failed in downgradePartnerToMemberDb:', error);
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
    console.error('Database query failed in removeTeamConnectionDb:', error);
    throw new Error('Gagal menghapus koneksi tim.', { cause: error });
  }
}
