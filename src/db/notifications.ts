import crypto from 'node:crypto';
import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { PLAN_DEFINITIONS, type PlanTier } from '../config/plans.ts';
import { broadcastTopics } from '../realtime/sseHub.ts';
import type { NotificationCategory } from '../types/notification.ts';
import {
  AppHttpError,
  isAppHttpError,
  isSafeId,
  isTransientDbError,
  withDbRetry,
} from './errors.ts';
import { db } from './index.ts';
import {
  notifications,
  takeItemLists,
  takeItems,
  userSubscriptions,
} from './schema.ts';

import { maybeSyncStorageAlertsForUser } from '../lib/storageMonitor.ts';

const VALID_CATEGORIES = new Set<NotificationCategory>([
  'recap',
  'team',
  'take_item',
  'billing',
  'approvement',
  'submission_target',
  'system',
]);

const TIME_SYNC_TTL_MS = 30_000;
const lastTimeSyncAt = new Map<string, number>();

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

function sanitizeInternalLink(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  return trimmed.slice(0, 200);
}

export function serializeNotification(row: typeof notifications.$inferSelect) {
  return {
    id: row.id,
    userId: row.userId,
    category: (VALID_CATEGORIES.has(row.category as NotificationCategory)
      ? row.category
      : 'recap') as NotificationCategory,
    title: row.title,
    message: row.message,
    link: row.link || '/',
    isRead: Boolean(row.isRead),
    createdAt: row.createdAt.toISOString(),
  };
}

export interface CreateNotificationInput {
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  link?: string;
  eventKey?: string | null;
}

export async function createNotificationDb(
  input: CreateNotificationInput,
): Promise<boolean> {
  if (!isSafeId(input.userId)) return false;
  if (!VALID_CATEGORIES.has(input.category)) return false;

  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanMessage = input.message.trim().slice(0, 300);
  if (!cleanTitle || !cleanMessage) return false;

  const cleanLink = sanitizeInternalLink(input.link);
  const cleanEventKey =
    typeof input.eventKey === 'string' && input.eventKey.trim()
      ? input.eventKey.trim().slice(0, 160)
      : null;

  try {
    if (cleanEventKey) {
      const existing = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, input.userId),
            eq(notifications.eventKey, cleanEventKey),
          ),
        )
        .limit(1);

      if (existing[0]) {
        return false;
      }
    }

    await db.insert(notifications).values({
      id: generateId(),
      userId: input.userId,
      category: input.category,
      eventKey: cleanEventKey,
      title: cleanTitle,
      message: cleanMessage,
      link: cleanLink,
      isRead: false,
      createdAt: new Date(),
    });

    broadcastTopics(`notifications:${input.userId}`);
    return true;
  } catch (error) {
    console.error('Failed creating notification:', error);
    return false;
  }
}

export async function createNotificationsBatchDb(
  items: CreateNotificationInput[],
): Promise<void> {
  if (items.length === 0) return;
  await Promise.all(items.map((item) => createNotificationDb(item)));
}

