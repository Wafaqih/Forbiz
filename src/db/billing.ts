import crypto from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  computeReferralRewardIdr,
  CREDIT_VALIDITY_DAYS,
  getNextUpgradeTier,
  isValidPaygItemId,
  PASS_DURATION_PRICES_IDR,
  PAYG_ITEMS,
  PLAN_DEFINITIONS,
  PLAN_TIER_RANK,
  PREMIUM_COMPONENT_TYPES,
  resolveEffectiveTier,
  type PaidPlanTier,
  type PaygItemId,
  type PdfWatermarkConfig,
  type PlanLimits,
  type PlanTier,
  type PremiumComponentType,
} from '../config/plans.ts';
import { AppHttpError } from './errors.ts';
import { isTransientDbError, logDbError, withDbRetry } from './errors.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import {
  billingTransactions,
  creditLedger,
  userSubscriptions,
  users,
} from './schema.ts';

export interface SubscriptionRecord {
  uid: string;
  email: string;
  planTier: PlanTier;
  isPermanentAgency: boolean;
  planExpiresAt: Date | null;
  formsCreatedTotal: number;
  formsCreatedMonthly: number;
  formsQuotaMonthKey: string | null;
  referralCode: string | null;
  referredByUid: string | null;
  creditBalanceIdr: number;
  creditExpiresAt: Date | null;
  extraFormsQuota: number;
  extraRecapsQuota: number;
  extraTakeItemListsQuota: number;
  extraMembersQuota: number;
  extraPartnersQuota: number;
  vaultAddonExpiresAt: Date | null;
  multipageAddonExpiresAt: Date | null;
  cleanPdfAddonExpiresAt: Date | null;
  customPdfLogoAddonExpiresAt: Date | null;
  componentAddonsExpiresAt: Record<string, number>;
  pdfWatermarkConfig: PdfWatermarkConfig | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BillingTransactionRecord {
  id: number;
  referenceId: string;
  uid: string;
  itemKind: string;
  paygItemId: string | null;
  planTier: string;
  durationDays: number;
  baseAmount: number | null;
  amount: number;
  referralCodeUsed: string | null;
  referrerUid: string | null;
  referralDiscountIdr: number;
  creditUsedIdr: number;
  referralRewardCreditedAt: Date | null;
  creditDeductedAt: Date | null;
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

let ensureBillingSchemaPromise: Promise<void> | null = null;

function isSchemaPermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const obj = err as { code?: unknown; message?: unknown; cause?: unknown };
  const code = typeof obj.code === 'string' ? obj.code : '';
  const msg = typeof obj.message === 'string' ? obj.message.toLowerCase() : '';
  if (
    code === '42501' ||
    msg.includes('must be owner of table') ||
    msg.includes('permission denied')
  ) {
    return true;
  }
  if (obj.cause && obj.cause !== err) {
    return isSchemaPermissionError(obj.cause);
  }
  return false;
}

export async function ensureBillingSchemaColumnsDb(): Promise<void> {
  if (!ensureBillingSchemaPromise) {
    ensureBillingSchemaPromise = (async () => {
      try {
        const schemaCheck = await db.execute(sql`
          SELECT
            (SELECT count(*)::int FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'user_subscriptions'
               AND column_name IN ('referral_code', 'pdf_watermark_config', 'credit_balance_idr', 'custom_pdf_logo_addon_expires_at')) AS sub_cols,
            (SELECT count(*)::int FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'billing_transactions'
               AND column_name IN ('item_kind', 'credit_deducted_at')) AS tx_cols,
            (SELECT to_regclass('public.credit_ledger') IS NOT NULL) AS has_ledger,
            (SELECT count(*)::int FROM pg_indexes
             WHERE schemaname = 'public'
               AND tablename = 'user_subscriptions'
               AND indexname = 'user_subscriptions_referral_code_unique') AS has_ref_idx
        `);
        const row = (
          schemaCheck as {
            rows?: Array<{
              sub_cols?: number;
              tx_cols?: number;
              has_ledger?: boolean;
              has_ref_idx?: number;
            }>;
          }
        )?.rows?.[0];

        if (
          row &&
          Number(row.sub_cols) >= 4 &&
          Number(row.tx_cols) >= 2 &&
          Boolean(row.has_ledger) &&
          Number(row.has_ref_idx) >= 1
        ) {
          return;
        }

        await db.execute(sql`
          ALTER TABLE user_subscriptions
            ADD COLUMN IF NOT EXISTS forms_created_monthly integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS forms_quota_month_key text,
            ADD COLUMN IF NOT EXISTS referral_code text,
            ADD COLUMN IF NOT EXISTS referred_by_uid text,
            ADD COLUMN IF NOT EXISTS credit_balance_idr integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS credit_expires_at timestamptz,
            ADD COLUMN IF NOT EXISTS extra_forms_quota integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS extra_recaps_quota integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS extra_take_item_lists_quota integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS extra_members_quota integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS extra_partners_quota integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS vault_addon_expires_at timestamptz,
            ADD COLUMN IF NOT EXISTS multipage_addon_expires_at timestamptz,
            ADD COLUMN IF NOT EXISTS clean_pdf_addon_expires_at timestamptz,
            ADD COLUMN IF NOT EXISTS custom_pdf_logo_addon_expires_at timestamptz,
            ADD COLUMN IF NOT EXISTS component_addons_expires_at jsonb,
            ADD COLUMN IF NOT EXISTS pdf_watermark_config jsonb
        `);
        await db.execute(sql`
          CREATE UNIQUE INDEX IF NOT EXISTS user_subscriptions_referral_code_unique
          ON user_subscriptions (referral_code)
          WHERE referral_code IS NOT NULL
        `);
        await db.execute(sql`
          ALTER TABLE billing_transactions
            ADD COLUMN IF NOT EXISTS item_kind text NOT NULL DEFAULT 'pass',
            ADD COLUMN IF NOT EXISTS payg_item_id text,
            ADD COLUMN IF NOT EXISTS base_amount integer,
            ADD COLUMN IF NOT EXISTS referral_code_used text,
            ADD COLUMN IF NOT EXISTS referrer_uid text,
            ADD COLUMN IF NOT EXISTS referral_discount_idr integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS credit_used_idr integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS referral_reward_credited_at timestamptz,
            ADD COLUMN IF NOT EXISTS credit_deducted_at timestamptz
        `);
        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS credit_ledger (
            id text PRIMARY KEY,
            uid text NOT NULL REFERENCES user_subscriptions(uid) ON DELETE CASCADE,
            entry_type text NOT NULL,
            amount_idr integer NOT NULL,
            balance_after_idr integer NOT NULL,
            reference_id text,
            description text NOT NULL DEFAULT '',
            expires_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
          )
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS credit_ledger_uid_idx
          ON credit_ledger (uid, created_at)
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS credit_ledger_ref_idx
          ON credit_ledger (reference_id)
        `);
      } catch (err) {
        if (isTransientDbError(err)) {
          ensureBillingSchemaPromise = null;
          throw err;
        }
        if (isSchemaPermissionError(err)) {
          // Schema is managed externally via Drizzle migrations / admin user
          return;
        }
        ensureBillingSchemaPromise = null;
        throw err;
      }
    })();
  }
  return ensureBillingSchemaPromise;
}

function normalizePlanTier(raw: string | null | undefined): PlanTier {
  if (raw === 'pic' || raw === 'creator' || raw === 'agency') return raw;
  return 'starter';
}

export function getCurrentFormQuotaMonthKey(nowMs = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(nowMs));
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function resolveMonthlyFormsUsed(
  sub: {
    formsCreatedMonthly?: number | null;
    formsQuotaMonthKey?: string | null;
  },
  nowMs = Date.now(),
): number {
  const currentKey = getCurrentFormQuotaMonthKey(nowMs);
  if (sub.formsQuotaMonthKey !== currentKey) return 0;
  return Math.max(0, sub.formsCreatedMonthly ?? 0);
}

function normalizePdfWatermarkConfig(raw: unknown): PdfWatermarkConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const enabled = Boolean(obj.enabled);
  const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 80) : '';
  const logoUrl = typeof obj.logoUrl === 'string' ? obj.logoUrl.trim() : '';
  const style = obj.style === 'footer' ? 'footer' : 'diagonal';
  return {
    enabled,
    text,
    logoUrl,
    style,
  };
}

function normalizeComponentAddonsMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      (PREMIUM_COMPONENT_TYPES as readonly string[]).includes(key) &&
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
    ) {
      result[key] = value;
    }
  }
  return result;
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
    formsCreatedMonthly: Math.max(0, row.formsCreatedMonthly ?? 0),
    formsQuotaMonthKey: row.formsQuotaMonthKey ?? null,
    referralCode: row.referralCode ?? null,
    referredByUid: row.referredByUid ?? null,
    creditBalanceIdr: Math.max(0, row.creditBalanceIdr ?? 0),
    creditExpiresAt: row.creditExpiresAt ?? null,
    extraFormsQuota: Math.max(0, row.extraFormsQuota ?? 0),
    extraRecapsQuota: Math.max(0, row.extraRecapsQuota ?? 0),
    extraTakeItemListsQuota: Math.max(0, row.extraTakeItemListsQuota ?? 0),
    extraMembersQuota: Math.max(0, row.extraMembersQuota ?? 0),
    extraPartnersQuota: Math.max(0, row.extraPartnersQuota ?? 0),
    vaultAddonExpiresAt: row.vaultAddonExpiresAt ?? null,
    multipageAddonExpiresAt: row.multipageAddonExpiresAt ?? null,
    cleanPdfAddonExpiresAt: row.cleanPdfAddonExpiresAt ?? null,
    customPdfLogoAddonExpiresAt: row.customPdfLogoAddonExpiresAt ?? null,
    componentAddonsExpiresAt: normalizeComponentAddonsMap(row.componentAddonsExpiresAt),
    pdfWatermarkConfig: normalizePdfWatermarkConfig(row.pdfWatermarkConfig),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function resolveEffectiveLimits(
  effectiveTier: PlanTier,
  sub: {
    extraFormsQuota?: number | null;
    extraRecapsQuota?: number | null;
    extraTakeItemListsQuota?: number | null;
    extraMembersQuota?: number | null;
    extraPartnersQuota?: number | null;
    vaultAddonExpiresAt?: Date | null;
    multipageAddonExpiresAt?: Date | null;
    cleanPdfAddonExpiresAt?: Date | null;
    customPdfLogoAddonExpiresAt?: Date | null;
    componentAddonsExpiresAt?: Record<string, number> | null;
  },
  nowMs = Date.now(),
): PlanLimits {
  const baseLimits = PLAN_DEFINITIONS[effectiveTier].limits;
  const unlockedSet = new Set<PremiumComponentType>(
    baseLimits.unlockedPremiumComponents,
  );
  const base: PlanLimits = {
    ...baseLimits,
    unlockedPremiumComponents: [...baseLimits.unlockedPremiumComponents],
  };

  const extraForms = Math.max(0, sub.extraFormsQuota ?? 0);
  const extraRecaps = Math.max(0, sub.extraRecapsQuota ?? 0);
  const extraTakeItemLists = Math.max(0, sub.extraTakeItemListsQuota ?? 0);
  const extraMembers = Math.max(0, sub.extraMembersQuota ?? 0);
  const extraPartners = Math.max(0, sub.extraPartnersQuota ?? 0);

  if (base.maxFormsTotal !== null && extraForms > 0) {
    base.maxFormsTotal += extraForms;
  }

  if (base.maxRecaps !== null && extraRecaps > 0) {
    base.maxRecaps += extraRecaps;
    base.maxFormsPerRecap = Math.max(5, base.maxFormsPerRecap);
  }

  if (base.maxTakeItemLists !== null && extraTakeItemLists > 0) {
    base.maxTakeItemLists += extraTakeItemLists;
  }

  if (base.maxMembers !== null && extraMembers > 0) {
    base.maxMembers += extraMembers;
  }

  if (base.maxPartners !== null && extraPartners > 0) {
    base.maxPartners += extraPartners;
  }

  if (sub.vaultAddonExpiresAt && sub.vaultAddonExpiresAt.getTime() > nowMs) {
    base.allowSensitiveVault = true;
  }

  if (sub.multipageAddonExpiresAt && sub.multipageAddonExpiresAt.getTime() > nowMs) {
    if (base.maxPageBreaksPerForm !== null) {
      base.maxPageBreaksPerForm = Math.max(10, base.maxPageBreaksPerForm);
    }
    unlockedSet.add('page_break');
  }

  if (sub.cleanPdfAddonExpiresAt && sub.cleanPdfAddonExpiresAt.getTime() > nowMs) {
    base.pdfWatermark = false;
  }

  if (
    sub.customPdfLogoAddonExpiresAt &&
    sub.customPdfLogoAddonExpiresAt.getTime() > nowMs
  ) {
    base.pdfWatermark = false;
    base.allowCustomPdfWatermark = true;
  }

  if (sub.componentAddonsExpiresAt && typeof sub.componentAddonsExpiresAt === 'object') {
    for (const compType of PREMIUM_COMPONENT_TYPES) {
      const expMs = Number(sub.componentAddonsExpiresAt[compType] ?? 0);
      if (Number.isFinite(expMs) && expMs > nowMs) {
        unlockedSet.add(compType);
        if (compType === 'page_break' && base.maxPageBreaksPerForm !== null) {
          base.maxPageBreaksPerForm = Math.max(10, base.maxPageBreaksPerForm);
        }
      }
    }
  }

  base.unlockedPremiumComponents = Array.from(unlockedSet);
  return base;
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
    await ensureBillingSchemaColumnsDb();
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
    if (
      isTransientDbError(error) ||
      String(error).includes('Connection terminated') ||
      String(error).includes('ECONNREFUSED') ||
      String(error).includes('not running')
    ) {
      const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
      const isPerm = isPermanentAgencyEmail(cleanEmail);
      return {
        uid,
        email: cleanEmail,
        planTier: isPerm ? 'agency' : 'starter',
        isPermanentAgency: isPerm,
        planExpiresAt: null,
        formsCreatedTotal: 0,
        formsCreatedMonthly: 0,
        formsQuotaMonthKey: null,
        referralCode: null,
        referredByUid: null,
        creditBalanceIdr: 0,
        creditExpiresAt: null,
        extraFormsQuota: 0,
        extraRecapsQuota: 0,
        extraTakeItemListsQuota: 0,
        extraMembersQuota: 0,
        extraPartnersQuota: 0,
        vaultAddonExpiresAt: null,
        multipageAddonExpiresAt: null,
        cleanPdfAddonExpiresAt: null,
        customPdfLogoAddonExpiresAt: null,
        componentAddonsExpiresAt: {},
        pdfWatermarkConfig: null,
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

type BillingTxClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface EffectiveEntitlementSummary {
  effectiveTier: PlanTier;
  limits: PlanLimits;
  isActivePass: boolean;
  isExpired: boolean;
  isPermanent: boolean;
  planExpiresAt: Date | null;
}

export async function getEffectiveEntitlementForUserTx(
  tx: BillingTxClient,
  uid: string,
  email: string,
): Promise<EffectiveEntitlementSummary> {
  const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
  const isPerm = isPermanentAgencyEmail(cleanEmail);

  await tx
    .insert(userSubscriptions)
    .values({
      uid,
      email: cleanEmail,
      planTier: isPerm ? 'agency' : 'starter',
      isPermanentAgency: isPerm,
      planExpiresAt: null,
      formsCreatedTotal: 0,
    })
    .onConflictDoNothing({ target: userSubscriptions.uid });

  const rows = await tx
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.uid, uid))
    .limit(1);

  const row = rows[0];
  const permanentAgency = Boolean(row?.isPermanentAgency) || isPerm;
  const nowMs = Date.now();
  const resolved = resolveEffectiveTier(
    normalizePlanTier(row?.planTier),
    row?.planExpiresAt ? row.planExpiresAt.getTime() : null,
    nowMs,
    permanentAgency,
  );

  return {
    effectiveTier: resolved.effectiveTier,
    limits: resolveEffectiveLimits(resolved.effectiveTier, row ?? {}, nowMs),
    isActivePass: resolved.isActivePass,
    isExpired: resolved.isExpired,
    isPermanent: resolved.isPermanent,
    planExpiresAt: row?.planExpiresAt ?? null,
  };
}

export async function getEffectiveEntitlementForUser(
  uid: string,
  email: string,
): Promise<EffectiveEntitlementSummary> {
  const sub = await getOrCreateSubscription(uid, email);
  const nowMs = Date.now();
  const resolved = resolveEffectiveTier(
    sub.planTier,
    sub.planExpiresAt ? sub.planExpiresAt.getTime() : null,
    nowMs,
    sub.isPermanentAgency,
  );
  return {
    effectiveTier: resolved.effectiveTier,
    limits: resolveEffectiveLimits(resolved.effectiveTier, sub, nowMs),
    isActivePass: resolved.isActivePass,
    isExpired: resolved.isExpired,
    isPermanent: resolved.isPermanent,
    planExpiresAt: sub.planExpiresAt,
  };
}

export async function consumeFormQuotaTx(
  tx: BillingTxClient,
  uid: string,
  email: string,
  existingFormsFloor?: number,
): Promise<{
  allowed: boolean;
  effectiveTier: PlanTier;
  formsCreatedTotal: number;
  formsCreatedThisMonth: number;
  maxFormsTotal: number | null;
  message?: string;
}> {
  const cleanEmail = email.trim().toLowerCase() || `${uid}@forbuz.local`;
  const floor =
    typeof existingFormsFloor === 'number' && Number.isFinite(existingFormsFloor)
      ? Math.max(0, Math.floor(existingFormsFloor))
      : 0;

  const isPerm = isPermanentAgencyEmail(cleanEmail);
  const nowMs = Date.now();
  const currentMonthKey = getCurrentFormQuotaMonthKey(nowMs);

  await tx
    .insert(userSubscriptions)
    .values({
      uid,
      email: cleanEmail,
      planTier: isPerm ? 'agency' : 'starter',
      isPermanentAgency: isPerm,
      planExpiresAt: null,
      formsCreatedTotal: floor,
      formsCreatedMonthly: 0,
      formsQuotaMonthKey: currentMonthKey,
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
  const currentTotalCount = Math.max(row.formsCreatedTotal, floor);
  const currentMonthlyCount =
    row.formsQuotaMonthKey === currentMonthKey
      ? Math.max(0, row.formsCreatedMonthly ?? 0)
      : 0;
  const { effectiveTier } = resolveEffectiveTier(
    normalizePlanTier(row.planTier),
    row.planExpiresAt ? row.planExpiresAt.getTime() : null,
    nowMs,
    permanentAgency,
  );
  const limits = resolveEffectiveLimits(effectiveTier, row, nowMs);
  const maxFormsTotal = limits.maxFormsTotal;
  const isStarterMonthly = effectiveTier === 'starter';
  const currentUsageCount = isStarterMonthly ? currentMonthlyCount : currentTotalCount;

  if (maxFormsTotal !== null && currentUsageCount >= maxFormsTotal) {
    if (
      currentTotalCount > row.formsCreatedTotal ||
      row.formsQuotaMonthKey !== currentMonthKey
    ) {
      await tx
        .update(userSubscriptions)
        .set({
          formsCreatedTotal: currentTotalCount,
          formsCreatedMonthly: currentMonthlyCount,
          formsQuotaMonthKey: currentMonthKey,
          updatedAt: new Date(),
        })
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
      formsCreatedTotal: currentTotalCount,
      formsCreatedThisMonth: currentMonthlyCount,
      maxFormsTotal,
      message:
        effectiveTier === 'starter'
          ? `Batas ${maxFormsTotal} formulir gratis bulan ini pada paket Starter telah tercapai. Aktifkan ${nextPlan.name} untuk ${nextLimitLabel} atau tambah kuota lewat Ketengan.`
          : `Batas ${maxFormsTotal} formulir pada ${currentPlan.name} telah tercapai. Upgrade ke ${nextPlan.name} atau tambah +5 kuota lewat Ketengan.`,
    };
  }

  const nextTotalCount = currentTotalCount + 1;
  const nextMonthlyCount = currentMonthlyCount + 1;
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
      formsCreatedTotal: nextTotalCount,
      formsCreatedMonthly: nextMonthlyCount,
      formsQuotaMonthKey: currentMonthKey,
      updatedAt: new Date(),
    })
    .where(eq(userSubscriptions.uid, uid));

  return {
    allowed: true,
    effectiveTier,
    formsCreatedTotal: nextTotalCount,
    formsCreatedThisMonth: nextMonthlyCount,
    maxFormsTotal,
  };
}

export async function checkAndIncrementFormQuota(
  uid: string,
  email: string,
  existingFormsFloor?: number,
): Promise<{
  allowed: boolean;
  effectiveTier: PlanTier;
  formsCreatedTotal: number;
  formsCreatedThisMonth: number;
  maxFormsTotal: number | null;
  message?: string;
}> {
  try {
    await ensureBillingSchemaColumnsDb();
    return await db.transaction((tx) =>
      consumeFormQuotaTx(tx, uid, email, existingFormsFloor),
    );
  } catch (error) {
    logDbError('checkAndIncrementFormQuota', error);
    throw new Error('Gagal memeriksa kuota pembuatan formulir.', { cause: error });
  }
}

export async function hasUserPaidPassBefore(uid: string): Promise<boolean> {
  try {
    await ensureBillingSchemaColumnsDb();
    const rows = await db
      .select({ id: billingTransactions.id })
      .from(billingTransactions)
      .where(
        and(
          eq(billingTransactions.uid, uid),
          eq(billingTransactions.status, 'paid'),
          eq(billingTransactions.itemKind, 'pass'),
        ),
      )
      .limit(1);
    return Boolean(rows[0]);
  } catch (error) {
    logDbError('hasUserPaidPassBefore', error);
    return true;
  }
}

export async function hasAnyPaidTransaction(uid: string): Promise<boolean> {
  try {
    await ensureBillingSchemaColumnsDb();
    const rows = await db
      .select({ id: billingTransactions.id })
      .from(billingTransactions)
      .where(
        and(
          eq(billingTransactions.uid, uid),
          eq(billingTransactions.status, 'paid'),
        ),
      )
      .limit(1);
    return Boolean(rows[0]);
  } catch (error) {
    logDbError('hasAnyPaidTransaction', error);
    return false;
  }
}

export async function getReservedCreditIdr(uid: string): Promise<number> {
  try {
    await ensureBillingSchemaColumnsDb();
    const now = new Date();
    const rows = await db
      .select({
        total: sql<number>`coalesce(sum(${billingTransactions.creditUsedIdr}), 0)::int`,
      })
      .from(billingTransactions)
      .where(
        and(
          eq(billingTransactions.uid, uid),
          eq(billingTransactions.status, 'pending'),
          gt(billingTransactions.creditUsedIdr, 0),
          or(
            isNull(billingTransactions.expiresAt),
            gt(billingTransactions.expiresAt, now),
          ),
        ),
      );
    return Math.max(0, rows[0]?.total ?? 0);
  } catch (error) {
    logDbError('getReservedCreditIdr', error);
    return 0;
  }
}

const REFERRAL_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function buildReferralCodeFromSeed(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest();
  let code = 'FBZ';
  for (let i = 0; i < 5; i += 1) {
    code += REFERRAL_ALPHABET[hash[i] % REFERRAL_ALPHABET.length];
  }
  return code;
}

export async function ensureUserReferralCode(uid: string): Promise<string | null> {
  try {
    await ensureBillingSchemaColumnsDb();
    const existingRows = await db
      .select({ referralCode: userSubscriptions.referralCode })
      .from(userSubscriptions)
      .where(eq(userSubscriptions.uid, uid))
      .limit(1);

    if (existingRows[0]?.referralCode) {
      return existingRows[0].referralCode;
    }

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate =
        attempt === 0
          ? buildReferralCodeFromSeed(uid)
          : buildReferralCodeFromSeed(`${uid}:${attempt}:${crypto.randomBytes(4).toString('hex')}`);
      try {
        const updated = await db
          .update(userSubscriptions)
          .set({ referralCode: candidate, updatedAt: new Date() })
          .where(
            and(
              eq(userSubscriptions.uid, uid),
              isNull(userSubscriptions.referralCode),
            ),
          )
          .returning({ referralCode: userSubscriptions.referralCode });
        if (updated[0]?.referralCode) {
          return updated[0].referralCode;
        }
        const recheck = await db
          .select({ referralCode: userSubscriptions.referralCode })
          .from(userSubscriptions)
          .where(eq(userSubscriptions.uid, uid))
          .limit(1);
        if (recheck[0]?.referralCode) {
          return recheck[0].referralCode;
        }
      } catch {
        // Retry on unique constraint collision
      }
    }
    return null;
  } catch (error) {
    logDbError('ensureUserReferralCode', error);
    return null;
  }
}

export interface CreditLedgerEntry {
  id: string;
  entryType: 'referral_reward' | 'checkout_spend' | 'expired' | 'adjustment';
  amountIdr: number;
  balanceAfterIdr: number;
  referenceId: string | null;
  description: string;
  expiresAtMs: number | null;
  createdAtMs: number;
}

export interface BillingAccountExtras {
  isFirstTimeBuyer: boolean;
  canUseReferralDiscount: boolean;
  canShareReferral: boolean;
  referralCode: string | null;
  creditBalanceIdr: number;
  creditExpiresAtMs: number | null;
  reservedCreditIdr: number;
  availableCreditIdr: number;
  referralStats: {
    invitedPaidCount: number;
    totalEarnedIdr: number;
  };
  creditLedger: CreditLedgerEntry[];
}

function buildLedgerId(): string {
  return `crd_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

function normalizeLedgerEntryType(
  raw: string,
): CreditLedgerEntry['entryType'] {
  if (
    raw === 'referral_reward' ||
    raw === 'checkout_spend' ||
    raw === 'expired' ||
    raw === 'adjustment'
  ) {
    return raw;
  }
  return 'adjustment';
}

function formatTransactionLabelForLedger(
  itemKind: string,
  paygItemId: string | null,
  planTier: string,
  durationDays: number,
): string {
  if (itemKind === 'payg' && isValidPaygItemId(paygItemId)) {
    return PAYG_ITEMS[paygItemId].name;
  }
  const tierName =
    planTier === 'pic' || planTier === 'creator' || planTier === 'agency'
      ? PLAN_DEFINITIONS[planTier].name
      : planTier;
  return `Paket ${tierName} (${durationDays} hari)`;
}

async function expireStaleCreditInTx(
  tx: BillingTxClient,
  uid: string,
  now: Date,
): Promise<{ creditBalanceIdr: number; creditExpiresAt: Date | null }> {
  const rows = await tx
    .select({
      creditBalanceIdr: userSubscriptions.creditBalanceIdr,
      creditExpiresAt: userSubscriptions.creditExpiresAt,
    })
    .from(userSubscriptions)
    .where(eq(userSubscriptions.uid, uid))
    .for('update');

  const current = rows[0];
  if (!current) {
    return { creditBalanceIdr: 0, creditExpiresAt: null };
  }

  const balance = Math.max(0, current.creditBalanceIdr ?? 0);
  if (
    balance > 0 &&
    current.creditExpiresAt &&
    current.creditExpiresAt.getTime() <= now.getTime()
  ) {
    const pendingReservedRows = await tx
      .select({
        total: sql<number>`coalesce(sum(${billingTransactions.creditUsedIdr}), 0)::int`,
      })
      .from(billingTransactions)
      .where(
        and(
          eq(billingTransactions.uid, uid),
          eq(billingTransactions.status, 'pending'),
          gt(billingTransactions.creditUsedIdr, 0),
          or(
            isNull(billingTransactions.expiresAt),
            gt(billingTransactions.expiresAt, now),
          ),
        ),
      );
    const reserved = Math.max(0, pendingReservedRows[0]?.total ?? 0);
    const expirableAmount = Math.max(0, balance - reserved);
    if (expirableAmount > 0) {
      const nextBalance = balance - expirableAmount;
      await tx
        .update(userSubscriptions)
        .set({
          creditBalanceIdr: nextBalance,
          creditExpiresAt: nextBalance > 0 ? current.creditExpiresAt : null,
          updatedAt: now,
        })
        .where(eq(userSubscriptions.uid, uid));

      await tx.insert(creditLedger).values({
        id: buildLedgerId(),
        uid,
        entryType: 'expired',
        amountIdr: -expirableAmount,
        balanceAfterIdr: nextBalance,
        referenceId: null,
        description: 'Masa berlaku saldo kredit telah habis.',
        expiresAt: current.creditExpiresAt,
        createdAt: now,
      });

      return {
        creditBalanceIdr: nextBalance,
        creditExpiresAt: nextBalance > 0 ? current.creditExpiresAt : null,
      };
    }
  }

  return {
    creditBalanceIdr: balance,
    creditExpiresAt: current.creditExpiresAt ?? null,
  };
}

async function expireStaleCreditIfNeeded(
  sub: SubscriptionRecord,
): Promise<{ creditBalanceIdr: number; creditExpiresAt: Date | null }> {
  const balance = Math.max(0, sub.creditBalanceIdr ?? 0);
  if (
    balance <= 0 ||
    !sub.creditExpiresAt ||
    sub.creditExpiresAt.getTime() > Date.now()
  ) {
    return {
      creditBalanceIdr: balance,
      creditExpiresAt: sub.creditExpiresAt ?? null,
    };
  }

  try {
    return await db.transaction((tx) =>
      expireStaleCreditInTx(tx, sub.uid, new Date()),
    );
  } catch (error) {
    logDbError('expireStaleCreditIfNeeded', error);
    return {
      creditBalanceIdr: balance,
      creditExpiresAt: sub.creditExpiresAt ?? null,
    };
  }
}

async function getUserSecurityRecord(uid: string): Promise<{
  isSecured: boolean;
  googleUid: string | null;
}> {
  try {
    const rows = await db
      .select({
        passwordHash: users.passwordHash,
        googleUid: users.googleUid,
      })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    const row = rows[0];
    return {
      isSecured: Boolean(row?.passwordHash || row?.googleUid),
      googleUid: row?.googleUid ?? null,
    };
  } catch {
    return { isSecured: false, googleUid: null };
  }
}

export async function getBillingAccountExtras(
  sub: SubscriptionRecord,
): Promise<BillingAccountExtras> {
  const permanent = Boolean(sub.isPermanentAgency || isPermanentAgencyEmail(sub.email));
  const [
    freshCredit,
    paidPassBefore,
    reservedCreditIdr,
    statsRows,
    ledgerRows,
  ] = await Promise.all([
    expireStaleCreditIfNeeded(sub),
    hasUserPaidPassBefore(sub.uid),
    getReservedCreditIdr(sub.uid),
    db
      .select({
        invitedPaidCount: sql<number>`count(*)::int`,
        totalEarnedIdr: sql<number>`coalesce(sum(greatest(500, (round((${billingTransactions.amount} * 15.0) / 100.0 / 100.0) * 100)::int)), 0)::int`,
      })
      .from(billingTransactions)
      .where(
        and(
          eq(billingTransactions.referrerUid, sub.uid),
          eq(billingTransactions.status, 'paid'),
          gt(billingTransactions.amount, 0),
        ),
      )
      .catch(() => [{ invitedPaidCount: 0, totalEarnedIdr: 0 }]),
    db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.uid, sub.uid))
      .orderBy(desc(creditLedger.createdAt))
      .limit(20)
      .catch(() => []),
  ]);

  const isFirstTimeBuyer = !permanent && !paidPassBefore;
  const canUseReferralDiscount =
    !permanent && !(await hasAnyPaidTransaction(sub.uid)) && !sub.referredByUid;
  const canShareReferral = true;
  const referralCode = canShareReferral
    ? sub.referralCode ?? (await ensureUserReferralCode(sub.uid))
    : null;
  const creditBalanceIdr = Math.max(0, freshCredit.creditBalanceIdr);
  const availableCreditIdr = Math.max(0, creditBalanceIdr - reservedCreditIdr);

  return {
    isFirstTimeBuyer,
    canUseReferralDiscount,
    canShareReferral,
    referralCode,
    creditBalanceIdr,
    creditExpiresAtMs:
      creditBalanceIdr > 0 && freshCredit.creditExpiresAt
        ? freshCredit.creditExpiresAt.getTime()
        : null,
    reservedCreditIdr,
    availableCreditIdr,
    referralStats: {
      invitedPaidCount: Math.max(0, statsRows[0]?.invitedPaidCount ?? 0),
      totalEarnedIdr: Math.max(0, statsRows[0]?.totalEarnedIdr ?? 0),
    },
    creditLedger: ledgerRows.map((entry) => ({
      id: entry.id,
      entryType: normalizeLedgerEntryType(entry.entryType),
      amountIdr: entry.amountIdr,
      balanceAfterIdr: Math.max(0, entry.balanceAfterIdr),
      referenceId: entry.referenceId ?? null,
      description: entry.description,
      expiresAtMs: entry.expiresAt ? entry.expiresAt.getTime() : null,
      createdAtMs: entry.createdAt.getTime(),
    })),
  };
}

export async function validateReferralCodeForCheckout(
  buyerUid: string,
  buyerEmail: string,
  rawCode: string,
): Promise<{
  valid: boolean;
  code?: string;
  referrerUid?: string;
  reason?: string;
}> {
  await ensureBillingSchemaColumnsDb();
  const code = rawCode.trim().toUpperCase();
  if (!code || code.length < 4 || code.length > 24) {
    return { valid: false, reason: 'Format kode referral tidak valid.' };
  }

  const [buyerSub, buyerSecurity] = await Promise.all([
    getOrCreateSubscription(buyerUid, buyerEmail),
    getUserSecurityRecord(buyerUid),
  ]);
  if (buyerSub.isPermanentAgency || isPermanentAgencyEmail(buyerSub.email)) {
    return { valid: false, reason: 'Akun Business permanen tidak memerlukan kode referral.' };
  }
  if (buyerSub.referredByUid) {
    return { valid: false, reason: 'Akun ini sudah pernah menggunakan kode referral.' };
  }
  if (await hasAnyPaidTransaction(buyerUid)) {
    return {
      valid: false,
      reason: 'Diskon referral hanya berlaku untuk transaksi berbayar pertama Anda.',
    };
  }

  const ownerRows = await db
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.referralCode, code))
    .limit(1);

  const owner = ownerRows[0];
  if (!owner) {
    return { valid: false, reason: 'Kode referral tidak ditemukan.' };
  }
  if (owner.uid === buyerUid) {
    return { valid: false, reason: 'Anda tidak dapat memakai kode referral milik sendiri.' };
  }
  const cleanBuyerEmail = buyerEmail.trim().toLowerCase();
  const cleanOwnerEmail = owner.email.trim().toLowerCase();
  if (cleanBuyerEmail && cleanOwnerEmail && cleanBuyerEmail === cleanOwnerEmail) {
    return { valid: false, reason: 'Kode referral tidak dapat digunakan pada akun yang sama.' };
  }

  const ownerSecurity = await getUserSecurityRecord(owner.uid);
  if (
    ownerSecurity.googleUid &&
    buyerSecurity.googleUid &&
    ownerSecurity.googleUid === buyerSecurity.googleUid
  ) {
    return { valid: false, reason: 'Kode referral tidak dapat digunakan pada akun Google yang sama.' };
  }

  return {
    valid: true,
    code,
    referrerUid: owner.uid,
  };
}

export async function createPendingTransaction(input: {
  referenceId: string;
  uid: string;
  itemKind?: 'pass' | 'payg';
  paygItemId?: PaygItemId | null;
  planTier: PaidPlanTier | 'payg';
  durationDays: number;
  baseAmount: number;
  amount: number;
  referralCodeUsed?: string | null;
  referrerUid?: string | null;
  referralDiscountIdr?: number;
  creditUsedIdr?: number;
  channelCode: string;
}): Promise<BillingTransactionRecord> {
  try {
    await ensureBillingSchemaColumnsDb();
    const creditToReserve = Math.max(0, input.creditUsedIdr ?? 0);

    return await db.transaction(async (tx) => {
      if (creditToReserve > 0) {
        const now = new Date();
        const fresh = await expireStaleCreditInTx(tx, input.uid, now);
        const pendingRows = await tx
          .select({
            total: sql<number>`coalesce(sum(${billingTransactions.creditUsedIdr}), 0)::int`,
          })
          .from(billingTransactions)
          .where(
            and(
              eq(billingTransactions.uid, input.uid),
              eq(billingTransactions.status, 'pending'),
              gt(billingTransactions.creditUsedIdr, 0),
              or(
                isNull(billingTransactions.expiresAt),
                gt(billingTransactions.expiresAt, now),
              ),
            ),
          );
        const reserved = Math.max(0, pendingRows[0]?.total ?? 0);
        const available = Math.max(0, fresh.creditBalanceIdr - reserved);
        if (available < creditToReserve) {
          throw new AppHttpError(
            409,
            'Saldo kredit tersedia tidak mencukupi atau sedang digunakan pada transaksi QRIS lain.',
          );
        }
      }

      const rows = await tx
        .insert(billingTransactions)
        .values({
          referenceId: input.referenceId,
          uid: input.uid,
          itemKind: input.itemKind ?? 'pass',
          paygItemId: input.paygItemId ?? null,
          planTier: input.planTier,
          durationDays: input.durationDays,
          baseAmount: input.baseAmount,
          amount: input.amount,
          referralCodeUsed: input.referralCodeUsed ?? null,
          referrerUid: input.referrerUid ?? null,
          referralDiscountIdr: Math.max(0, input.referralDiscountIdr ?? 0),
          creditUsedIdr: creditToReserve,
          channelCode: input.channelCode,
          status: 'pending',
        })
        .returning();

      return rows[0];
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    logDbError('createPendingTransaction', error);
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
    await ensureBillingSchemaColumnsDb();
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
    logDbError('updateTransactionGatewayData', error);
    throw new Error('Gagal memperbarui data QRIS transaksi.', { cause: error });
  }
}

export async function updateTransactionStatus(
  referenceId: string,
  status: 'failed' | 'expired',
): Promise<void> {
  try {
    await ensureBillingSchemaColumnsDb();
    await db
      .update(billingTransactions)
      .set({
        status,
        updatedAt: new Date(),
      })
      .where(eq(billingTransactions.referenceId, referenceId));
  } catch (error) {
    logDbError('updateTransactionStatus', error);
    throw new Error('Gagal memperbarui status transaksi.', { cause: error });
  }
}

export async function getTransactionByReferenceId(
  referenceId: string,
): Promise<BillingTransactionRecord | null> {
  try {
    await ensureBillingSchemaColumnsDb();
    const rows = await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.referenceId, referenceId))
      .limit(1);

    return rows[0] ?? null;
  } catch (error) {
    logDbError('getTransactionByReferenceId', error);
    throw new Error('Gagal mengambil detail transaksi.', { cause: error });
  }
}

export async function getTransactionByTrxId(
  trxId: string,
): Promise<BillingTransactionRecord | null> {
  try {
    await ensureBillingSchemaColumnsDb();
    const rows = await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.trxId, trxId))
      .limit(1);

    return rows[0] ?? null;
  } catch (error) {
    logDbError('getTransactionByTrxId', error);
    throw new Error('Gagal mengambil detail transaksi gateway.', {
      cause: error,
    });
  }
}

