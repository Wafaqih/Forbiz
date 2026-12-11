import type { SubmissionRecord } from '@/src/types/form';
import {
  hydrateTimestamps,
  type CompatTimestamp as Timestamp,
  type Unsubscribe,
} from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  createRealtimeSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';
import { CUSTOM_CONDITION_NOTE_MAX } from '@/src/utils/customCondition';

export type LiveSheetAccessMode = 'public' | 'client' | 'partner';

export interface LiveSheetSecret {
  formId: string;
  ownerId: string;
  activeShareToken: string;
  active: boolean;
  clientShareToken?: string | null;
  clientActive?: boolean;
  partnerShareToken?: string | null;
  partnerActive?: boolean;
  accessMode?: LiveSheetAccessMode;
  updatedAt: Timestamp;
}

export interface LiveSheetShare {
  shareToken: string;
  formId: string;
  ownerId: string;
  formTitle: string;
  active: boolean;
  accessMode?: LiveSheetAccessMode;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function resolveShareAccessMode(mode?: string): LiveSheetAccessMode {
  if (mode === 'client') return 'client';
  if (mode === 'partner') return 'partner';
  return 'public';
}

export function subscribeLiveSheetSecret(
  formId: string,
  onData: (secret: LiveSheetSecret | null) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `live-sheet-secret:${formId}`,
    async () => {
      const res = await apiFetch<{ secret: LiveSheetSecret | null }>(
        `/api/live-sheets/${encodeURIComponent(formId)}/secret`,
      );
      return res.secret ? hydrateTimestamps(res.secret) : null;
    },
    onData,
  );
}

export async function enableLiveSheetShare(input: {
  formId: string;
  ownerId: string;
  formTitle: string;
  existingSecret: LiveSheetSecret | null;
  target?: LiveSheetAccessMode;
  accessMode?: LiveSheetAccessMode;
  takeItemListId?: string | null;
  takeItemFormId?: string;
}): Promise<string> {
  const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(
    0,
    150,
  );
  const target = resolveShareAccessMode(input.target ?? input.accessMode);

  const res = await apiFetch<{ shareToken: string }>(
    `/api/live-sheets/${encodeURIComponent(input.formId)}/enable`,
    {
      method: 'POST',
      body: {
        formTitle: cleanTitle,
        target,
      },
    },
  );

  notifyTopic(`live-sheet-secret:${input.formId}`);
  return res.shareToken;
}

export async function updateLiveSheetShareAccessMode(input: {
  formId: string;
  ownerId: string;
  formTitle: string;
  existingSecret: LiveSheetSecret;
  accessMode: LiveSheetAccessMode;
  takeItemListId?: string | null;
  takeItemFormId?: string;
}): Promise<void> {
  const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(
    0,
    150,
  );

  await apiFetch<{ ok: true }>(
    `/api/live-sheets/${encodeURIComponent(input.formId)}/access-mode`,
    {
      method: 'PUT',
      body: {
        formTitle: cleanTitle,
        accessMode: input.accessMode,
      },
    },
  );

  notifyTopic(`live-sheet-secret:${input.formId}`);
}

export async function disableLiveSheetShare(input: {
  formId: string;
  existingSecret: LiveSheetSecret;
  target?: LiveSheetAccessMode;
}): Promise<void> {
  const target = resolveShareAccessMode(input.target);
  await apiFetch<{ ok: true }>(
    `/api/live-sheets/${encodeURIComponent(input.formId)}/disable`,
    {
      method: 'POST',
      body: { target },
    },
  );

  notifyTopic(`live-sheet-secret:${input.formId}`);
}

export async function regenerateLiveSheetShare(input: {
  formId: string;
  ownerId: string;
  formTitle: string;
  oldToken?: string;
  target?: LiveSheetAccessMode;
  accessMode?: LiveSheetAccessMode;
  takeItemListId?: string | null;
  takeItemFormId?: string;
}): Promise<string> {
  const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(
    0,
    150,
  );
  const target = resolveShareAccessMode(input.target ?? input.accessMode);

  const res = await apiFetch<{ shareToken: string }>(
    `/api/live-sheets/${encodeURIComponent(input.formId)}/regenerate`,
    {
      method: 'POST',
      body: {
        formTitle: cleanTitle,
        target,
      },
    },
  );

  notifyTopic(`live-sheet-secret:${input.formId}`);
  return res.shareToken;
}

export async function getSharedLiveSheetInfo(
  shareToken: string,
): Promise<{ state: 'ok'; share: LiveSheetShare } | { state: 'invalid' }> {
  try {
    const res = await apiFetch<
      { state: 'ok'; share: LiveSheetShare } | { state: 'invalid' }
    >(`/api/shared-sheets/${encodeURIComponent(shareToken)}`, {
      authMode: 'none',
    });
    if (res.state !== 'ok') {
      return { state: 'invalid' };
    }
    return {
      state: 'ok',
      share: hydrateTimestamps(res.share),
    };
  } catch (error) {
    if (
      isPermissionDeniedError(error) ||
      (error instanceof ApiError && error.status === 404)
    ) {
      return { state: 'invalid' };
    }
    throw error;
  }
}

export async function registerSharedLiveSheetViewer(
  share: LiveSheetShare,
  _uid: string,
): Promise<boolean> {
  try {
    const res = await apiFetch<{ ok: boolean }>(
      `/api/shared-sheets/${encodeURIComponent(share.shareToken)}/join`,
      { method: 'POST' },
    );
    return Boolean(res.ok);
  } catch (error) {
    if (
      isPermissionDeniedError(error) ||
      (error instanceof ApiError && (error.status === 404 || error.status === 401))
    ) {
      return false;
    }
    throw error;
  }
}

