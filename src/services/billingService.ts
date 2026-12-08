import {
  ApiError,
  buildSessionHeaders,
  notifyUnauthorizedSession,
} from '@/src/utils/apiClient';
import {
  PLAN_DEFINITIONS,
  type PaidPlanTier,
  type PassDurationDays,
  type PaygItemId,
  type PdfWatermarkConfig,
  type PlanLimits,
  type PlanTier,
} from '@/src/config/plans';

export interface BillingTransaction {
  referenceId: string;
  trxId: string | null;
  itemKind?: 'pass' | 'payg';
  paygItemId?: PaygItemId | null;
  planTier: string;
  durationDays: number;
  baseAmount?: number;
  amount: number;
  referralCodeUsed?: string | null;
  referralDiscountIdr?: number;
  creditUsedIdr?: number;
  channelCode: string;
  status: string;
  qrString: string | null;
  payUrl: string | null;
  expiresAtMs: number | null;
  paidAtMs: number | null;
  createdAtMs: number;
}

export interface UserEntitlementAddons {
  extraFormsQuota: number;
  extraRecapsQuota: number;
  extraTakeItemListsQuota: number;
  extraMembersQuota: number;
  extraPartnersQuota: number;
  vaultAddonExpiresAtMs: number | null;
  multipageAddonExpiresAtMs: number | null;
  cleanPdfAddonExpiresAtMs: number | null;
  customPdfLogoAddonExpiresAtMs: number | null;
  componentAddonsExpiresAt: Record<string, number>;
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

export interface UserEntitlement {
  planTier: PlanTier;
  effectiveTier: PlanTier;
  isActivePass: boolean;
  isExpired: boolean;
  isPermanent?: boolean;
  isStorageAlertAdmin?: boolean;
  planExpiresAtMs: number | null;
  formsCreatedTotal: number;
  formsCreatedThisMonth?: number;
  formsQuotaPeriod?: 'monthly' | 'total';
  limits: PlanLimits;
  isFirstTimeBuyer?: boolean;
  canUseReferralDiscount?: boolean;
  canShareReferral?: boolean;
  referralCode?: string | null;
  creditBalanceIdr?: number;
  creditExpiresAtMs?: number | null;
  reservedCreditIdr?: number;
  availableCreditIdr?: number;
  referralStats?: {
    invitedPaidCount: number;
    totalEarnedIdr: number;
  };
  creditLedger?: CreditLedgerEntry[];
  addons?: UserEntitlementAddons;
  pdfWatermarkConfig?: PdfWatermarkConfig | null;
  transactions: BillingTransaction[];
}

export interface FormQuotaCheckResult {
  allowed: boolean;
  effectiveTier: PlanTier;
  formsCreatedTotal: number;
  formsCreatedThisMonth?: number;
  maxFormsTotal: number | null;
  message?: string;
}

export interface ReferralValidationResult {
  valid: boolean;
  code: string | null;
  discountPercent: number;
  reason: string | null;
}

export const DEFAULT_STARTER_ENTITLEMENT: UserEntitlement = {
  planTier: 'starter',
  effectiveTier: 'starter',
  isActivePass: false,
  isExpired: false,
  isPermanent: false,
  isStorageAlertAdmin: false,
  planExpiresAtMs: null,
  formsCreatedTotal: 0,
  formsCreatedThisMonth: 0,
  formsQuotaPeriod: 'monthly',
  limits: PLAN_DEFINITIONS.starter.limits,
  isFirstTimeBuyer: true,
  canUseReferralDiscount: true,
  canShareReferral: true,
  referralCode: null,
  creditBalanceIdr: 0,
  creditExpiresAtMs: null,
  reservedCreditIdr: 0,
  availableCreditIdr: 0,
  referralStats: {
    invitedPaidCount: 0,
    totalEarnedIdr: 0,
  },
  creditLedger: [],
  addons: {
    extraFormsQuota: 0,
    extraRecapsQuota: 0,
    extraTakeItemListsQuota: 0,
    extraMembersQuota: 0,
    extraPartnersQuota: 0,
    vaultAddonExpiresAtMs: null,
    multipageAddonExpiresAtMs: null,
    cleanPdfAddonExpiresAtMs: null,
    customPdfLogoAddonExpiresAtMs: null,
    componentAddonsExpiresAt: {},
  },
  pdfWatermarkConfig: null,
  transactions: [],
};

async function getAuthHeaders(): Promise<Record<string, string>> {
  return buildSessionHeaders({
    Accept: 'application/json',
    'Content-Type': 'application/json',
  });
}

async function parseApiJson<T>(
  response: Response,
  fallbackError: string,
): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (!trimmed || trimmed.startsWith('<') || contentType.includes('text/html')) {
    throw new Error(
      'Sesi preview perlu dimuat ulang agar dapat menghubungi server pembayaran. Muat ulang halaman lalu coba kembali.',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(fallbackError);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(fallbackError);
  }

  return parsed as T;
}

function isValidTransactionPayload(
  payload: unknown,
): payload is BillingTransaction {
  if (!payload || typeof payload !== 'object') return false;
  const tx = payload as Partial<BillingTransaction>;
  return (
    typeof tx.referenceId === 'string' &&
    tx.referenceId.length > 0 &&
    typeof tx.amount === 'number' &&
    Number.isFinite(tx.amount) &&
    (tx.status === 'paid' || Boolean(tx.qrString) || Boolean(tx.payUrl))
  );
}

export async function fetchMyEntitlement(
  existingForms?: number,
): Promise<UserEntitlement> {
  const headers = await getAuthHeaders();
  const query =
    typeof existingForms === 'number' && existingForms >= 0
      ? `?existingForms=${Math.floor(existingForms)}`
      : '';
  const response = await fetch(`/api/billing/me${query}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  const payload = await parseApiJson<
    Partial<UserEntitlement> & { error?: string; code?: string }
  >(response, 'Gagal memuat status paket.');
  if (!response.ok || typeof payload.effectiveTier !== 'string') {
    if (response.status === 401) {
      notifyUnauthorizedSession();
    }
    throw new ApiError(
      response.status,
      payload.error || 'Gagal memuat status paket.',
      payload.code || (response.status === 401 ? 'UNAUTHENTICATED' : 'API_ERROR'),
    );
  }
  return payload as UserEntitlement;
}

export async function updatePdfWatermarkConfig(
  config: PdfWatermarkConfig,
): Promise<UserEntitlement> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/billing/pdf-watermark', {
    method: 'PUT',
    credentials: 'include',
    headers,
    body: JSON.stringify(config),
  });

  const payload = await parseApiJson<
    Partial<UserEntitlement> & { error?: string; code?: string }
  >(response, 'Gagal menyimpan pengaturan watermark PDF.');

  if (!response.ok || typeof payload.effectiveTier !== 'string') {
    if (response.status === 401) {
      notifyUnauthorizedSession();
    }
    throw new ApiError(
      response.status,
      payload.error || 'Gagal menyimpan pengaturan watermark PDF.',
      payload.code || (response.status === 401 ? 'UNAUTHENTICATED' : 'API_ERROR'),
    );
  }

  return payload as UserEntitlement;
}

export async function checkAndIncrementFormQuotaOnServer(
  existingForms?: number,
): Promise<FormQuotaCheckResult> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/billing/forms/check-and-increment', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      existingForms:
        typeof existingForms === 'number' && existingForms >= 0
          ? Math.floor(existingForms)
          : undefined,
    }),
  });

  const payload = await parseApiJson<
    Partial<FormQuotaCheckResult> & { error?: string }
  >(response, 'Gagal memeriksa kuota formulir.');

  if (response.status === 403) {
    return {
      allowed: false,
      effectiveTier: payload.effectiveTier ?? 'starter',
      formsCreatedTotal: payload.formsCreatedTotal ?? 0,
      formsCreatedThisMonth: payload.formsCreatedThisMonth ?? 0,
      maxFormsTotal: payload.maxFormsTotal ?? null,
      message:
        payload.error ||
        payload.message ||
        'Kuota pembuatan formulir pada paket Anda telah tercapai.',
    };
  }

  if (!response.ok || typeof payload.allowed !== 'boolean') {
    throw new Error(payload.error || 'Gagal memeriksa kuota formulir.');
  }

  return payload as FormQuotaCheckResult;
}

export async function validateReferralCode(
  code: string,
): Promise<ReferralValidationResult> {
  const headers = await getAuthHeaders();
  const response = await fetch(
    `/api/billing/referral/validate?code=${encodeURIComponent(code.trim())}`,
    {
      method: 'GET',
      credentials: 'include',
      headers,
    },
  );
  const payload = await parseApiJson<
    Partial<ReferralValidationResult> & { error?: string }
  >(response, 'Gagal memvalidasi kode referral.');
  if (!response.ok) {
    throw new Error(payload.error || 'Gagal memvalidasi kode referral.');
  }
  return {
    valid: Boolean(payload.valid),
    code: payload.code ?? null,
    discountPercent:
      typeof payload.discountPercent === 'number' ? payload.discountPercent : 10,
    reason: payload.reason ?? null,
  };
}

export async function createQrisCheckout(
  planTier: PaidPlanTier,
  customerName?: string,
  durationDays: PassDurationDays = 30,
  options?: { referralCode?: string; useCredit?: boolean },
): Promise<BillingTransaction> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/billing/checkout', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      itemKind: 'pass',
      planTier,
      customerName,
      durationDays,
      referralCode: options?.referralCode?.trim() || undefined,
      useCredit: Boolean(options?.useCredit),
    }),
  });

  const payload = await parseApiJson<
    Partial<BillingTransaction> & { error?: string; code?: string }
  >(response, 'Gagal membuat pembayaran QRIS.');
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error || 'Gagal membuat pembayaran QRIS.',
      payload.code || 'API_ERROR',
    );
  }
  if (!isValidTransactionPayload(payload)) {
    throw new Error(
      payload.error ||
        'Data transaksi QRIS dari server tidak lengkap. Silakan coba lagi.',
    );
  }
  return payload;
}

export async function createPaygQrisCheckout(
  paygItemId: PaygItemId,
  customerName?: string,
  options?: { referralCode?: string; useCredit?: boolean },
): Promise<BillingTransaction> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/billing/checkout', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      itemKind: 'payg',
      paygItemId,
      customerName,
      referralCode: options?.referralCode?.trim() || undefined,
      useCredit: Boolean(options?.useCredit),
    }),
  });

  const payload = await parseApiJson<
    Partial<BillingTransaction> & { error?: string; code?: string }
  >(response, 'Gagal membuat pembayaran QRIS.');
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error || 'Gagal membuat pembayaran QRIS.',
      payload.code || 'API_ERROR',
    );
  }
  if (!isValidTransactionPayload(payload)) {
    throw new Error(
      payload.error ||
        'Data transaksi QRIS dari server tidak lengkap. Silakan coba lagi.',
    );
  }
  return payload;
}

export async function checkTransactionStatus(idOrRef: string): Promise<{
  transaction: BillingTransaction;
  entitlement: UserEntitlement;
}> {
  const headers = await getAuthHeaders();
  const response = await fetch(
    `/api/billing/status/${encodeURIComponent(idOrRef)}`,
    {
      method: 'GET',
      credentials: 'include',
      headers,
    },
  );

  const payload = await parseApiJson<{
    transaction?: BillingTransaction;
    entitlement?: UserEntitlement;
    error?: string;
  }>(response, 'Gagal memeriksa status pembayaran.');
  if (
    !response.ok ||
    !payload.transaction ||
    !payload.entitlement ||
    typeof payload.transaction.amount !== 'number' ||
    !Number.isFinite(payload.transaction.amount)
  ) {
    throw new Error(payload.error || 'Gagal memeriksa status pembayaran.');
  }
  return {
    transaction: payload.transaction,
    entitlement: payload.entitlement,
  };
}

export interface StorageMetricInfo {
  usage: number;
  limit: number | null;
  usedPercent: number | null;
}

export interface AdminStorageStatus {
  checkedAt: string;
  alertEmails: string[];
  thresholds: number[];
  cloudinary: {
    configured: boolean;
    mode: 'signed' | 'unsigned' | 'unconfigured';
    connected: boolean;
    plan: string | null;
    credits: StorageMetricInfo | null;
    storage: StorageMetricInfo | null;
    bandwidth: StorageMetricInfo | null;
    objects: StorageMetricInfo | null;
    error?: string;
  };
  sql: {
    usedBytes: number;
    limitBytes: number;
    usedPercent: number;
    error?: string;
  };
}

export async function fetchAdminStorageStatus(): Promise<AdminStorageStatus> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/admin/storage-status', {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  const payload = await parseApiJson<{ status?: AdminStorageStatus; error?: string }>(
    response,
    'Gagal memuat status penyimpanan.',
  );
  if (!response.ok || !payload.status) {
    throw new Error(payload.error || 'Gagal memuat status penyimpanan.');
  }
  return payload.status;
}

export async function triggerAdminStorageCheck(): Promise<{
  status: AdminStorageStatus;
  alertsCreated: number;
}> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/admin/storage-status/check', {
    method: 'POST',
    credentials: 'include',
    headers,
  });
  const payload = await parseApiJson<{
    status?: AdminStorageStatus;
    alertsCreated?: number;
    error?: string;
  }>(response, 'Gagal memeriksa kapasitas penyimpanan.');
  if (!response.ok || !payload.status) {
    throw new Error(payload.error || 'Gagal memeriksa kapasitas penyimpanan.');
  }
  return {
    status: payload.status,
    alertsCreated: typeof payload.alertsCreated === 'number' ? payload.alertsCreated : 0,
  };
}