export async function findReusablePendingTransaction(input: {
  uid: string;
  itemKind: 'pass' | 'payg';
  planTier: PaidPlanTier | 'payg';
  durationDays?: number;
  paygItemId?: PaygItemId | null;
  expectedAmount: number;
  referralCodeUsed?: string | null;
  creditUsedIdr?: number;
}): Promise<BillingTransactionRecord | null> {
  try {
    await ensureBillingSchemaColumnsDb();
    const conditions = [
      eq(billingTransactions.uid, input.uid),
      eq(billingTransactions.itemKind, input.itemKind),
      eq(billingTransactions.planTier, input.planTier),
      eq(billingTransactions.amount, input.expectedAmount),
      eq(billingTransactions.creditUsedIdr, Math.max(0, input.creditUsedIdr ?? 0)),
      eq(billingTransactions.status, 'pending'),
    ];
    if (input.itemKind === 'pass') {
      conditions.push(eq(billingTransactions.durationDays, input.durationDays ?? 30));
    } else if (input.paygItemId) {
      conditions.push(eq(billingTransactions.paygItemId, input.paygItemId));
    }
    if (input.referralCodeUsed) {
      conditions.push(eq(billingTransactions.referralCodeUsed, input.referralCodeUsed));
    } else {
      conditions.push(isNull(billingTransactions.referralCodeUsed));
    }

    const rows = await db
      .select()
      .from(billingTransactions)
      .where(and(...conditions))
      .orderBy(desc(billingTransactions.createdAt))
      .limit(5);

    const minValidUntil = Date.now() + 5 * 60 * 1000;
    for (const row of rows) {
      if (
        (row.qrString || row.payUrl) &&
        row.expiresAt &&
        row.expiresAt.getTime() > minValidUntil
      ) {
        return row;
      }
    }
    return null;
  } catch (error) {
    logDbError('findReusablePendingTransaction', error);
    return null;
  }
}

