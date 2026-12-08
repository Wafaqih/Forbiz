import type { TakeItem, TakeItemList } from '@/src/types/form';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  createRealtimeSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';

export const TAKE_LIST_TITLE_MAX_LENGTH = 200;
export const TAKE_LIST_DESC_MAX_LENGTH = 500;
export const TAKE_ITEM_LABEL_MAX_LENGTH = 200;
export const TAKE_ITEM_MAX_PER_SUBMISSION = 15;

let serverClockOffsetMs = 0;
let lastClockSyncAtMs = 0;
const CLOCK_SYNC_TTL_MS = 5 * 60_000;

async function syncServerClockOffsetMs(): Promise<void> {
  const localNow = Date.now();
  if (lastClockSyncAtMs > 0 && localNow - lastClockSyncAtMs < CLOCK_SYNC_TTL_MS) {
    return;
  }
  try {
    const startedAt = Date.now();
    const res = await fetch('/api/cloudinary/status', {
      method: 'HEAD',
      cache: 'no-store',
    });
    const finishedAt = Date.now();
    const dateHeader = res.headers.get('Date');
    if (dateHeader) {
      const serverMs = Date.parse(dateHeader);
      if (Number.isFinite(serverMs)) {
        const midpoint = Math.round((startedAt + finishedAt) / 2);
        serverClockOffsetMs = serverMs - midpoint;
        lastClockSyncAtMs = finishedAt;
      }
    }
  } catch {
    // Fallback gracefully to local clock offset
  }
}

export function getEstimatedServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function subscribeUserTakeItemLists(
  ownerId: string,
  onData: (lists: TakeItemList[]) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    ['take-items:mine', `take-items:mine:${ownerId}`],
    async () => {
      const res = await apiFetch<{ lists: TakeItemList[] }>('/api/take-items/mine');
      const lists = hydrateTimestamps(res.lists ?? []);
      lists.sort((a, b) => {
        const aTime = a.updatedAt?.toMillis?.() ?? 0;
        const bTime = b.updatedAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      return lists;
    },
    onData,
  );
}

export function subscribeTakeItemList(
  listId: string,
  onData: (list: TakeItemList | null) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
  allowGuest = false,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/take-items/${encodeURIComponent(listId)}`
    : `/api/take-items/${encodeURIComponent(listId)}`;

  return createRealtimeSubscription(
    `take-item:${listId}`,
    async () => {
      const res = await apiFetch<{ list: TakeItemList | null }>(endpoint, {
        authMode: shareToken || allowGuest ? 'optional' : 'required',
      });
      return res.list ? hydrateTimestamps(res.list) : null;
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (
        (isPermissionDeniedError(error) ||
          (error instanceof ApiError && error.status === 404 && Boolean(shareToken))) &&
        onPermissionDenied
      ) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading take item list:', error);
    },
    { shareToken, allowGuest },
  );
}

export function subscribeTakeItems(
  listId: string,
  onData: (items: TakeItem[]) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
  allowGuest = false,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/take-items/${encodeURIComponent(listId)}/items`
    : `/api/take-items/${encodeURIComponent(listId)}/items`;

  return createRealtimeSubscription(
    [`take-item:${listId}:items`, 'take-item:items'],
    async () => {
      void syncServerClockOffsetMs();
      const res = await apiFetch<{ items: TakeItem[] }>(endpoint, {
        authMode: shareToken || allowGuest ? 'optional' : 'required',
      });
      const items = hydrateTimestamps(res.items ?? []);
      items.sort((a, b) => a.order - b.order);
      return items;
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (
        (isPermissionDeniedError(error) ||
          (error instanceof ApiError && error.status === 404 && Boolean(shareToken))) &&
        onPermissionDenied
      ) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading take items:', error);
    },
    { shareToken, allowGuest },
  );
}

export async function createTakeItemList(
  ownerId: string,
  ownerName: string,
  initialTitle?: string,
  listMode: 'exclusive' | 'multi_claim' = 'exclusive',
): Promise<string> {
  const cleanTitle = (initialTitle?.trim() || 'Daftar Item').slice(
    0,
    TAKE_LIST_TITLE_MAX_LENGTH,
  );
  const cleanOwnerName = (ownerName.trim() || 'Pengguna').slice(0, 80);

  const res = await apiFetch<{ id: string }>('/api/take-items', {
    method: 'POST',
    body: {
      ownerName: cleanOwnerName,
      initialTitle: cleanTitle,
      listMode,
    },
  });

  notifyTopic('take-items:mine', `take-items:mine:${ownerId}`);
  return res.id;
}

export async function updateTakeItemList(
  listId: string,
  input: {
    title: string;
    description: string;
    listMode?: 'exclusive' | 'multi_claim';
  },
): Promise<void> {
  const cleanTitle = (input.title.trim() || 'Daftar Item').slice(
    0,
    TAKE_LIST_TITLE_MAX_LENGTH,
  );
  const cleanDescription = input.description.slice(0, TAKE_LIST_DESC_MAX_LENGTH);

  await apiFetch<{ ok: true }>(`/api/take-items/${encodeURIComponent(listId)}`, {
    method: 'PUT',
    body: {
      title: cleanTitle,
      description: cleanDescription,
      listMode: input.listMode ?? 'exclusive',
      reservationDurationMinutes: 0,
    },
  });

  notifyTopic(`take-item:${listId}`, 'take-items:mine');
}

export async function updateTakeItemConfig(
  listId: string,
  itemId: string,
  input: {
    totalStock?: number | null;
    maxPerUser?: number | null;
  },
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/take-items/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}/config`,
    {
      method: 'PUT',
      body: input,
    },
  );
  notifyTopic(`take-item:${listId}:items`, 'take-item:items');
}

export async function claimMultiTakeItem(input: {
  listId: string;
  itemId: string;
  userId: string;
  userName: string;
  quantity: number;
}): Promise<void> {
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);
  await apiFetch<{ ok: true }>(
    `/api/take-items/${encodeURIComponent(input.listId)}/items/${encodeURIComponent(input.itemId)}/claim-multi`,
    {
      method: 'POST',
      body: {
        userName: cleanUserName,
        quantity: input.quantity,
      },
    },
  );
  notifyTopic(`take-item:${input.listId}:items`, 'take-item:items');
}

export async function releaseMultiTakeItem(input: {
  listId: string;
  itemId: string;
}): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/take-items/${encodeURIComponent(input.listId)}/items/${encodeURIComponent(input.itemId)}/release-multi`,
    {
      method: 'POST',
    },
  );
  notifyTopic(`take-item:${input.listId}:items`, 'take-item:items');
}

