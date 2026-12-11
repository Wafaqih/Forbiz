import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeConnectionId,
  isSafeId,
  isSafeToken,
  isTransientDbError,
  logDbError,
} from './errors.ts';
import {
  enrichBatchGroupWithStatuses,
  ensureFormQuotaColumnsDb,
  getSensitiveQuestionIdsForFormDb,
  maskSensitiveAnswersMap,
  serializeFormQuestion,
  serializeFormSummary,
  serializeSubmission,
  bulkUpdateSubmissionApprovalDb,
  updateSubmissionApprovalDb,
} from './formsAndSubmissions.ts';
import {
  getEffectiveEntitlementForUser,
  getEffectiveEntitlementForUserTx,
} from './billing.ts';
import { db } from './index.ts';
import { PLAN_DEFINITIONS } from '../config/plans.ts';
import {
  isNonInputQuestionType,
  NON_INPUT_QUESTION_TYPES,
} from '../types/form.ts';
import {
  createNotificationDb,
  createNotificationsBatchDb,
} from './notifications.ts';
import {
  incrementOrCreateSubmissionTargetFromTakeItemTx,
  notifySubmissionTargetOutcome,
  syncTakeItemUserTargetsOnListChangeTx,
  type TakeItemTargetUpdateSummary,
  type TargetProgressOutcome,
} from './submissionTargets.ts';
import {
  ensurePersonalPaymentsTableDb,
} from './personalPayments.ts';
import {
  deletePaymentProofsForRecapCascadeDb,
} from './paymentProofs.ts';
import {
  batchGroups,
  earningsLedger,
  formQuestions,
  forms,
  liveSheetShares,
  liveSheetViewers,
  personalPayments,
  recaps,
  recapShares,
  submissions,
  takeItemClaims,
  takeItemLists,
  takeItems,
  teamConnections,
  users,
} from './schema.ts';
import {
  buildRecapStageProgress,
  extractFormStages,
  hydrateStageStatesWithFallback,
  type FormStageDefinition,
} from '../utils/stageWorkflow.ts';
import {
  CUSTOM_CONDITION_NOTE_MAX,
  CUSTOM_CONDITION_UNASSIGNED_KEY,
  normalizeCustomConditionTone,
  normalizeRecapConditionFilter,
  sanitizeCustomConditionDefinitions,
} from '../utils/customCondition.ts';
import type { ApprovalStatus, ApprovementRole } from '../types/form.ts';
import type {
  RecapApprovalFilter,
  RecapBasis,
  RecapConditionFilter,
  RecapFeeConfig,
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
  RecapRecord,
  RecapShareStatus,
  RecapSubmissionItem,
} from '../types/recap.ts';

export const TAKE_LIST_TITLE_MAX_LENGTH = 200;
export const TAKE_LIST_DESC_MAX_LENGTH = 500;
export const TAKE_ITEM_LABEL_MAX_LENGTH = 200;

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

function generateShareToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

// ============================================================================
// Take Item Lists & Take Items
// ============================================================================