export async function listUserTransactions(
  uid: string,
  limit = 20,
): Promise<BillingTransactionRecord[]> {
  try {
    await ensureBillingSchemaColumnsDb();
    const rows = await db
      .select()
      .from(billingTransactions)
      .where(eq(billingTransactions.uid, uid))
      .orderBy(desc(billingTransactions.createdAt))
      .limit(limit);

    const nowMs = Date.now();
    const staleIds = rows
      .filter(
        (row) =>
          row.status === 'pending' &&
          row.expiresAt != null &&
          row.expiresAt.getTime() <= nowMs,
      )
      .map((row) => row.id);

    if (staleIds.length > 0) {
      const now = new Date(nowMs);
      await db
        .update(billingTransactions)
        .set({ status: 'expired', updatedAt: now })
        .where(inArray(billingTransactions.id, staleIds))
        .catch(() => {});
      return rows.map((row) =>
        staleIds.includes(row.id)
          ? { ...row, status: 'expired', updatedAt: now }
          : row,
      );
    }

    return rows;
  } catch (error) {
    logDbError('listUserTransactions', error);
    throw new Error('Gagal memuat riwayat transaksi.', { cause: error });
  }
}

async function notifyAppliedTransaction(params: {
  referenceId: string;
  uid: string;
  itemKind: 'pass' | 'payg';
  paygItemId: PaygItemId | null;
  planTier: PlanTier;
  planExpiresAt: Date | null;
  paidByCreditOnly: boolean;
  rewardInfo: { referrerUid: string; rewardIdr: number } | null;
}) {
  if (params.itemKind === 'payg' && params.paygItemId) {
    const paygDef = PAYG_ITEMS[params.paygItemId];
    await createNotificationDb({
      userId: params.uid,
      category: 'billing',
      eventKey: `billing_paid:${params.referenceId}`,
      title: 'Ketengan aktif',
      message: params.paidByCreditOnly
        ? `Pembelian ${paygDef.name} dengan saldo kredit telah aktif di akun Anda.`
        : `Pembayaran ${paygDef.name} telah dikonfirmasi dan langsung aktif di akun Anda.`,
      link: '/account',
    });
  } else {
    const planName = PLAN_DEFINITIONS[params.planTier].name;
    const activeSuffix = params.planExpiresAt
      ? 'aktif hingga ' +
        new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(params.planExpiresAt)
      : 'aktif';
    await createNotificationDb({
      userId: params.uid,
      category: 'billing',
      eventKey: `billing_paid:${params.referenceId}`,
      title: 'Paket berhasil diaktifkan',
      message: params.paidByCreditOnly
        ? `Aktivasi ${planName} (${activeSuffix}) menggunakan saldo kredit berhasil.`
        : `Pembayaran ${planName} (${activeSuffix}) telah dikonfirmasi.`,
      link: '/account',
    });
  }

  if (params.rewardInfo) {
    const formattedReward = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(params.rewardInfo.rewardIdr);
    await createNotificationDb({
      userId: params.rewardInfo.referrerUid,
      category: 'billing',
      eventKey: `referral_reward:${params.referenceId}`,
      title: 'Kredit referral masuk',
      message: `Teman Anda baru saja berlangganan menggunakan kode referral Anda. Kredit saldo sebesar ${formattedReward} telah ditambahkan ke akun Anda.`,
      link: '/account',
    });
  }
}