export async function joinSharedLiveSheet(
  shareToken: string,
  uid: string,
): Promise<{ state: 'ok'; share: LiveSheetShare } | { state: 'invalid' }> {
  const info = await getSharedLiveSheetInfo(shareToken);
  if (info.state !== 'ok') {
    return { state: 'invalid' };
  }
  const ok = await registerSharedLiveSheetViewer(info.share, uid);
  return ok ? info : { state: 'invalid' };
}

export function subscribeSharedLiveSheetStatus(
  shareToken: string,
  onRevoked: () => void,
  onUpdate?: (share: LiveSheetShare) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `shared-sheet-status:${shareToken}`,
    () => getSharedLiveSheetInfo(shareToken),
    (res) => {
      if (res.state !== 'ok' || !res.share.active) {
        onRevoked();
        return;
      }
      onUpdate?.(res.share);
    },
    () => {
      onRevoked();
    },
    { shareToken },
  );
}

export function subscribeSharedFormSubmissions(
  shareToken: string,
  formId: string,
  onData: (submissions: SubmissionRecord[]) => void,
  onRevoked: () => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `shared-submissions:${shareToken}:${formId}`,
    async () => {
      const res = await apiFetch<{ submissions: SubmissionRecord[] }>(
        `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(formId)}/submissions`,
        { authMode: 'optional' },
      );
      const items = hydrateTimestamps(res.submissions ?? []);
      items.sort((a, b) => {
        const aTime = a.submittedAt?.toMillis?.() ?? 0;
        const bTime = b.submittedAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      return items;
    },
    onData,
    (error) => {
      if (
        isPermissionDeniedError(error) ||
        (error instanceof ApiError && (error.status === 401 || error.status === 404))
      ) {
        onRevoked();
        return;
      }
      console.error('Failed loading shared live sheet submissions:', error);
    },
    { shareToken },
  );
}

export async function updateSharedSubmissionApproval(
  shareToken: string,
  submissionId: string,
  input: {
    decision: 'approved' | 'revision' | 'rejected';
    note?: string;
    stageId?: string;
  },
): Promise<SubmissionRecord> {
  const res = await apiFetch<{ submission: SubmissionRecord }>(
    `/api/shared-sheets/${encodeURIComponent(shareToken)}/submissions/${encodeURIComponent(submissionId)}/approval`,
    {
      method: 'PATCH',
      authMode: 'optional',
      body: {
        decision: input.decision,
        note: (input.note ?? '').trim().slice(0, 500),
        ...(input.stageId ? { stageId: input.stageId } : {}),
      },
    },
  );
  const hydrated = hydrateTimestamps(res.submission);
  notifyTopic(
    `shared-submissions:${shareToken}:${hydrated.formId}`,
    `submissions:form:${hydrated.formId}`,
    'submissions:form',
    'submissions:mine',
    'forms:mine',
  );
  return hydrated;
}

export async function bulkUpdateSharedSubmissionApproval(
  shareToken: string,
  input: {
    submissionIds: string[];
    decision: 'approved' | 'revision' | 'rejected';
    note?: string;
    stageId?: string;
  },
): Promise<{
  updated: SubmissionRecord[];
  failed: { submissionId: string; message: string }[];
}> {
  const res = await apiFetch<{
    updated: SubmissionRecord[];
    failed: { submissionId: string; message: string }[];
  }>(`/api/shared-sheets/${encodeURIComponent(shareToken)}/submissions/bulk-approval`, {
    method: 'PATCH',
    authMode: 'optional',
    body: {
      submissionIds: input.submissionIds,
      decision: input.decision,
      note: (input.note ?? '').trim().slice(0, 500),
      ...(input.stageId ? { stageId: input.stageId } : {}),
    },
  });
  const hydrated = (res.updated ?? []).map((item) => hydrateTimestamps(item));
  if (hydrated.length > 0) {
    const sharedTopics = Array.from(
      new Set(hydrated.map((item) => `shared-submissions:${shareToken}:${item.formId}`)),
    );
    const formTopics = Array.from(
      new Set(hydrated.map((item) => `submissions:form:${item.formId}`)),
    );
    notifyTopic(
      ...sharedTopics,
      ...formTopics,
      'submissions:form',
      'submissions:mine',
      'forms:mine',
    );
  }
  return {
    updated: hydrated,
    failed: res.failed ?? [],
  };
}

export async function applySharedSubmissionsCustomCondition(
  shareToken: string,
  input: {
    submissionIds: string[];
    conditionId: string | null;
    note?: string;
  },
): Promise<SubmissionRecord[]> {
  const res = await apiFetch<{ submissions: SubmissionRecord[] }>(
    `/api/shared-sheets/${encodeURIComponent(shareToken)}/submissions/custom-condition`,
    {
      method: 'PATCH',
      authMode: 'optional',
      body: {
        submissionIds: input.submissionIds,
        conditionId: input.conditionId ?? null,
        note: (input.note ?? '').trim().slice(0, CUSTOM_CONDITION_NOTE_MAX),
      },
    },
  );
  const hydrated = (res.submissions ?? []).map((item) => hydrateTimestamps(item));
  if (hydrated.length > 0) {
    const sharedTopics = Array.from(
      new Set(hydrated.map((item) => `shared-submissions:${shareToken}:${item.formId}`)),
    );
    const formTopics = Array.from(
      new Set(hydrated.map((item) => `submissions:form:${item.formId}`)),
    );
    notifyTopic(...sharedTopics, ...formTopics, 'submissions:form');
  }
  return hydrated;
}
