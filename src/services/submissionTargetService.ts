import type {
  SubmissionTargetRecord,
  SubmissionTargetStatus,
} from '@/src/types/form';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  createRealtimeSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';

export interface MyFormTargetState {
  activeTarget: SubmissionTargetRecord | null;
  latestCompletedTarget: SubmissionTargetRecord | null;
}

export const SUBMISSION_TARGET_STATUS_META: Record<
  SubmissionTargetStatus,
  { label: string; textClass: string }
> = {
  in_progress: {
    label: 'In Progress',
    textClass: 'text-brand-700',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-emerald-700',
  },
  overdue: {
    label: 'Overdue',
    textClass: 'text-red-600',
  },
  completed_late: {
    label: 'Completed Late',
    textClass: 'text-amber-700',
  },
  cancelled: {
    label: 'Dibatalkan',
    textClass: 'text-slate-500',
  },
};

export function subscribeMySubmissionTargets(
  userId: string,
  onData: (targets: SubmissionTargetRecord[]) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `submission-targets:mine:${userId}`,
    async () => {
      const res = await apiFetch<{ targets: SubmissionTargetRecord[] }>(
        '/api/submission-targets/mine',
      );
      return hydrateTimestamps(res.targets ?? []);
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) return;
      console.error('Failed loading submission targets:', error);
    },
  );
}

export function subscribeMyFormSubmissionTarget(
  formId: string,
  _userId: string,
  onData: (state: MyFormTargetState) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `my-submission-target:${formId}`,
    async () => {
      const res = await apiFetch<MyFormTargetState>(
        `/api/forms/${encodeURIComponent(formId)}/my-submission-target`,
      );
      return {
        activeTarget: res.activeTarget ? hydrateTimestamps(res.activeTarget) : null,
        latestCompletedTarget: res.latestCompletedTarget
          ? hydrateTimestamps(res.latestCompletedTarget)
          : null,
      };
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) return;
      console.error('Failed loading form submission target:', error);
    },
  );
}

export function subscribeFormSubmissionTargets(
  formId: string,
  onData: (targets: SubmissionTargetRecord[]) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(formId)}/submission-targets`
    : `/api/forms/${encodeURIComponent(formId)}/submission-targets`;

  const topic = shareToken
    ? `shared-submission-targets:${shareToken}:${formId}`
    : `submission-targets:form:${formId}`;

  return createRealtimeSubscription(
    topic,
    async () => {
      const res = await apiFetch<{ targets: SubmissionTargetRecord[] }>(endpoint, {
        authMode: shareToken ? 'optional' : 'required',
      });
      return hydrateTimestamps(res.targets ?? []);
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (isPermissionDeniedError(error) && onPermissionDenied) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading form submission targets:', error);
    },
    shareToken ? { shareToken } : undefined,
  );
}

export async function createSubmissionTarget(input: {
  formId: string;
  userId: string;
  userName: string;
  targetQuantity: number;
  deadlineAt?: string | null;
}): Promise<SubmissionTargetRecord> {
  const res = await apiFetch<{ target: SubmissionTargetRecord }>(
    `/api/forms/${encodeURIComponent(input.formId)}/submission-targets`,
    {
      method: 'POST',
      body: {
        userName: input.userName,
        targetQuantity: input.targetQuantity,
        deadlineAt: input.deadlineAt ?? null,
      },
    },
  );
  notifyTopic(
    `my-submission-target:${input.formId}`,
    `submission-targets:mine:${input.userId}`,
    `submission-targets:form:${input.formId}`,
  );
  return hydrateTimestamps(res.target);
}

export async function updateSubmissionTarget(input: {
  targetId: string;
  formId: string;
  userId: string;
  targetQuantity: number;
  deadlineAt?: string | null;
}): Promise<SubmissionTargetRecord> {
  const res = await apiFetch<{ target: SubmissionTargetRecord }>(
    `/api/submission-targets/${encodeURIComponent(input.targetId)}`,
    {
      method: 'PATCH',
      body: {
        targetQuantity: input.targetQuantity,
        ...(input.deadlineAt !== undefined ? { deadlineAt: input.deadlineAt } : {}),
      },
    },
  );
  notifyTopic(
    `my-submission-target:${input.formId}`,
    `submission-targets:mine:${input.userId}`,
    `submission-targets:form:${input.formId}`,
    'notifications:mine',
  );
  return hydrateTimestamps(res.target);
}

export async function cancelSubmissionTarget(input: {
  targetId: string;
  formId: string;
  userId: string;
}): Promise<SubmissionTargetRecord> {
  const res = await apiFetch<{ target: SubmissionTargetRecord }>(
    `/api/submission-targets/${encodeURIComponent(input.targetId)}/cancel`,
    {
      method: 'POST',
    },
  );
  notifyTopic(
    `my-submission-target:${input.formId}`,
    `submission-targets:mine:${input.userId}`,
    `submission-targets:form:${input.formId}`,
  );
  return hydrateTimestamps(res.target);
}