async function applyPaidTxRowInTx(
  tx: BillingTxClient,
  txRow: typeof billingTransactions.$inferSelect,
  subRow: typeof userSubscriptions.$inferSelect | undefined,
  paidAt: Date,
  now: Date,
) {
  const nowMs = now.getTime();
  const isPayg = txRow.itemKind === 'payg' && isValidPaygItemId(txRow.paygItemId);
  const paygItemId = isPayg ? (txRow.paygItemId as PaygItemId) : null;

  let nextTier: PlanTier = normalizePlanTier(subRow?.planTier);
  let nextExpiresAt: Date | null = subRow?.planExpiresAt ?? null;
  let nextExtraForms = Math.max(0, subRow?.extraFormsQuota ?? 0);
  let nextExtraRecaps = Math.max(0, subRow?.extraRecapsQuota ?? 0);
  let nextExtraTakeItemLists = Math.max(0, subRow?.extraTakeItemListsQuota ?? 0);
  let nextExtraMembers = Math.max(0, subRow?.extraMembersQuota ?? 0);
  let nextExtraPartners = Math.max(0, subRow?.extraPartnersQuota ?? 0);
  let nextVaultExpiresAt: Date | null = subRow?.vaultAddonExpiresAt ?? null;
  let nextMultipageExpiresAt: Date | null = subRow?.multipageAddonExpiresAt ?? null;
  let nextCleanPdfExpiresAt: Date | null = subRow?.cleanPdfAddonExpiresAt ?? null;
  let nextCustomPdfLogoExpiresAt: Date | null =
    subRow?.customPdfLogoAddonExpiresAt ?? null;
  const nextComponentAddons = normalizeComponentAddonsMap(
    subRow?.componentAddonsExpiresAt,
  );

  if (isPayg && paygItemId) {
    const addonDurationMs = 30 * 24 * 60 * 60 * 1000;
    const paygDef = PAYG_ITEMS[paygItemId];
    if (paygItemId === 'extra_forms_5') {
      nextExtraForms += 5;
    } else if (paygItemId === 'extra_recaps_3') {
      nextExtraRecaps += 3;
    } else if (paygItemId === 'extra_take_items_3') {
      nextExtraTakeItemLists += 3;
    } else if (paygItemId === 'extra_members_25') {
      nextExtraMembers += 10;
    } else if (paygItemId === 'extra_partners_3') {
      nextExtraPartners += 3;
    } else if (paygItemId === 'feature_vault_30d') {
      const baseMs = Math.max(nowMs, subRow?.vaultAddonExpiresAt?.getTime() ?? 0);
      nextVaultExpiresAt = new Date(baseMs + addonDurationMs);
    } else if (paygItemId === 'feature_multipage_30d') {
      const baseMs = Math.max(nowMs, subRow?.multipageAddonExpiresAt?.getTime() ?? 0);
      nextMultipageExpiresAt = new Date(baseMs + addonDurationMs);
    } else if (paygItemId === 'clean_pdf_30d') {
      const baseMs = Math.max(nowMs, subRow?.cleanPdfAddonExpiresAt?.getTime() ?? 0);
      nextCleanPdfExpiresAt = new Date(baseMs + addonDurationMs);
    } else if (paygItemId === 'custom_pdf_logo_30d') {
      const baseMs = Math.max(
        nowMs,
        subRow?.customPdfLogoAddonExpiresAt?.getTime() ?? 0,
      );
      nextCustomPdfLogoExpiresAt = new Date(baseMs + addonDurationMs);
    } else if (paygDef.componentType) {
      const prevExp = nextComponentAddons[paygDef.componentType] ?? 0;
      nextComponentAddons[paygDef.componentType] =
        Math.max(nowMs, prevExp) + addonDurationMs;
    }
  } else {
    const durationMs = Math.max(1, txRow.durationDays) * 24 * 60 * 60 * 1000;
    const currentExpiryMs = subRow?.planExpiresAt?.getTime() ?? 0;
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
      currentExpiryMs > nowMs;

    if (subRow?.isPermanentAgency) {
      nextTier = 'agency';
      nextExpiresAt = null;
    } else if (!hasUnexpiredPaidPass) {
      nextTier = txTier;
      nextExpiresAt = new Date(nowMs + durationMs);
    } else if (txTier === currentTier) {
      nextTier = currentTier;
      nextExpiresAt = new Date(Math.max(nowMs, currentExpiryMs) + durationMs);
    } else if (PLAN_TIER_RANK[txTier] > PLAN_TIER_RANK[currentTier]) {
      const remainingMs = Math.max(0, currentExpiryMs - nowMs);
      const currentPrice = Math.max(
        1,
        PASS_DURATION_PRICES_IDR[currentTier as PaidPlanTier][30],
      );
      const txPrice = Math.max(1, PASS_DURATION_PRICES_IDR[txTier][30]);
      const ratio = Math.min(1, currentPrice / txPrice);
      const convertedRemainingMs = Math.round(remainingMs * ratio);
      nextTier = txTier;
      nextExpiresAt = new Date(nowMs + durationMs + convertedRemainingMs);
    } else {
      const currentPrice = Math.max(
        1,
        PASS_DURATION_PRICES_IDR[currentTier as PaidPlanTier][30],
      );
      const txPrice = Math.max(1, PASS_DURATION_PRICES_IDR[txTier][30]);
      const ratio = Math.min(1, txPrice / currentPrice);
      const convertedPaidMs = Math.max(60 * 60 * 1000, Math.round(durationMs * ratio));
      nextTier = currentTier as PaidPlanTier;
      nextExpiresAt = new Date(Math.max(nowMs, currentExpiryMs) + convertedPaidMs);
    }
  }

  const creditToDeduct =
    txRow.creditDeductedAt === null
      ? Math.min(
          Math.max(0, txRow.creditUsedIdr ?? 0),
          Math.max(0, subRow?.creditBalanceIdr ?? 0),
        )
      : 0;
  const nextCreditBalance = Math.max(
    0,
    (subRow?.creditBalanceIdr ?? 0) - creditToDeduct,
  );
  const nextBuyerCreditExpiresAt =
    nextCreditBalance > 0 ? (subRow?.creditExpiresAt ?? null) : null;

  const txLabel = formatTransactionLabelForLedger(
    txRow.itemKind,
    txRow.paygItemId,
    txRow.planTier,
    txRow.durationDays,
  );

  if (creditToDeduct > 0) {
    await tx.insert(creditLedger).values({
      id: buildLedgerId(),
      uid: txRow.uid,
      entryType: 'checkout_spend',
      amountIdr: -creditToDeduct,
      balanceAfterIdr: nextCreditBalance,
      referenceId: txRow.referenceId,
      description: `Pembelian ${txLabel}`,
      expiresAt: nextBuyerCreditExpiresAt,
      createdAt: now,
    });
  }

  let rewardInfo: { referrerUid: string; rewardIdr: number } | null = null;
  const shouldCreditReferrer =
    Boolean(txRow.referrerUid) &&
    txRow.referrerUid !== txRow.uid &&
    txRow.referralRewardCreditedAt === null &&
    txRow.amount > 0;

  if (shouldCreditReferrer && txRow.referrerUid) {
    const rewardIdr = computeReferralRewardIdr(txRow.amount);
    if (rewardIdr > 0) {
      const refFresh = await expireStaleCreditInTx(tx, txRow.referrerUid, now);
      const nextRefBalance = Math.max(0, refFresh.creditBalanceIdr) + rewardIdr;
      const nextRefExpiresAt = new Date(
        nowMs + CREDIT_VALIDITY_DAYS * 24 * 60 * 60 * 1000,
      );
      await tx
        .update(userSubscriptions)
        .set({
          creditBalanceIdr: nextRefBalance,
          creditExpiresAt: nextRefExpiresAt,
          updatedAt: now,
        })
        .where(eq(userSubscriptions.uid, txRow.referrerUid));

      await tx.insert(creditLedger).values({
        id: buildLedgerId(),
        uid: txRow.referrerUid,
        entryType: 'referral_reward',
        amountIdr: rewardIdr,
        balanceAfterIdr: nextRefBalance,
        referenceId: txRow.referenceId,
        description: `Reward referral dari ${txLabel}`,
        expiresAt: nextRefExpiresAt,
        createdAt: now,
      });

      rewardInfo = { referrerUid: txRow.referrerUid, rewardIdr };
    }
  }

  const updatedTxRows = await tx
    .update(billingTransactions)
    .set({
      status: 'paid',
      paidAt: txRow.paidAt ?? paidAt,
      appliedAt: now,
      creditDeductedAt: txRow.creditUsedIdr > 0 ? (txRow.creditDeductedAt ?? now) : null,
      referralRewardCreditedAt: rewardInfo ? now : txRow.referralRewardCreditedAt,
      updatedAt: now,
    })
    .where(eq(billingTransactions.id, txRow.id))
    .returning();

  await tx
    .update(userSubscriptions)
    .set({
      planTier: nextTier,
      planExpiresAt: nextExpiresAt,
      creditBalanceIdr: nextCreditBalance,
      creditExpiresAt: nextBuyerCreditExpiresAt,
      referredByUid:
        subRow?.referredByUid ??
        (txRow.referrerUid && txRow.referrerUid !== txRow.uid
          ? txRow.referrerUid
          : null),
      extraFormsQuota: nextExtraForms,
      extraRecapsQuota: nextExtraRecaps,
      extraTakeItemListsQuota: nextExtraTakeItemLists,
      extraMembersQuota: nextExtraMembers,
      extraPartnersQuota: nextExtraPartners,
      vaultAddonExpiresAt: nextVaultExpiresAt,
      multipageAddonExpiresAt: nextMultipageExpiresAt,
      cleanPdfAddonExpiresAt: nextCleanPdfExpiresAt,
      customPdfLogoAddonExpiresAt: nextCustomPdfLogoExpiresAt,
      componentAddonsExpiresAt: nextComponentAddons,
      updatedAt: now,
    })
    .where(eq(userSubscriptions.uid, txRow.uid));

  return {
    alreadyApplied: false,
    uid: txRow.uid,
    itemKind: isPayg ? ('payg' as const) : ('pass' as const),
    paygItemId,
    planTier: nextTier,
    planExpiresAt: nextExpiresAt,
    rewardInfo,
    updatedTx: updatedTxRows[0] ?? txRow,
  };
}