export function serializeTakeItemList(row: typeof takeItemLists.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    listMode: (row.listMode === 'multi_claim' ? 'multi_claim' : 'exclusive') as
      | 'exclusive'
      | 'multi_claim',
    reservationDurationMinutes: row.reservationDurationMinutes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeTakeItem(
  row: typeof takeItems.$inferSelect,
  claims?: Array<{ userId: string; userName: string; quantity: number; claimedAt: Date }>,
) {
  return {
    id: row.id,
    listId: row.listId,
    label: row.label,
    status: row.status as 'available' | 'reserved' | 'claimed',
    takenBy: row.takenBy ?? null,
    takenByName: row.takenByName ?? null,
    takenUntil: row.takenUntil ? row.takenUntil.toISOString() : null,
    submissionId: row.submissionId ?? null,
    claimedAt: row.claimedAt ? row.claimedAt.toISOString() : null,
    totalStock: row.totalStock ?? null,
    maxPerUser: row.maxPerUser ?? null,
    claims: (claims ?? []).map((c) => ({
      userId: c.userId,
      userName: c.userName,
      quantity: c.quantity,
      claimedAt: c.claimedAt.toISOString(),
    })),
    order: row.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertTakeItemListOwner(listId: string, ownerId: string) {
  if (!isSafeId(listId)) {
    throw new AppHttpError(400, 'ID daftar item tidak valid.');
  }
  const rows = await db
    .select()
    .from(takeItemLists)
    .where(eq(takeItemLists.id, listId))
    .limit(1);
  const list = rows[0];
  if (!list) {
    throw new AppHttpError(404, 'Daftar item tidak ditemukan.');
  }
  if (list.ownerId !== ownerId) {
    throw new AppHttpError(403, 'Anda tidak memiliki izin mengubah daftar item ini.');
  }
  return list;
}

let takeItemMultiClaimSchemaEnsured = false;

export async function ensureTakeItemMultiClaimSchemaDb(): Promise<void> {
  if (takeItemMultiClaimSchemaEnsured) return;
  try {
    await db.execute(
      sql`ALTER TABLE take_item_lists ADD COLUMN IF NOT EXISTS list_mode text NOT NULL DEFAULT 'exclusive'`,
    );
    await db.execute(
      sql`ALTER TABLE take_items ADD COLUMN IF NOT EXISTS total_stock integer`,
    );
    await db.execute(
      sql`ALTER TABLE take_items ADD COLUMN IF NOT EXISTS max_per_user integer`,
    );
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS take_item_claims (
        id text PRIMARY KEY,
        item_id text NOT NULL REFERENCES take_items(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        user_name text NOT NULL,
        quantity integer NOT NULL DEFAULT 1,
        claimed_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS take_item_claims_item_idx ON take_item_claims (item_id)`,
    );
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS take_item_claims_user_idx ON take_item_claims (user_id)`,
    );
    await db.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS take_item_claims_item_user_unique ON take_item_claims (item_id, user_id)`,
    );
    takeItemMultiClaimSchemaEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    takeItemMultiClaimSchemaEnsured = true;
  }
}

export async function listUserTakeItemListsDb(ownerId: string) {
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    const rows = await db
      .select()
      .from(takeItemLists)
      .where(eq(takeItemLists.ownerId, ownerId))
      .orderBy(desc(takeItemLists.updatedAt));
    return rows.map(serializeTakeItemList);
  } catch (error) {
    logDbError('listUserTakeItemListsDb', error);
    throw new Error('Gagal memuat daftar item.', { cause: error });
  }
}

export async function getTakeItemListByIdDb(listId: string) {
  if (!isSafeId(listId)) return null;
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    const rows = await db
      .select()
      .from(takeItemLists)
      .where(eq(takeItemLists.id, listId))
      .limit(1);
    return rows[0] ? serializeTakeItemList(rows[0]) : null;
  } catch (error) {
    logDbError('getTakeItemListByIdDb', error);
    throw new Error('Gagal memuat detail daftar item.', { cause: error });
  }
}

export async function listTakeItemsDb(listId: string) {
  if (!isSafeId(listId)) return [];
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    const rows = await db
      .select()
      .from(takeItems)
      .where(eq(takeItems.listId, listId))
      .orderBy(asc(takeItems.order));

    const itemIds = rows.map((r) => r.id);
    const claimsMap = new Map<
      string,
      Array<{ userId: string; userName: string; quantity: number; claimedAt: Date }>
    >();

    if (itemIds.length > 0) {
      const claimsRows = await db
        .select()
        .from(takeItemClaims)
        .where(inArray(takeItemClaims.itemId, itemIds));

      for (const c of claimsRows) {
        const list = claimsMap.get(c.itemId) ?? [];
        list.push(c);
        claimsMap.set(c.itemId, list);
      }
    }

    return rows.map((row) => serializeTakeItem(row, claimsMap.get(row.id)));
  } catch (error) {
    logDbError('listTakeItemsDb', error);
    throw new Error('Gagal memuat item.', { cause: error });
  }
}

export async function createTakeItemListDb(
  ownerId: string,
  ownerName: string,
  initialTitle?: string,
  ownerEmail = '',
  listMode?: unknown,
) {
  const cleanTitle = (initialTitle?.trim() || 'Daftar Item').slice(
    0,
    TAKE_LIST_TITLE_MAX_LENGTH,
  );
  const cleanOwnerName = (ownerName.trim() || 'Pengguna').slice(0, 80);
  const cleanMode = listMode === 'multi_claim' ? 'multi_claim' : 'exclusive';
  const id = generateId();
  const now = new Date();

  try {
    await ensureTakeItemMultiClaimSchemaDb();
    return await db.transaction(async (tx) => {
      const entitlement = await getEffectiveEntitlementForUserTx(
        tx,
        ownerId,
        ownerEmail,
      );
      const maxLists = entitlement.limits.maxTakeItemLists;
      if (maxLists !== null) {
        const countRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(takeItemLists)
          .where(eq(takeItemLists.ownerId, ownerId));
        const currentCount = Math.max(0, countRows[0]?.count ?? 0);
        if (currentCount >= maxLists) {
          const planName = PLAN_DEFINITIONS[entitlement.effectiveTier].name;
          throw new AppHttpError(
            403,
            `Paket ${planName} mendukung maksimal ${maxLists} daftar item.`,
            'QUOTA_EXCEEDED',
          );
        }
      }

      await tx.insert(takeItemLists).values({
        id,
        title: cleanTitle,
        description: '',
        ownerId,
        ownerName: cleanOwnerName,
        listMode: cleanMode,
        reservationDurationMinutes: 0,
        createdAt: now,
        updatedAt: now,
      });
      return id;
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createTakeItemListDb', error);
    throw new Error('Gagal membuat daftar item.', { cause: error });
  }
}

export async function updateTakeItemListDb(
  listId: string,
  ownerId: string,
  input: {
    title?: unknown;
    description?: unknown;
    listMode?: unknown;
    reservationDurationMinutes?: unknown;
  },
) {
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    await assertTakeItemListOwner(listId, ownerId);
    const cleanTitle = (
      (typeof input.title === 'string' ? input.title.trim() : '') || 'Daftar Item'
    ).slice(0, TAKE_LIST_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof input.description === 'string'
        ? input.description.slice(0, TAKE_LIST_DESC_MAX_LENGTH)
        : '';
    const cleanMode = input.listMode === 'multi_claim' ? 'multi_claim' : 'exclusive';
    await db
      .update(takeItemLists)
      .set({
        title: cleanTitle,
        description: cleanDescription,
        listMode: cleanMode,
        reservationDurationMinutes: 0,
        updatedAt: new Date(),
      })
      .where(eq(takeItemLists.id, listId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateTakeItemListDb', error);
    throw new Error('Gagal memperbarui daftar item.', { cause: error });
  }
}

export async function updateTakeItemConfigDb(
  listId: string,
  ownerId: string,
  itemId: string,
  input: {
    totalStock?: unknown;
    maxPerUser?: unknown;
  },
) {
  if (!isSafeId(itemId)) {
    throw new AppHttpError(400, 'ID item tidak valid.');
  }
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    await assertTakeItemListOwner(listId, ownerId);
    const totalStock =
      input.totalStock !== null && input.totalStock !== undefined && input.totalStock !== ''
        ? Math.max(1, Math.floor(Number(input.totalStock) || 0))
        : null;
    const maxPerUser =
      input.maxPerUser !== null && input.maxPerUser !== undefined && input.maxPerUser !== ''
        ? Math.max(1, Math.floor(Number(input.maxPerUser) || 0))
        : null;

    await db
      .update(takeItems)
      .set({
        totalStock,
        maxPerUser,
        updatedAt: new Date(),
      })
      .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateTakeItemConfigDb', error);
    throw new Error('Gagal memperbarui konfigurasi item.', { cause: error });
  }
}

export async function claimMultiTakeItemDb(input: {
  listId: string;
  itemId: string;
  userId: string;
  userName: string;
  quantity: number;
}) {
  if (!isSafeId(input.listId) || !isSafeId(input.itemId)) {
    throw new AppHttpError(400, 'ID daftar atau item tidak valid.');
  }
  const rawQty = Number(input.quantity);
  const qty = Number.isFinite(rawQty) ? Math.max(0, Math.floor(rawQty)) : 1;
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);

  await ensureTakeItemMultiClaimSchemaDb();
  return await db.transaction(async (tx) => {
    const listRows = await tx
      .select()
      .from(takeItemLists)
      .where(eq(takeItemLists.id, input.listId))
      .limit(1);
    const list = listRows[0];
    if (!list || list.listMode !== 'multi_claim') {
      throw new AppHttpError(400, 'Daftar item bukan mode multi-klaim.');
    }

    const itemRows = await tx
      .select()
      .from(takeItems)
      .where(and(eq(takeItems.id, input.itemId), eq(takeItems.listId, input.listId)))
      .for('update');
    const item = itemRows[0];
    if (!item) {
      throw new AppHttpError(404, 'Item tidak ditemukan.');
    }

    if (qty === 0) {
      await tx
        .delete(takeItemClaims)
        .where(
          and(
            eq(takeItemClaims.itemId, input.itemId),
            eq(takeItemClaims.userId, input.userId),
          ),
        );
      return { ok: true, quantity: 0 };
    }

    if (item.maxPerUser !== null && qty > item.maxPerUser) {
      throw new AppHttpError(
        400,
        `Maksimal pengambilan per user adalah ${item.maxPerUser} unit.`,
      );
    }

    const allClaims = await tx
      .select({ quantity: takeItemClaims.quantity, userId: takeItemClaims.userId })
      .from(takeItemClaims)
      .where(eq(takeItemClaims.itemId, input.itemId));

    const totalTakenByOthers = allClaims
      .filter((c) => c.userId !== input.userId)
      .reduce((sum, c) => sum + c.quantity, 0);

    if (item.totalStock !== null && totalTakenByOthers + qty > item.totalStock) {
      const remainingStock = Math.max(0, item.totalStock - totalTakenByOthers);
      throw new AppHttpError(
        400,
        `Stok tidak mencukupi. Sisa stok tersedia: ${remainingStock} unit.`,
      );
    }

    const existingClaimRows = await tx
      .select()
      .from(takeItemClaims)
      .where(
        and(
          eq(takeItemClaims.itemId, input.itemId),
          eq(takeItemClaims.userId, input.userId),
        ),
      )
      .limit(1);
    const existingClaim = existingClaimRows[0];
    const now = new Date();

    if (existingClaim) {
      await tx
        .update(takeItemClaims)
        .set({
          quantity: qty,
          userName: cleanUserName,
          updatedAt: now,
        })
        .where(eq(takeItemClaims.id, existingClaim.id));
    } else {
      await tx.insert(takeItemClaims).values({
        id: generateId(),
        itemId: input.itemId,
        userId: input.userId,
        userName: cleanUserName,
        quantity: qty,
        claimedAt: now,
        updatedAt: now,
      });
    }

    return { ok: true, quantity: qty };
  });
}

export async function releaseMultiTakeItemDb(input: {
  listId: string;
  itemId: string;
  userId: string;
}) {
  if (!isSafeId(input.listId) || !isSafeId(input.itemId)) {
    throw new AppHttpError(400, 'Parameter tidak valid.');
  }

  await ensureTakeItemMultiClaimSchemaDb();
  return await db.transaction(async (tx) => {
    await tx
      .delete(takeItemClaims)
      .where(
        and(
          eq(takeItemClaims.itemId, input.itemId),
          eq(takeItemClaims.userId, input.userId),
        ),
      );
    return { ok: true };
  });
}

export async function deleteTakeItemListWithItemsDb(listId: string, ownerId: string) {
  try {
    await db.transaction(async (tx) => {
      const listRows = await tx
        .select()
        .from(takeItemLists)
        .where(eq(takeItemLists.id, listId))
        .for('update');
      const list = listRows[0];
      if (!list) return;
      if (list.ownerId !== ownerId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin menghapus daftar item ini.');
      }

      const itemsRows = await tx
        .select()
        .from(takeItems)
        .where(eq(takeItems.listId, listId));

      if (itemsRows.some((item) => item.status === 'claimed')) {
        throw new AppHttpError(
          400,
          'Daftar item ini tidak dapat dihapus karena masih ada item yang diambil.',
        );
      }

      await tx.delete(takeItems).where(eq(takeItems.listId, listId));
      await tx.delete(takeItemLists).where(eq(takeItemLists.id, listId));
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deleteTakeItemListWithItemsDb', error);
    throw new Error('Gagal menghapus daftar item.', { cause: error });
  }
}

export async function addTakeItemsDb(
  listId: string,
  ownerId: string,
  labels: unknown[],
  startOrder: number,
  ownerEmail = '',
  isImport = false,
) {
  const cleanLabels = labels
    .map((l) =>
      typeof l === 'string' ? l.trim().slice(0, TAKE_ITEM_LABEL_MAX_LENGTH) : '',
    )
    .filter((l) => l.length > 0)
    .slice(0, 5000);

  if (cleanLabels.length === 0) return;

  try {
    await assertTakeItemListOwner(listId, ownerId);
    const entitlement = await getEffectiveEntitlementForUser(ownerId, ownerEmail);
    if (isImport && !entitlement.limits.allowTakeItemImport) {
      throw new AppHttpError(
        403,
        'Impor CSV/Excel tersedia mulai paket Plus.',
        'QUOTA_EXCEEDED',
      );
    }

    const maxItems = entitlement.limits.maxItemsPerTakeList;
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(takeItems)
      .where(eq(takeItems.listId, listId));
    const currentCount = Math.max(0, countRows[0]?.count ?? 0);
    if (currentCount + cleanLabels.length > maxItems) {
      const remaining = Math.max(0, maxItems - currentCount);
      throw new AppHttpError(
        403,
        `Jumlah item melebihi batas paket (${maxItems.toLocaleString('id-ID')} item/daftar, tersisa ${remaining} slot).`,
        'QUOTA_EXCEEDED',
      );
    }

    const now = new Date();
    const baseOrder = Math.max(0, Math.floor(Number(startOrder) || 0));

    for (let offset = 0; offset < cleanLabels.length; offset += 400) {
      const chunk = cleanLabels.slice(offset, offset + 400);
      await db.insert(takeItems).values(
        chunk.map((label, idx) => ({
          id: generateId(),
          listId,
          label,
          status: 'available',
          takenBy: null,
          takenByName: null,
          takenUntil: null,
          submissionId: null,
          claimedAt: null,
          order: baseOrder + offset + idx,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('addTakeItemsDb', error);
    throw new Error('Gagal menambahkan item.', { cause: error });
  }
}

export async function updateTakeItemLabelDb(
  listId: string,
  ownerId: string,
  itemId: string,
  label: unknown,
) {
  if (!isSafeId(itemId)) {
    throw new AppHttpError(400, 'ID item tidak valid.');
  }
  const cleanLabel =
    typeof label === 'string' ? label.trim().slice(0, TAKE_ITEM_LABEL_MAX_LENGTH) : '';
  if (!cleanLabel) return;

  try {
    await assertTakeItemListOwner(listId, ownerId);
    await db
      .update(takeItems)
      .set({ label: cleanLabel, updatedAt: new Date() })
      .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateTakeItemLabelDb', error);
    throw new Error('Gagal memperbarui nama item.', { cause: error });
  }
}

export async function deleteTakeItemDb(
  listId: string,
  ownerId: string,
  itemId: string,
): Promise<{
  affectedUserId: string | null;
  updatedTargets: TakeItemTargetUpdateSummary[];
}> {
  if (!isSafeId(itemId)) {
    throw new AppHttpError(400, 'ID item tidak valid.');
  }
  try {
    await assertTakeItemListOwner(listId, ownerId);

    const txResult = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(takeItems)
        .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)))
        .for('update');
      const existingItem = existingRows[0];
      if (!existingItem) {
        return {
          affectedUserId: null,
          updatedTargets: [] as TakeItemTargetUpdateSummary[],
          outcomes: [] as TargetProgressOutcome[],
        };
      }

      await tx
        .delete(takeItems)
        .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)));

      if (
        existingItem.takenBy &&
        (existingItem.status === 'reserved' || existingItem.status === 'claimed')
      ) {
        const synced = await syncTakeItemUserTargetsOnListChangeTx(tx, {
          listId,
          itemLabel: existingItem.label,
          userId: existingItem.takenBy,
          userName: existingItem.takenByName,
          changeType: 'delete',
        });
        return {
          affectedUserId: existingItem.takenBy,
          updatedTargets: synced.updatedTargets,
          outcomes: synced.outcomes,
        };
      }

      return {
        affectedUserId: null,
        updatedTargets: [] as TakeItemTargetUpdateSummary[],
        outcomes: [] as TargetProgressOutcome[],
      };
    });

    await Promise.all(
      txResult.outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)),
    );

    return {
      affectedUserId: txResult.affectedUserId,
      updatedTargets: txResult.updatedTargets,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deleteTakeItemDb', error);
    throw new Error('Gagal menghapus item.', { cause: error });
  }
}

export async function ownerReleaseTakeItemDb(
  listId: string,
  ownerId: string,
  itemId: string,
): Promise<{
  releasedUserId: string | null;
  updatedTargets: TakeItemTargetUpdateSummary[];
}> {
  if (!isSafeId(itemId)) {
    throw new AppHttpError(400, 'ID item tidak valid.');
  }
  try {
    const list = await assertTakeItemListOwner(listId, ownerId);

    const txResult = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(takeItems)
        .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)))
        .for('update');
      const existingItem = existingRows[0];
      if (!existingItem) {
        return {
          existingItem: null,
          updatedTargets: [] as TakeItemTargetUpdateSummary[],
          outcomes: [] as TargetProgressOutcome[],
        };
      }

      const now = new Date();
      await tx
        .update(takeItems)
        .set({
          status: 'available',
          takenBy: null,
          takenByName: null,
          takenUntil: null,
          updatedAt: now,
        })
        .where(and(eq(takeItems.id, itemId), eq(takeItems.listId, listId)));

      if (
        existingItem.takenBy &&
        (existingItem.status === 'reserved' || existingItem.status === 'claimed')
      ) {
        const synced = await syncTakeItemUserTargetsOnListChangeTx(tx, {
          listId,
          itemLabel: existingItem.label,
          userId: existingItem.takenBy,
          userName: existingItem.takenByName,
          changeType: 'owner_release',
          now,
        });
        return {
          existingItem,
          updatedTargets: synced.updatedTargets,
          outcomes: synced.outcomes,
        };
      }

      return {
        existingItem,
        updatedTargets: [] as TakeItemTargetUpdateSummary[],
        outcomes: [] as TargetProgressOutcome[],
      };
    });

    await Promise.all(
      txResult.outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)),
    );

    const existingItem = txResult.existingItem;
    if (
      existingItem &&
      existingItem.takenBy &&
      existingItem.takenBy !== ownerId &&
      (existingItem.status === 'reserved' || existingItem.status === 'claimed')
    ) {
      await createNotificationDb({
        userId: existingItem.takenBy,
        category: 'take_item',
        title: 'Item dilepas oleh pemilik',
        message: `Item "${existingItem.label}" pada daftar "${list.title}" dilepas oleh ${list.ownerName}.`,
        link: `/take/${listId}`,
      });
    }

    return {
      releasedUserId: existingItem?.takenBy ?? null,
      updatedTargets: txResult.updatedTargets,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('ownerReleaseTakeItemDb', error);
    throw new Error('Gagal melepas item.', { cause: error });
  }
}

export async function takeItemFromListDb(input: {
  listId: string;
  itemId: string;
  userId: string;
  userName: string;
  formId?: string | null;
}): Promise<{ updatedTargets: TakeItemTargetUpdateSummary[] }> {
  if (!isSafeId(input.listId) || !isSafeId(input.itemId)) {
    throw new AppHttpError(400, 'ID daftar atau item tidak valid.');
  }
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);

  try {
    const takeMeta = await db.transaction(async (tx) => {
      const listRows = await tx
        .select()
        .from(takeItemLists)
        .where(eq(takeItemLists.id, input.listId))
        .limit(1);

      const listData = listRows[0];
      if (!listData) {
        throw new AppHttpError(404, 'Daftar item tidak ditemukan.');
      }

      const itemRows = await tx
        .select()
        .from(takeItems)
        .where(and(eq(takeItems.id, input.itemId), eq(takeItems.listId, input.listId)))
        .for('update');

      const itemData = itemRows[0];
      if (!itemData) {
        throw new AppHttpError(404, 'Item tidak ditemukan atau sudah dihapus.');
      }

      const now = new Date();
      const nowMs = now.getTime();
      const isExpired =
        itemData.status === 'reserved' &&
        itemData.takenUntil !== null &&
        itemData.takenUntil.getTime() < nowMs;

      if (itemData.status === 'claimed') {
        throw new AppHttpError(
          409,
          `Item "${itemData.label}" sudah diambil pengguna lain.`,
        );
      }

      if (
        itemData.status === 'reserved' &&
        itemData.takenBy !== input.userId &&
        !isExpired
      ) {
        throw new AppHttpError(
          409,
          `Item "${itemData.label}" sudah diambil oleh ${itemData.takenByName ?? 'pengguna lain'}.`,
        );
      }

      if (
        itemData.status === 'reserved' &&
        itemData.takenBy === input.userId &&
        !isExpired
      ) {
        return null;
      }

      const takenUntil = null;

      await tx
        .update(takeItems)
        .set({
          status: 'reserved',
          takenBy: input.userId,
          takenByName: cleanUserName,
          takenUntil,
          updatedAt: now,
        })
        .where(and(eq(takeItems.id, input.itemId), eq(takeItems.listId, input.listId)));

      const { updatedTargets, outcomes } =
        await incrementOrCreateSubmissionTargetFromTakeItemTx(tx, {
          listId: input.listId,
          itemLabel: itemData.label,
          userId: input.userId,
          userName: cleanUserName,
          preferredFormId: input.formId,
          now,
        });

      const allListItems = await tx
        .select({
          id: takeItems.id,
          status: takeItems.status,
          takenUntil: takeItems.takenUntil,
        })
        .from(takeItems)
        .where(eq(takeItems.listId, input.listId));

      const hasAvailable = allListItems.some((row) => {
        if (row.id === input.itemId) return false;
        if (row.status === 'available') return true;
        if (
          row.status === 'reserved' &&
          row.takenUntil !== null &&
          row.takenUntil.getTime() < nowMs
        ) {
          return true;
        }
        return false;
      });

      return {
        ownerId: listData.ownerId,
        listTitle: listData.title,
        allTaken: allListItems.length > 0 && !hasAvailable,
        updatedTargets,
        outcomes,
      };
    });

    if (takeMeta?.outcomes?.length) {
      await Promise.all(
        takeMeta.outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)),
      );
    }

    if (takeMeta && takeMeta.allTaken && takeMeta.ownerId !== input.userId) {
      await createNotificationDb({
        userId: takeMeta.ownerId,
        category: 'take_item',
        title: 'Semua item telah diambil',
        message: `Seluruh item pada daftar "${takeMeta.listTitle}" kini sudah terambil.`,
        link: `/take-items/${input.listId}/edit`,
      });
    }

    return {
      updatedTargets: takeMeta?.updatedTargets ?? [],
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('takeItemFromListDb', error);
    throw new Error('Item tidak dapat diambil. Silakan coba lagi.', { cause: error });
  }
}

export async function releaseTakeItemDb(input: {
  listId: string;
  itemId: string;
  userId: string;
}): Promise<{ updatedTargets: TakeItemTargetUpdateSummary[] }> {
  if (!isSafeId(input.listId) || !isSafeId(input.itemId)) {
    return { updatedTargets: [] };
  }

  try {
    const txResult = await db.transaction(async (tx) => {
      const itemRows = await tx
        .select()
        .from(takeItems)
        .where(and(eq(takeItems.id, input.itemId), eq(takeItems.listId, input.listId)))
        .for('update');

      const data = itemRows[0];
      if (!data) {
        return {
          updatedTargets: [] as TakeItemTargetUpdateSummary[],
          outcomes: [] as TargetProgressOutcome[],
        };
      }

      if (data.status === 'reserved' && data.takenBy === input.userId) {
        const now = new Date();
        await tx
          .update(takeItems)
          .set({
            status: 'available',
            takenBy: null,
            takenByName: null,
            takenUntil: null,
            updatedAt: now,
          })
          .where(and(eq(takeItems.id, input.itemId), eq(takeItems.listId, input.listId)));

        return syncTakeItemUserTargetsOnListChangeTx(tx, {
          listId: input.listId,
          itemLabel: data.label,
          userId: input.userId,
          userName: data.takenByName,
          changeType: 'release',
          now,
        });
      }

      return {
        updatedTargets: [] as TakeItemTargetUpdateSummary[],
        outcomes: [] as TargetProgressOutcome[],
      };
    });

    await Promise.all(
      txResult.outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)),
    );

    return {
      updatedTargets: txResult.updatedTargets,
    };
  } catch (error) {
    logDbError('releaseTakeItemDb', error);
    throw new Error('Gagal melepas item.', { cause: error });
  }
}

// ============================================================================
// Live Sheet Shares & Viewers
// ============================================================================

export function serializeLiveSheetSecret(row: typeof liveSheetShares.$inferSelect) {
  return {
    formId: row.formId,
    ownerId: row.ownerId,
    activeShareToken: row.activeShareToken,
    active: row.active,
    clientShareToken: row.clientShareToken ?? null,
    clientActive: Boolean(row.clientActive),
    partnerShareToken: row.partnerShareToken ?? null,
    partnerActive: Boolean(row.partnerActive),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeLiveSheetShare(
  row: typeof liveSheetShares.$inferSelect,
  matchedToken?: string,
) {
  const isClient = Boolean(
    matchedToken && row.clientShareToken && row.clientShareToken === matchedToken,
  );
  const isPartner = Boolean(
    matchedToken && row.partnerShareToken && row.partnerShareToken === matchedToken,
  );
  const accessMode: 'public' | 'client' | 'partner' = isClient
    ? 'client'
    : isPartner
      ? 'partner'
      : 'public';
  return {
    shareToken: isClient
      ? (row.clientShareToken ?? '')
      : isPartner
        ? (row.partnerShareToken ?? '')
        : row.activeShareToken,
    formId: row.formId,
    ownerId: row.ownerId,
    formTitle: row.formTitle,
    active: isClient
      ? Boolean(row.clientActive && row.clientShareToken)
      : isPartner
        ? Boolean(row.partnerActive && row.partnerShareToken)
        : row.active,
    accessMode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertShareTargetOwnership(targetId: string, ownerId: string) {
  if (!isSafeId(targetId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  const [formRows, groupRows] = await Promise.all([
    db.select().from(forms).where(eq(forms.id, targetId)).limit(1),
    db.select().from(batchGroups).where(eq(batchGroups.groupId, targetId)).limit(1),
  ]);

  const owner = formRows[0]?.ownerId ?? groupRows[0]?.ownerId ?? null;
  if (!owner) {
    throw new AppHttpError(404, 'Formulir tidak ditemukan.');
  }
  if (owner !== ownerId) {
    throw new AppHttpError(403, 'Anda tidak memiliki izin mengelola Live Sheet ini.');
  }
}

export async function getLiveSheetSecretDb(formId: string, ownerId: string) {
  if (!isSafeId(formId)) return null;
  try {
    const rows = await db
      .select()
      .from(liveSheetShares)
      .where(eq(liveSheetShares.formId, formId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    if (row.ownerId !== ownerId) {
      throw new AppHttpError(403, 'Anda tidak memiliki akses ke Live Sheet ini.');
    }
    return serializeLiveSheetSecret(row);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getLiveSheetSecretDb', error);
    throw new Error('Gagal memuat konfigurasi bagikan Live Sheet.', { cause: error });
  }
}

export async function enableLiveSheetShareDb(input: {
  formId: string;
  ownerId: string;
  ownerEmail?: string;
  formTitle: string;
  target?: 'public' | 'client' | 'partner';
}) {
  try {
    await assertShareTargetOwnership(input.formId, input.ownerId);
    const entitlement = await getEffectiveEntitlementForUser(
      input.ownerId,
      input.ownerEmail ?? '',
    );
    if (!entitlement.limits.allowLiveSheetShare) {
      throw new AppHttpError(
        403,
        'Bagikan Live Sheet ke penonton eksternal tersedia mulai paket Plus.',
        'QUOTA_EXCEEDED',
      );
    }
    const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(0, 150);
    const target: 'public' | 'client' | 'partner' =
      input.target === 'client'
        ? 'client'
        : input.target === 'partner'
          ? 'partner'
          : 'public';

    const existingRows = await db
      .select()
      .from(liveSheetShares)
      .where(eq(liveSheetShares.formId, input.formId))
      .limit(1);

    const existing = existingRows[0];
    const now = new Date();

    if (existing) {
      if (target === 'client') {
        const clientToken = existing.clientShareToken || generateShareToken();
        await db
          .update(liveSheetShares)
          .set({
            clientActive: true,
            clientShareToken: clientToken,
            formTitle: cleanTitle,
            updatedAt: now,
          })
          .where(eq(liveSheetShares.formId, input.formId));
        return clientToken;
      }

      if (target === 'partner') {
        const partnerToken = existing.partnerShareToken || generateShareToken();
        await db
          .update(liveSheetShares)
          .set({
            partnerActive: true,
            partnerShareToken: partnerToken,
            formTitle: cleanTitle,
            updatedAt: now,
          })
          .where(eq(liveSheetShares.formId, input.formId));
        return partnerToken;
      }

      await db
        .update(liveSheetShares)
        .set({
          active: true,
          formTitle: cleanTitle,
          updatedAt: now,
        })
        .where(eq(liveSheetShares.formId, input.formId));
      return existing.activeShareToken;
    }

    const publicToken = generateShareToken();
    const clientToken = target === 'client' ? generateShareToken() : null;
    const partnerToken = target === 'partner' ? generateShareToken() : null;
    await db.insert(liveSheetShares).values({
      formId: input.formId,
      ownerId: input.ownerId,
      activeShareToken: publicToken,
      clientShareToken: clientToken,
      partnerShareToken: partnerToken,
      formTitle: cleanTitle,
      active: target === 'public',
      clientActive: target === 'client',
      partnerActive: target === 'partner',
      accessMode: 'public',
      createdAt: now,
      updatedAt: now,
    });
    return target === 'client'
      ? clientToken!
      : target === 'partner'
        ? partnerToken!
        : publicToken;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('enableLiveSheetShareDb', error);
    throw new Error('Gagal mengaktifkan tautan Live Sheet.', { cause: error });
  }
}

export async function updateLiveSheetShareAccessModeDb(input: {
  formId: string;
  ownerId: string;
  formTitle: string;
  accessMode: 'public' | 'client';
}) {
  try {
    await assertShareTargetOwnership(input.formId, input.ownerId);
    const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(0, 150);
    const mode = input.accessMode === 'client' ? 'client' : 'public';

    const updated = await db
      .update(liveSheetShares)
      .set({
        accessMode: mode,
        formTitle: cleanTitle,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(liveSheetShares.formId, input.formId),
          eq(liveSheetShares.ownerId, input.ownerId),
        ),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Konfigurasi Live Sheet belum tersedia.');
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateLiveSheetShareAccessModeDb', error);
    throw new Error('Gagal mengubah mode akses Live Sheet.', { cause: error });
  }
}

export async function disableLiveSheetShareDb(
  formId: string,
  ownerId: string,
  target: 'public' | 'client' | 'partner' = 'public',
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  try {
    await db
      .update(liveSheetShares)
      .set(
        target === 'client'
          ? { clientActive: false, updatedAt: new Date() }
          : target === 'partner'
            ? { partnerActive: false, updatedAt: new Date() }
            : { active: false, updatedAt: new Date() },
      )
      .where(
        and(
          eq(liveSheetShares.formId, formId),
          eq(liveSheetShares.ownerId, ownerId),
        ),
      );
  } catch (error) {
    logDbError('disableLiveSheetShareDb', error);
    throw new Error('Gagal menonaktifkan tautan Live Sheet.', { cause: error });
  }
}

export async function regenerateLiveSheetShareDb(input: {
  formId: string;
  ownerId: string;
  ownerEmail?: string;
  formTitle: string;
  target?: 'public' | 'client' | 'partner';
}) {
  try {
    await assertShareTargetOwnership(input.formId, input.ownerId);
    const entitlement = await getEffectiveEntitlementForUser(
      input.ownerId,
      input.ownerEmail ?? '',
    );
    if (!entitlement.limits.allowLiveSheetShare) {
      throw new AppHttpError(
        403,
        'Bagikan Live Sheet ke penonton eksternal tersedia mulai paket Plus.',
        'QUOTA_EXCEEDED',
      );
    }
    const cleanTitle = (input.formTitle.trim() || 'Formulir Tanpa Judul').slice(0, 150);
    const target: 'public' | 'client' | 'partner' =
      input.target === 'client'
        ? 'client'
        : input.target === 'partner'
          ? 'partner'
          : 'public';
    const newToken = generateShareToken();
    const now = new Date();

    const existingRows = await db
      .select()
      .from(liveSheetShares)
      .where(eq(liveSheetShares.formId, input.formId))
      .limit(1);

    const existing = existingRows[0];
    if (existing) {
      await db
        .update(liveSheetShares)
        .set(
          target === 'client'
            ? {
                clientShareToken: newToken,
                clientActive: true,
                formTitle: cleanTitle,
                updatedAt: now,
              }
            : target === 'partner'
              ? {
                  partnerShareToken: newToken,
                  partnerActive: true,
                  formTitle: cleanTitle,
                  updatedAt: now,
                }
              : {
                  activeShareToken: newToken,
                  active: true,
                  formTitle: cleanTitle,
                  updatedAt: now,
                },
        )
        .where(eq(liveSheetShares.formId, input.formId));
      return newToken;
    }

    const publicToken = target === 'public' ? newToken : generateShareToken();
    const clientToken = target === 'client' ? newToken : null;
    const partnerToken = target === 'partner' ? newToken : null;
    await db.insert(liveSheetShares).values({
      formId: input.formId,
      ownerId: input.ownerId,
      activeShareToken: publicToken,
      clientShareToken: clientToken,
      partnerShareToken: partnerToken,
      formTitle: cleanTitle,
      active: target === 'public',
      clientActive: target === 'client',
      partnerActive: target === 'partner',
      accessMode: 'public',
      createdAt: now,
      updatedAt: now,
    });

    return newToken;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('regenerateLiveSheetShareDb', error);
    throw new Error('Gagal membuat ulang tautan Live Sheet.', { cause: error });
  }
}

async function findLiveSheetShareByToken(shareToken: string) {
  const rows = await db
    .select()
    .from(liveSheetShares)
    .where(
      or(
        eq(liveSheetShares.activeShareToken, shareToken),
        eq(liveSheetShares.clientShareToken, shareToken),
        eq(liveSheetShares.partnerShareToken, shareToken),
      ),
    )
    .limit(1);

  const share = rows[0];
  if (!share) return null;
  const isClient = Boolean(
    share.clientShareToken && share.clientShareToken === shareToken,
  );
  const isPartner = Boolean(
    share.partnerShareToken && share.partnerShareToken === shareToken,
  );
  const accessMode: 'public' | 'client' | 'partner' = isClient
    ? 'client'
    : isPartner
      ? 'partner'
      : 'public';
  const isActive = isClient
    ? Boolean(share.clientActive)
    : isPartner
      ? Boolean(share.partnerActive)
      : Boolean(share.active);
  return {
    share,
    accessMode,
    isActive,
  };
}

export async function getSharedLiveSheetByTokenDb(shareToken: string) {
  if (!isSafeToken(shareToken)) {
    return { state: 'invalid' as const };
  }
  try {
    const found = await findLiveSheetShareByToken(shareToken);
    if (!found || !found.isActive) {
      return { state: 'invalid' as const };
    }

    return {
      state: 'ok' as const,
      share: serializeLiveSheetShare(found.share, shareToken),
    };
  } catch (error) {
    logDbError('getSharedLiveSheetByTokenDb', error);
    throw new Error('Gagal memeriksa tautan Live Sheet.', { cause: error });
  }
}

export async function registerLiveSheetViewerDb(shareToken: string, uid: string) {
  if (!isSafeToken(shareToken)) {
    return { state: 'invalid' as const };
  }
  try {
    const found = await findLiveSheetShareByToken(shareToken);
    if (!found || !found.isActive) {
      return { state: 'invalid' as const };
    }

    const viewerId = `${found.share.formId}_${uid}`;
    const now = new Date();
    await db
      .insert(liveSheetViewers)
      .values({
        viewerId,
        formId: found.share.formId,
        uid,
        shareToken,
        joinedAt: now,
      })
      .onConflictDoUpdate({
        target: liveSheetViewers.viewerId,
        set: {
          shareToken,
          joinedAt: now,
        },
      });

    return {
      state: 'ok' as const,
      share: serializeLiveSheetShare(found.share, shareToken),
    };
  } catch (error) {
    logDbError('registerLiveSheetViewerDb', error);
    throw new Error('Gagal mendaftarkan akses penonton Live Sheet.', { cause: error });
  }
}

export async function resolveAuthorizedSharedSheet(shareToken: string, viewerUid?: string) {
  if (!isSafeToken(shareToken)) {
    throw new AppHttpError(403, 'Tautan Live Sheet tidak valid.', 'PERMISSION_DENIED');
  }

  const found = await findLiveSheetShareByToken(shareToken);
  if (!found || !found.isActive) {
    throw new AppHttpError(403, 'Tautan Live Sheet tidak aktif.', 'PERMISSION_DENIED');
  }

  const { share, accessMode } = found;

  if (accessMode === 'partner' && !viewerUid) {
    throw new AppHttpError(
      401,
      'Silakan masuk untuk mengakses Live Sheet Partner.',
      'UNAUTHENTICATED',
    );
  }

  const groupRows = await db
    .select()
    .from(batchGroups)
    .where(eq(batchGroups.groupId, share.formId))
    .limit(1);

  const group = groupRows[0] ?? null;
  const allowedFormIds = new Set<string>([share.formId]);
  if (group && Array.isArray(group.items)) {
    for (const item of group.items) {
      if (item.formId) allowedFormIds.add(item.formId);
    }
  }

  return { share, accessMode, group, allowedFormIds };
}

export async function getSharedBatchGroupDb(shareToken: string, viewerUid?: string) {
  try {
    const { group } = await resolveAuthorizedSharedSheet(shareToken, viewerUid);
    return group ? await enrichBatchGroupWithStatuses(group) : null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedBatchGroupDb', error);
    throw new Error('Gagal memuat grup sheet Live Sheet.', { cause: error });
  }
}

export async function getSharedFormDb(
  shareToken: string,
  formId: string,
  viewerUid?: string,
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  try {
    const { allowedFormIds } = await resolveAuthorizedSharedSheet(shareToken, viewerUid);
    if (!allowedFormIds.has(formId)) {
      throw new AppHttpError(403, 'Formulir tidak termasuk dalam tautan ini.', 'PERMISSION_DENIED');
    }
    const rows = await db.select().from(forms).where(eq(forms.id, formId)).limit(1);
    return rows[0]
      ? serializeFormSummary(rows[0], { includeCustomConditions: true })
      : null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedFormDb', error);
    throw new Error('Gagal memuat formulir Live Sheet.', { cause: error });
  }
}

export async function getSharedFormQuestionsDb(
  shareToken: string,
  formId: string,
  viewerUid?: string,
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  try {
    const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(shareToken, viewerUid);
    if (!allowedFormIds.has(formId)) {
      throw new AppHttpError(403, 'Formulir tidak termasuk dalam tautan ini.', 'PERMISSION_DENIED');
    }
    const formRows = await db
      .select({ status: forms.status })
      .from(forms)
      .where(eq(forms.id, formId))
      .limit(1);
    if (!formRows[0]) {
      return [];
    }
    const rows = await db
      .select()
      .from(formQuestions)
      .where(eq(formQuestions.formId, formId))
      .orderBy(asc(formQuestions.order));
    const activeRows = rows.filter(
      (row) =>
        !isNonInputQuestionType(row.type) ||
        (row.type === 'page_break' &&
          (row.pageBreakSettings as { mode?: string } | null)?.mode === 'stage'),
    );
    const filteredRows =
      accessMode === 'client'
        ? activeRows.filter((row) => row.type !== 'choice_team')
        : activeRows;
    return filteredRows.map(serializeFormQuestion);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedFormQuestionsDb', error);
    throw new Error('Gagal memuat pertanyaan Live Sheet.', { cause: error });
  }
}

export async function getSharedFormSubmissionsDb(
  shareToken: string,
  formId: string,
  viewerUid?: string,
) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  try {
    const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(shareToken, viewerUid);
    if (!allowedFormIds.has(formId)) {
      throw new AppHttpError(403, 'Formulir tidak termasuk dalam tautan ini.', 'PERMISSION_DENIED');
    }
    const formRows = await db
      .select({
        status: forms.status,
        approvementEnabled: forms.approvementEnabled,
      })
      .from(forms)
      .where(eq(forms.id, formId))
      .limit(1);
    if (!formRows[0]) {
      return [];
    }
    const approvementEnabled = Boolean(formRows[0].approvementEnabled);
    const [rows, sensitiveQuestionIds] = await Promise.all([
      db
        .select()
        .from(submissions)
        .where(eq(submissions.formId, formId))
        .orderBy(desc(submissions.submittedAt)),
      getSensitiveQuestionIdsForFormDb(formId),
    ]);

    if (accessMode !== 'client') {
      return rows.map((r) => {
        const serialized = serializeSubmission(r, approvementEnabled, {
          includeCustomCondition: true,
        });
        const rawSnapshots = Array.isArray(serialized.questionSnapshots)
          ? (serialized.questionSnapshots as Array<{ id?: string; type?: string }>)
          : [];
        return {
          ...serialized,
          answers: maskSensitiveAnswersMap(serialized.answers, sensitiveQuestionIds),
          questionSnapshots: rawSnapshots.filter(
            (snap) => !snap?.type || !isNonInputQuestionType(snap.type),
          ),
        };
      });
    }

    const teamOrReadOnlyQuestions = await db
      .select({ id: formQuestions.id, type: formQuestions.type })
      .from(formQuestions)
      .where(
        and(
          eq(formQuestions.formId, formId),
          or(
            eq(formQuestions.type, 'choice_team'),
            inArray(formQuestions.type, Array.from(NON_INPUT_QUESTION_TYPES)),
          ),
        ),
      );
    const hiddenQuestionIds = new Set(teamOrReadOnlyQuestions.map((q) => q.id));

    return rows.map((row) => {
      const serialized = serializeSubmission(row, approvementEnabled, {
        includeCustomCondition: true,
      });
      const hiddenIds = new Set(hiddenQuestionIds);
      const rawSnapshots = Array.isArray(serialized.questionSnapshots)
        ? (serialized.questionSnapshots as Array<{ id?: string; type?: string }>)
        : [];
      for (const snap of rawSnapshots) {
        if (
          (snap?.type === 'choice_team' ||
            (typeof snap?.type === 'string' && isNonInputQuestionType(snap.type))) &&
          typeof snap.id === 'string'
        ) {
          hiddenIds.add(snap.id);
        }
      }
      const nextAnswers: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(serialized.answers ?? {})) {
        const isTeamObj =
          typeof val === 'object' &&
          val !== null &&
          !Array.isArray(val) &&
          'teamName' in val &&
          'connectionId' in val;
        if (hiddenIds.has(key) || isTeamObj) continue;
        nextAnswers[key] = val;
      }
      return {
        ...serialized,
        answers: maskSensitiveAnswersMap(nextAnswers, sensitiveQuestionIds),
        questionSnapshots: rawSnapshots.filter(
          (snap) =>
            snap?.type !== 'choice_team' &&
            (!snap?.type || !isNonInputQuestionType(snap.type)),
        ),
      };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedFormSubmissionsDb', error);
    throw new Error('Gagal memuat respons Live Sheet.', { cause: error });
  }
}

export async function updateSharedSubmissionApprovalDb(input: {
  shareToken: string;
  submissionId: string;
  decision: unknown;
  note?: unknown;
  stageId?: unknown;
  actorUid?: string;
  actorName?: string;
}) {
  const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(
    input.shareToken,
    input.actorUid,
  );
  if (accessMode === 'public') {
    throw new AppHttpError(
      403,
      'Tautan publik hanya bersifat hanya-baca.',
      'PERMISSION_DENIED',
    );
  }

  return updateSubmissionApprovalDb({
    submissionId: input.submissionId,
    decision: input.decision,
    note: input.note,
    stageId: input.stageId,
    actorRole: accessMode,
    actorUid: accessMode === 'partner' ? input.actorUid : null,
    actorName: accessMode === 'partner' ? input.actorName : 'Klien',
    allowedFormIds,
  });
}

export async function bulkUpdateSharedSubmissionApprovalDb(input: {
  shareToken: string;
  submissionIds: unknown;
  decision: unknown;
  note?: unknown;
  stageId?: unknown;
  actorUid?: string;
  actorName?: string;
}) {
  const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(
    input.shareToken,
    input.actorUid,
  );
  if (accessMode === 'public') {
    throw new AppHttpError(
      403,
      'Tautan publik hanya bersifat hanya-baca.',
      'PERMISSION_DENIED',
    );
  }

  return bulkUpdateSubmissionApprovalDb({
    submissionIds: input.submissionIds,
    decision: input.decision,
    note: input.note,
    stageId: input.stageId,
    actorRole: accessMode,
    actorUid: accessMode === 'partner' ? input.actorUid : null,
    actorName: accessMode === 'partner' ? input.actorName : 'Klien',
    allowedFormIds,
  });
}

export async function applySharedSubmissionCustomConditionDb(input: {
  shareToken: string;
  submissionIds: unknown;
  conditionId?: unknown;
  note?: unknown;
  actorUid?: string;
  actorName?: string;
}) {
  const { accessMode, allowedFormIds } = await resolveAuthorizedSharedSheet(
    input.shareToken,
    input.actorUid,
  );
  if (accessMode === 'public') {
    throw new AppHttpError(
      403,
      'Tautan publik hanya bersifat hanya-baca.',
      'PERMISSION_DENIED',
    );
  }
  if (!Array.isArray(input.submissionIds)) {
    throw new AppHttpError(400, 'Daftar respons tidak valid.');
  }

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const raw of input.submissionIds) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    uniqueIds.push(trimmed);
  }

  if (uniqueIds.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu respons untuk ditandai.');
  }
  if (uniqueIds.length > 500) {
    throw new AppHttpError(
      400,
      'Maksimal 500 respons dapat ditandai sekaligus.',
    );
  }
  if (!uniqueIds.every((id) => isSafeId(id))) {
    throw new AppHttpError(400, 'Terdapat ID respons yang tidak valid.');
  }

  const rawConditionId =
    typeof input.conditionId === 'string' ? input.conditionId.trim() : '';
  const isClearing = !rawConditionId;
  const cleanNote = isClearing
    ? ''
    : typeof input.note === 'string'
      ? input.note.trim().slice(0, CUSTOM_CONDITION_NOTE_MAX)
      : '';

  try {
    await ensureFormQuotaColumnsDb();

    let resolvedActorName =
      accessMode === 'partner'
        ? (input.actorName ?? '').trim().slice(0, 80)
        : 'Klien';
    if (accessMode === 'partner' && !resolvedActorName && input.actorUid && isSafeId(input.actorUid)) {
      const userRows = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.uid, input.actorUid))
        .limit(1);
      resolvedActorName = (userRows[0]?.name ?? '').trim().slice(0, 80) || 'Partner';
    }

    const subRows = await db
      .select()
      .from(submissions)
      .where(inArray(submissions.id, uniqueIds));

    if (subRows.length === 0) {
      throw new AppHttpError(404, 'Respons yang dipilih tidak ditemukan.');
    }
    if (subRows.some((s) => !allowedFormIds.has(s.formId))) {
      throw new AppHttpError(
        403,
        'Formulir tidak termasuk dalam tautan ini.',
        'PERMISSION_DENIED',
      );
    }

    const involvedFormIds = Array.from(new Set(subRows.map((s) => s.formId)));
    const formRows = await db
      .select({
        id: forms.id,
        approvementEnabled: forms.approvementEnabled,
        customConditions: forms.customConditions,
      })
      .from(forms)
      .where(inArray(forms.id, involvedFormIds));

    const formMap = new Map(formRows.map((f) => [f.id, f]));
    let targetCondition: { id: string; label: string; tone: string } | null = null;

    if (!isClearing) {
      for (const fId of involvedFormIds) {
        const f = formMap.get(fId);
        if (!f) {
          throw new AppHttpError(404, 'Formulir terkait tidak ditemukan.');
        }
        const defs = sanitizeCustomConditionDefinitions(f.customConditions);
        const match = defs.find((d) => d.id === rawConditionId);
        if (!match) {
          throw new AppHttpError(
            400,
            'Kondisi kustom yang dipilih tidak tersedia pada formulir ini.',
          );
        }
        targetCondition = match;
      }
    }

    const now = new Date();
    await db
      .update(submissions)
      .set({
        customConditionId: targetCondition ? targetCondition.id : null,
        customConditionLabel: targetCondition ? targetCondition.label : null,
        customConditionTone: targetCondition ? targetCondition.tone : null,
        customConditionNote: cleanNote,
        customConditionUpdatedAt: now,
        customConditionUpdatedByUid:
          accessMode === 'partner' && input.actorUid && isSafeId(input.actorUid)
            ? input.actorUid
            : null,
        customConditionUpdatedByName: resolvedActorName || null,
      })
      .where(inArray(submissions.id, uniqueIds));

    const [updatedRows, sensitiveByForm, hiddenQuestionsByForm] = await Promise.all([
      db
        .select()
        .from(submissions)
        .where(inArray(submissions.id, uniqueIds)),
      Promise.all(
        involvedFormIds.map(async (fId) => [
          fId,
          await getSensitiveQuestionIdsForFormDb(fId),
        ] as const),
      ),
      accessMode === 'client'
        ? Promise.all(
            involvedFormIds.map(async (fId) => {
              const qRows = await db
                .select({ id: formQuestions.id })
                .from(formQuestions)
                .where(
                  and(
                    eq(formQuestions.formId, fId),
                    or(
                      eq(formQuestions.type, 'choice_team'),
                      inArray(formQuestions.type, Array.from(NON_INPUT_QUESTION_TYPES)),
                    ),
                  ),
                );
              return [fId, new Set(qRows.map((q) => q.id))] as const;
            }),
          )
        : Promise.resolve([] as Array<readonly [string, Set<string>]>),
    ]);

    const sensitiveMap = new Map(sensitiveByForm);
    const hiddenByFormMap = new Map(hiddenQuestionsByForm);

    const serialized = updatedRows.map((row) => {
      const base = serializeSubmission(
        row,
        Boolean(formMap.get(row.formId)?.approvementEnabled),
        { includeCustomCondition: true },
      );
      const sensitiveIds = sensitiveMap.get(row.formId) ?? new Set<string>();
      const rawSnapshots = Array.isArray(base.questionSnapshots)
        ? (base.questionSnapshots as Array<{ id?: string; type?: string }>)
        : [];

      if (accessMode !== 'client') {
        return {
          ...base,
          answers: maskSensitiveAnswersMap(base.answers, sensitiveIds),
          questionSnapshots: rawSnapshots.filter(
            (snap) => !snap?.type || !isNonInputQuestionType(snap.type),
          ),
        };
      }

      const hiddenIds = new Set(hiddenByFormMap.get(row.formId) ?? []);
      for (const snap of rawSnapshots) {
        if (
          (snap?.type === 'choice_team' ||
            (typeof snap?.type === 'string' && isNonInputQuestionType(snap.type))) &&
          typeof snap.id === 'string'
        ) {
          hiddenIds.add(snap.id);
        }
      }
      const nextAnswers: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(base.answers ?? {})) {
        const isTeamObj =
          typeof val === 'object' &&
          val !== null &&
          !Array.isArray(val) &&
          'teamName' in val &&
          'connectionId' in val;
        if (hiddenIds.has(key) || isTeamObj) continue;
        nextAnswers[key] = val;
      }
      return {
        ...base,
        answers: maskSensitiveAnswersMap(nextAnswers, sensitiveIds),
        questionSnapshots: rawSnapshots.filter(
          (snap) =>
            snap?.type !== 'choice_team' &&
            (!snap?.type || !isNonInputQuestionType(snap.type)),
        ),
      };
    });

    return {
      submissions: serialized,
      affectedFormIds: involvedFormIds,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('applySharedSubmissionCustomConditionDb', error);
    throw new Error('Gagal menerapkan kondisi kustom pada respons.', { cause: error });
  }
}

async function assertSharedTakeItemListAccess(
  shareToken: string,
  listId: string,
  viewerUid?: string,
) {
  if (!isSafeId(listId)) {
    throw new AppHttpError(400, 'ID daftar item tidak valid.');
  }
  const { allowedFormIds } = await resolveAuthorizedSharedSheet(shareToken, viewerUid);
  const allowedIds = Array.from(allowedFormIds);
  const formRows = await db
    .select()
    .from(forms)
    .where(inArray(forms.id, allowedIds));

  let linked = formRows.some(
    (f) =>
      f.takeItemListId === listId ||
      (f.firstPageSettings as { takeItemListId?: string | null } | null)?.takeItemListId ===
        listId,
  );
  if (!linked && allowedIds.length > 0) {
    const stageBreakRows = await db
      .select({ pageBreakSettings: formQuestions.pageBreakSettings })
      .from(formQuestions)
      .where(
        and(
          inArray(formQuestions.formId, allowedIds),
          eq(formQuestions.type, 'page_break'),
        ),
      );
    linked = stageBreakRows.some((row) => {
      const settings = row.pageBreakSettings as { takeItemListId?: string | null } | null;
      return settings?.takeItemListId === listId;
    });
  }
  if (!linked) {
    throw new AppHttpError(403, 'Daftar item tidak termasuk dalam tautan ini.', 'PERMISSION_DENIED');
  }
}

export async function getSharedTakeItemListDb(
  shareToken: string,
  listId: string,
  viewerUid?: string,
) {
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    await assertSharedTakeItemListAccess(shareToken, listId, viewerUid);
    const rows = await db
      .select()
      .from(takeItemLists)
      .where(eq(takeItemLists.id, listId))
      .limit(1);
    return rows[0] ? serializeTakeItemList(rows[0]) : null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedTakeItemListDb', error);
    throw new Error('Gagal memuat status item.', { cause: error });
  }
}

export async function getSharedTakeItemsDb(
  shareToken: string,
  listId: string,
  viewerUid?: string,
) {
  try {
    await ensureTakeItemMultiClaimSchemaDb();
    await assertSharedTakeItemListAccess(shareToken, listId, viewerUid);
    const rows = await db
      .select()
      .from(takeItems)
      .where(eq(takeItems.listId, listId))
      .orderBy(asc(takeItems.order));

    const itemIds = rows.map((r) => r.id);
    const claimsMap = new Map<
      string,
      Array<{ userId: string; userName: string; quantity: number; claimedAt: Date }>
    >();

    if (itemIds.length > 0) {
      const claimsRows = await db
        .select()
        .from(takeItemClaims)
        .where(inArray(takeItemClaims.itemId, itemIds));

      for (const c of claimsRows) {
        const list = claimsMap.get(c.itemId) ?? [];
        list.push(c);
        claimsMap.set(c.itemId, list);
      }
    }

    return rows.map((row) => serializeTakeItem(row, claimsMap.get(row.id)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSharedTakeItemsDb', error);
    throw new Error('Gagal memuat daftar item.', { cause: error });
  }
}

// ============================================================================
// Recaps & Recap Shares
// ============================================================================

let recapCompletionColumnsEnsured = false;

export async function ensureRecapCompletionColumnsDb(): Promise<void> {
  if (recapCompletionColumnsEnsured) return;
  try {
    await db.execute(
      sql`ALTER TABLE recaps ADD COLUMN IF NOT EXISTS is_completed boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE recaps ADD COLUMN IF NOT EXISTS completed_at timestamptz`,
    );
    await db.execute(
      sql`ALTER TABLE recaps ADD COLUMN IF NOT EXISTS in_finance boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE recaps ADD COLUMN IF NOT EXISTS in_finance_at timestamptz`,
    );
    await db.execute(
      sql`ALTER TABLE recap_shares ADD COLUMN IF NOT EXISTS is_completed boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE recap_shares ADD COLUMN IF NOT EXISTS completed_at timestamptz`,
    );
    await db.execute(
      sql`ALTER TABLE recap_shares ADD COLUMN IF NOT EXISTS in_finance boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE recap_shares ADD COLUMN IF NOT EXISTS in_finance_at timestamptz`,
    );
    recapCompletionColumnsEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    recapCompletionColumnsEnsured = true;
  }
}

const VALID_PAYMENT_STATUSES = new Set<RecapPaymentStatus>([
  'unpaid',
  'paid',
  'hold',
  'issue',
  'cancelled',
]);

function sanitizeNumberMapServer(
  input: unknown,
  maxItems = 500,
  dropZero = false,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>).slice(
    0,
    maxItems,
  )) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    const val = Math.min(1_000_000_000, Math.max(0, Number(v) || 0));
    if (dropZero && val <= 0) continue;
    out[cleanKey] = val;
  }
  return out;
}

function sanitizeFeeConfig(config: Partial<RecapFeeConfig>): RecapFeeConfig {
  const baseFee = Math.min(
    1_000_000_000,
    Math.max(0, Number(config?.baseFee) || 0),
  );
  const rowFees = sanitizeNumberMapServer(config?.rowFees, 500, false);

  const groupBy =
    typeof config?.groupBy === 'string' && config.groupBy.trim()
      ? config.groupBy.trim().slice(0, 120)
      : undefined;

  let rowCounts: Record<string, number> | undefined;
  if (config?.rowCounts && typeof config.rowCounts === 'object') {
    const cleanCounts: Record<string, number> = {};
    for (const [k, v] of Object.entries(config.rowCounts).slice(0, 500)) {
      const cleanKey = k.trim();
      if (!cleanKey) continue;
      const count = Math.min(1_000_000, Math.max(0, Math.floor(Number(v) || 0)));
      if (count > 0) cleanCounts[cleanKey] = count;
    }
    if (Object.keys(cleanCounts).length > 0) {
      rowCounts = cleanCounts;
    }
  }

  let rowUserIds: Record<string, string> | undefined;
  if (config?.rowUserIds && typeof config.rowUserIds === 'object') {
    const cleanUserIds: Record<string, string> = {};
    for (const [k, v] of Object.entries(config.rowUserIds).slice(0, 500)) {
      const cleanKey = k.trim();
      const cleanUid = typeof v === 'string' ? v.trim().slice(0, 128) : '';
      if (cleanKey && cleanUid) {
        cleanUserIds[cleanKey] = cleanUid;
      }
    }
    if (Object.keys(cleanUserIds).length > 0) {
      rowUserIds = cleanUserIds;
    }
  }

  let feesByGroup: Record<string, Record<string, number>> | undefined;
  if (config?.feesByGroup && typeof config.feesByGroup === 'object') {
    const cleanByGroup: Record<string, Record<string, number>> = {};
    for (const [gKey, mapVal] of Object.entries(config.feesByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup) continue;
      const cleanMap = sanitizeNumberMapServer(mapVal, 500, true);
      if (Object.keys(cleanMap).length > 0) {
        cleanByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanByGroup).length > 0) {
      feesByGroup = cleanByGroup;
    }
  }

  let lockedRowsByGroup: Record<string, string[]> | undefined;
  if (config?.lockedRowsByGroup && typeof config.lockedRowsByGroup === 'object') {
    const cleanLocked: Record<string, string[]> = {};
    for (const [gKey, arr] of Object.entries(config.lockedRowsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !Array.isArray(arr)) continue;
      const cleanKeys = Array.from(
        new Set(
          arr
            .map((item) => (typeof item === 'string' ? item.trim() : ''))
            .filter(Boolean),
        ),
      ).slice(0, 500);
      if (cleanKeys.length > 0) {
        cleanLocked[cleanGroup] = cleanKeys;
      }
    }
    if (Object.keys(cleanLocked).length > 0) {
      lockedRowsByGroup = cleanLocked;
    }
  }

  let rowCountsByGroup: Record<string, Record<string, number>> | undefined;
  if (config?.rowCountsByGroup && typeof config.rowCountsByGroup === 'object') {
    const cleanCountsByGroup: Record<string, Record<string, number>> = {};
    for (const [gKey, mapVal] of Object.entries(config.rowCountsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !mapVal || typeof mapVal !== 'object') continue;
      const cleanMap: Record<string, number> = {};
      for (const [k, v] of Object.entries(mapVal).slice(0, 500)) {
        const cleanKey = k.trim();
        if (!cleanKey) continue;
        const count = Math.min(1_000_000, Math.max(0, Math.floor(Number(v) || 0)));
        if (count > 0) cleanMap[cleanKey] = count;
      }
      if (Object.keys(cleanMap).length > 0) {
        cleanCountsByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanCountsByGroup).length > 0) {
      rowCountsByGroup = cleanCountsByGroup;
    }
  }

  let rowUserIdsByGroup: Record<string, Record<string, string>> | undefined;
  if (config?.rowUserIdsByGroup && typeof config.rowUserIdsByGroup === 'object') {
    const cleanIdsByGroup: Record<string, Record<string, string>> = {};
    for (const [gKey, mapVal] of Object.entries(config.rowUserIdsByGroup).slice(0, 30)) {
      const cleanGroup = gKey.trim().slice(0, 120);
      if (!cleanGroup || !mapVal || typeof mapVal !== 'object') continue;
      const cleanMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(mapVal).slice(0, 500)) {
        const cleanKey = k.trim();
        const cleanUid = typeof v === 'string' ? v.trim().slice(0, 128) : '';
        if (cleanKey && cleanUid) cleanMap[cleanKey] = cleanUid;
      }
      if (Object.keys(cleanMap).length > 0) {
        cleanIdsByGroup[cleanGroup] = cleanMap;
      }
    }
    if (Object.keys(cleanIdsByGroup).length > 0) {
      rowUserIdsByGroup = cleanIdsByGroup;
    }
  }

  return {
    ...(baseFee > 0 ? { baseFee } : {}),
    ...(config?.baseFeeLocked ? { baseFeeLocked: true } : {}),
    defaultFee: 0,
    rowFees,
    ...(groupBy ? { groupBy } : {}),
    ...(rowCounts ? { rowCounts } : {}),
    ...(rowUserIds ? { rowUserIds } : {}),
    ...(feesByGroup ? { feesByGroup } : {}),
    ...(lockedRowsByGroup ? { lockedRowsByGroup } : {}),
    ...(rowCountsByGroup ? { rowCountsByGroup } : {}),
    ...(rowUserIdsByGroup ? { rowUserIdsByGroup } : {}),
    ...(config?.partnerSubmitted ? { partnerSubmitted: true } : {}),
  };
}

function collectPartnerCandidateTeamKeys(
  partnerName: string,
  partnerId?: string,
  connectionId?: string,
  extraNames?: string[],
  submissions?: RecapSubmissionItem[],
): string[] {
  const keys = new Set<string>();
  const addKey = (raw?: string | null) => {
    const k = (raw ?? '').trim().toLowerCase();
    if (k && k !== '__empty__') keys.add(k);
  };
  addKey(partnerName);
  if (extraNames) {
    for (const n of extraNames) addKey(n);
  }
  if (submissions && (partnerId || connectionId)) {
    for (const sub of submissions) {
      for (const [, v] of Object.entries(sub.answers ?? {})) {
        if (v && typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          const matchesConn =
            Boolean(connectionId) && obj.connectionId === connectionId;
          const matchesMember =
            Boolean(partnerId) && obj.memberId === partnerId;
          if ((matchesConn || matchesMember) && obj.teamName) {
            addKey(String(obj.teamName));
          }
        }
      }
      if (partnerId && sub.userId === partnerId) {
        addKey(sub.userName);
        addKey(extractSubmissionTeamNameServer(sub));
      }
    }
  }
  return Array.from(keys);
}

function resolveFeeFromGroupForPartner(
  groupFees: Record<string, number> | undefined,
  groupUserIds: Record<string, string> | undefined,
  candidateKeys: string[],
  partnerId?: string,
): number | undefined {
  if (!groupFees) return undefined;
  if (partnerId && groupFees[partnerId] !== undefined) {
    const val = Math.max(0, Number(groupFees[partnerId]) || 0);
    if (val > 0) return val;
  }
  if (partnerId && groupUserIds) {
    for (const [rowKey, uid] of Object.entries(groupUserIds)) {
      if (uid === partnerId && groupFees[rowKey] !== undefined) {
        const val = Math.max(0, Number(groupFees[rowKey]) || 0);
        if (val > 0) return val;
      }
    }
  }
  for (const key of candidateKeys) {
    if (groupFees[key] !== undefined) {
      const val = Math.max(0, Number(groupFees[key]) || 0);
      if (val > 0) return val;
    }
  }
  return undefined;
}

function resolveOwnerFeeForPartner(
  ownerFeeConfig: RecapFeeConfig | null | undefined,
  partnerName: string,
  partnerId?: string,
  options?: {
    connectionId?: string;
    extraTeamNames?: string[];
    submissions?: RecapSubmissionItem[];
  },
): number {
  if (!ownerFeeConfig) return 0;

  const candidateKeys = collectPartnerCandidateTeamKeys(
    partnerName,
    partnerId,
    options?.connectionId,
    options?.extraTeamNames,
    options?.submissions,
  );

  if (ownerFeeConfig.feesByGroup && typeof ownerFeeConfig.feesByGroup === 'object') {
    const userGroupFee = resolveFeeFromGroupForPartner(
      ownerFeeConfig.feesByGroup.__userName__,
      ownerFeeConfig.rowUserIdsByGroup?.__userName__ ?? ownerFeeConfig.rowUserIds,
      candidateKeys,
      partnerId,
    );
    if (userGroupFee !== undefined) return userGroupFee;

    const teamGroupFee = resolveFeeFromGroupForPartner(
      ownerFeeConfig.feesByGroup.__teamName__,
      ownerFeeConfig.rowUserIdsByGroup?.__teamName__ ?? ownerFeeConfig.rowUserIds,
      candidateKeys,
      partnerId,
    );
    if (teamGroupFee !== undefined) return teamGroupFee;

    // Intentionally return 0 if neither user nor team fee was assigned to this Partner;
    // never fall back to __formTitle__ or another member's/default fee.
    return 0;
  }

  // Legacy single-rowFees fallback (still never falls back to defaultFee)
  const legacyGroup = ownerFeeConfig.groupBy;
  if (legacyGroup && legacyGroup !== '__userName__' && legacyGroup !== '__teamName__') {
    return 0;
  }
  const legacyFee = resolveFeeFromGroupForPartner(
    ownerFeeConfig.rowFees,
    ownerFeeConfig.rowUserIds,
    candidateKeys,
    partnerId,
  );
  return legacyFee ?? 0;
}

function buildPartnerInitialFeeConfig(
  ownerFeeConfig: RecapFeeConfig | null | undefined,
  partnerName: string,
  partnerId?: string,
  existingPartnerConfig?: RecapFeeConfig | null,
  options?: {
    connectionId?: string;
    extraTeamNames?: string[];
    submissions?: RecapSubmissionItem[];
  },
): RecapFeeConfig | null {
  const assignedFeeFromOwner = resolveOwnerFeeForPartner(
    ownerFeeConfig,
    partnerName,
    partnerId,
    options,
  );
  if (existingPartnerConfig) {
    const nextBaseFee = ownerFeeConfig
      ? assignedFeeFromOwner
      : (existingPartnerConfig.baseFee ?? 0);
    const { baseFee: _prevBase, baseFeeLocked: _prevLock, ...rest } =
      existingPartnerConfig;
    return {
      ...rest,
      defaultFee: 0,
      ...(nextBaseFee > 0 ? { baseFee: nextBaseFee, baseFeeLocked: true } : {}),
    };
  }
  if (assignedFeeFromOwner <= 0) return null;
  return {
    baseFee: assignedFeeFromOwner,
    baseFeeLocked: true,
    defaultFee: 0,
    rowFees: {},
  };
}

function sanitizePaymentStatuses(
  statuses: Record<string, RecapPaymentStatusEntry>,
): Record<string, RecapPaymentStatusEntry> {
  const clean: Record<string, RecapPaymentStatusEntry> = {};
  const entries = Object.entries(statuses ?? {}).slice(0, 500);
  for (const [key, entry] of entries) {
    const cleanKey = key.trim();
    if (!cleanKey || !entry || !VALID_PAYMENT_STATUSES.has(entry.status)) continue;
    const note = typeof entry.note === 'string' ? entry.note.trim().slice(0, 120) : '';
    if (entry.status === 'unpaid' && !note) continue;
    clean[cleanKey] = {
      status: entry.status,
      ...(note ? { note } : {}),
      ...(typeof entry.updatedAtMs === 'number'
        ? { updatedAtMs: entry.updatedAtMs }
        : {}),
    };
  }
  return clean;
}

function serializeRecap(row: typeof recaps.$inferSelect) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    ...(row.ownerName ? { ownerName: row.ownerName } : {}),
    title: row.title,
    selectedFormIds: row.selectedFormIds ?? [],
    summaryData: row.summaryData as RecapRecord['summaryData'],
    ...(row.feeConfig ? { feeConfig: row.feeConfig as RecapFeeConfig } : {}),
    ...(row.paymentStatuses
      ? {
          paymentStatuses: row.paymentStatuses as Record<string, RecapPaymentStatusEntry>,
        }
      : {}),
    isCompleted: Boolean(row.isCompleted),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    inFinance: Boolean(row.inFinance),
    inFinanceAt: row.inFinanceAt ? row.inFinanceAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeRecapShare(row: typeof recapShares.$inferSelect) {
  return {
    id: row.shareId,
    shareId: row.shareId,
    recapId: row.recapId,
    recapTitle: row.recapTitle,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    partnerId: row.partnerId,
    partnerName: row.partnerName,
    connectionId: row.connectionId,
    totalForms: row.totalForms,
    totalSubmissions: row.totalSubmissions,
    ...(row.recapCreatedAt
      ? { recapCreatedAt: row.recapCreatedAt.toISOString() }
      : {}),
    status: row.status as RecapShareStatus,
    ...(row.feeConfig ? { feeConfig: row.feeConfig as RecapFeeConfig } : {}),
    ...(row.paymentStatuses
      ? {
          paymentStatuses: row.paymentStatuses as Record<string, RecapPaymentStatusEntry>,
        }
      : {}),
    isCompleted: Boolean(row.isCompleted),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    inFinance: Boolean(row.inFinance),
    inFinanceAt: row.inFinanceAt ? row.inFinanceAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function extractSubmissionTeamNameServer(sub: RecapSubmissionItem): string | null {
  for (const [qId, v] of Object.entries(sub.answers ?? {})) {
    if (v && typeof v === 'object' && 'teamName' in v) {
      const team = String((v as { teamName?: unknown }).teamName || '').trim();
      if (team) return team;
    }
    if (sub.questionSnapshots) {
      const qSnap = sub.questionSnapshots.find((q) => q.id === qId);
      if (
        qSnap &&
        (qSnap.type === 'choice_team' ||
          /tim|team|handle|partner|anggota/i.test(qSnap.title))
      ) {
        const textVal = String(v ?? '').trim();
        if (textVal) return textVal;
      }
    }
  }
  return null;
}

interface ServerSummaryContext {
  recapBasis?: RecapBasis;
  submissionsByForm?: Record<
    string,
    { formTitle: string; count: number; quota?: number | null }
  >;
  totalQuota?: number;
}

function computeGroupCountsServer(
  subs: RecapSubmissionItem[],
  groupBy: string,
  context?: ServerSummaryContext,
): { rows: Array<{ key: string; count: number }>; totalMatches: number } {
  const isQuotaBasis = context?.recapBasis === 'quota';
  const formEntries = Object.values(context?.submissionsByForm ?? {});
  const computedTotalQuota =
    typeof context?.totalQuota === 'number' && context.totalQuota >= 0
      ? context.totalQuota
      : formEntries.reduce(
          (sum, item) => sum + Math.max(0, Number(item.quota ?? item.count) || 0),
          0,
        );

  if (isQuotaBasis && groupBy === '__formTitle__' && formEntries.length > 0) {
    const formBuckets = new Map<string, number>();
    let totalMatches = 0;
    for (const item of formEntries) {
      const title = (item.formTitle ?? '').trim() || 'Formulir';
      const key = title.toLowerCase();
      const quotaCount = Math.max(0, Math.floor(Number(item.quota ?? item.count) || 0));
      formBuckets.set(key, (formBuckets.get(key) ?? 0) + quotaCount);
      totalMatches += quotaCount;
    }
    return {
      rows: Array.from(formBuckets.entries()).map(([key, count]) => ({ key, count })),
      totalMatches,
    };
  }

  const buckets = new Map<string, number>();
  let totalMatches = 0;

  const addEntry = (rawLabel: string, isEmpty = false, explicitKey?: string) => {
    const cleanLabel = rawLabel.trim();
    const key = explicitKey ?? (isEmpty ? '__empty__' : cleanLabel.toLowerCase());
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  };

  for (const sub of subs) {
    if (groupBy === '__userName__') {
      const name = (sub.userName ?? '').trim();
      addEntry(name, !name);
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__submittedDate__') {
      const d = sub.submittedAt ? new Date(sub.submittedAt) : null;
      if (d && !Number.isNaN(d.getTime())) {
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        addEntry(dateKey, false, dateKey);
      } else {
        addEntry('-', true, '__no_date__');
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__formTitle__') {
      const title = (sub.formTitle ?? '').trim() || 'Formulir';
      addEntry(title);
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__teamName__') {
      const foundTeam = extractSubmissionTeamNameServer(sub);
      addEntry(foundTeam || '(Tanpa Tim)', !foundTeam);
      totalMatches += 1;
      continue;
    }

    let val = sub.answers?.[groupBy];
    if (val === undefined && sub.questionSnapshots) {
      const matchSnap = sub.questionSnapshots.find((q) => q.title === groupBy);
      if (matchSnap) {
        val = sub.answers?.[matchSnap.id];
      }
    }

    if (
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0)
    ) {
      addEntry('', true);
      totalMatches += 1;
    } else if (Array.isArray(val)) {
      let added = 0;
      for (const item of val) {
        const text = String(item ?? '').trim();
        if (text) {
          addEntry(text);
          added += 1;
          totalMatches += 1;
        }
      }
      if (added === 0) {
        addEntry('', true);
        totalMatches += 1;
      }
    } else if (typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      if ('teamName' in obj) {
        addEntry(String(obj.teamName || 'Tim dipilih'));
      } else if ('fileName' in obj) {
        addEntry(String(obj.fileName || 'File terlampir'));
      } else {
        addEntry(JSON.stringify(val));
      }
      totalMatches += 1;
    } else {
      const text = String(val).trim();
      addEntry(text, !text);
      totalMatches += 1;
    }
  }

  if (isQuotaBasis && computedTotalQuota > totalMatches) {
    buckets.set('__remaining_quota__', computedTotalQuota - totalMatches);
    totalMatches = computedTotalQuota;
  }

  return {
    rows: Array.from(buckets.entries()).map(([key, count]) => ({ key, count })),
    totalMatches,
  };
}

function findFeeInGroupMapServer(
  groupFees: Record<string, number> | undefined,
  rowKey: string,
  userId?: string,
  groupUserIds?: Record<string, string>,
): number | undefined {
  if (!groupFees) return undefined;
  if (rowKey && groupFees[rowKey] !== undefined && Number(groupFees[rowKey]) > 0) {
    return Math.max(0, Number(groupFees[rowKey]) || 0);
  }
  if (userId && groupUserIds) {
    for (const [k, uid] of Object.entries(groupUserIds)) {
      if (uid === userId && groupFees[k] !== undefined && Number(groupFees[k]) > 0) {
        return Math.max(0, Number(groupFees[k]) || 0);
      }
    }
  }
  return undefined;
}

function resolveSubmissionFeeFromGroupsServer(
  sub: RecapSubmissionItem,
  feesByGroup: Record<string, Record<string, number>>,
  rowUserIdsByGroup: Record<string, Record<string, string>>,
): number {
  const userName = (sub.userName ?? '').trim();
  const userKey = userName ? userName.toLowerCase() : '__empty__';
  const userFee = findFeeInGroupMapServer(
    feesByGroup.__userName__,
    userKey,
    sub.userId,
    rowUserIdsByGroup.__userName__,
  );
  if (userFee !== undefined) return userFee;

  const teamName = extractSubmissionTeamNameServer(sub);
  const teamKey = teamName ? teamName.trim().toLowerCase() : '__empty__';
  const teamFee = findFeeInGroupMapServer(
    feesByGroup.__teamName__,
    teamKey,
    undefined,
    rowUserIdsByGroup.__teamName__,
  );
  if (teamFee !== undefined) return teamFee;

  const formTitle = (sub.formTitle ?? '').trim() || 'Formulir';
  const formKey = formTitle.toLowerCase();
  const formFee = findFeeInGroupMapServer(feesByGroup.__formTitle__, formKey);
  if (formFee !== undefined) return formFee;

  for (const [groupKey, groupFees] of Object.entries(feesByGroup)) {
    if (
      groupKey === '__userName__' ||
      groupKey === '__teamName__' ||
      groupKey === '__formTitle__'
    ) {
      continue;
    }
    let val = sub.answers?.[groupKey];
    if (val === undefined && sub.questionSnapshots) {
      const snap = sub.questionSnapshots.find((q) => q.title === groupKey);
      if (snap) val = sub.answers?.[snap.id];
    }
    const candidateKeys: string[] = [];
    if (val === undefined || val === null || val === '') {
      candidateKeys.push('__empty__');
    } else if (Array.isArray(val)) {
      for (const item of val) {
        const text = String(item ?? '').trim().toLowerCase();
        if (text) candidateKeys.push(text);
      }
    } else if (typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      if ('teamName' in obj) {
        candidateKeys.push(String(obj.teamName || 'Tim dipilih').trim().toLowerCase());
      } else if ('fileName' in obj) {
        candidateKeys.push(String(obj.fileName || 'File terlampir').trim().toLowerCase());
      }
    } else {
      const text = String(val).trim().toLowerCase();
      candidateKeys.push(text || '__empty__');
    }
    for (const ck of candidateKeys) {
      const matched = findFeeInGroupMapServer(groupFees, ck);
      if (matched !== undefined) return matched;
    }
  }

  return 0;
}

function computeOwnerRecapEarnings(row: typeof recaps.$inferSelect): number {
  const feeCfg = (row.feeConfig as RecapFeeConfig | null) ?? null;
  if (!feeCfg) return 0;
  const baseFee = Math.max(0, Number(feeCfg.baseFee) || 0);
  if (baseFee <= 0) return 0;

  const summaryData = row.summaryData as {
    recapBasis?: RecapBasis;
    totalQuota?: number;
    submissionsByForm?: Record<
      string,
      { formTitle: string; count: number; quota?: number | null }
    >;
    submissions?: RecapSubmissionItem[];
  } | null;
  const subs = summaryData?.submissions ?? [];
  const isQuotaBasis = summaryData?.recapBasis === 'quota';
  const submissionsByForm = summaryData?.submissionsByForm ?? {};
  const formEntries = Object.values(submissionsByForm);
  const computedTotalQuota =
    typeof summaryData?.totalQuota === 'number' && summaryData.totalQuota >= 0
      ? summaryData.totalQuota
      : formEntries.reduce(
          (sum, item) => sum + Math.max(0, Number(item.quota ?? item.count) || 0),
          0,
        );

  const feesByGroup: Record<string, Record<string, number>> =
    feeCfg.feesByGroup && typeof feeCfg.feesByGroup === 'object'
      ? feeCfg.feesByGroup
      : {
          [feeCfg.groupBy || (isQuotaBasis ? '__formTitle__' : '__userName__')]:
            feeCfg.rowFees ?? {},
        };

  const rowUserIdsByGroup: Record<string, Record<string, string>> =
    feeCfg.rowUserIdsByGroup && typeof feeCfg.rowUserIdsByGroup === 'object'
      ? feeCfg.rowUserIdsByGroup
      : feeCfg.rowUserIds && feeCfg.groupBy
        ? { [feeCfg.groupBy]: feeCfg.rowUserIds }
        : {};

  let totalPayout = 0;
  for (const sub of subs) {
    totalPayout += resolveSubmissionFeeFromGroupsServer(
      sub,
      feesByGroup,
      rowUserIdsByGroup,
    );
  }

  let totalMatches = subs.length;
  if (isQuotaBasis) {
    totalMatches = Math.max(subs.length, computedTotalQuota);
    const remainingQuota = Math.max(0, computedTotalQuota - subs.length);
    if (remainingQuota > 0) {
      const formFees = feesByGroup.__formTitle__ ?? {};
      let allocatedFormRemaining = 0;
      let allocatedRemainingPayout = 0;
      for (const item of formEntries) {
        const quota = Math.max(0, Math.floor(Number(item.quota ?? item.count) || 0));
        const rem = Math.max(0, quota - item.count);
        if (rem <= 0) continue;
        const formKey = ((item.formTitle ?? '').trim() || 'Formulir').toLowerCase();
        const formUnitFee = Math.max(0, Number(formFees[formKey]) || 0);
        if (formUnitFee > 0) {
          allocatedFormRemaining += rem;
          allocatedRemainingPayout += rem * formUnitFee;
        }
      }
      const unallocatedRemaining = Math.max(
        0,
        remainingQuota - allocatedFormRemaining,
      );
      const explicitRemainingFee = Math.max(
        0,
        Number(
          feesByGroup.__userName__?.__remaining_quota__ ??
            feesByGroup.__teamName__?.__remaining_quota__ ??
            0,
        ) || 0,
      );
      totalPayout +=
        allocatedRemainingPayout + unallocatedRemaining * explicitRemainingFee;
    }
  }

  const grossClientBilling = totalMatches * baseFee;
  return Math.round(grossClientBilling - totalPayout);
}

function resolvePartnerShareEffectiveFeesServer(feeCfg: RecapFeeConfig): {
  fees: Record<string, number>;
  counts: Record<string, number>;
} {
  if (feeCfg.feesByGroup && typeof feeCfg.feesByGroup === 'object') {
    const priorityGroups = ['__userName__', '__teamName__', '__formTitle__'];
    const orderedKeys = [
      ...priorityGroups.filter((k) => feeCfg.feesByGroup?.[k]),
      ...Object.keys(feeCfg.feesByGroup).filter(
        (k) => !priorityGroups.includes(k),
      ),
    ];
    for (const gKey of orderedKeys) {
      const gFees = feeCfg.feesByGroup[gKey] ?? {};
      if (Object.values(gFees).some((v) => v > 0)) {
        const gCounts =
          feeCfg.rowCountsByGroup?.[gKey] ??
          (feeCfg.groupBy === gKey ? feeCfg.rowCounts : undefined) ??
          {};
        return { fees: gFees, counts: gCounts };
      }
    }
  }
  return {
    fees: feeCfg.rowFees ?? {},
    counts: feeCfg.rowCounts ?? {},
  };
}

function hasPartnerSubmittedOrLegacyFees(
  feeCfg: RecapFeeConfig | null | undefined,
): boolean {
  if (!feeCfg) return false;
  if (feeCfg.partnerSubmitted) return true;
  const { fees } = resolvePartnerShareEffectiveFeesServer(feeCfg);
  return Object.values(fees).some((val) => val > 0);
}

function computePartnerShareEarnings(share: typeof recapShares.$inferSelect): number {
  if (share.status !== 'accepted') return 0;
  const feeCfg = (share.feeConfig as RecapFeeConfig | null) ?? null;
  if (!feeCfg || !hasPartnerSubmittedOrLegacyFees(feeCfg)) return 0;

  const baseFee = Math.max(0, Number(feeCfg.baseFee) || 0);
  const { fees: rowFees, counts: rowCounts } =
    resolvePartnerShareEffectiveFeesServer(feeCfg);
  const totalTasks = Math.max(0, Number(share.totalSubmissions) || 0);
  const hasMemberFees = Object.values(rowFees).some((val) => val > 0);

  if (baseFee > 0) {
    const grossFromOwner = totalTasks * baseFee;
    let memberPayout = 0;
    if (hasMemberFees) {
      for (const [key, unitMemberFee] of Object.entries(rowFees)) {
        if (unitMemberFee <= 0) continue;
        const count = rowCounts[key] ?? 0;
        memberPayout += count * unitMemberFee;
      }
    }
    return Math.round(grossFromOwner - memberPayout);
  }

  const statuses =
    (share.paymentStatuses as Record<string, RecapPaymentStatusEntry> | null) ?? {};
  let sum = 0;
  for (const [rowKey, entry] of Object.entries(statuses)) {
    if (entry.status === 'paid') {
      const count = rowCounts[rowKey] ?? 1;
      const unitFee = rowFees[rowKey] ?? 0;
      sum += count * unitFee;
    }
  }
  return Math.round(sum);
}

async function upsertOwnerEarningsLedger(
  recapRow: typeof recaps.$inferSelect,
  options: { markDeleted?: boolean; tx?: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] } = {},
) {
  const executor = options.tx ?? db;
  const amount = computeOwnerRecapEarnings(recapRow);
  const id = `owner:${recapRow.id}`;
  const now = new Date();
  await executor
    .insert(earningsLedger)
    .values({
      id,
      userId: recapRow.ownerId,
      role: 'owner',
      sourceId: recapRow.id,
      sourceTitle: recapRow.title || 'Rekapitulasi',
      amount,
      isRecapDeleted: Boolean(options.markDeleted),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: earningsLedger.id,
      set: {
        sourceTitle: recapRow.title || 'Rekapitulasi',
        amount,
        ...(options.markDeleted ? { isRecapDeleted: true } : { isRecapDeleted: false }),
        updatedAt: now,
      },
    });
}

async function upsertPartnerEarningsLedger(
  shareRow: typeof recapShares.$inferSelect,
  options: { markDeleted?: boolean; tx?: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] } = {},
) {
  const executor = options.tx ?? db;
  const id = `partner:${shareRow.shareId}`;
  const feeCfg = (shareRow.feeConfig as RecapFeeConfig | null) ?? null;
  if (shareRow.status !== 'accepted' || !hasPartnerSubmittedOrLegacyFees(feeCfg)) {
    if (!options.markDeleted) {
      await executor.delete(earningsLedger).where(eq(earningsLedger.id, id));
    }
    return;
  }
  const amount = computePartnerShareEarnings(shareRow);
  const now = new Date();
  await executor
    .insert(earningsLedger)
    .values({
      id,
      userId: shareRow.partnerId,
      role: 'partner',
      sourceId: shareRow.recapId,
      sourceTitle: shareRow.recapTitle || 'Rekapitulasi',
      amount,
      isRecapDeleted: Boolean(options.markDeleted),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: earningsLedger.id,
      set: {
        sourceTitle: shareRow.recapTitle || 'Rekapitulasi',
        amount,
        ...(options.markDeleted ? { isRecapDeleted: true } : { isRecapDeleted: false }),
        updatedAt: now,
      },
    });
}

export async function getUserEarningsSummaryDb(userId: string): Promise<{
  totalEarnings: number;
  items: Array<{
    id: string;
    role: 'owner' | 'partner' | 'personal';
    sourceId: string;
    sourceTitle: string;
    ownerName?: string;
    amount: number;
    isRecapDeleted: boolean;
    updatedAt: string;
  }>;
}> {
  try {
    await ensureRecapCompletionColumnsDb();
    await ensurePersonalPaymentsTableDb();
    const [existingLedger, activeRecaps, activeShares] = await Promise.all([
      db.select().from(earningsLedger).where(eq(earningsLedger.userId, userId)),
      db.select().from(recaps).where(eq(recaps.ownerId, userId)),
      db
        .select()
        .from(recapShares)
        .where(
          and(eq(recapShares.partnerId, userId), eq(recapShares.status, 'accepted')),
        ),
    ]);

    const ledgerMap = new Map(existingLedger.map((entry) => [entry.id, entry]));
    const shareOwnerMap = new Map(
      activeShares.map((sh) => [`partner:${sh.shareId}`, sh.ownerName]),
    );

    const personalSourceIds = Array.from(
      new Set(
        existingLedger
          .filter((entry) => entry.role === 'personal')
          .map((entry) => entry.sourceId),
      ),
    );
    const personalOwnerMap = new Map<string, string>();
    if (personalSourceIds.length > 0) {
      const ppRows = await db
        .select({ id: personalPayments.id, ownerName: personalPayments.ownerName })
        .from(personalPayments)
        .where(inArray(personalPayments.id, personalSourceIds));
      for (const pp of ppRows) {
        if (pp.ownerName) personalOwnerMap.set(pp.id, pp.ownerName);
      }
    }

    for (const r of activeRecaps) {
      const ledgerId = `owner:${r.id}`;
      if (!ledgerMap.has(ledgerId)) {
        const amount = computeOwnerRecapEarnings(r);
        if (amount !== 0) {
          const now = new Date();
          await db
            .insert(earningsLedger)
            .values({
              id: ledgerId,
              userId: r.ownerId,
              role: 'owner',
              sourceId: r.id,
              sourceTitle: r.title || 'Rekapitulasi',
              amount,
              isRecapDeleted: false,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
          ledgerMap.set(ledgerId, {
            id: ledgerId,
            userId: r.ownerId,
            role: 'owner',
            sourceId: r.id,
            sourceTitle: r.title || 'Rekapitulasi',
            amount,
            isRecapDeleted: false,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }

    for (const sh of activeShares) {
      const ledgerId = `partner:${sh.shareId}`;
      if (!ledgerMap.has(ledgerId)) {
        const amount = computePartnerShareEarnings(sh);
        if (amount !== 0) {
          const now = new Date();
          await db
            .insert(earningsLedger)
            .values({
              id: ledgerId,
              userId: sh.partnerId,
              role: 'partner',
              sourceId: sh.recapId,
              sourceTitle: sh.recapTitle || 'Rekapitulasi',
              amount,
              isRecapDeleted: false,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
          ledgerMap.set(ledgerId, {
            id: ledgerId,
            userId: sh.partnerId,
            role: 'partner',
            sourceId: sh.recapId,
            sourceTitle: sh.recapTitle || 'Rekapitulasi',
            amount,
            isRecapDeleted: false,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }

    let totalEarnings = 0;
    const entries = Array.from(ledgerMap.values()).sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
    const items = entries.map((entry) => {
      const amount = Number(entry.amount) || 0;
      totalEarnings += amount;
      const role: 'owner' | 'partner' | 'personal' =
        entry.role === 'partner'
          ? 'partner'
          : entry.role === 'personal'
            ? 'personal'
            : 'owner';
      const ownerName =
        role === 'partner'
          ? shareOwnerMap.get(entry.id)
          : role === 'personal'
            ? personalOwnerMap.get(entry.sourceId)
            : undefined;
      return {
        id: entry.id,
        role,
        sourceId: entry.sourceId,
        sourceTitle: entry.sourceTitle || 'Rekapitulasi',
        ...(ownerName ? { ownerName } : {}),
        amount,
        isRecapDeleted: Boolean(entry.isRecapDeleted),
        updatedAt: entry.updatedAt.toISOString(),
      };
    });

    return { totalEarnings, items };
  } catch (error) {
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      return { totalEarnings: 0, items: [] };
    }
    logDbError('getUserEarningsSummaryDb', error);
    throw new Error('Gagal memuat ringkasan pendapatan.', { cause: error });
  }
}

function filterSubmissionsForPartnerServer(
  subs: RecapSubmissionItem[],
  partnerId: string,
  connectionId: string,
  partnerName: string,
): RecapSubmissionItem[] {
  const lowerPartnerName = partnerName.trim().toLowerCase();

  return subs.filter((sub) => {
    if (sub.userId === partnerId) return true;

    for (const [, v] of Object.entries(sub.answers ?? {})) {
      if (v && typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        if (obj.connectionId && obj.connectionId === connectionId) return true;
        if (obj.memberId && obj.memberId === partnerId) return true;
        if (
          obj.teamName &&
          String(obj.teamName).trim().toLowerCase() === lowerPartnerName
        ) {
          return true;
        }
      }
      if (typeof v === 'string') {
        const text = v.trim().toLowerCase();
        if (connectionId && text === connectionId.toLowerCase()) return true;
        if (lowerPartnerName && text === lowerPartnerName) return true;
      }
    }

    const subUserName = (sub.userName ?? '').trim().toLowerCase();
    if (subUserName && lowerPartnerName && subUserName === lowerPartnerName) return true;

    const extractedTeam = extractSubmissionTeamNameServer(sub);
    if (
      extractedTeam &&
      lowerPartnerName &&
      extractedTeam.trim().toLowerCase() === lowerPartnerName
    ) {
      return true;
    }

    return false;
  });
}

export async function listUserRecapsDb(ownerId: string) {
  try {
    await ensureRecapCompletionColumnsDb();
    const rows = await db
      .select()
      .from(recaps)
      .where(eq(recaps.ownerId, ownerId))
      .orderBy(desc(recaps.createdAt));
    return rows.map(serializeRecap);
  } catch (error) {
    logDbError('listUserRecapsDb', error);
    throw new Error('Gagal memuat daftar rekap.', { cause: error });
  }
}

const VALID_RECAP_APPROVAL_FILTERS = new Set<RecapApprovalFilter>([
  'all',
  'approved',
  'not_rejected',
  'pending',
  'revision',
  'rejected',
]);

export async function createRecapDb(input: {
  ownerId: string;
  ownerEmail?: string;
  ownerName?: string;
  title: string;
  selectedFormIds: unknown[];
  recapBasis?: unknown;
  formQuotas?: unknown;
  approvalFilter?: unknown;
  conditionFilter?: unknown;
}) {
  const cleanTitle = input.title.trim().slice(0, 150);
  if (!cleanTitle) {
    throw new AppHttpError(400, 'Judul rekap wajib diisi.');
  }

  const rawUniqueFormIds = Array.from(
    new Set(input.selectedFormIds.filter(isSafeId)),
  );

  if (rawUniqueFormIds.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu formulir untuk direkap.');
  }

  const recapBasis: RecapBasis =
    input.recapBasis === 'quota' ? 'quota' : 'responses';
  const rawFormQuotas =
    input.formQuotas && typeof input.formQuotas === 'object'
      ? (input.formQuotas as Record<string, unknown>)
      : {};
  const approvalFilter: RecapApprovalFilter =
    typeof input.approvalFilter === 'string' &&
    VALID_RECAP_APPROVAL_FILTERS.has(input.approvalFilter as RecapApprovalFilter)
      ? (input.approvalFilter as RecapApprovalFilter)
      : 'all';
  const parsedConditionFilter: RecapConditionFilter | undefined =
    normalizeRecapConditionFilter(input.conditionFilter);

  try {
    const entitlement = await getEffectiveEntitlementForUser(
      input.ownerId,
      input.ownerEmail ?? '',
    );
    const maxRecaps = entitlement.limits.maxRecaps;
    if (maxRecaps === 0) {
      throw new AppHttpError(
        403,
        'Fitur Rekapitulasi tersedia mulai paket Plus.',
        'QUOTA_EXCEEDED',
      );
    }
    if (maxRecaps !== null) {
      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(recaps)
        .where(eq(recaps.ownerId, input.ownerId));
      const existingCount = Math.max(0, countRows[0]?.count ?? 0);
      if (existingCount >= maxRecaps) {
        const planName = PLAN_DEFINITIONS[entitlement.effectiveTier].name;
        throw new AppHttpError(
          403,
          `Batas maksimal ${maxRecaps} rekap pada ${planName} telah tercapai.`,
          'QUOTA_EXCEEDED',
        );
      }
    }

    const maxFormsPerRecap = Math.max(1, entitlement.limits.maxFormsPerRecap || 1);
    if (rawUniqueFormIds.length > maxFormsPerRecap) {
      const planName = PLAN_DEFINITIONS[entitlement.effectiveTier].name;
      throw new AppHttpError(
        403,
        `Maksimal ${maxFormsPerRecap} formulir per rekap pada ${planName}.`,
        'QUOTA_EXCEEDED',
      );
    }

    const selectedFormIds = rawUniqueFormIds.slice(0, maxFormsPerRecap);

    await Promise.all([
      ensureFormQuotaColumnsDb(),
      ensureRecapCompletionColumnsDb(),
    ]);
    const ownedForms = await db
      .select()
      .from(forms)
      .where(
        and(
          eq(forms.ownerId, input.ownerId),
          inArray(forms.id, selectedFormIds),
          inArray(forms.status, ['Published', 'Closed']),
        ),
      );

    if (ownedForms.length !== selectedFormIds.length) {
      throw new AppHttpError(
        400,
        'Rekapitulasi hanya dapat mengambil data dari formulir berstatus Published atau Closed.',
      );
    }

    const allQuestionRows = await db
      .select({
        id: formQuestions.id,
        formId: formQuestions.formId,
        type: formQuestions.type,
        title: formQuestions.title,
        description: formQuestions.description,
        order: formQuestions.order,
        pageBreakSettings: formQuestions.pageBreakSettings,
      })
      .from(formQuestions)
      .where(inArray(formQuestions.formId, selectedFormIds))
      .orderBy(asc(formQuestions.order));

    const questionsByFormId = new Map<string, typeof allQuestionRows>();
    for (const q of allQuestionRows) {
      const list = questionsByFormId.get(q.formId) ?? [];
      list.push(q);
      questionsByFormId.set(q.formId, list);
    }

    const formMap: Record<string, string> = {};
    const formFeeMap: Record<string, number> = {};
    const formQuotaMap: Record<string, number> = {};
    const formApprovementMap: Record<string, boolean> = {};
    const formStagesMap: Record<string, FormStageDefinition[]> = {};
    let hasApprovement = false;
    let hasStagedForms = false;
    let hasCustomConditionsOnForms = false;
    let totalQuota = 0;

    for (const f of ownedForms) {
      formMap[f.id] = f.title || 'Formulir Tanpa Judul';
      const stages = extractFormStages(f, questionsByFormId.get(f.id) ?? []);
      formStagesMap[f.id] = stages;
      if (stages.length > 1) {
        hasStagedForms = true;
      }
      if (f.approvementEnabled || stages.some((s) => s.approvementEnabled)) {
        formApprovementMap[f.id] = true;
        hasApprovement = true;
      }
      if (sanitizeCustomConditionDefinitions(f.customConditions).length > 0) {
        hasCustomConditionsOnForms = true;
      }
      const feeVal = Math.min(
        1_000_000_000,
        Math.max(0, Math.round(Number(f.fee) || 0)),
      );
      if (feeVal > 0) {
        formFeeMap[f.id] = feeVal;
      }

      if (recapBasis === 'quota') {
        const providedRaw = Number(rawFormQuotas[f.id]);
        const fallbackLimit =
          typeof f.responseLimit === 'number' && f.responseLimit >= 1
            ? f.responseLimit
            : NaN;
        const resolvedQuota = Number.isFinite(providedRaw) && providedRaw >= 1
          ? Math.min(1_000_000, Math.floor(providedRaw))
          : Number.isFinite(fallbackLimit) && fallbackLimit >= 1
            ? Math.min(1_000_000, Math.floor(fallbackLimit))
            : 0;

        if (resolvedQuota < 1) {
          throw new AppHttpError(
            400,
            `Tentukan jumlah kuota untuk formulir "${formMap[f.id]}".`,
          );
        }
        formQuotaMap[f.id] = resolvedQuota;
        totalQuota += resolvedQuota;
      }
    }

    const submissionsByForm: Record<
      string,
      { formTitle: string; count: number; quota?: number | null }
    > = {};
    for (const fId of selectedFormIds) {
      submissionsByForm[fId] = {
        formTitle: formMap[fId] || 'Formulir',
        count: 0,
        ...(recapBasis === 'quota' ? { quota: formQuotaMap[fId] } : {}),
      };
    }

    const subRows = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.formOwnerId, input.ownerId),
          inArray(submissions.formId, selectedFormIds),
        ),
      )
      .orderBy(desc(submissions.submittedAt));

    const effectiveFilter: RecapApprovalFilter = hasApprovement ? approvalFilter : 'all';
    const approvalFilteredSubRows =
      effectiveFilter === 'all'
        ? subRows
        : subRows.filter((row) => {
            if (!formApprovementMap[row.formId]) return true;
            const st = (row.approvalStatus || 'pending') as ApprovalStatus;
            switch (effectiveFilter) {
              case 'approved':
                return st === 'approved';
              case 'not_rejected':
                return st !== 'rejected';
              case 'pending':
                return st === 'pending';
              case 'revision':
                return st === 'revision';
              case 'rejected':
                return st === 'rejected';
              default:
                return true;
            }
          });

    const effectiveConditionFilter: RecapConditionFilter | undefined =
      parsedConditionFilter &&
      parsedConditionFilter.mode !== 'all' &&
      parsedConditionFilter.conditionIds.length > 0
        ? parsedConditionFilter
        : undefined;

    const filteredSubRows = effectiveConditionFilter
      ? approvalFilteredSubRows.filter((row) => {
          const condKey = row.customConditionId || CUSTOM_CONDITION_UNASSIGNED_KEY;
          const matches = effectiveConditionFilter.conditionIds.includes(condKey);
          return effectiveConditionFilter.mode === 'include' ? matches : !matches;
        })
      : approvalFilteredSubRows;

    let hasConditionOnSubmissions = false;
    const allSubmissions: RecapSubmissionItem[] = filteredSubRows.map((row) => {
      if (submissionsByForm[row.formId]) {
        submissionsByForm[row.formId].count += 1;
      }
      const approvalStatus = (row.approvalStatus || 'pending') as ApprovalStatus;
      const stages = formStagesMap[row.formId] ?? [];
      const stageProgress =
        stages.length > 1
          ? buildRecapStageProgress(stages, hydrateStageStatesWithFallback(row, stages))
          : undefined;
      if (row.customConditionId) {
        hasConditionOnSubmissions = true;
      }
      return {
        submissionId: row.id,
        formId: row.formId,
        formTitle: formMap[row.formId] || row.formTitle || 'Formulir',
        userId: row.userId,
        userName: row.userName || 'Pengguna',
        submittedAt: row.submittedAt.toISOString(),
        answers: (row.answers as Record<string, unknown>) ?? {},
        ...(formApprovementMap[row.formId]
          ? {
              approvalStatus,
              approvalNote: row.approvalNote ?? '',
              approvalByRole: (row.approvalByRole as ApprovementRole | null) ?? null,
              approvalByName: row.approvalByName ?? null,
            }
          : {}),
        ...(row.customConditionId
          ? {
              customConditionId: row.customConditionId,
              customConditionLabel: row.customConditionLabel ?? null,
              customConditionTone: row.customConditionTone
                ? normalizeCustomConditionTone(row.customConditionTone)
                : null,
              ...(row.customConditionNote
                ? { customConditionNote: row.customConditionNote }
                : {}),
            }
          : {}),
        ...(stageProgress ? { stageProgress } : {}),
        questionSnapshots:
          (row.questionSnapshots as RecapSubmissionItem['questionSnapshots']) ?? [],
        takeItems: (row.takeItems as RecapSubmissionItem['takeItems']) ?? [],
      };
    });

    const hasCustomConditions =
      hasCustomConditionsOnForms ||
      hasConditionOnSubmissions ||
      Boolean(effectiveConditionFilter);

    const configuredFees = Object.entries(formFeeMap);
    let initialFeeConfig: RecapFeeConfig | undefined;
    if (configuredFees.length > 0) {
      const formGroupFees: Record<string, number> = {};
      for (const [fId, fee] of configuredFees) {
        const titleKey = (formMap[fId] || '').trim().toLowerCase();
        if (titleKey && fee > 0) {
          formGroupFees[titleKey] = fee;
        }
      }
      if (Object.keys(formGroupFees).length > 0) {
        initialFeeConfig = {
          defaultFee: 0,
          rowFees: recapBasis === 'quota' ? { ...formGroupFees } : {},
          feesByGroup: { __formTitle__: formGroupFees },
          lockedRowsByGroup: { __formTitle__: Object.keys(formGroupFees) },
          ...(recapBasis === 'quota' ? { groupBy: '__formTitle__' } : {}),
        };
      }
    }

    const id = generateId();
    const now = new Date();
    const cleanOwnerName = (input.ownerName ?? '').trim().slice(0, 80);

    await db.insert(recaps).values({
      id,
      ownerId: input.ownerId,
      ownerName: cleanOwnerName,
      title: cleanTitle,
      selectedFormIds,
      summaryData: {
        ...(recapBasis === 'quota' ? { recapBasis: 'quota', totalQuota } : {}),
        ...(hasApprovement
          ? { hasApprovement: true, approvalFilter: effectiveFilter }
          : {}),
        ...(hasStagedForms ? { hasStagedForms: true } : {}),
        ...(hasCustomConditions ? { hasCustomConditions: true } : {}),
        ...(effectiveConditionFilter
          ? { conditionFilter: effectiveConditionFilter }
          : {}),
        totalForms: selectedFormIds.length,
        totalSubmissions: allSubmissions.length,
        submissionsByForm,
        submissions: allSubmissions,
      },
      feeConfig: initialFeeConfig ?? null,
      paymentStatuses: null,
      createdAt: now,
      updatedAt: now,
    });

    return id;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createRecapDb', error);
    throw new Error('Gagal membuat rekapitulasi.', { cause: error });
  }
}

export async function getRecapByIdDb(recapId: string, viewerUid: string) {
  if (!isSafeId(recapId)) return null;
  try {
    await ensureRecapCompletionColumnsDb();
    const rows = await db
      .select()
      .from(recaps)
      .where(eq(recaps.id, recapId))
      .limit(1);

    const recap = rows[0];
    if (!recap) return null;

    if (recap.ownerId === viewerUid) {
      return serializeRecap(recap);
    }

    const shareId = `${recapId}_${viewerUid}`;
    const shareRows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.shareId, shareId))
      .limit(1);

    const share = shareRows[0];
    if (!share || share.status !== 'accepted') {
      throw new AppHttpError(403, 'Anda tidak memiliki akses melihat rekap ini.');
    }

    const serialized = serializeRecap(recap);
    const allSubs = serialized.summaryData?.submissions ?? [];
    const connRows = await db
      .select({
        teamName: teamConnections.teamName,
        memberName: teamConnections.memberName,
        inviterName: teamConnections.inviterName,
        inviterId: teamConnections.inviterId,
      })
      .from(teamConnections)
      .where(eq(teamConnections.connectionId, share.connectionId))
      .limit(1);
    const conn = connRows[0];
    const connTeamNames = [
      conn?.teamName,
      conn ? (conn.inviterId === recap.ownerId ? conn.memberName : conn.inviterName) : undefined,
    ].filter((x): x is string => Boolean(x && x.trim()));

    const filteredSubs = filterSubmissionsForPartnerServer(
      allSubs,
      share.partnerId,
      share.connectionId,
      share.partnerName,
    );
    const partnerFeeConfig = buildPartnerInitialFeeConfig(
      serialized.feeConfig,
      share.partnerName,
      share.partnerId,
      (share.feeConfig as RecapFeeConfig | null) ?? null,
      {
        connectionId: share.connectionId,
        extraTeamNames: connTeamNames,
        submissions: allSubs,
      },
    );

    const sanitizedPartnerSubs: RecapSubmissionItem[] = filteredSubs.map((sub) => {
      const {
        customConditionId: _cid,
        customConditionLabel: _clabel,
        customConditionTone: _ctone,
        customConditionNote: _cnote,
        ...safeSub
      } = sub;
      return safeSub;
    });

    const partnerSubmissionsByForm: Record<string, { formTitle: string; count: number }> = {};
    for (const sub of sanitizedPartnerSubs) {
      const formTitle =
        serialized.summaryData?.submissionsByForm?.[sub.formId]?.formTitle ||
        sub.formTitle ||
        'Formulir';
      if (!partnerSubmissionsByForm[sub.formId]) {
        partnerSubmissionsByForm[sub.formId] = { formTitle, count: 0 };
      }
      partnerSubmissionsByForm[sub.formId].count += 1;
    }

    return {
      ...serialized,
      isCompleted: Boolean(share.isCompleted),
      completedAt: share.completedAt ? share.completedAt.toISOString() : null,
      inFinance: Boolean(share.inFinance),
      inFinanceAt: share.inFinanceAt ? share.inFinanceAt.toISOString() : null,
      feeConfig: partnerFeeConfig ?? undefined,
      paymentStatuses:
        (share.paymentStatuses as Record<string, RecapPaymentStatusEntry> | null) ??
        undefined,
      summaryData: {
        ...(serialized.summaryData?.hasApprovement ? { hasApprovement: true } : {}),
        ...(serialized.summaryData?.approvalFilter
          ? { approvalFilter: serialized.summaryData.approvalFilter }
          : {}),
        ...(serialized.summaryData?.hasStagedForms &&
        sanitizedPartnerSubs.some((s) =>
          Boolean(s.stageProgress && s.stageProgress.totalStages > 1),
        )
          ? { hasStagedForms: true }
          : {}),
        totalForms: Object.keys(partnerSubmissionsByForm).length,
        totalSubmissions: sanitizedPartnerSubs.length,
        submissionsByForm: partnerSubmissionsByForm,
        submissions: sanitizedPartnerSubs,
      },
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getRecapByIdDb', error);
    throw new Error('Gagal memuat detail rekap.', { cause: error });
  }
}

export async function deleteRecapRecordDb(recapId: string, ownerId: string) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  try {
    await ensureRecapCompletionColumnsDb();
    let deletedShareIds: string[] = [];
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(recaps)
        .where(eq(recaps.id, recapId))
        .for('update');
      const recapRow = rows[0];
      if (!recapRow) return;
      if (recapRow.ownerId !== ownerId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin menghapus rekap ini.');
      }

      // Preserve final Owner & accepted Partner earnings in earnings_ledger before deleting recap
      await upsertOwnerEarningsLedger(recapRow, { markDeleted: true, tx });

      const shareRows = await tx
        .select()
        .from(recapShares)
        .where(eq(recapShares.recapId, recapId));

      deletedShareIds = shareRows.map((s) => s.shareId);

      for (const sh of shareRows) {
        if (sh.status === 'accepted') {
          await upsertPartnerEarningsLedger(sh, { markDeleted: true, tx });
        }
      }

      await tx.delete(recapShares).where(eq(recapShares.recapId, recapId));
      await tx.delete(recaps).where(eq(recaps.id, recapId));
    });
    await deletePaymentProofsForRecapCascadeDb(recapId, deletedShareIds);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deleteRecapRecordDb', error);
    throw new Error('Gagal menghapus rekap.', { cause: error });
  }
}

export async function updateRecapTitleDb(
  recapId: string,
  ownerId: string,
  title: unknown,
) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 150) : '';
  if (!cleanTitle) {
    throw new AppHttpError(400, 'Judul rekap wajib diisi.');
  }

  try {
    const now = new Date();
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(recaps)
        .set({ title: cleanTitle, updatedAt: now })
        .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
        .returning();

      if (!updated[0]) {
        throw new AppHttpError(404, 'Rekap tidak ditemukan.');
      }

      await tx
        .update(recapShares)
        .set({ recapTitle: cleanTitle, updatedAt: now })
        .where(and(eq(recapShares.recapId, recapId), eq(recapShares.ownerId, ownerId)));

      await tx
        .update(earningsLedger)
        .set({ sourceTitle: cleanTitle, updatedAt: now })
        .where(eq(earningsLedger.sourceId, recapId));
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapTitleDb', error);
    throw new Error('Gagal memperbarui judul rekap.', { cause: error });
  }
}

function mergeFeeConfigsPreservingLockedGroups(
  existing: RecapFeeConfig | null | undefined,
  incoming: RecapFeeConfig,
): RecapFeeConfig {
  const existingFeesByGroup: Record<string, Record<string, number>> =
    existing?.feesByGroup && typeof existing.feesByGroup === 'object'
      ? { ...existing.feesByGroup }
      : existing?.groupBy && existing?.rowFees
        ? {
            [existing.groupBy]: Object.fromEntries(
              Object.entries(existing.rowFees).filter(([, v]) => Number(v) > 0),
            ),
          }
        : {};

  const existingLockedByGroup: Record<string, string[]> =
    existing?.lockedRowsByGroup && typeof existing.lockedRowsByGroup === 'object'
      ? { ...existing.lockedRowsByGroup }
      : Object.fromEntries(
          Object.entries(existingFeesByGroup).map(([g, m]) => [
            g,
            Object.entries(m)
              .filter(([, v]) => Number(v) > 0)
              .map(([k]) => k),
          ]),
        );

  const existingCountsByGroup: Record<string, Record<string, number>> =
    existing?.rowCountsByGroup && typeof existing.rowCountsByGroup === 'object'
      ? { ...existing.rowCountsByGroup }
      : existing?.groupBy && existing?.rowCounts
        ? { [existing.groupBy]: existing.rowCounts }
        : {};

  const existingIdsByGroup: Record<string, Record<string, string>> =
    existing?.rowUserIdsByGroup && typeof existing.rowUserIdsByGroup === 'object'
      ? { ...existing.rowUserIdsByGroup }
      : existing?.groupBy && existing?.rowUserIds
        ? { [existing.groupBy]: existing.rowUserIds }
        : {};

  const activeGroup = incoming.groupBy;
  const mergedFeesByGroup: Record<string, Record<string, number>> = {
    ...existingFeesByGroup,
  };
  const mergedLockedByGroup: Record<string, string[]> = {
    ...existingLockedByGroup,
  };
  const mergedCountsByGroup: Record<string, Record<string, number>> = {
    ...existingCountsByGroup,
  };
  const mergedIdsByGroup: Record<string, Record<string, string>> = {
    ...existingIdsByGroup,
  };

  if (incoming.feesByGroup) {
    for (const [gKey, mapVal] of Object.entries(incoming.feesByGroup)) {
      if (gKey === activeGroup || !(gKey in mergedFeesByGroup)) {
        mergedFeesByGroup[gKey] = mapVal;
      }
    }
  }
  if (activeGroup) {
    const activeIncomingMap =
      incoming.feesByGroup?.[activeGroup] ??
      Object.fromEntries(
        Object.entries(incoming.rowFees ?? {}).filter(([, v]) => Number(v) > 0),
      );
    if (Object.keys(activeIncomingMap).length > 0) {
      mergedFeesByGroup[activeGroup] = activeIncomingMap;
    } else {
      delete mergedFeesByGroup[activeGroup];
    }

    const activeIncomingLocked =
      incoming.lockedRowsByGroup?.[activeGroup] ?? Object.keys(activeIncomingMap);
    if (activeIncomingLocked.length > 0) {
      mergedLockedByGroup[activeGroup] = activeIncomingLocked;
    } else {
      delete mergedLockedByGroup[activeGroup];
    }

    if (incoming.rowCountsByGroup?.[activeGroup]) {
      mergedCountsByGroup[activeGroup] = incoming.rowCountsByGroup[activeGroup];
    } else if (incoming.rowCounts) {
      mergedCountsByGroup[activeGroup] = incoming.rowCounts;
    }

    if (incoming.rowUserIdsByGroup?.[activeGroup]) {
      mergedIdsByGroup[activeGroup] = incoming.rowUserIdsByGroup[activeGroup];
    } else if (incoming.rowUserIds) {
      mergedIdsByGroup[activeGroup] = incoming.rowUserIds;
    }
  }

  return {
    ...incoming,
    defaultFee: 0,
    ...(Object.keys(mergedFeesByGroup).length > 0
      ? { feesByGroup: mergedFeesByGroup }
      : {}),
    ...(Object.keys(mergedLockedByGroup).length > 0
      ? { lockedRowsByGroup: mergedLockedByGroup }
      : {}),
    ...(Object.keys(mergedCountsByGroup).length > 0
      ? { rowCountsByGroup: mergedCountsByGroup }
      : {}),
    ...(Object.keys(mergedIdsByGroup).length > 0
      ? { rowUserIdsByGroup: mergedIdsByGroup }
      : {}),
  };
}

export async function updateRecapFeeConfigDb(
  recapId: string,
  ownerId: string,
  feeConfig: Partial<RecapFeeConfig>,
) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  const cleanIncoming = sanitizeFeeConfig(feeConfig);
  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    const existingRows = await db
      .select()
      .from(recaps)
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .limit(1);
    const existingRecap = existingRows[0];
    if (!existingRecap) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }

    const merged = mergeFeeConfigsPreservingLockedGroups(
      (existingRecap.feeConfig as RecapFeeConfig | null) ?? null,
      cleanIncoming,
    );

    const updated = await db
      .update(recaps)
      .set({ feeConfig: merged, updatedAt: now })
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .returning();
    if (!updated[0]) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }

    await upsertOwnerEarningsLedger(updated[0]);

    const summaryData = updated[0].summaryData as {
      submissions?: RecapSubmissionItem[];
    } | null;
    const allSubs = summaryData?.submissions ?? [];

    // Sync assigned fee from Owner as locked baseFee ("Fee dari Owner") on any existing Partner shares
    // while keeping each Partner's own member fees intact.
    const shares = await db
      .select()
      .from(recapShares)
      .where(and(eq(recapShares.recapId, recapId), eq(recapShares.ownerId, ownerId)));

    const connIds = Array.from(new Set(shares.map((s) => s.connectionId).filter(Boolean)));
    const connRows =
      connIds.length > 0
        ? await db
            .select()
            .from(teamConnections)
            .where(inArray(teamConnections.connectionId, connIds))
        : [];
    const connById = new Map(connRows.map((c) => [c.connectionId, c]));

    for (const sh of shares) {
      const conn = connById.get(sh.connectionId);
      const extraTeamNames = [
        conn?.teamName,
        conn ? (conn.inviterId === ownerId ? conn.memberName : conn.inviterName) : undefined,
      ].filter((x): x is string => Boolean(x && x.trim()));

      const nextPartnerFeeConfig = buildPartnerInitialFeeConfig(
        merged,
        sh.partnerName,
        sh.partnerId,
        (sh.feeConfig as RecapFeeConfig | null) ?? null,
        {
          connectionId: sh.connectionId,
          extraTeamNames,
          submissions: allSubs,
        },
      );
      const updatedShare = await db
        .update(recapShares)
        .set({ feeConfig: nextPartnerFeeConfig, updatedAt: now })
        .where(eq(recapShares.shareId, sh.shareId))
        .returning();
      if (updatedShare[0]) {
        await upsertPartnerEarningsLedger(updatedShare[0]);
      }
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapFeeConfigDb', error);
    throw new Error('Gagal memperbarui konfigurasi fee rekap.', { cause: error });
  }
}

export async function updateRecapPaymentStatusesDb(
  recapId: string,
  ownerId: string,
  paymentStatuses: Record<string, RecapPaymentStatusEntry>,
) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  const clean = sanitizePaymentStatuses(paymentStatuses);
  try {
    const existingRows = await db
      .select({
        id: recaps.id,
        title: recaps.title,
        ownerName: recaps.ownerName,
        paymentStatuses: recaps.paymentStatuses,
      })
      .from(recaps)
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }

    const updated = await db
      .update(recaps)
      .set({ paymentStatuses: clean, updatedAt: new Date() })
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .returning();
    if (!updated[0]) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }

    const prevJson = JSON.stringify(existing.paymentStatuses ?? {});
    const nextJson = JSON.stringify(clean);
    if (prevJson !== nextJson) {
      const acceptedShares = await db
        .select({
          partnerId: recapShares.partnerId,
          paymentStatuses: recapShares.paymentStatuses,
        })
        .from(recapShares)
        .where(
          and(
            eq(recapShares.recapId, recapId),
            eq(recapShares.ownerId, ownerId),
            eq(recapShares.status, 'accepted'),
          ),
        );

      const recipients = acceptedShares
        .filter((s) => !s.paymentStatuses)
        .map((s) => s.partnerId);

      if (recipients.length > 0) {
        const ownerDisplay = existing.ownerName || 'Pemilik rekap';
        await createNotificationsBatchDb(
          recipients.map((partnerId) => ({
            userId: partnerId,
            category: 'recap',
            title: 'Status pembayaran rekap diperbarui',
            message: `${ownerDisplay} memperbarui status pembayaran pada rekap "${existing.title}".`,
            link: '/finance',
          })),
        );
      }
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapPaymentStatusesDb', error);
    throw new Error('Gagal memperbarui status pembayaran rekap.', { cause: error });
  }
}

export async function updateRecapCompletionDb(
  recapId: string,
  ownerId: string,
  completed: boolean,
) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  const isCompleted = Boolean(completed);
  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    const updated = await db
      .update(recaps)
      .set({
        isCompleted,
        completedAt: isCompleted ? now : null,
        updatedAt: now,
      })
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }
    return serializeRecap(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapCompletionDb', error);
    throw new Error('Gagal memperbarui status selesai rekap.', { cause: error });
  }
}

export async function updateRecapInFinanceDb(
  recapId: string,
  ownerId: string,
  inFinance: boolean,
) {
  if (!isSafeId(recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  const flag = Boolean(inFinance);
  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    const updated = await db
      .update(recaps)
      .set({
        inFinance: flag,
        inFinanceAt: flag ? now : null,
        updatedAt: now,
      })
      .where(and(eq(recaps.id, recapId), eq(recaps.ownerId, ownerId)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }
    return serializeRecap(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapInFinanceDb', error);
    throw new Error('Gagal memperbarui status rekap di Keuangan.', { cause: error });
  }
}

export async function updateRecapShareFeeConfigDb(
  shareId: string,
  actorUid: string,
  feeConfig: Partial<RecapFeeConfig>,
) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  const cleanIncoming = sanitizeFeeConfig(feeConfig);
  try {
    const existingRows = await db
      .select()
      .from(recapShares)
      .where(
        and(eq(recapShares.shareId, shareId), eq(recapShares.partnerId, actorUid)),
      )
      .limit(1);
    const existingShare = existingRows[0];
    if (!existingShare) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }

    const existingPartnerFeeCfg =
      (existingShare.feeConfig as RecapFeeConfig | null) ?? null;

    // Server-authoritative Fee dari Owner: Partner cannot modify baseFee.
    let authoritativeBaseFee = Math.max(
      0,
      Number(existingPartnerFeeCfg?.baseFee) || 0,
    );
    const recapRows = await db
      .select({
        ownerId: recaps.ownerId,
        feeConfig: recaps.feeConfig,
        summaryData: recaps.summaryData,
      })
      .from(recaps)
      .where(eq(recaps.id, existingShare.recapId))
      .limit(1);
    const parentRecap = recapRows[0];
    if (parentRecap?.feeConfig) {
      const connRows = await db
        .select({
          teamName: teamConnections.teamName,
          memberName: teamConnections.memberName,
          inviterName: teamConnections.inviterName,
          inviterId: teamConnections.inviterId,
        })
        .from(teamConnections)
        .where(eq(teamConnections.connectionId, existingShare.connectionId))
        .limit(1);
      const conn = connRows[0];
      const extraTeamNames = [
        conn?.teamName,
        conn
          ? conn.inviterId === parentRecap.ownerId
            ? conn.memberName
            : conn.inviterName
          : undefined,
      ].filter((x): x is string => Boolean(x && x.trim()));
      const parentSubs =
        (parentRecap.summaryData as { submissions?: RecapSubmissionItem[] } | null)
          ?.submissions ?? [];
      authoritativeBaseFee = resolveOwnerFeeForPartner(
        parentRecap.feeConfig as RecapFeeConfig,
        existingShare.partnerName,
        existingShare.partnerId,
        {
          connectionId: existingShare.connectionId,
          extraTeamNames,
          submissions: parentSubs,
        },
      );
    }

    const merged = mergeFeeConfigsPreservingLockedGroups(
      existingPartnerFeeCfg,
      cleanIncoming,
    );
    const { baseFee: _ignoredBase, baseFeeLocked: _ignoredLock, ...restMerged } =
      merged;
    const finalPartnerConfig: RecapFeeConfig = {
      ...restMerged,
      defaultFee: 0,
      ...(authoritativeBaseFee > 0
        ? { baseFee: authoritativeBaseFee, baseFeeLocked: true }
        : {}),
      partnerSubmitted: true,
    };

    const updated = await db
      .update(recapShares)
      .set({ feeConfig: finalPartnerConfig, updatedAt: new Date() })
      .where(
        and(eq(recapShares.shareId, shareId), eq(recapShares.partnerId, actorUid)),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    await upsertPartnerEarningsLedger(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapShareFeeConfigDb', error);
    throw new Error('Gagal memperbarui fee pada rekap bagikan.', { cause: error });
  }
}

export async function updateRecapSharePaymentStatusesDb(
  shareId: string,
  actorUid: string,
  paymentStatuses: Record<string, RecapPaymentStatusEntry>,
) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  const clean = sanitizePaymentStatuses(paymentStatuses);
  try {
    const rows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.shareId, shareId))
      .limit(1);

    const share = rows[0];
    if (!share) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    if (share.partnerId !== actorUid && share.ownerId !== actorUid) {
      throw new AppHttpError(403, 'Anda tidak memiliki izin mengubah status pembayaran.');
    }

    const prevJson = JSON.stringify(share.paymentStatuses ?? {});
    const nextJson = JSON.stringify(clean);

    const updatedShare = await db
      .update(recapShares)
      .set({ paymentStatuses: clean, updatedAt: new Date() })
      .where(eq(recapShares.shareId, shareId))
      .returning();

    if (updatedShare[0]) {
      await upsertPartnerEarningsLedger(updatedShare[0]);
    }

    if (prevJson !== nextJson) {
      const isPartnerActor = actorUid === share.partnerId;
      const recipientUid = isPartnerActor ? share.ownerId : share.partnerId;
      const actorName = isPartnerActor ? share.partnerName : share.ownerName;
      await createNotificationDb({
        userId: recipientUid,
        category: 'recap',
        title: 'Status pembayaran rekap diperbarui',
        message: `${actorName} memperbarui status pembayaran pada rekap "${share.recapTitle}".`,
        link: '/recap',
      });
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapSharePaymentStatusesDb', error);
    throw new Error('Gagal memperbarui status pembayaran rekap bagikan.', {
      cause: error,
    });
  }
}

export async function updateRecapShareCompletionDb(
  shareId: string,
  actorUid: string,
  completed: boolean,
) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  const isCompleted = Boolean(completed);
  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.shareId, shareId))
      .limit(1);

    const share = rows[0];
    if (!share) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    if (share.partnerId !== actorUid) {
      throw new AppHttpError(403, 'Anda tidak memiliki izin mengubah status selesai rekap ini.');
    }
    if (share.status !== 'accepted') {
      throw new AppHttpError(400, 'Undangan rekap harus diterima terlebih dahulu.');
    }

    const updated = await db
      .update(recapShares)
      .set({
        isCompleted,
        completedAt: isCompleted ? now : null,
        updatedAt: now,
      })
      .where(and(eq(recapShares.shareId, shareId), eq(recapShares.partnerId, actorUid)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    return serializeRecapShare(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapShareCompletionDb', error);
    throw new Error('Gagal memperbarui status selesai rekap bagikan.', {
      cause: error,
    });
  }
}

export async function updateRecapShareInFinanceDb(
  shareId: string,
  actorUid: string,
  inFinance: boolean,
) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  const flag = Boolean(inFinance);
  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.shareId, shareId))
      .limit(1);

    const share = rows[0];
    if (!share) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    if (share.partnerId !== actorUid) {
      throw new AppHttpError(403, 'Anda tidak memiliki izin mengatur rekap ini.');
    }
    if (share.status !== 'accepted') {
      throw new AppHttpError(400, 'Undangan rekap harus diterima terlebih dahulu.');
    }

    const updated = await db
      .update(recapShares)
      .set({
        inFinance: flag,
        inFinanceAt: flag ? now : null,
        updatedAt: now,
      })
      .where(and(eq(recapShares.shareId, shareId), eq(recapShares.partnerId, actorUid)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Bagikan rekap tidak ditemukan.');
    }
    return serializeRecapShare(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateRecapShareInFinanceDb', error);
    throw new Error('Gagal memperbarui status rekap bagikan di Keuangan.', {
      cause: error,
    });
  }
}

export async function pullRecapsIntoFinanceDb(
  userId: string,
  rawRecapIds: unknown,
  rawShareIds: unknown,
) {
  const recapIds = Array.isArray(rawRecapIds)
    ? Array.from(new Set(rawRecapIds.filter(isSafeId))).slice(0, 100)
    : [];
  const shareIds = Array.isArray(rawShareIds)
    ? Array.from(new Set(rawShareIds.filter(isSafeConnectionId))).slice(0, 100)
    : [];

  if (recapIds.length === 0 && shareIds.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu rekap untuk ditarik ke Keuangan.');
  }

  try {
    await ensureRecapCompletionColumnsDb();
    const now = new Date();
    let updatedRecapsCount = 0;
    let updatedSharesCount = 0;

    if (recapIds.length > 0) {
      const updatedRecaps = await db
        .update(recaps)
        .set({ inFinance: true, inFinanceAt: now, updatedAt: now })
        .where(and(eq(recaps.ownerId, userId), inArray(recaps.id, recapIds)))
        .returning({ id: recaps.id });
      updatedRecapsCount = updatedRecaps.length;
    }

    if (shareIds.length > 0) {
      const updatedShares = await db
        .update(recapShares)
        .set({ inFinance: true, inFinanceAt: now, updatedAt: now })
        .where(
          and(
            eq(recapShares.partnerId, userId),
            eq(recapShares.status, 'accepted'),
            inArray(recapShares.shareId, shareIds),
          ),
        )
        .returning({ shareId: recapShares.shareId });
      updatedSharesCount = updatedShares.length;
    }

    return {
      updatedRecapsCount,
      updatedSharesCount,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('pullRecapsIntoFinanceDb', error);
    throw new Error('Gagal menarik rekapitulasi ke Keuangan.', { cause: error });
  }
}

export async function listOwnedRecapSharesDb(ownerId: string) {
  try {
    await ensureRecapCompletionColumnsDb();
    const rows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.ownerId, ownerId))
      .orderBy(desc(recapShares.createdAt));
    return rows.map((row) => {
      const { feeConfig: _omitted, ...rest } = serializeRecapShare(row);
      return rest;
    });
  } catch (error) {
    logDbError('listOwnedRecapSharesDb', error);
    throw new Error('Gagal memuat daftar bagikan rekap.', { cause: error });
  }
}

export async function listIncomingRecapSharesDb(partnerId: string) {
  try {
    await ensureRecapCompletionColumnsDb();
    const rows = await db
      .select()
      .from(recapShares)
      .where(eq(recapShares.partnerId, partnerId))
      .orderBy(desc(recapShares.updatedAt));
    return rows.map(serializeRecapShare);
  } catch (error) {
    logDbError('listIncomingRecapSharesDb', error);
    throw new Error('Gagal memuat rekap masuk.', { cause: error });
  }
}

export async function getPendingRecapShareCountDb(partnerId: string) {
  try {
    await ensureRecapCompletionColumnsDb();
    const rows = await db
      .select()
      .from(recapShares)
      .where(
        and(eq(recapShares.partnerId, partnerId), eq(recapShares.status, 'pending')),
      );
    return rows.length;
  } catch (error) {
    logDbError('getPendingRecapShareCountDb', error);
    throw new Error('Gagal memuat jumlah undangan rekap.', { cause: error });
  }
}

export async function shareRecapToPartnersDb(input: {
  recapId: string;
  ownerId: string;
  ownerName: string;
  partners: Array<{
    partnerId?: unknown;
    partnerName?: unknown;
    connectionId?: unknown;
  }>;
}) {
  if (!isSafeId(input.recapId)) {
    throw new AppHttpError(400, 'ID rekap tidak valid.');
  }
  if (!Array.isArray(input.partners) || input.partners.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu partner untuk dibagikan.');
  }

  try {
    const recapRows = await db
      .select()
      .from(recaps)
      .where(and(eq(recaps.id, input.recapId), eq(recaps.ownerId, input.ownerId)))
      .limit(1);

    const recap = recapRows[0];
    if (!recap) {
      throw new AppHttpError(404, 'Rekap tidak ditemukan.');
    }

    const cleanOwnerName = (input.ownerName.trim() || recap.ownerName || 'Kreator').slice(
      0,
      80,
    );
    const cleanRecapTitle = (recap.title.trim() || 'Rekapitulasi').slice(0, 150);
    const serializedRecap = serializeRecap(recap);
    const allSubs = serializedRecap.summaryData?.submissions ?? [];
    const totalForms = Math.max(
      1,
      serializedRecap.summaryData?.totalForms ?? recap.selectedFormIds.length,
    );

    const existingShareRows = await db
      .select()
      .from(recapShares)
      .where(
        and(
          eq(recapShares.recapId, recap.id),
          eq(recapShares.ownerId, input.ownerId),
        ),
      );
    const existingMap = new Map(existingShareRows.map((s) => [s.partnerId, s]));

    for (const p of input.partners.slice(0, 50)) {
      const partnerId = typeof p?.partnerId === 'string' ? p.partnerId.trim() : '';
      const connectionId =
        typeof p?.connectionId === 'string' ? p.connectionId.trim() : '';
      const rawPartnerName =
        typeof p?.partnerName === 'string' ? p.partnerName.trim() : 'Partner';

      if (
        !isSafeId(partnerId) ||
        partnerId === input.ownerId ||
        !isSafeConnectionId(connectionId)
      ) {
        continue;
      }

      // Verify active partner connection in Cloud SQL
      const connRows = await db
        .select()
        .from(teamConnections)
        .where(
          and(
            eq(teamConnections.connectionId, connectionId),
            eq(teamConnections.status, 'active'),
            eq(teamConnections.relationType, 'partner'),
          ),
        )
        .limit(1);

      const conn = connRows[0];
      if (!conn) {
        throw new AppHttpError(403, 'Koneksi partner tidak valid atau sudah tidak aktif.');
      }
      const validPair =
        (conn.inviterId === input.ownerId && conn.memberId === partnerId) ||
        (conn.memberId === input.ownerId && conn.inviterId === partnerId);
      if (!validPair) {
        throw new AppHttpError(403, 'Koneksi partner tidak sesuai.');
      }

      const cleanPartnerName = (rawPartnerName || 'Partner').slice(0, 80);
      const extraTeamNames = [
        conn.teamName,
        conn.inviterId === input.ownerId ? conn.memberName : conn.inviterName,
      ].filter((x): x is string => Boolean(x && x.trim()));

      const partnerSubs = filterSubmissionsForPartnerServer(
        allSubs,
        partnerId,
        connectionId,
        cleanPartnerName,
      );
      const shareId = `${recap.id}_${partnerId}`;
      const existing = existingMap.get(partnerId);
      const now = new Date();

      const partnerInitialFeeConfig = buildPartnerInitialFeeConfig(
        serializedRecap.feeConfig,
        cleanPartnerName,
        partnerId,
        undefined,
        {
          connectionId,
          extraTeamNames,
          submissions: allSubs,
        },
      );

      if (existing) {
        if (existing.status === 'declined') {
          await db
            .update(recapShares)
            .set({
              status: 'pending',
              recapTitle: cleanRecapTitle,
              ownerName: cleanOwnerName,
              partnerName: cleanPartnerName,
              totalForms,
              totalSubmissions: partnerSubs.length,
              feeConfig: partnerInitialFeeConfig,
              paymentStatuses: null,
              isCompleted: false,
              completedAt: null,
              inFinance: false,
              inFinanceAt: null,
              updatedAt: now,
            })
            .where(eq(recapShares.shareId, shareId));

          await createNotificationDb({
            userId: partnerId,
            category: 'recap',
            title: 'Rekap baru dibagikan',
            message: `${cleanOwnerName} membagikan rekap "${cleanRecapTitle}" kepada Anda.`,
            link: '/recap',
          });
        }
        continue;
      }

      await db.insert(recapShares).values({
        shareId,
        recapId: recap.id,
        recapTitle: cleanRecapTitle,
        ownerId: recap.ownerId,
        ownerName: cleanOwnerName,
        partnerId,
        partnerName: cleanPartnerName,
        connectionId,
        totalForms,
        totalSubmissions: partnerSubs.length,
        recapCreatedAt: recap.createdAt,
        status: 'pending',
        feeConfig: partnerInitialFeeConfig,
        paymentStatuses: null,
        createdAt: now,
        updatedAt: now,
      });

      await createNotificationDb({
        userId: partnerId,
        category: 'recap',
        title: 'Rekap baru dibagikan',
        message: `${cleanOwnerName} membagikan rekap "${cleanRecapTitle}" kepada Anda.`,
        link: '/recap',
      });
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('shareRecapToPartnersDb', error);
    throw new Error('Gagal membagikan rekap ke partner.', { cause: error });
  }
}

export async function respondToRecapShareDb(
  shareId: string,
  partnerId: string,
  partnerName: string,
  decision: unknown,
) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  if (decision !== 'accepted' && decision !== 'declined') {
    throw new AppHttpError(400, 'Keputusan undangan rekap tidak valid.');
  }
  const cleanPartnerName = (partnerName.trim() || 'Partner').slice(0, 80);

  try {
    const updated = await db
      .update(recapShares)
      .set({
        status: decision,
        partnerName: cleanPartnerName,
        updatedAt: new Date(),
      })
      .where(
        and(eq(recapShares.shareId, shareId), eq(recapShares.partnerId, partnerId)),
      )
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Undangan rekap tidak ditemukan.');
    }

    const share = updated[0];
    await upsertPartnerEarningsLedger(share);
    await createNotificationDb({
      userId: share.ownerId,
      category: 'recap',
      title: decision === 'accepted' ? 'Rekap diterima partner' : 'Rekap ditolak partner',
      message: `${cleanPartnerName} ${decision === 'accepted' ? 'menerima' : 'menolak'} rekap "${share.recapTitle}".`,
      link: '/recap',
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('respondToRecapShareDb', error);
    throw new Error('Gagal merespons undangan rekap.', { cause: error });
  }
}

export async function revokeRecapShareDb(shareId: string, ownerId: string) {
  if (!isSafeConnectionId(shareId)) {
    throw new AppHttpError(400, 'ID bagikan rekap tidak valid.');
  }
  try {
    await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(recapShares)
        .where(and(eq(recapShares.shareId, shareId), eq(recapShares.ownerId, ownerId)))
        .limit(1);
      if (existingRows[0] && existingRows[0].status === 'accepted') {
        await upsertPartnerEarningsLedger(existingRows[0], { markDeleted: true, tx });
      }
      await tx
        .delete(recapShares)
        .where(and(eq(recapShares.shareId, shareId), eq(recapShares.ownerId, ownerId)));
    });
  } catch (error) {
    logDbError('revokeRecapShareDb', error);
    throw new Error('Gagal mencabut bagikan rekap.', { cause: error });
  }
}

export async function authorizeRealtimeTopicsDb(
  subscriptions: Array<{ topic: string; shareToken?: string }>,
  viewerUid?: string,
): Promise<Array<{ internalTopic: string; clientTopic: string }>> {
  const registrations: Array<{ internalTopic: string; clientTopic: string }> = [];
  const seenKeys = new Set<string>();
  const sharedSheetCache = new Map<
    string,
    Awaited<ReturnType<typeof resolveAuthorizedSharedSheet>>
  >();

  const getSharedSheet = async (token: string) => {
    const existing = sharedSheetCache.get(token);
    if (existing) return existing;
    const resolved = await resolveAuthorizedSharedSheet(token, viewerUid);
    sharedSheetCache.set(token, resolved);
    return resolved;
  };

  for (const sub of subscriptions.slice(0, 50)) {
    const topic = typeof sub.topic === 'string' ? sub.topic.trim() : '';
    const shareToken =
      typeof sub.shareToken === 'string' && sub.shareToken.trim()
        ? sub.shareToken.trim()
        : undefined;
    if (!topic || topic.length > 256) continue;

    const addReg = (internalTopic: string) => {
      const dedupeKey = `${internalTopic}::${topic}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      registrations.push({ internalTopic, clientTopic: topic });
    };

    try {
      if (topic === 'system:maintenance') {
        addReg('system:maintenance');
        continue;
      }

      if (topic === 'take-items:mine' || topic.startsWith('take-items:mine:')) {
        if (!viewerUid) continue;
        addReg(`take-items:mine:${viewerUid}`);
        continue;
      }

      if (topic === 'form-templates:mine' || topic.startsWith('form-templates:mine:')) {
        if (!viewerUid) continue;
        addReg(`form-templates:mine:${viewerUid}`);
        continue;
      }

      if (topic === 'forms:mine' || topic.startsWith('forms:mine:')) {
        if (!viewerUid) continue;
        addReg(`forms:mine:${viewerUid}`);
        continue;
      }

      if (topic === 'submissions:mine' || topic.startsWith('submissions:mine:')) {
        if (!viewerUid) continue;
        addReg(`submissions:mine:${viewerUid}`);
        continue;
      }

      if (
        topic === 'dashboard:performance' ||
        topic.startsWith('dashboard:performance:')
      ) {
        if (!viewerUid) continue;
        addReg(`dashboard:performance:${viewerUid}`);
        continue;
      }

      if (topic === 'notifications:mine' || topic.startsWith('notifications:mine:')) {
        if (!viewerUid) continue;
        addReg(`notifications:${viewerUid}`);
        continue;
      }

      if (topic.startsWith('take-item:')) {
        const isItems = topic.endsWith(':items');
        const listId = isItems
          ? topic.slice('take-item:'.length, -':items'.length)
          : topic.slice('take-item:'.length);
        if (!isSafeId(listId)) continue;

        if (shareToken) {
          const { allowedFormIds } = await getSharedSheet(shareToken);
          const formRows = await db
            .select({ takeItemListId: forms.takeItemListId })
            .from(forms)
            .where(inArray(forms.id, Array.from(allowedFormIds)));
          if (formRows.some((f) => f.takeItemListId === listId)) {
            addReg(topic);
          }
        } else if (viewerUid) {
          addReg(topic);
        } else {
          const listRows = await db
            .select({ id: takeItemLists.id })
            .from(takeItemLists)
            .where(eq(takeItemLists.id, listId))
            .limit(1);
          if (listRows[0]) {
            addReg(topic);
          }
        }
        continue;
      }

      if (topic.startsWith('submissions:form:')) {
        if (!viewerUid) continue;
        const formId = topic.slice('submissions:form:'.length);
        if (!isSafeId(formId)) continue;
        const formRows = await db
          .select({ ownerId: forms.ownerId })
          .from(forms)
          .where(eq(forms.id, formId))
          .limit(1);
        if (formRows[0]?.ownerId === viewerUid) {
          addReg(topic);
        }
        continue;
      }

      if (
        topic === 'submission-targets:mine' ||
        topic.startsWith('submission-targets:mine:')
      ) {
        if (!viewerUid) continue;
        addReg(`submission-targets:mine:${viewerUid}`);
        continue;
      }

      if (topic.startsWith('my-submission-target:')) {
        if (!viewerUid) continue;
        const formId = topic.slice('my-submission-target:'.length);
        if (!isSafeId(formId)) continue;
        addReg(`my-submission-target:${formId}:${viewerUid}`);
        continue;
      }

      if (topic.startsWith('submission-targets:form:')) {
        if (!viewerUid) continue;
        const formId = topic.slice('submission-targets:form:'.length);
        if (!isSafeId(formId)) continue;
        const formRows = await db
          .select({ ownerId: forms.ownerId })
          .from(forms)
          .where(eq(forms.id, formId))
          .limit(1);
        if (formRows[0]?.ownerId === viewerUid) {
          addReg(topic);
        }
        continue;
      }

      if (topic.startsWith('shared-submission-targets:')) {
        const rest = topic.slice('shared-submission-targets:'.length);
        const sepIdx = rest.indexOf(':');
        if (sepIdx <= 0) continue;
        const token = rest.slice(0, sepIdx);
        const formId = rest.slice(sepIdx + 1);
        if (!isSafeToken(token) || !isSafeId(formId)) continue;
        const { accessMode, allowedFormIds } = await getSharedSheet(token);
        if (accessMode === 'partner' && allowedFormIds.has(formId)) {
          addReg(`shared-submission-targets:${formId}`);
        }
        continue;
      }

      if (topic.startsWith('form:')) {
        const isQuestions = topic.endsWith(':questions');
        const formId = isQuestions
          ? topic.slice('form:'.length, -':questions'.length)
          : topic.slice('form:'.length);
        if (!isSafeId(formId)) continue;

        if (shareToken) {
          const { allowedFormIds } = await getSharedSheet(shareToken);
          if (allowedFormIds.has(formId)) {
            addReg(topic);
          }
        } else {
          const formRows = await db
            .select({ ownerId: forms.ownerId, status: forms.status })
            .from(forms)
            .where(eq(forms.id, formId))
            .limit(1);
          const row = formRows[0];
          if (
            row &&
            ((viewerUid && row.ownerId === viewerUid) ||
              row.status === 'Published' ||
              row.status === 'Closed')
          ) {
            addReg(topic);
          }
        }
        continue;
      }

      if (topic.startsWith('batch-group:')) {
        const groupId = topic.slice('batch-group:'.length);
        if (!isSafeId(groupId)) continue;

        if (shareToken) {
          const { group, allowedFormIds } = await getSharedSheet(shareToken);
          if (group?.groupId === groupId || allowedFormIds.has(groupId)) {
            addReg(topic);
          }
        } else if (viewerUid) {
          const groupRows = await db
            .select({ ownerId: batchGroups.ownerId })
            .from(batchGroups)
            .where(eq(batchGroups.groupId, groupId))
            .limit(1);
          if (groupRows[0]?.ownerId === viewerUid) {
            addReg(topic);
          }
        }
        continue;
      }

      if (topic.startsWith('live-sheet-secret:')) {
        if (!viewerUid) continue;
        const formId = topic.slice('live-sheet-secret:'.length);
        if (!isSafeId(formId)) continue;
        await assertShareTargetOwnership(formId, viewerUid);
        addReg(topic);
        continue;
      }

      if (topic.startsWith('shared-submissions:')) {
        const rest = topic.slice('shared-submissions:'.length);
        const sepIdx = rest.indexOf(':');
        if (sepIdx <= 0) continue;
        const token = rest.slice(0, sepIdx);
        const formId = rest.slice(sepIdx + 1);
        if (!isSafeToken(token) || !isSafeId(formId)) continue;
        const { allowedFormIds } = await getSharedSheet(token);
        if (allowedFormIds.has(formId)) {
          addReg(`shared-form-submissions:${formId}`);
        }
        continue;
      }

      if (topic.startsWith('shared-sheet-status:')) {
        const token = topic.slice('shared-sheet-status:'.length);
        if (!isSafeToken(token)) continue;
        const found = await findLiveSheetShareByToken(token);
        if (found?.isActive) {
          addReg(`shared-sheet-status:${found.share.formId}`);
        }
        continue;
      }
    } catch {
      // Skip unauthorized topic silently so valid sibling topics can still stream
    }
  }

  return registrations;
}

