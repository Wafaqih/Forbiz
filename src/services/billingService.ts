import {
  ApiError,
  buildSessionHeaders,
  notifyUnauthorizedSession,
} from '@/src/utils/apiClient';
import {
  PLAN_DEFINITIONS,
  type PaidPlanTier,
  type PlanLimits,
  type PlanTier,
} from '@/src/config/plans';

export interface BillingTransaction {
  referenceId: string;
  trxId: string | null;
  planTier: string;
  durationDays: number;
  amount: number;
  channelCode: string;
  status: string;
  qrString: string | null;
  payUrl: string | null;
  expiresAtMs: number | null;
  paidAtMs: number | null;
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
  limits: PlanLimits;
  transactions: BillingTransaction[];
}

export interface FormQuotaCheckResult {
  allowed: boolean;
  effectiveTier: PlanTier;
  formsCreatedTotal: number;
  maxFormsTotal: number | null;
  message?: string;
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
  limits: PLAN_DEFINITIONS.starter.limits,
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
    (Boolean(tx.qrString) || Boolean(tx.payUrl))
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

export async function createQrisCheckout(
  planTier: PaidPlanTier,
  customerName?: string,
): Promise<BillingTransaction> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/billing/checkout', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      planTier,
      customerName,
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