export async function createAndApplyZeroAmountCreditTransaction(input: {
  referenceId: string;
  uid: string;
  itemKind: 'pass' | 'payg';
  paygItemId: PaygItemId | null;
  planTier: PaidPlanTier | 'payg';
  durationDays: number;
  baseAmount: number;
  referralCodeUsed?: string | null;
  referrerUid?: string | null;
  referralDiscountIdr?: number;
  creditUsedIdr: number;
}): Promise<BillingTransactionRecord> {
  try {
    await ensureBillingSchemaColumnsDb();
    const creditUsedIdr = Math.max(0, Math.floor(input.creditUsedIdr));
    if (creditUsedIdr <= 0) {
      throw new AppHttpError(400, 'Nominal kredit untuk transaksi ini tidak valid.');
    }

    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const fresh = await expireStaleCreditInTx(tx, input.uid, now);
      const pendingRows = await tx
        .select({
          total: sql<number>`coalesce(sum(${billingTransactions.creditUsedIdr}), 0)::int`,
        })
        .from(billingTransactions)
        .where(
          and(
            eq(billingTransactions.uid, input.uid),
            eq(billingTransactions.status, 'pending'),
            gt(billingTransactions.creditUsedIdr, 0),
            or(
              isNull(billingTransactions.expiresAt),
              gt(billingTransactions.expiresAt, now),
            ),
          ),
        );
      const reserved = Math.max(0, pendingRows[0]?.total ?? 0);
      const available = Math.max(0, fresh.creditBalanceIdr - reserved);
      if (available < creditUsedIdr) {
        throw new AppHttpError(
          409,
          'Saldo kredit tersedia tidak mencukupi atau sedang digunakan pada transaksi QRIS pending.',
        );
      }

      const subRows = await tx
        .select()
        .from(userSubscriptions)
        .where(eq(userSubscriptions.uid, input.uid))
        .for('update');
      const subRow = subRows[0];

      const inserted = await tx
        .insert(billingTransactions)
        .values({
          referenceId: input.referenceId,
          uid: input.uid,
          itemKind: input.itemKind,
          paygItemId: input.paygItemId,
          planTier: input.planTier,
          durationDays: input.durationDays,
          baseAmount: input.baseAmount,
          amount: 0,
          referralCodeUsed: input.referralCodeUsed ?? null,
          referrerUid: input.referrerUid ?? null,
          referralDiscountIdr: Math.max(0, input.referralDiscountIdr ?? 0),
          creditUsedIdr,
          channelCode: 'credit',
          status: 'pending',
        })
        .returning();

      return applyPaidTxRowInTx(tx, inserted[0], subRow, now, now);
    });

    await notifyAppliedTransaction({
      referenceId: input.referenceId,
      uid: result.uid,
      itemKind: result.itemKind,
      paygItemId: result.paygItemId,
      planTier: result.planTier,
      planExpiresAt: result.planExpiresAt,
      paidByCreditOnly: true,
      rewardInfo: result.rewardInfo,
    });

    return result.updatedTx;
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    logDbError('createAndApplyZeroAmountCreditTransaction', error);
    throw new Error('Gagal memproses pembayaran dengan saldo kredit.', {
      cause: error,
    });
  }
}