export async function deleteTakeItemListWithItems(listId: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/take-items/${encodeURIComponent(listId)}`, {
    method: 'DELETE',
  });
  notifyTopic(`take-item:${listId}`, 'take-items:mine');
}

export async function addTakeItems(
  listId: string,
  labels: string[],
  startOrder: number,
  options?: { isImport?: boolean },
): Promise<void> {
  const cleanLabels = labels
    .map((label) => label.trim().slice(0, TAKE_ITEM_LABEL_MAX_LENGTH))
    .filter((label) => label.length > 0);

  if (cleanLabels.length === 0) return;

  await apiFetch<{ ok: true }>(
    `/api/take-items/${encodeURIComponent(listId)}/items`,
    {
      method: 'POST',
      body: {
        labels: cleanLabels,
        startOrder,
        ...(options?.isImport ? { isImport: true } : {}),
      },
    },
  );

  notifyTopic(`take-item:${listId}:items`, 'take-item:items');
}

export async function updateTakeItemLabel(
  listId: string,
  itemId: string,
  label: string,
): Promise<void> {
  const cleanLabel = label.trim().slice(0, TAKE_ITEM_LABEL_MAX_LENGTH);
  if (!cleanLabel) return;

  await apiFetch<{ ok: true }>(
    `/api/take-items/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}/label`,
    {
      method: 'PUT',
      body: { label: cleanLabel },
    },
  );

  notifyTopic(`take-item:${listId}:items`, 'take-item:items');
}

export async function deleteTakeItem(
  listId: string,
  itemId: string,
): Promise<void> {
  const res = await apiFetch<{
    ok: true;
    updatedTargets?: TakeItemTargetUpdateSummary[];
  }>(
    `/api/take-items/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
  );

  const updatedTargets = res.updatedTargets ?? [];
  const targetTopics = updatedTargets.flatMap((t) => [
    `my-submission-target:${t.formId}`,
    `submission-targets:form:${t.formId}`,
  ]);

  notifyTopic(`take-item:${listId}:items`, 'take-item:items', ...targetTopics);
}

