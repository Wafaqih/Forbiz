import type { UploadedFileAnswer } from '@/src/types/form';
import {
  ApiError,
  apiFetch,
  buildSessionHeaders,
  notifyTopic,
} from '@/src/utils/apiClient';

export interface VaultUnlockSession {
  unlockToken: string;
  expiresAt: number;
}

export interface SensitiveVaultLogItem {
  id: string;
  formId: string;
  submissionId: string | null;
  questionId: string | null;
  fileName: string;
  actorUid: string;
  actorEmail: string;
  action: 'view' | 'download' | 'unlock_failed' | 'password_set' | 'password_reset';
  ipAddress: string;
  createdAt: string;
}

// Strict in-memory only store (never persisted to localStorage / sessionStorage).
const inMemoryVaultSessions = new Map<string, VaultUnlockSession>();

export function getInMemoryVaultUnlockSession(formId: string): VaultUnlockSession | null {
  if (!formId) return null;
  const session = inMemoryVaultSessions.get(formId);
  if (!session) return null;
  if (Date.now() >= session.expiresAt) {
    inMemoryVaultSessions.delete(formId);
    return null;
  }
  return session;
}

export function clearInMemoryVaultUnlockSession(formId: string): void {
  if (!formId) return;
  inMemoryVaultSessions.delete(formId);
}

export function clearAllInMemoryVaultUnlockSessions(): void {
  inMemoryVaultSessions.clear();
}

export async function uploadSensitiveSubmissionFile(
  formId: string,
  submissionId: string,
  questionId: string,
  file: File,
): Promise<UploadedFileAnswer> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch('/api/sensitive-files/upload', {
      method: 'POST',
      credentials: 'include',
      headers: buildSessionHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Form-Id': formId,
        'X-Submission-Id': submissionId,
        'X-Question-Id': questionId,
        'X-File-Name': encodeURIComponent(file.name),
        'X-File-Content-Type': file.type || 'application/octet-stream',
      }),
      body: file,
      cache: 'no-store',
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as Partial<UploadedFileAnswer> & {
      error?: string;
    };
    if (!response.ok || !payload.storagePath) {
      throw new Error(
        payload.error || 'Gagal mengenkripsi dan mengunggah sensitif content.',
      );
    }

    return {
      fileName: payload.fileName || file.name,
      fileSize: typeof payload.fileSize === 'number' ? payload.fileSize : file.size,
      contentType: payload.contentType || file.type || 'application/octet-stream',
      storagePath: payload.storagePath,
      downloadURL: '',
      isSensitive: true,
      storageProvider: payload.storageProvider === 'r2' ? 'r2' : 'vault',
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Unggahan sensitif content melebihi batas waktu. Coba lagi.');
    }
    throw error instanceof Error
      ? error
      : new Error('Gagal mengunggah sensitif content.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function setFormSensitiveVaultPassword(
  formId: string,
  input: { newPassword: string; currentPassword?: string },
): Promise<{ hasSensitiveVaultPassword: boolean; sensitiveVaultUpdatedAt: string | null }> {
  const res = await apiFetch<{
    hasSensitiveVaultPassword: boolean;
    sensitiveVaultUpdatedAt: string | null;
  }>(`/api/forms/${encodeURIComponent(formId)}/sensitive-vault/password`, {
    method: 'PUT',
    body: input,
  });
  clearInMemoryVaultUnlockSession(formId);
  notifyTopic(`form:${formId}`, 'forms:mine');
  return res;
}

export async function requestFormSensitiveVaultResetOtp(
  formId: string,
): Promise<{
  ok: boolean;
  maskedEmail: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
}> {
  return apiFetch<{
    ok: boolean;
    maskedEmail: string;
    cooldownSeconds: number;
    expiresInSeconds: number;
  }>(`/api/forms/${encodeURIComponent(formId)}/sensitive-vault/reset/request-otp`, {
    method: 'POST',
  });
}

export async function resetFormSensitiveVaultPassword(
  formId: string,
  input: { otp: string; newPassword: string },
): Promise<{ hasSensitiveVaultPassword: boolean; sensitiveVaultUpdatedAt: string | null }> {
  const res = await apiFetch<{
    hasSensitiveVaultPassword: boolean;
    sensitiveVaultUpdatedAt: string | null;
  }>(`/api/forms/${encodeURIComponent(formId)}/sensitive-vault/reset`, {
    method: 'POST',
    body: input,
  });
  clearInMemoryVaultUnlockSession(formId);
  notifyTopic(`form:${formId}`, 'forms:mine');
  return res;
}

export async function unlockFormSensitiveVault(
  formId: string,
  password: string,
): Promise<VaultUnlockSession> {
  const res = await apiFetch<{
    unlockToken: string;
    expiresAt: number;
    expiresInSeconds: number;
  }>(`/api/forms/${encodeURIComponent(formId)}/sensitive-vault/unlock`, {
    method: 'POST',
    body: { password },
  });
  const session: VaultUnlockSession = {
    unlockToken: res.unlockToken,
    expiresAt: res.expiresAt,
  };
  inMemoryVaultSessions.set(formId, session);
  return session;
}

export async function getSensitiveVaultLogs(
  formId: string,
): Promise<SensitiveVaultLogItem[]> {
  const res = await apiFetch<{ logs: SensitiveVaultLogItem[] }>(
    `/api/forms/${encodeURIComponent(formId)}/sensitive-vault/logs`,
  );
  return res.logs ?? [];
}

export async function fetchDecryptedSensitiveFileBlob(
  formId: string,
  input: { submissionId: string; questionId: string; fileIndex?: number; mode: 'view' | 'download' },
): Promise<{ blob: Blob; fileName: string; contentType: string }> {
  const session = getInMemoryVaultUnlockSession(formId);
  if (!session) {
    throw new ApiError(
      401,
      'Brankas sensitif content terkunci. Masukkan password terlebih dahulu.',
      'VAULT_LOCKED',
    );
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(
      `/api/forms/${encodeURIComponent(formId)}/sensitive-files/access`,
      {
        method: 'POST',
        credentials: 'include',
        headers: buildSessionHeaders({
          'Content-Type': 'application/json',
          'X-Vault-Unlock-Token': session.unlockToken,
        }),
        body: JSON.stringify(input),
        cache: 'no-store',
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      const errJson = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };
      if (response.status === 401 || errJson.code === 'VAULT_LOCKED') {
        clearInMemoryVaultUnlockSession(formId);
        throw new ApiError(
          401,
          errJson.error || 'Sesi brankas telah berakhir. Masukkan password kembali.',
          'VAULT_LOCKED',
        );
      }
      throw new ApiError(
        response.status,
        errJson.error || 'Gagal membuka sensitif content.',
        errJson.code || 'API_ERROR',
      );
    }

    const blob = await response.blob();
    const rawNameHeader = response.headers.get('X-File-Name') || 'sensitif-content';
    let fileName = 'sensitif-content';
    try {
      fileName = decodeURIComponent(rawNameHeader);
    } catch {
      fileName = rawNameHeader;
    }
    const contentType =
      response.headers.get('Content-Type') || blob.type || 'application/octet-stream';

    return { blob, fileName, contentType };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(408, 'Permintaan sensitif content melebihi batas waktu.', 'TIMEOUT');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}