export async function applyPaidTransactionIdempotent(
  referenceId: string,
  paidAt: Date = new Date(),
): Promise<{
  alreadyApplied: boolean;
  uid: string;
  itemKind: 'pass' | 'payg';
  paygItemId: PaygItemId | null;
  planTier: PlanTier;
  planExpiresAt: Date | null;
} | null> {
  try {
    await ensureBillingSchemaColumnsDb();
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
          itemKind: txRow.itemKind === 'payg' ? ('payg' as const) : ('pass' as const),
          paygItemId: isValidPaygItemId(txRow.paygItemId) ? txRow.paygItemId : null,
          planTier: normalizePlanTier(subRow?.planTier ?? txRow.planTier),
          planExpiresAt: subRow?.planExpiresAt ?? null,
          rewardInfo: null as { referrerUid: string; rewardIdr: number } | null,
        };
      }

      return applyPaidTxRowInTx(tx, txRow, subRow, paidAt, new Date());
    });

    if (result && !result.alreadyApplied) {
      await notifyAppliedTransaction({
        referenceId,
        uid: result.uid,
        itemKind: result.itemKind,
        paygItemId: result.paygItemId,
        planTier: result.planTier,
        planExpiresAt: result.planExpiresAt,
        paidByCreditOnly: false,
        rewardInfo: result.rewardInfo,
      });
    }

    if (!result) return null;
    return {
      alreadyApplied: result.alreadyApplied,
      uid: result.uid,
      itemKind: result.itemKind,
      paygItemId: result.paygItemId,
      planTier: result.planTier,
      planExpiresAt: result.planExpiresAt,
    };
  } catch (error) {
    logDbError('applyPaidTransactionIdempotent', error);
    throw new Error('Gagal mengaktifkan paket setelah pembayaran.', {
      cause: error,
    });
  }
}

