import type {
  PaymentProofRecord,
  PaymentProofScope,
  PaymentProofSourceType,
  ReceivedPaymentProofItem,
} from '@/src/types/recap';
import { ApiError, apiFetch, buildSessionHeaders } from '@/src/utils/apiClient';

export const PAYMENT_PROOF_ACCEPT_ATTR =
  'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf';

export interface UploadPaymentProofInput {
  file: File;
  sourceType: PaymentProofSourceType;
  sourceId: string;
  scope: PaymentProofScope;
  rowKey?: string | null;
  groupBy?: string | null;
  rowLabel?: string | null;
  targetUid?: string | null;
  sharedWithRecipient?: boolean;
  caption?: string;
}

export interface ListPaymentProofsResponse {
  proofs: PaymentProofRecord[];
  ownerSharedProofs: PaymentProofRecord[];
}

export interface ProofPdfImageData {
  scopeLabel: string;
  fileName: string;
  caption?: string;
  contentType: string;
  imageDataUrl?: string;
  imageFormat?: 'PNG' | 'JPEG';
  width?: number;
  height?: number;
}

export function formatProofFileSize(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export function formatProofScopeBadge(proof: Pick<PaymentProofRecord, 'scope' | 'groupBy' | 'rowLabel'>): string {
  if (proof.scope !== 'row') return 'Umum';
  const label = proof.rowLabel?.trim() || 'Baris';
  if (proof.groupBy === '__formTitle__') return `Formulir: ${label}`;
  if (proof.groupBy === '__teamName__') return `Tim: ${label}`;
  if (proof.groupBy === '__userName__') return `Individu: ${label}`;
  return `Individu: ${label}`;
}

export function validateProofFileClient(
  file: File,
  maxUploadSizeMB: number,
): string | null {
  const lower = file.name.toLowerCase();
  const allowedExt = /\.(jpe?g|png|webp|pdf)$/i.test(lower);
  const allowedMime =
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === 'application/pdf';

  if (!allowedExt && !allowedMime) {
    return 'Format file harus berupa JPG, PNG, WEBP, atau PDF.';
  }
  if (file.size <= 0) {
    return 'File bukti pembayaran kosong atau rusak.';
  }
  const maxBytes = Math.max(1, maxUploadSizeMB) * 1024 * 1024;
  if (file.size > maxBytes) {
    return `Ukuran file melebihi batas ${maxUploadSizeMB} MB pada paket Anda.`;
  }
  return null;
}

export async function uploadPaymentProof(
  input: UploadPaymentProofInput,
): Promise<PaymentProofRecord> {
  const headers = buildSessionHeaders({
    'Content-Type': 'application/octet-stream',
    'x-source-type': encodeURIComponent(input.sourceType),
    'x-source-id': encodeURIComponent(input.sourceId),
    'x-scope': encodeURIComponent(input.scope),
    'x-row-key': encodeURIComponent(input.rowKey ?? ''),
    'x-group-by': encodeURIComponent(input.groupBy ?? ''),
    'x-row-label': encodeURIComponent(input.rowLabel ?? ''),
    'x-target-uid': encodeURIComponent(input.targetUid ?? ''),
    'x-caption': encodeURIComponent((input.caption ?? '').trim().slice(0, 200)),
    'x-file-name': encodeURIComponent(input.file.name || 'bukti-pembayaran'),
    'x-file-content-type': encodeURIComponent(
      input.file.type || 'application/octet-stream',
    ),
    'x-shared-with-recipient':
      input.sharedWithRecipient === false ? 'false' : 'true',
  });

  let response: Response;
  try {
    response = await fetch('/api/payment-proofs/upload', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: input.file,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      0,
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
      'NETWORK_ERROR',
    );
  }

  const text = await response.text().catch(() => '');
  let parsed: Record<string, unknown> = {};
  if (text.trim()) {
    try {
      const raw = JSON.parse(text) as unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsed = raw as Record<string, unknown>;
      }
    } catch {
      // Ignore parse error
    }
  }

  if (!response.ok) {
    const message =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Gagal mengunggah bukti pembayaran (${response.status}).`;
    const code =
      typeof parsed.code === 'string' && parsed.code.trim()
        ? parsed.code
        : response.status === 403
          ? 'PERMISSION_DENIED'
          : 'UPLOAD_FAILED';
    throw new ApiError(response.status, message, code);
  }

  if (!parsed.proof || typeof parsed.proof !== 'object') {
    throw new ApiError(
      502,
      'Respons unggahan bukti pembayaran tidak lengkap.',
      'INVALID_RESPONSE',
    );
  }

  return parsed.proof as PaymentProofRecord;
}

export async function listPaymentProofs(
  sourceType: PaymentProofSourceType,
  sourceId: string,
): Promise<ListPaymentProofsResponse> {
  const qs = new URLSearchParams({
    sourceType,
    sourceId,
  });
  const res = await apiFetch<Partial<ListPaymentProofsResponse>>(
    `/api/payment-proofs?${qs.toString()}`,
  );
  return {
    proofs: Array.isArray(res.proofs) ? res.proofs : [],
    ownerSharedProofs: Array.isArray(res.ownerSharedProofs)
      ? res.ownerSharedProofs
      : [],
  };
}

export async function listReceivedPaymentProofs(params?: {
  role?: 'owner' | 'partner' | 'personal';
  sourceId?: string;
  ledgerId?: string;
}): Promise<ReceivedPaymentProofItem[]> {
  const qs = new URLSearchParams();
  if (params?.role) qs.set('role', params.role);
  if (params?.sourceId) qs.set('sourceId', params.sourceId);
  if (params?.ledgerId) qs.set('ledgerId', params.ledgerId);
  const query = qs.toString();
  const res = await apiFetch<{ proofs?: ReceivedPaymentProofItem[] }>(
    query ? `/api/payment-proofs/received?${query}` : '/api/payment-proofs/received',
  );
  return Array.isArray(res.proofs) ? res.proofs : [];
}

export async function updatePaymentProof(
  proofId: string,
  patch: { sharedWithRecipient?: boolean; caption?: string },
): Promise<PaymentProofRecord> {
  const res = await apiFetch<{ proof: PaymentProofRecord }>(
    `/api/payment-proofs/${encodeURIComponent(proofId)}`,
    {
      method: 'PATCH',
      body: patch,
    },
  );
  return res.proof;
}

export async function deletePaymentProof(proofId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/payment-proofs/${encodeURIComponent(proofId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function fetchPaymentProofFileBlob(proofId: string): Promise<{
  blob: Blob;
  objectUrl: string;
  contentType: string;
}> {
  const headers = buildSessionHeaders();
  let response: Response;
  try {
    response = await fetch(
      `/api/payment-proofs/${encodeURIComponent(proofId)}/file`,
      {
        method: 'GET',
        headers,
        credentials: 'include',
        cache: 'no-store',
      },
    );
  } catch {
    throw new ApiError(
      0,
      'Tidak dapat terhubung ke server untuk membuka bukti pembayaran.',
      'NETWORK_ERROR',
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let msg = `Gagal membuka file bukti (${response.status}).`;
    if (text.trim()) {
      try {
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // Ignore parse error
      }
    }
    throw new ApiError(response.status, msg);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const contentType =
    response.headers.get('Content-Type') || blob.type || 'application/octet-stream';
  return { blob, objectUrl, contentType };
}

export async function proofFileToPdfImageData(
  proof: PaymentProofRecord,
): Promise<ProofPdfImageData> {
  const scopeLabel = formatProofScopeBadge(proof);
  if (proof.contentType === 'application/pdf') {
    return {
      scopeLabel,
      fileName: proof.fileName,
      caption: proof.caption || undefined,
      contentType: proof.contentType,
    };
  }

  const { objectUrl, contentType } = await fetchPaymentProofFileBlob(proof.id);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal memuat gambar bukti.'));
      img.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth || 800);
    const natH = Math.max(1, img.naturalHeight || 600);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        scopeLabel,
        fileName: proof.fileName,
        caption: proof.caption || undefined,
        contentType,
      };
    }

    const usePng = proof.contentType === 'image/png' || contentType === 'image/png';
    if (!usePng) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const imageFormat: 'PNG' | 'JPEG' = usePng ? 'PNG' : 'JPEG';
    const imageDataUrl = usePng
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.88);

    return {
      scopeLabel,
      fileName: proof.fileName,
      caption: proof.caption || undefined,
      contentType,
      imageDataUrl,
      imageFormat,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
