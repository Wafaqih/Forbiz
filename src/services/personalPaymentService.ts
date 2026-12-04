import type {
  PersonalPaymentCategory,
  PersonalPaymentMode,
  PersonalPaymentRecipient,
  PersonalPaymentRecord,
} from '@/src/types/recap';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  apiFetch,
  createPollingSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';

export const PERSONAL_PAYMENT_CATEGORY_LABELS: Record<
  PersonalPaymentCategory,
  string
> = {
  bonus: 'Bonus',
  reward: 'Reward',
  compensation: 'Kompensasi',
  reimbursement: 'Reimbursement',
  other: 'Lainnya',
};

export function subscribeUserPersonalPayments(
  ownerId: string,
  onData: (payments: PersonalPaymentRecord[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    ['personal-payments:mine', `personal-payments:mine:${ownerId}`],
    async () => {
      const res = await apiFetch<{ payments: PersonalPaymentRecord[] }>(
        '/api/personal-payments/mine',
      );
      const items = hydrateTimestamps(res.payments ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    6000,
  );
}

export async function createPersonalPayment(input: {
  title: string;
  category: PersonalPaymentCategory;
  note?: string;
  paymentMode: PersonalPaymentMode;
  recipients: PersonalPaymentRecipient[];
}): Promise<PersonalPaymentRecord> {
  const res = await apiFetch<{ payment: PersonalPaymentRecord }>(
    '/api/personal-payments',
    {
      method: 'POST',
      body: input,
    },
  );
  notifyTopic('personal-payments:mine', 'earnings:mine');
  return hydrateTimestamps(res.payment);
}

export async function updatePersonalPayment(
  paymentId: string,
  patch: {
    title?: string;
    category?: PersonalPaymentCategory;
    note?: string;
  },
): Promise<PersonalPaymentRecord> {
  const res = await apiFetch<{ payment: PersonalPaymentRecord }>(
    `/api/personal-payments/${encodeURIComponent(paymentId)}`,
    {
      method: 'PATCH',
      body: patch,
    },
  );
  notifyTopic('personal-payments:mine', 'earnings:mine');
  return hydrateTimestamps(res.payment);
}

export async function updatePersonalPaymentRecipients(
  paymentId: string,
  recipients: PersonalPaymentRecipient[],
): Promise<PersonalPaymentRecord> {
  const res = await apiFetch<{ payment: PersonalPaymentRecord }>(
    `/api/personal-payments/${encodeURIComponent(paymentId)}/recipients`,
    {
      method: 'PUT',
      body: { recipients },
    },
  );
  notifyTopic('personal-payments:mine', 'earnings:mine');
  return hydrateTimestamps(res.payment);
}

export async function updatePersonalPaymentCompletion(
  paymentId: string,
  isCompleted: boolean,
): Promise<PersonalPaymentRecord> {
  const res = await apiFetch<{ ok: true; payment: PersonalPaymentRecord }>(
    `/api/personal-payments/${encodeURIComponent(paymentId)}/completion`,
    {
      method: 'PATCH',
      body: { isCompleted: Boolean(isCompleted) },
    },
  );
  notifyTopic('personal-payments:mine');
  return hydrateTimestamps(res.payment);
}

export async function deletePersonalPayment(paymentId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/personal-payments/${encodeURIComponent(paymentId)}`,
    { method: 'DELETE' },
  );
  notifyTopic('personal-payments:mine', 'earnings:mine');
}