function sanitizeCustomLogoUrl(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string') {
    throw new AppHttpError(400, 'Format logo watermark tidak valid.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > 260_000) {
      throw new AppHttpError(
        400,
        'Ukuran gambar logo terlalu besar. Gunakan gambar dengan ukuran lebih kecil.',
      );
    }
    return trimmed;
  }
  if (trimmed.length <= 1000) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      // Invalid URL
    }
  }
  throw new AppHttpError(
    400,
    'Logo watermark harus berupa gambar PNG, JPG, atau WebP yang valid.',
  );
}

export async function updatePdfWatermarkConfigDb(
  uid: string,
  email: string,
  rawInput: unknown,
): Promise<SubscriptionRecord> {
  await ensureBillingSchemaColumnsDb();
  const sub = await getOrCreateSubscription(uid, email);
  const nowMs = Date.now();
  const resolved = resolveEffectiveTier(
    sub.planTier,
    sub.planExpiresAt ? sub.planExpiresAt.getTime() : null,
    nowMs,
    sub.isPermanentAgency,
  );
  const limits = resolveEffectiveLimits(resolved.effectiveTier, sub, nowMs);
  if (!limits.allowCustomPdfWatermark) {
    throw new AppHttpError(
      403,
      'Fitur Custom Logo & Watermark PDF tersedia di paket Pro, Business, atau Ketengan Custom Logo PDF.',
    );
  }

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    throw new AppHttpError(400, 'Data pengaturan watermark tidak valid.');
  }

  const obj = rawInput as Record<string, unknown>;
  const enabled = Boolean(obj.enabled);
  const text =
    typeof obj.text === 'string' ? obj.text.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const logoUrl = sanitizeCustomLogoUrl(obj.logoUrl);
  const style = obj.style === 'footer' ? 'footer' : 'diagonal';

  const nextConfig: PdfWatermarkConfig = {
    enabled,
    text,
    logoUrl,
    style,
  };

  try {
    const updated = await withDbRetry(() =>
      db
        .update(userSubscriptions)
        .set({
          pdfWatermarkConfig: nextConfig,
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.uid, uid))
        .returning(),
    );

    if (!updated[0]) {
      throw new AppHttpError(404, 'Data langganan pengguna tidak ditemukan.');
    }

    return toSubscriptionRecord(updated[0]);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    logDbError('updatePdfWatermarkConfigDb', error);
    throw new Error('Gagal menyimpan pengaturan watermark PDF.', {
      cause: error,
    });
  }
}