export async function ownerReleaseTakeItem(
  listId: string,
  itemId: string,
): Promise<void> {
  const res = await apiFetch<{
    ok: true;
    updatedTargets?: TakeItemTargetUpdateSummary[];
  }>(
    `/api/take-items/${encodeURIComponent(listId)}/items/${encodeURIComponent(itemId)}/owner-release`,
    { method: 'POST' },
  );

  const updatedTargets = res.updatedTargets ?? [];
  const targetTopics = updatedTargets.flatMap((t) => [
    `my-submission-target:${t.formId}`,
    `submission-targets:form:${t.formId}`,
  ]);

  notifyTopic(`take-item:${listId}:items`, 'take-item:items', ...targetTopics);
}

export function isTakeItemAvailableAt(item: TakeItem, nowMs: number): boolean {
  if (item.status === 'available') return true;
  if (item.status === 'reserved' && item.takenUntil) {
    return item.takenUntil.toMillis() < nowMs;
  }
  return false;
}

export function isTakeItemTakenByUser(
  item: TakeItem,
  uid: string,
  nowMs: number,
): boolean {
  if (item.status !== 'reserved' || item.takenBy !== uid) return false;
  if (!item.takenUntil) return true;
  return item.takenUntil.toMillis() >= nowMs;
}

export interface TakeItemTargetUpdateSummary {
  formId: string;
  formTitle: string;
  targetQuantity: number;
  action: 'created' | 'incremented' | 'decremented' | 'cancelled';
}

export async function takeItemFromList(input: {
  listId: string;
  itemId: string;
  userId: string;
  userName: string;
  formId?: string | null;
}): Promise<TakeItemTargetUpdateSummary[]> {
  await syncServerClockOffsetMs();
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);

  const res = await apiFetch<{
    ok: true;
    updatedTargets?: TakeItemTargetUpdateSummary[];
  }>(
    `/api/take-items/${encodeURIComponent(input.listId)}/items/${encodeURIComponent(input.itemId)}/take`,
    {
      method: 'POST',
      body: {
        userName: cleanUserName,
        ...(input.formId ? { formId: input.formId } : {}),
      },
    },
  );

  const updatedTargets = res.updatedTargets ?? [];
  const targetTopics = updatedTargets.flatMap((t) => [
    `my-submission-target:${t.formId}`,
    `submission-targets:form:${t.formId}`,
  ]);
  if (updatedTargets.length > 0) {
    targetTopics.push(`submission-targets:mine:${input.userId}`);
  }

  notifyTopic(`take-item:${input.listId}:items`, 'take-item:items', ...targetTopics);
  return updatedTargets;
}

export async function releaseTakeItem(input: {
  listId: string;
  itemId: string;
  userId: string;
}): Promise<TakeItemTargetUpdateSummary[]> {
  const res = await apiFetch<{
    ok: true;
    updatedTargets?: TakeItemTargetUpdateSummary[];
  }>(
    `/api/take-items/${encodeURIComponent(input.listId)}/items/${encodeURIComponent(input.itemId)}/release`,
    { method: 'POST' },
  );

  const updatedTargets = res.updatedTargets ?? [];
  const targetTopics = updatedTargets.flatMap((t) => [
    `my-submission-target:${t.formId}`,
    `submission-targets:form:${t.formId}`,
  ]);
  if (updatedTargets.length > 0) {
    targetTopics.push(`submission-targets:mine:${input.userId}`);
  }

  notifyTopic(`take-item:${input.listId}:items`, 'take-item:items', ...targetTopics);
  return updatedTargets;
}
