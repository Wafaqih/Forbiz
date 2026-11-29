import crypto from 'node:crypto';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { AppHttpError, isAppHttpError, isSafeId } from './errors.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import {
  forms,
  submissionTargets,
  submissions,
  type SubmissionTargetHistoryEntry,
} from './schema.ts';
import type {
  SubmissionTargetDeadlineMode,
  SubmissionTargetStatus,
} from '../types/form.ts';

export const SUBMISSION_TARGET_DESC_MAX_LENGTH = 1000;
export const SUBMISSION_TARGET_QUANTITY_MAX = 100000;

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

function normalizeTargetStatus(raw: string): SubmissionTargetStatus {
  if (
    raw === 'in_progress' ||
    raw === 'completed' ||
    raw === 'overdue' ||
    raw === 'completed_late' ||
    raw === 'cancelled'
  ) {
    return raw;
  }
  return 'in_progress';
}

function sanitizeHistory(raw: unknown): SubmissionTargetHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object' && typeof (entry as { at?: unknown }).at === 'string')
    .slice(-50) as SubmissionTargetHistoryEntry[];
}

export function serializeSubmissionTarget(
  row: typeof submissionTargets.$inferSelect,
  extra?: {
    formTitle?: string;
    formOwnerId?: string;
    formOwnerName?: string;
    formStatus?: 'Draft' | 'Published' | 'Closed';
    formIsArchived?: boolean;
    submissionTargetDeadlineEnabled?: boolean;
    submissionTargetDeadlineMode?: SubmissionTargetDeadlineMode;
    submissionTargetFixedDeadlineAt?: Date | null;
  },
) {
  const targetQty = Math.max(1, row.targetQuantity);
  const completedQty = Math.max(0, row.completedQuantity);
  const remainingQty = Math.max(0, targetQty - completedQty);
  const progressPercent = Math.min(
    100,
    Math.round((Math.min(completedQty, targetQty) / targetQty) * 100),
  );

  return {
    id: row.id,
    formId: row.formId,
    ...(extra?.formTitle !== undefined ? { formTitle: extra.formTitle } : {}),
    ...(extra?.formOwnerId !== undefined ? { formOwnerId: extra.formOwnerId } : {}),
    ...(extra?.formOwnerName !== undefined ? { formOwnerName: extra.formOwnerName } : {}),
    ...(extra?.formStatus !== undefined ? { formStatus: extra.formStatus } : {}),
    ...(extra?.formIsArchived !== undefined ? { formIsArchived: extra.formIsArchived } : {}),
    ...(extra?.submissionTargetDeadlineEnabled !== undefined
      ? { submissionTargetDeadlineEnabled: extra.submissionTargetDeadlineEnabled }
      : {}),
    ...(extra?.submissionTargetDeadlineMode !== undefined
      ? { submissionTargetDeadlineMode: extra.submissionTargetDeadlineMode }
      : {}),
    ...(extra?.submissionTargetFixedDeadlineAt !== undefined
      ? {
          submissionTargetFixedDeadlineAt: extra.submissionTargetFixedDeadlineAt
            ? extra.submissionTargetFixedDeadlineAt.toISOString()
            : null,
        }
      : {}),
    userId: row.userId,
    userName: row.userName,
    targetQuantity: targetQty,
    completedQuantity: completedQty,
    remainingQuantity: remainingQty,
    progressPercent,
    deadlineAt: row.deadlineAt ? row.deadlineAt.toISOString() : null,
    status: normalizeTargetStatus(row.status),
    wasEverOverdue: Boolean(row.wasEverOverdue),
    history: sanitizeHistory(row.history),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateFormSubmissionTargetConfigDb(
  formId: string,
  ownerId: string,
  config: {
    submissionTargetEnabled: unknown;
    submissionTargetDescription?: unknown;
    submissionTargetDeadlineEnabled?: unknown;
    submissionTargetDeadlineMode?: unknown;
    submissionTargetFixedDeadlineAt?: unknown;
  },
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }

  const enabled = Boolean(config.submissionTargetEnabled);
  const deadlineEnabled = enabled ? Boolean(config.submissionTargetDeadlineEnabled) : false;
  const deadlineMode: SubmissionTargetDeadlineMode =
    deadlineEnabled && config.submissionTargetDeadlineMode === 'owner'
      ? 'owner'
      : 'respondent';
  const fixedDeadlineAt =
    deadlineEnabled && deadlineMode === 'owner'
      ? parseValidatedDeadline(config.submissionTargetFixedDeadlineAt, true)
      : null;
  const description =
    typeof config.submissionTargetDescription === 'string'
      ? config.submissionTargetDescription.trim().slice(0, SUBMISSION_TARGET_DESC_MAX_LENGTH)
      : '';

  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, formId))
        .for('update');
      const form = rows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }
      if (form.ownerId !== ownerId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin mengubah formulir ini.');
      }
      if (form.isArchived || form.status === 'Closed') {
        throw new AppHttpError(
          400,
          'Pengaturan Submission Target tidak dapat diubah saat formulir ditutup atau diarsipkan.',
        );
      }

      const now = new Date();
      await tx
        .update(forms)
        .set({
          submissionTargetEnabled: enabled,
          submissionTargetDescription: description,
          submissionTargetDeadlineEnabled: deadlineEnabled,
          submissionTargetDeadlineMode: deadlineMode,
          submissionTargetFixedDeadlineAt: fixedDeadlineAt,
          updatedAt: now,
        })
        .where(eq(forms.id, formId));

      if (!deadlineEnabled) {
        await tx
          .update(submissionTargets)
          .set({
            deadlineAt: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(submissionTargets.formId, formId),
              inArray(submissionTargets.status, ['in_progress', 'overdue']),
            ),
          );
      } else if (deadlineMode === 'owner' && fixedDeadlineAt) {
        const prevMode = form.submissionTargetDeadlineMode;
        const prevFixedMs = form.submissionTargetFixedDeadlineAt?.getTime() ?? null;
        if (prevMode !== 'owner' || prevFixedMs !== fixedDeadlineAt.getTime()) {
          const isFuture = fixedDeadlineAt.getTime() > now.getTime();
          await tx
            .update(submissionTargets)
            .set({
              deadlineAt: fixedDeadlineAt,
              ...(isFuture ? { status: 'in_progress', wasEverOverdue: false } : {}),
              updatedAt: now,
            })
            .where(
              and(
                eq(submissionTargets.formId, formId),
                inArray(submissionTargets.status, ['in_progress', 'overdue']),
              ),
            );
        }
      }
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormSubmissionTargetConfigDb:', error);
    throw new Error('Gagal menyimpan pengaturan Submission Target.', { cause: error });
  }
}

