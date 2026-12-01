import { desc, eq } from 'drizzle-orm';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  PLAN_TIER_RANK,
  resolveEffectiveTier,
  type PaidPlanTier,
  type PlanTier,
} from '../config/plans.ts';
import { isTransientDbError, logDbError, withDbRetry } from './errors.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import { billingTransactions, userSubscriptions } from './schema.ts';

export interface SubscriptionRecord {
  uid: string;
  email: string;
  planTier: PlanTier;
  isPermanentAgency: boolean;
  planExpiresAt: Date | null;
  formsCreatedTotal: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface BillingTransactionRecord {
  id: number;
  referenceId: string;
  uid: string;
  planTier: string;
  durationDays: number;
  amount: number;
  channelCode: string;
  trxId: string | null;
  status: string;
  qrString: string | null;
  payUrl: string | null;
  expiresAt: Date | null;
  paidAt: Date | null;
  appliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function normalizePlanTier(raw: string | null | undefined): PlanTier {
  if (raw === 'pic' || raw === 'creator' || raw === 'agency') return raw;
  return 'starter';
}

function toSubscriptionRecord(
  row: typeof userSubscriptions.$inferSelect,
): SubscriptionRecord {
  return {
    uid: row.uid,
    email: row.email,
    planTier: normalizePlanTier(row.planTier),
    isPermanentAgency: Boolean(row.isPermanentAgency),
    planExpiresAt: row.planExpiresAt ?? null,
    formsCreatedTotal: row.formsCreatedTotal,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const BUILTIN_PERMANENT_AGENCY_EMAILS = new Set(['forbuzzers@gmail.com']);

export function isPermanentAgencyEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (BUILTIN_PERMANENT_AGENCY_EMAILS.has(normalized)) {
    return true;
  }
  const raw = (process.env.PERMANENT_AGENCY_EMAILS || '').trim();
  if (!raw) return false;
  return raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

export async function getOrCreateSubscription(
  uid: string,
  email: string,
): Promise<SubscriptionRecord> {
  try {
    const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
    const isPerm = isPermanentAgencyEmail(cleanEmail);
    const rows = await withDbRetry(() =>
      db
        .insert(userSubscriptions)
        .values({
          uid,
          email: cleanEmail,
          planTier: isPerm ? 'agency' : 'starter',
          isPermanentAgency: isPerm,
          planExpiresAt: null,
          formsCreatedTotal: 0,
        })
        .onConflictDoUpdate({
          target: userSubscriptions.uid,
          set: isPerm
            ? {
                email: cleanEmail,
                planTier: 'agency',
                isPermanentAgency: true,
                planExpiresAt: null,
                updatedAt: new Date(),
              }
            : {
                email: cleanEmail,
                updatedAt: new Date(),
              },
        })
        .returning(),
    );

    return toSubscriptionRecord(rows[0]);
  } catch (error) {
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
      const isPerm = isPermanentAgencyEmail(cleanEmail);
      return {
        uid,
        email: cleanEmail,
        planTier: isPerm ? 'agency' : 'starter',
        isPermanentAgency: isPerm,
        planExpiresAt: null,
        formsCreatedTotal: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }
    logDbError('getOrCreateSubscription', error);
    throw new Error('Gagal memuat data langganan pengguna.', { cause: error });
  }
}

export async function syncFormsFloorAndGetSubscription(
  uid: string,
  email: string,
  existingFormsFloor?: number,
): Promise<SubscriptionRecord> {
  try {
    const sub = await getOrCreateSubscription(uid, email);
    const floor =
      typeof existingFormsFloor === 'number' && Number.isFinite(existingFormsFloor)
        ? Math.max(0, Math.floor(existingFormsFloor))
        : 0;

    if (floor > sub.formsCreatedTotal) {
      const updated = await db
        .update(userSubscriptions)
        .set({
          formsCreatedTotal: floor,
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.uid, uid))
        .returning();

      if (updated[0]) {
        return toSubscriptionRecord(updated[0]);
      }
    }

    return sub;
  } catch (error) {
    logDbError('syncFormsFloorAndGetSubscription', error);
    throw new Error('Gagal menyinkronkan kuota formulir pengguna.', {
      cause: error,
    });
  }
}

export async function checkAndIncrementFormQuota(
  uid: string,
  email: string,
  existingFormsFloor?: number,
): Promise<{
  allowed: boolean;
  effectiveTier: PlanTier;
  formsCreatedTotal: number;
  maxFormsTotal: number | null;
  message?: string;
}> {
  try {
    const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
    const floor =
      typeof existingFormsFloor === 'number' && Number.isFinite(existingFormsFloor)
        ? Math.max(0, Math.floor(existingFormsFloor))
        : 0;

    const isPerm = isPermanentAgencyEmail(cleanEmail);

    return await db.transaction(async (tx) => {
      await tx
        .insert(userSubscriptions)
        .values({
          uid,
          email: cleanEmail,
          planTier: isPerm ? 'agency' : 'starter',
          isPermanentAgency: isPerm,
          planExpiresAt: null,
          formsCreatedTotal: floor,
        })
        .onConflictDoNothing({ target: userSubscriptions.uid });

      const lockedRows = await tx
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.uid, uid))
        .for('update');

      const row = lockedRows[0];
      if (!row) {
        throw new Error('Data langganan tidak ditemukan.');
      }

      const permanentAgency = Boolean(row.isPermanentAgency) || isPerm;
      const currentCount = Math.max(row.formsCreatedTotal, floor);
      const { effectiveTier } = resolveEffectiveTier(
        normalizePlanTier(row.planTier),
        row.planExpiresAt ? row.planExpiresAt.getTime() : null,
        Date.now(),
        permanentAgency,
      );
      const maxFormsTotal = PLAN_DEFINITIONS[effectiveTier].limits.maxFormsTotal;

      if (maxFormsTotal !== null && currentCount >= maxFormsTotal) {
        if (currentCount > row.formsCreatedTotal) {
          await tx
            .update(userSubscriptions)
            .set({ formsCreatedTotal: currentCount, updatedAt: new Date() })
            .where(eq(userSubscriptions.uid, uid));
        }

        const nextTier = getNextUpgradeTier(effectiveTier);
        const nextPlan = PLAN_DEFINITIONS[nextTier];
        const currentPlan = PLAN_DEFINITIONS[effectiveTier];
        const nextLimitLabel =
          nextPlan.limits.maxFormsTotal === null
            ? 'formulir unlimited'
            : `membuat hingga ${nextPlan.limits.maxFormsTotal} formulir`;

        return {
          allowed: false,
          effectiveTier,
          formsCreatedTotal: currentCount,
          maxFormsTotal,
          message:
            effectiveTier === 'starter'
              ? `Batas ${maxFormsTotal} formulir percobaan paket Starter telah tercapai. Aktifkan ${nextPlan.name} untuk ${nextLimitLabel}.`
              : `Batas ${maxFormsTotal} formulir pada ${currentPlan.name} telah tercapai. Aktifkan ${nextPlan.name} untuk ${nextLimitLabel}.`,
        };
      }

      const nextCount = currentCount + 1;
      await tx
        .update(userSubscriptions)
        .set({
          email: cleanEmail,
          ...(isPerm
            ? {
                planTier: 'agency',
                isPermanentAgency: true,
                planExpiresAt: null,
              }
            : {}),
          formsCreatedTotal: nextCount,
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.uid, uid));

      return {
        allowed: true,
        effectiveTier,
        formsCreatedTotal: nextCount,
        maxFormsTotal,
      };
    });
  } catch (error) {
    logDbError('checkAndIncrementFormQuota', error);
    throw new Error('Gagal memeriksa kuota pembuatan formulir.', { cause: error });
  }
}

export async function createPendingTransaction(input: {
  referenceId: string;
  uid: string;
  planTier: PaidPlanTier;
  durationDays: number;
  amount: number;
  channelCode: string;
}): Promise<BillingTransactionRecord> {
  try {
    const rows = await db
      .insert(billingTransactions)
      .values({
        referenceId: input.referenceId,
        uid: input.uid,
        planTier: input.planTier,
        durationDays: input.durationDays,
        amount: input.amount,
        channelCode: input.channelCode,
        status: 'pending',
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error('Database query failed in createPendingTransaction:', error);
    throw new Error('Gagal membuat catatan transaksi pembayaran.', {
      cause: error,
    });
  }
}

export async function updateTransactionGatewayData(
  referenceId: string,
  data: {
    trxId: string;
    qrString: string | null;
    payUrl: string | null;
    expiresAt: Date | null;
  },
): Promise<BillingTransactionRecord | null> {
  try {
    const rows = await db
      .update(billingTransactions)
      .set({
        trxId: data.trxId,
        qrString: data.qrString,
        payUrl: data.payUrl,
        expiresAt: data.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(billingTransactions.referenceId, referenceId))
      .returning();

    return rows[0] ?? null;
  } catch (error) {
    console.error(
      'Database query failed in updateTransactionGatewayData:',
      error,
    );
    throw new Error('Gagal memperbarui data QRIS transaksi.', { cause: error });
  }
}

export async function updateTransactionStatus(
  referenceId: string,
  status: 'failed' | 'expired',
): Promise<void> {
  try {
    await db
      .update(billingTransactions)
      .set({
        status,
        updatedAt: new Date(),
      })
      .where(eq(billingTransactions.referenceId, referenceId));
  } catch (error) {
    console.error('Database query failed in updateTransactionStatus:', error);
    throw new Error('Gagal memperbarui status transaksi.', { cause: error });
  }
}

export async function getTransactionByReferenceId(
  referenceId: string,
): Promise<BillingTransactionRecord | null> {
  try {
    const rows = await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.referenceId, referenceId))
      .limit(1);

    return rows[0] ?? null;
  } catch (error) {
    console.error(
      'Database query failed in getTransactionByReferenceId:',
      error,
    );
    throw new Error('Gagal mengambil detail transaksi.', { cause: error });
  }
}

export async function getTransactionByTrxId(
  trxId: string,
): Promise<BillingTransactionRecord | null> {
  try {
    const rows = await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.trxId, trxId))
      .limit(1);

    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getTransactionByTrxId:', error);
    throw new Error('Gagal mengambil detail transaksi gateway.', {
      cause: error,
    });
  }
}

export async function listUserTransactions(
  uid: string,
  limit = 10,
): Promise<BillingTransactionRecord[]> {
  try {
    return await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.uid, uid))
      .orderBy(desc(billingTransactions.createdAt))
      .limit(limit);
  } catch (error) {
    logDbError('listUserTransactions', error);
    throw new Error('Gagal memuat riwayat transaksi.', { cause: error });
  }
}

