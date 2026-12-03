import type { DashboardPerformanceSummary } from '@/src/types/dashboard';
import type { FormSummary, SubmissionSummary } from '@/src/types/form';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import { apiFetch, createRealtimeSubscription } from '@/src/utils/apiClient';

export function subscribeDashboardPerformanceSummary(
  uid: string,
  onData: (summary: DashboardPerformanceSummary) => void,
  options?: {
    includeArchived?: boolean;
    onError?: (error: unknown) => void;
  },
): Unsubscribe {
  const includeArchived = Boolean(options?.includeArchived);
  const queryStr = includeArchived ? '?includeArchived=1' : '';

  return createRealtimeSubscription(
    ['dashboard:performance', `dashboard:performance:${uid}`],
    async () => {
      const res = await apiFetch<{ summary: DashboardPerformanceSummary }>(
        `/api/dashboard/performance-summary${queryStr}`,
      );
      return res.summary;
    },
    onData,
    options?.onError,
  );
}

export function subscribeUserForms(
  uid: string,
  onData: (forms: FormSummary[]) => void,
  limitCount?: number,
  excludeArchived = false,
): Unsubscribe {
  const params = new URLSearchParams();
  if (typeof limitCount === 'number' && limitCount > 0) {
    params.set('limit', String(limitCount));
  }
  if (excludeArchived) {
    params.set('excludeArchived', '1');
  }
  const serialized = params.toString();
  const queryStr = serialized ? `?${serialized}` : '';

  return createRealtimeSubscription(
    ['forms:mine', `forms:mine:${uid}`],
    async () => {
      const res = await apiFetch<{ forms: FormSummary[] }>(
        `/api/forms/mine${queryStr}`,
      );
      const items = hydrateTimestamps(res.forms ?? []);
      items.sort((a, b) => {
        const aTime = a.updatedAt?.toMillis?.() ?? 0;
        const bTime = b.updatedAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      return typeof limitCount === 'number' ? items.slice(0, limitCount) : items;
    },
    onData,
  );
}

export function subscribeUserSubmissions(
  uid: string,
  onData: (submissions: SubmissionSummary[]) => void,
  limitCount?: number,
): Unsubscribe {
  const queryStr =
    typeof limitCount === 'number' && limitCount > 0
      ? `?limit=${encodeURIComponent(String(limitCount))}`
      : '';

  return createRealtimeSubscription(
    ['submissions:mine', `submissions:mine:${uid}`],
    async () => {
      const res = await apiFetch<{ submissions: SubmissionSummary[] }>(
        `/api/submissions/mine${queryStr}`,
      );
      const items = hydrateTimestamps(res.submissions ?? []);
      items.sort((a, b) => {
        const aTime = a.submittedAt?.toMillis?.() ?? 0;
        const bTime = b.submittedAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      return typeof limitCount === 'number' ? items.slice(0, limitCount) : items;
    },
    onData,
  );
}
