import type { AppNotification } from '@/src/types/notification';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  apiFetch,
  createRealtimeSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';

export interface NotificationFeedPayload {
  notifications: AppNotification[];
  unreadCount: number;
}

export function subscribeUserNotifications(
  uid: string,
  onData: (payload: NotificationFeedPayload) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    ['notifications:mine', `notifications:mine:${uid}`],
    async () => {
      const res = await apiFetch<{
        notifications: AppNotification[];
        unreadCount: number;
      }>('/api/notifications?limit=40');
      const items = hydrateTimestamps(res.notifications ?? []);
      return {
        notifications: items,
        unreadCount: typeof res.unreadCount === 'number' ? res.unreadCount : 0,
      };
    },
    onData,
    undefined,
    { fallbackIntervalMs: 30_000 },
  );
}

export async function markNotificationRead(
  notificationId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'POST' },
  );
  notifyTopic('notifications:mine');
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch<{ ok: true }>('/api/notifications/read-all', {
    method: 'POST',
  });
  notifyTopic('notifications:mine');
}