function formatShortIndonesianDate(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export async function syncTimeBasedNotificationsForUserDb(
  userId: string,
): Promise<void> {
  if (!isSafeId(userId)) return;

  const nowMs = Date.now();
  const prevSync = lastTimeSyncAt.get(userId) ?? 0;
  if (nowMs - prevSync < TIME_SYNC_TTL_MS) {
    return;
  }
  lastTimeSyncAt.set(userId, nowMs);

  const now = new Date(nowMs);
  const takeWindowEnd = new Date(nowMs + 3 * 60_000);

  try {
    // 1) Take Item reservations expiring within 3 minutes
    const expiringItems = await db
      .select({
        itemId: takeItems.id,
        label: takeItems.label,
        takenUntil: takeItems.takenUntil,
        listId: takeItemLists.id,
        listTitle: takeItemLists.title,
      })
      .from(takeItems)
      .innerJoin(takeItemLists, eq(takeItems.listId, takeItemLists.id))
      .where(
        and(
          eq(takeItems.takenBy, userId),
          eq(takeItems.status, 'reserved'),
          gt(takeItems.takenUntil, now),
          lte(takeItems.takenUntil, takeWindowEnd),
        ),
      )
      .limit(10);

    for (const row of expiringItems) {
      if (!row.takenUntil) continue;
      const minsLeft = Math.max(
        1,
        Math.ceil((row.takenUntil.getTime() - nowMs) / 60_000),
      );
      await createNotificationDb({
        userId,
        category: 'take_item',
        eventKey: `take_expiring:${row.itemId}:${row.takenUntil.getTime()}`,
        title: 'Reservasi item hampir berakhir',
        message: `Item "${row.label}" pada "${row.listTitle}" akan dilepas dalam ±${minsLeft} menit jika formulir belum dikirim.`,
        link: `/take/${row.listId}`,
      });
    }

    // 2) Subscription expiring within 3 days
    const subRows = await db
      .select()
      .from(userSubscriptions)
      .where(eq(userSubscriptions.uid, userId))
      .limit(1);

    const sub = subRows[0];
    if (
      sub &&
      !sub.isPermanentAgency &&
      (sub.planTier === 'pic' ||
        sub.planTier === 'creator' ||
        sub.planTier === 'agency') &&
      sub.planExpiresAt
    ) {
      const remainingMs = sub.planExpiresAt.getTime() - nowMs;
      if (remainingMs > 0 && remainingMs <= 3 * 24 * 60 * 60 * 1000) {
        const tier: PlanTier = sub.planTier;
        const planName = PLAN_DEFINITIONS[tier].name;
        const dateKey = sub.planExpiresAt.toISOString().slice(0, 10);
        await createNotificationDb({
          userId,
          category: 'billing',
          eventKey: `billing_expiring:${tier}:${dateKey}`,
          title: 'Masa aktif paket segera berakhir',
          message: `${planName} Anda akan berakhir pada ${formatShortIndonesianDate(sub.planExpiresAt)}.`,
          link: '/account',
        });
      }
    }

    // 3) Storage capacity alerts for configured admin accounts (e.g. forbuzzers@gmail.com)
    await maybeSyncStorageAlertsForUser(userId);

    // 4) Overdue submission targets for this user
    const { syncOverdueSubmissionTargetsDb } = await import('./submissionTargets.ts');
    await syncOverdueSubmissionTargetsDb({ userId });
  } catch (error) {
    lastTimeSyncAt.delete(userId);
    if (isTransientDbError(error)) {
      console.warn(
        'Transient DB error syncing time-based notifications:',
        error instanceof Error ? error.message : error,
      );
    } else {
      console.error('Failed syncing time-based notifications:', error);
    }
  }
}

export async function listUserNotificationsDb(userId: string, limit = 40) {
  await syncTimeBasedNotificationsForUserDb(userId);
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  try {
    const [rows, countRows] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(safeLimit),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(eq(notifications.userId, userId), eq(notifications.isRead, false)),
        ),
    ]);

    return {
      notifications: rows.map(serializeNotification),
      unreadCount: countRows[0]?.count ?? 0,
    };
  } catch (error) {
    if (isTransientDbError(error)) {
      console.warn(
        'Transient DB error in listUserNotificationsDb:',
        error instanceof Error ? error.message : error,
      );
    } else {
      console.error('Database query failed in listUserNotificationsDb:', error);
    }
    throw new Error('Gagal memuat notifikasi.', { cause: error });
  }
}

export async function getUnreadNotificationCountDb(userId: string): Promise<number> {
  await syncTimeBasedNotificationsForUserDb(userId);
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), eq(notifications.isRead, false)),
      );
    return rows[0]?.count ?? 0;
  } catch (error) {
    if (isTransientDbError(error)) {
      console.warn(
        'Transient DB error in getUnreadNotificationCountDb:',
        error instanceof Error ? error.message : error,
      );
    } else {
      console.error('Database query failed in getUnreadNotificationCountDb:', error);
    }
    throw new Error('Gagal memuat jumlah notifikasi.', { cause: error });
  }
}

export async function markNotificationReadDb(
  userId: string,
  notificationId: string,
): Promise<void> {
  if (!isSafeId(notificationId)) {
    throw new AppHttpError(400, 'ID notifikasi tidak valid.');
  }
  try {
    await withDbRetry(() =>
      db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(
            eq(notifications.id, notificationId),
            eq(notifications.userId, userId),
          ),
        ),
    );
    broadcastTopics(`notifications:${userId}`);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    if (isTransientDbError(error)) {
      console.warn(
        'Transient DB error in markNotificationReadDb:',
        error instanceof Error ? error.message : error,
      );
    } else {
      console.error('Database query failed in markNotificationReadDb:', error);
    }
    throw new Error('Gagal menandai notifikasi telah dibaca.', { cause: error });
  }
}

export async function markAllNotificationsReadDb(userId: string): Promise<void> {
  try {
    await withDbRetry(() =>
      db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(eq(notifications.userId, userId), eq(notifications.isRead, false)),
        ),
    );
    broadcastTopics(`notifications:${userId}`);
  } catch (error) {
    if (isTransientDbError(error)) {
      console.warn(
        'Transient DB error in markAllNotificationsReadDb:',
        error instanceof Error ? error.message : error,
      );
    } else {
      console.error('Database query failed in markAllNotificationsReadDb:', error);
    }
    throw new Error('Gagal menandai semua notifikasi telah dibaca.', {
      cause: error,
    });
  }
}
