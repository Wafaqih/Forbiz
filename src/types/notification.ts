import type { CompatTimestamp } from './timestamp.ts';

export type NotificationCategory = 'recap' | 'team' | 'take_item' | 'billing' | 'system';

export interface AppNotification {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  createdAt: CompatTimestamp;
}