function formatShortDateTime(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Atomically transitions expired `in_progress` targets to `overdue` and dispatches
 * idempotent notifications to target owners.
 */
export async function syncOverdueSubmissionTargetsDb(filter?: {
  userId?: string;
  formId?: string;
}): Promise<void> {
  const now = new Date();
  const conditions = [
    eq(submissionTargets.status, 'in_progress'),
    sql`${submissionTargets.deadlineAt} IS NOT NULL`,
    lt(submissionTargets.deadlineAt, now),
    sql`${submissionTargets.completedQuantity} < ${submissionTargets.targetQuantity}`,
  ];
  if (filter?.userId) {
    if (!isSafeId(filter.userId)) return;
    conditions.push(eq(submissionTargets.userId, filter.userId));
  }
  if (filter?.formId) {
    if (!isSafeId(filter.formId)) return;
    conditions.push(eq(submissionTargets.formId, filter.formId));
  }

  try {
    const overdueEntry: SubmissionTargetHistoryEntry = {
      at: now.toISOString(),
      action: 'overdue',
      note: 'Deadline terlewati sebelum target terpenuhi.',
    };

    const updated = await db
      .update(submissionTargets)
      .set({
        status: 'overdue',
        wasEverOverdue: true,
        history: sql`${submissionTargets.history} || ${JSON.stringify([overdueEntry])}::jsonb`,
        updatedAt: now,
      })
      .where(and(...conditions))
      .returning();

    if (updated.length === 0) return;

    const formIds = Array.from(new Set(updated.map((t) => t.formId)));
    const formRows = await db
      .select({ id: forms.id, title: forms.title })
      .from(forms)
      .where(inArray(forms.id, formIds));
    const formTitleMap = new Map(formRows.map((f) => [f.id, f.title]));

    await Promise.all(
      updated.map((target) => {
        const formTitle = formTitleMap.get(target.formId) ?? 'Formulir';
        const deadlineMs = target.deadlineAt?.getTime() ?? 0;
        const remaining = Math.max(0, target.targetQuantity - target.completedQuantity);
        return createNotificationDb({
          userId: target.userId,
          category: 'submission_target',
          eventKey: `target_overdue:${target.id}:${deadlineMs}`,
          title: 'Target pengisian melewati deadline',
          message: `Target pada "${formTitle}" (${target.completedQuantity}/${target.targetQuantity}, kurang ${remaining}) telah melewati batas waktu ${target.deadlineAt ? formatShortDateTime(target.deadlineAt) : ''}.`,
          link: `/f/${target.formId}`,
        });
      }),
    );
  } catch (error) {
    console.error('Failed syncing overdue submission targets:', error);
  }
}

export type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function reconcileSubmissionTargetProgressTx(
  tx: TransactionClient,
  targetId: string,
  now: Date = new Date(),
): Promise<{
  target: typeof submissionTargets.$inferSelect;
  newlyCompleted: boolean;
  newlyOverdue: boolean;
  formTitle: string;
} | null> {
  if (!isSafeId(targetId)) return null;

  const rows = await tx
    .select()
    .from(submissionTargets)
    .where(eq(submissionTargets.id, targetId))
    .for('update');
  const target = rows[0];
  if (!target || target.status === 'cancelled') return null;

  const formRows = await tx
    .select({
      id: forms.id,
      title: forms.title,
      submissionTargetDeadlineEnabled: forms.submissionTargetDeadlineEnabled,
    })
    .from(forms)
    .where(eq(forms.id, target.formId))
    .limit(1);
  const form = formRows[0];
  const formTitle = form?.title ?? 'Formulir';

  const countRows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(submissions)
    .where(
      and(
        eq(submissions.submissionTargetId, target.id),
        sql`${submissions.approvalStatus} <> 'rejected'`,
      ),
    );
  const nextCompleted = Math.max(0, countRows[0]?.count ?? 0);
  const isFulfilled = nextCompleted >= target.targetQuantity;
  const isPastDeadline = Boolean(
    target.deadlineAt && now.getTime() > target.deadlineAt.getTime(),
  );

  const prevStatus = normalizeTargetStatus(target.status);
  const nextWasEverOverdue =
    Boolean(target.wasEverOverdue) || (isPastDeadline && !isFulfilled);

  let nextStatus: SubmissionTargetStatus = prevStatus;
  let nextCompletedAt: Date | null = target.completedAt;
  const nextHistory = [...sanitizeHistory(target.history)];
  let newlyCompleted = false;
  let newlyOverdue = false;

  if (isFulfilled) {
    if (prevStatus === 'completed' || prevStatus === 'completed_late') {
      nextStatus = prevStatus;
      nextCompletedAt = target.completedAt ?? now;
    } else {
      nextStatus = nextWasEverOverdue || isPastDeadline ? 'completed_late' : 'completed';
      nextCompletedAt = now;
      newlyCompleted = true;
      nextHistory.push({
        at: now.toISOString(),
        action: nextStatus,
        targetQuantity: target.targetQuantity,
        deadlineAt: target.deadlineAt ? target.deadlineAt.toISOString() : null,
      });
    }
  } else {
    nextCompletedAt = null;
    if (nextWasEverOverdue || isPastDeadline) {
      nextStatus = 'overdue';
      if (prevStatus === 'in_progress') {
        newlyOverdue = true;
        nextHistory.push({
          at: now.toISOString(),
          action: 'overdue',
          note: 'Deadline terlewati sebelum target terpenuhi.',
        });
      }
    } else {
      nextStatus = 'in_progress';
    }
  }

  const updatedRows = await tx
    .update(submissionTargets)
    .set({
      completedQuantity: nextCompleted,
      status: nextStatus,
      wasEverOverdue: nextWasEverOverdue,
      completedAt: nextCompletedAt,
      history: nextHistory.slice(-50),
      updatedAt: now,
    })
    .where(eq(submissionTargets.id, target.id))
    .returning();

  return {
    target: updatedRows[0] ?? target,
    newlyCompleted,
    newlyOverdue,
    formTitle,
  };
}

export async function notifySubmissionTargetOutcome(outcome: {
  target: typeof submissionTargets.$inferSelect;
  newlyCompleted: boolean;
  newlyOverdue: boolean;
  formTitle: string;
}) {
  const { target, newlyCompleted, newlyOverdue, formTitle } = outcome;
  if (newlyCompleted) {
    const isLate = target.status === 'completed_late';
    await createNotificationDb({
      userId: target.userId,
      category: 'submission_target',
      eventKey: `target_completed:${target.id}:${target.completedQuantity}`,
      title: isLate ? 'Target selesai (terlambat)' : 'Target pengisian tercapai',
      message: isLate
        ? `Target pada "${formTitle}" telah terpenuhi (${target.completedQuantity}/${target.targetQuantity}) setelah melewati deadline.`
        : `Selamat! Target pengisian pada "${formTitle}" telah terpenuhi (${target.completedQuantity}/${target.targetQuantity}).`,
      link: `/f/${target.formId}`,
    });
  } else if (newlyOverdue) {
    const deadlineMs = target.deadlineAt?.getTime() ?? 0;
    const remaining = Math.max(0, target.targetQuantity - target.completedQuantity);
    await createNotificationDb({
      userId: target.userId,
      category: 'submission_target',
      eventKey: `target_overdue:${target.id}:${deadlineMs}`,
      title: 'Target pengisian melewati deadline',
      message: `Target pada "${formTitle}" (${target.completedQuantity}/${target.targetQuantity}, kurang ${remaining}) telah melewati deadline.`,
      link: `/f/${target.formId}`,
    });
  }
}

export async function getMyFormSubmissionTargetStateDb(
  formId: string,
  userId: string,
) {
  if (!isSafeId(formId) || !isSafeId(userId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  await syncOverdueSubmissionTargetsDb({ formId, userId });

  try {
    const rows = await db
      .select()
      .from(submissionTargets)
      .where(
        and(
          eq(submissionTargets.formId, formId),
          eq(submissionTargets.userId, userId),
        ),
      )
      .orderBy(desc(submissionTargets.createdAt))
      .limit(20);

    const activeRow = rows.find(
      (r) => r.status === 'in_progress' || r.status === 'overdue',
    );
    const completedRow = rows.find(
      (r) => r.status === 'completed' || r.status === 'completed_late',
    );

    return {
      activeTarget: activeRow ? serializeSubmissionTarget(activeRow) : null,
      latestCompletedTarget: completedRow ? serializeSubmissionTarget(completedRow) : null,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in getMyFormSubmissionTargetStateDb:', error);
    throw new Error('Gagal memuat status target pengisian.', { cause: error });
  }
}

function parseValidatedTargetQuantity(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
    throw new AppHttpError(400, 'Jumlah target minimal adalah 1 pengisian.');
  }
  if (num > SUBMISSION_TARGET_QUANTITY_MAX) {
    throw new AppHttpError(
      400,
      `Jumlah target maksimal ${SUBMISSION_TARGET_QUANTITY_MAX.toLocaleString('id-ID')}.`,
    );
  }
  return num;
}

function parseValidatedDeadline(raw: unknown, required: boolean): Date | null {
  if (raw === null || raw === undefined || raw === '') {
    if (required) {
      throw new AppHttpError(400, 'Deadline wajib diisi sesuai pengaturan formulir.');
    }
    return null;
  }
  if (typeof raw !== 'string') {
    throw new AppHttpError(400, 'Format deadline tidak valid.');
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppHttpError(400, 'Tanggal deadline tidak valid.');
  }
  return parsed;
}

export async function createSubmissionTargetDb(input: {
  formId: string;
  userId: string;
  userName: string;
  targetQuantity: unknown;
  deadlineAt?: unknown;
}) {
  if (!isSafeId(input.formId) || !isSafeId(input.userId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  const targetQuantity = parseValidatedTargetQuantity(input.targetQuantity);
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);

  try {
    return await db.transaction(async (tx) => {
      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, input.formId))
        .for('update');
      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }
      if (form.status !== 'Published' || form.isArchived) {
        throw new AppHttpError(
          400,
          'Target tidak dapat dibuat karena formulir belum dipublikasikan atau sudah ditutup.',
        );
      }
      if (!form.submissionTargetEnabled) {
        throw new AppHttpError(
          400,
          'Fitur Submission Target tidak aktif pada formulir ini.',
        );
      }

      const existingActive = await tx
        .select({ id: submissionTargets.id })
        .from(submissionTargets)
        .where(
          and(
            eq(submissionTargets.formId, form.id),
            eq(submissionTargets.userId, input.userId),
            inArray(submissionTargets.status, ['in_progress', 'overdue']),
          ),
        )
        .limit(1);

      if (existingActive[0]) {
        throw new AppHttpError(
          409,
          'Anda sudah memiliki target pengisian yang sedang berjalan pada formulir ini.',
        );
      }

      const now = new Date();
      const deadlineEnabled = Boolean(form.submissionTargetDeadlineEnabled);
      const deadlineMode: SubmissionTargetDeadlineMode =
        form.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent';

      let deadlineAt: Date | null = null;
      if (deadlineEnabled) {
        if (deadlineMode === 'owner') {
          if (!form.submissionTargetFixedDeadlineAt) {
            throw new AppHttpError(
              400,
              'Pemilik formulir belum menentukan deadline untuk target pengisian ini.',
            );
          }
          deadlineAt = form.submissionTargetFixedDeadlineAt;
        } else {
          deadlineAt = parseValidatedDeadline(input.deadlineAt, true);
          if (deadlineAt && deadlineAt.getTime() <= now.getTime() - 60_000) {
            throw new AppHttpError(400, 'Deadline harus berada di waktu yang akan datang.');
          }
        }
      }

      const isInitiallyOverdue = Boolean(
        deadlineAt && deadlineAt.getTime() < now.getTime(),
      );
      const id = generateId();
      const history: SubmissionTargetHistoryEntry[] = [
        {
          at: now.toISOString(),
          action: 'created',
          targetQuantity,
          deadlineAt: deadlineAt ? deadlineAt.toISOString() : null,
        },
        ...(isInitiallyOverdue
          ? [
              {
                at: now.toISOString(),
                action: 'overdue' as const,
                note: 'Target dibuat setelah deadline yang ditentukan pemilik formulir terlewati.',
              },
            ]
          : []),
      ];

      const insertedRows = await tx
        .insert(submissionTargets)
        .values({
          id,
          formId: form.id,
          userId: input.userId,
          userName: cleanUserName,
          targetQuantity,
          completedQuantity: 0,
          deadlineAt,
          status: isInitiallyOverdue ? 'overdue' : 'in_progress',
          wasEverOverdue: isInitiallyOverdue,
          history,
          completedAt: null,
          cancelledAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return {
        target: serializeSubmissionTarget(insertedRows[0], {
          formTitle: form.title,
          formOwnerId: form.ownerId,
          formOwnerName: form.ownerName,
          formStatus: form.status as 'Draft' | 'Published' | 'Closed',
          formIsArchived: Boolean(form.isArchived),
          submissionTargetDeadlineEnabled: deadlineEnabled,
          submissionTargetDeadlineMode: deadlineMode,
          submissionTargetFixedDeadlineAt: form.submissionTargetFixedDeadlineAt ?? null,
        }),
        formOwnerId: form.ownerId,
      };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in createSubmissionTargetDb:', error);
    throw new Error('Gagal membuat target pengisian.', { cause: error });
  }
}

export async function updateSubmissionTargetDb(input: {
  targetId: string;
  userId: string;
  targetQuantity: unknown;
  deadlineAt?: unknown;
}) {
  if (!isSafeId(input.targetId) || !isSafeId(input.userId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  const nextQty = parseValidatedTargetQuantity(input.targetQuantity);

  try {
    const txResult = await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(submissionTargets)
        .where(eq(submissionTargets.id, input.targetId))
        .for('update');
      const target = targetRows[0];
      if (!target) {
        throw new AppHttpError(404, 'Target pengisian tidak ditemukan.');
      }
      if (target.userId !== input.userId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin mengubah target ini.');
      }
      if (
        target.status === 'completed' ||
        target.status === 'completed_late' ||
        target.status === 'cancelled'
      ) {
        throw new AppHttpError(
          400,
          'Target yang sudah selesai atau dibatalkan tidak dapat diubah.',
        );
      }

      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, target.formId))
        .for('update');
      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }

      const countRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(submissions)
        .where(
          and(
            eq(submissions.submissionTargetId, target.id),
            sql`${submissions.approvalStatus} <> 'rejected'`,
          ),
        );
      const currentCompleted = Math.max(0, countRows[0]?.count ?? 0);
      if (nextQty < currentCompleted) {
        throw new AppHttpError(
          400,
          `Jumlah target tidak boleh kurang dari jumlah pengisian yang sudah tercatat (${currentCompleted}).`,
        );
      }

      const now = new Date();
      const deadlineEnabled = Boolean(form.submissionTargetDeadlineEnabled);
      const deadlineMode: SubmissionTargetDeadlineMode =
        form.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent';
      let nextDeadlineAt = target.deadlineAt;
      if (!deadlineEnabled) {
        nextDeadlineAt = null;
      } else if (deadlineMode === 'owner') {
        nextDeadlineAt = form.submissionTargetFixedDeadlineAt ?? target.deadlineAt;
      } else if (input.deadlineAt !== undefined) {
        nextDeadlineAt = parseValidatedDeadline(input.deadlineAt, true);
      }

      const nextHistory = [
        ...sanitizeHistory(target.history),
        {
          at: now.toISOString(),
          action: 'updated' as const,
          targetQuantity: nextQty,
          deadlineAt: nextDeadlineAt ? nextDeadlineAt.toISOString() : null,
        },
      ];

      await tx
        .update(submissionTargets)
        .set({
          targetQuantity: nextQty,
          deadlineAt: nextDeadlineAt,
          history: nextHistory.slice(-50),
          updatedAt: now,
        })
        .where(eq(submissionTargets.id, target.id));

      const outcome = await reconcileSubmissionTargetProgressTx(tx, target.id, now);
      return {
        outcome,
        form,
      };
    });

    if (txResult.outcome) {
      await notifySubmissionTargetOutcome(txResult.outcome);
    }

    const finalRow = txResult.outcome?.target;
    if (!finalRow) {
      throw new AppHttpError(404, 'Target pengisian tidak ditemukan.');
    }

    return {
      target: serializeSubmissionTarget(finalRow, {
        formTitle: txResult.form.title,
        formOwnerId: txResult.form.ownerId,
        formOwnerName: txResult.form.ownerName,
        formStatus: txResult.form.status as 'Draft' | 'Published' | 'Closed',
        formIsArchived: Boolean(txResult.form.isArchived),
        submissionTargetDeadlineEnabled: Boolean(txResult.form.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode:
          txResult.form.submissionTargetDeadlineMode === 'owner'
            ? 'owner'
            : 'respondent',
        submissionTargetFixedDeadlineAt:
          txResult.form.submissionTargetFixedDeadlineAt ?? null,
      }),
      formOwnerId: txResult.form.ownerId,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateSubmissionTargetDb:', error);
    throw new Error('Gagal memperbarui target pengisian.', { cause: error });
  }
}

export async function cancelSubmissionTargetDb(targetId: string, userId: string) {
  if (!isSafeId(targetId) || !isSafeId(userId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(submissionTargets)
        .where(eq(submissionTargets.id, targetId))
        .for('update');
      const target = rows[0];
      if (!target) {
        throw new AppHttpError(404, 'Target pengisian tidak ditemukan.');
      }
      if (target.userId !== userId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin membatalkan target ini.');
      }
      if (target.status !== 'in_progress' && target.status !== 'overdue') {
        throw new AppHttpError(
          400,
          'Target yang sudah selesai atau dibatalkan tidak dapat dibatalkan.',
        );
      }

      const countRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(submissions)
        .where(
          and(
            eq(submissions.submissionTargetId, target.id),
            sql`${submissions.approvalStatus} <> 'rejected'`,
          ),
        );
      const activeCount = Math.max(0, countRows[0]?.count ?? 0);
      if (activeCount > 0 || target.completedQuantity > 0) {
        throw new AppHttpError(
          400,
          'Target tidak dapat dibatalkan karena sudah memiliki respons tercatat.',
        );
      }

      const now = new Date();
      const nextHistory = [
        ...sanitizeHistory(target.history),
        {
          at: now.toISOString(),
          action: 'cancelled' as const,
        },
      ];

      const updatedRows = await tx
        .update(submissionTargets)
        .set({
          status: 'cancelled',
          cancelledAt: now,
          history: nextHistory.slice(-50),
          updatedAt: now,
        })
        .where(eq(submissionTargets.id, target.id))
        .returning();

      return {
        target: serializeSubmissionTarget(updatedRows[0] ?? target),
        formId: target.formId,
      };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in cancelSubmissionTargetDb:', error);
    throw new Error('Gagal membatalkan target pengisian.', { cause: error });
  }
}

export async function listMySubmissionTargetsDb(userId: string) {
  if (!isSafeId(userId)) {
    throw new AppHttpError(400, 'ID pengguna tidak valid.');
  }

  await syncOverdueSubmissionTargetsDb({ userId });

  try {
    const rows = await db
      .select({
        target: submissionTargets,
        formTitle: forms.title,
        formOwnerId: forms.ownerId,
        formOwnerName: forms.ownerName,
        formStatus: forms.status,
        formIsArchived: forms.isArchived,
        submissionTargetDeadlineEnabled: forms.submissionTargetDeadlineEnabled,
        submissionTargetDeadlineMode: forms.submissionTargetDeadlineMode,
        submissionTargetFixedDeadlineAt: forms.submissionTargetFixedDeadlineAt,
      })
      .from(submissionTargets)
      .innerJoin(forms, eq(submissionTargets.formId, forms.id))
      .where(eq(submissionTargets.userId, userId))
      .orderBy(desc(submissionTargets.updatedAt))
      .limit(100);

    return rows.map((r) =>
      serializeSubmissionTarget(r.target, {
        formTitle: r.formTitle,
        formOwnerId: r.formOwnerId,
        formOwnerName: r.formOwnerName,
        formStatus: r.formStatus as 'Draft' | 'Published' | 'Closed',
        formIsArchived: Boolean(r.formIsArchived),
        submissionTargetDeadlineEnabled: Boolean(r.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode:
          r.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent',
        submissionTargetFixedDeadlineAt: r.submissionTargetFixedDeadlineAt ?? null,
      }),
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in listMySubmissionTargetsDb:', error);
    throw new Error('Gagal memuat daftar target pengisian Anda.', { cause: error });
  }
}

export async function listFormSubmissionTargetsDb(formId: string, ownerId: string) {
  if (!isSafeId(formId) || !isSafeId(ownerId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  const formRows = await db
    .select()
    .from(forms)
    .where(eq(forms.id, formId))
    .limit(1);
  const form = formRows[0];
  if (!form) {
    throw new AppHttpError(404, 'Formulir tidak ditemukan.');
  }
  if (form.ownerId !== ownerId) {
    throw new AppHttpError(
      403,
      'Hanya pemilik formulir yang dapat melihat monitoring target responden.',
      'PERMISSION_DENIED',
    );
  }

  await syncOverdueSubmissionTargetsDb({ formId });

  try {
    const rows = await db
      .select()
      .from(submissionTargets)
      .where(eq(submissionTargets.formId, formId))
      .orderBy(desc(submissionTargets.updatedAt));

    return rows.map((row) =>
      serializeSubmissionTarget(row, {
        formTitle: form.title,
        formOwnerId: form.ownerId,
        formOwnerName: form.ownerName,
        formStatus: form.status as 'Draft' | 'Published' | 'Closed',
        formIsArchived: Boolean(form.isArchived),
        submissionTargetDeadlineEnabled: Boolean(form.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode:
          form.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent',
        submissionTargetFixedDeadlineAt: form.submissionTargetFixedDeadlineAt ?? null,
      }),
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in listFormSubmissionTargetsDb:', error);
    throw new Error('Gagal memuat daftar target responden.', { cause: error });
  }
}

export async function getSharedFormSubmissionTargetsDb(
  shareToken: string,
  formId: string,
  viewerUid: string | undefined,
  resolveAuthorizedSharedSheet: (
    token: string,
    uid?: string,
  ) => Promise<{
    accessMode: 'public' | 'client' | 'partner';
    allowedFormIds: Set<string>;
  }>,
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }

  const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(
    shareToken,
    viewerUid,
  );
  if (accessMode !== 'partner') {
    throw new AppHttpError(
      403,
      'Monitoring target responden hanya tersedia untuk akses Partner.',
      'PERMISSION_DENIED',
    );
  }
  if (!allowedFormIds.has(formId)) {
    throw new AppHttpError(
      403,
      'Formulir tidak termasuk dalam tautan Live Sheet ini.',
      'PERMISSION_DENIED',
    );
  }

  await syncOverdueSubmissionTargetsDb({ formId });

  try {
    const formRows = await db
      .select()
      .from(forms)
      .where(eq(forms.id, formId))
      .limit(1);
    const form = formRows[0];
    if (!form) return [];

    const rows = await db
      .select()
      .from(submissionTargets)
      .where(eq(submissionTargets.formId, formId))
      .orderBy(desc(submissionTargets.updatedAt));

    return rows.map((row) =>
      serializeSubmissionTarget(row, {
        formTitle: form.title,
        formOwnerId: form.ownerId,
        formOwnerName: form.ownerName,
        formStatus: form.status as 'Draft' | 'Published' | 'Closed',
        formIsArchived: Boolean(form.isArchived),
        submissionTargetDeadlineEnabled: Boolean(form.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode:
          form.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent',
        submissionTargetFixedDeadlineAt: form.submissionTargetFixedDeadlineAt ?? null,
      }),
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in getSharedFormSubmissionTargetsDb:', error);
    throw new Error('Gagal memuat monitoring target responden.', { cause: error });
  }
}
