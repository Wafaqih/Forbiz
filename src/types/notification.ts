import type { CompatTimestamp } from './timestamp.ts';

export type NotificationCategory =
  | 'recap'
  | 'team'
  | 'take_item'
  | 'billing'
  | 'approvement'
  | 'submission_target'
  | 'system';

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