export async function applyPaidTransactionIdempotent(
  referenceId: string,
  paidAt: Date = new Date(),
): Promise<{
  alreadyApplied: boolean;
  uid: string;
  planTier: PlanTier;
  planExpiresAt: Date | null;
} | null> {
  try {
    const result = await db.transaction(async (tx) => {
      const txRows = await tx
        .select()
        .from(billingTransactions)
        .where(eq(billingTransactions.referenceId, referenceId))
        .for('update');

      const txRow = txRows[0];
      if (!txRow) {
        return null;
      }

      const subRows = await tx
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.uid, txRow.uid))
        .for('update');

      const subRow = subRows[0];

      if (txRow.appliedAt !== null) {
        return {
          alreadyApplied: true,
          uid: txRow.uid,
          planTier: normalizePlanTier(subRow?.planTier ?? txRow.planTier),
          planExpiresAt: subRow?.planExpiresAt ?? null,
        };
      }

      const now = new Date();
      const currentExpiryMs = subRow?.planExpiresAt?.getTime() ?? 0;
      const baseMs = Math.max(now.getTime(), currentExpiryMs);
      const nextExpiresAt = subRow?.isPermanentAgency
        ? null
        : new Date(
            baseMs + Math.max(1, txRow.durationDays) * 24 * 60 * 60 * 1000,
          );
      const txTier: PaidPlanTier =
        txRow.planTier === 'agency'
          ? 'agency'
          : txRow.planTier === 'creator'
            ? 'creator'
            : 'pic';
      const currentTier = normalizePlanTier(subRow?.planTier);
      const hasUnexpiredPaidPass =
        currentTier !== 'starter' &&
        subRow?.planExpiresAt != null &&
        subRow.planExpiresAt.getTime() > now.getTime();
      const nextTier: PaidPlanTier = subRow?.isPermanentAgency
        ? 'agency'
        : hasUnexpiredPaidPass && PLAN_TIER_RANK[currentTier] > PLAN_TIER_RANK[txTier]
          ? (currentTier as PaidPlanTier)
          : txTier;

      await tx
        .update(billingTransactions)
        .set({
          status: 'paid',
          paidAt: txRow.paidAt ?? paidAt,
          appliedAt: now,
          updatedAt: now,
        })
        .where(eq(billingTransactions.id, txRow.id));

      await tx
        .update(userSubscriptions)
        .set({
          planTier: nextTier,
          planExpiresAt: nextExpiresAt,
          updatedAt: now,
        })
        .where(eq(userSubscriptions.uid, txRow.uid));

      return {
        alreadyApplied: false,
        uid: txRow.uid,
        planTier: nextTier,
        planExpiresAt: nextExpiresAt,
      };
    });

    if (result && !result.alreadyApplied) {
      const planName = PLAN_DEFINITIONS[result.planTier].name;
      await createNotificationDb({
        userId: result.uid,
        category: 'billing',
        eventKey: `billing_paid:${referenceId}`,
        title: 'Paket berhasil diaktifkan',
        message: `Pembayaran ${planName} telah dikonfirmasi. Paket Anda kini aktif.`,
        link: '/account',
      });
    }

    return result;
  } catch (error) {
    console.error(
      'Database query failed in applyPaidTransactionIdempotent:',
      error,
    );
    throw new Error('Gagal mengaktifkan Pass setelah pembayaran.', {
      cause: error,
    });
  }
}
