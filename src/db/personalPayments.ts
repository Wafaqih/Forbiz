import crypto from 'node:crypto';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeId,
  isTransientDbError,
  logDbError,
} from './errors.ts';
import { db } from './index.ts';
import { createNotificationsBatchDb } from './notifications.ts';
import { deletePaymentProofsBySourceDb } from './paymentProofs.ts';
import { earningsLedger, personalPayments, teamConnections } from './schema.ts';
import type {
  PersonalPaymentCategory,
  PersonalPaymentMode,
  PersonalPaymentRecipient,
  PersonalPaymentRecipientType,
  RecapPaymentStatus,
} from '../types/recap.ts';

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

let personalPaymentsTableEnsured = false;

export async function ensurePersonalPaymentsTableDb(): Promise<void> {
  if (personalPaymentsTableEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS personal_payments (
        id text PRIMARY KEY,
        owner_id text NOT NULL,
        owner_name text NOT NULL DEFAULT '',
        title text NOT NULL,
        category text NOT NULL DEFAULT 'bonus',
        note text NOT NULL DEFAULT '',
        payment_mode text NOT NULL DEFAULT 'single',
        recipients jsonb NOT NULL,
        is_completed boolean NOT NULL DEFAULT false,
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS personal_payments_owner_idx ON personal_payments (owner_id)
    `);
    personalPaymentsTableEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    personalPaymentsTableEnsured = true;
  }
}

const VALID_CATEGORIES = new Set<PersonalPaymentCategory>([
  'bonus',
  'reward',
  'compensation',
  'reimbursement',
  'other',
]);

const VALID_MODES = new Set<PersonalPaymentMode>(['single', 'bulk']);

const VALID_RECIPIENT_TYPES = new Set<PersonalPaymentRecipientType>([
  'member',
  'partner',
  'other',
]);

const VALID_STATUSES = new Set<RecapPaymentStatus>([
  'unpaid',
  'paid',
  'hold',
  'issue',
  'cancelled',
]);

const CATEGORY_LABELS: Record<PersonalPaymentCategory, string> = {
  bonus: 'Bonus',
  reward: 'Reward',
  compensation: 'Kompensasi',
  reimbursement: 'Reimbursement',
  other: 'Lainnya',
};

function sanitizeCategory(val: unknown): PersonalPaymentCategory {
  if (typeof val === 'string' && VALID_CATEGORIES.has(val as PersonalPaymentCategory)) {
    return val as PersonalPaymentCategory;
  }
  return 'bonus';
}

function sanitizeMode(val: unknown, recipientCount: number): PersonalPaymentMode {
  if (recipientCount > 1) return 'bulk';
  if (typeof val === 'string' && VALID_MODES.has(val as PersonalPaymentMode)) {
    return val as PersonalPaymentMode;
  }
  return 'single';
}

function sanitizeAmount(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(1_000_000_000, Math.round(num));
}

async function getActiveConnectedUserMap(
  ownerId: string,
): Promise<Map<string, { name: string; relationType: 'member' | 'partner'; teamName: string }>> {
  const rows = await db
    .select()
    .from(teamConnections)
    .where(
      and(
        eq(teamConnections.status, 'active'),
        or(
          eq(teamConnections.inviterId, ownerId),
          eq(teamConnections.memberId, ownerId),
        ),
      ),
    );

  const map = new Map<
    string,
    { name: string; relationType: 'member' | 'partner'; teamName: string }
  >();
  for (const conn of rows) {
    if (conn.inviterId === ownerId) {
      map.set(conn.memberId, {
        name: conn.memberName,
        relationType: conn.relationType === 'partner' ? 'partner' : 'member',
        teamName: conn.teamName,
      });
    } else if (conn.memberId === ownerId) {
      map.set(conn.inviterId, {
        name: conn.inviterName,
        relationType: 'partner',
        teamName: conn.teamName,
      });
    }
  }
  return map;
}

async function sanitizeRecipients(
  ownerId: string,
  rawRecipients: unknown,
  existingRecipients: PersonalPaymentRecipient[] = [],
): Promise<PersonalPaymentRecipient[]> {
  if (!Array.isArray(rawRecipients) || rawRecipients.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu penerima pembayaran.');
  }

  const connectedMap = await getActiveConnectedUserMap(ownerId);
  const existingById = new Map(existingRecipients.map((r) => [r.id, r]));
  const seenIds = new Set<string>();
  const out: PersonalPaymentRecipient[] = [];
  const nowMs = Date.now();

  for (const raw of rawRecipients.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;

    const rawId = typeof item.id === 'string' && isSafeId(item.id) ? item.id : generateId();
    const rowId = seenIds.has(rawId) ? generateId() : rawId;
    seenIds.add(rowId);

    const rawUid =
      typeof item.recipientUid === 'string' && isSafeId(item.recipientUid)
        ? item.recipientUid.trim()
        : null;

    let recipientUid: string | null = null;
    let recipientName =
      typeof item.recipientName === 'string' ? item.recipientName.trim().slice(0, 80) : '';
    let relationType: PersonalPaymentRecipientType =
      typeof item.relationType === 'string' &&
      VALID_RECIPIENT_TYPES.has(item.relationType as PersonalPaymentRecipientType)
        ? (item.relationType as PersonalPaymentRecipientType)
        : 'other';
    let teamName =
      typeof item.teamName === 'string' ? item.teamName.trim().slice(0, 80) : undefined;

    if (rawUid) {
      if (rawUid === ownerId) {
        throw new AppHttpError(400, 'Anda tidak dapat mengirim pembayaran personal ke akun sendiri.');
      }
      const connected = connectedMap.get(rawUid);
      const prev = existingById.get(rowId);
      if (connected) {
        recipientUid = rawUid;
        recipientName = recipientName || connected.name;
        relationType = connected.relationType;
        teamName = teamName || connected.teamName;
      } else if (prev && prev.recipientUid === rawUid) {
        // Keep historical recipient snapshot on existing record even if team connection changed later
        recipientUid = rawUid;
        recipientName = recipientName || prev.recipientName;
        relationType = prev.relationType;
        teamName = teamName || prev.teamName;
      } else {
        throw new AppHttpError(
          403,
          'Penerima yang dipilih tidak terhubung aktif sebagai anggota atau partner Anda.',
        );
      }
    } else {
      relationType = 'other';
    }

    if (!recipientName) {
      throw new AppHttpError(400, 'Nama penerima pembayaran wajib diisi.');
    }

    const amount = sanitizeAmount(item.amount);
    const status: RecapPaymentStatus =
      typeof item.status === 'string' && VALID_STATUSES.has(item.status as RecapPaymentStatus)
        ? (item.status as RecapPaymentStatus)
        : 'unpaid';
    const note = typeof item.note === 'string' ? item.note.trim().slice(0, 120) : '';
    const prevRow = existingById.get(rowId);
    const paidAtMs =
      status === 'paid'
        ? (prevRow?.status === 'paid' && typeof prevRow.paidAtMs === 'number'
            ? prevRow.paidAtMs
            : nowMs)
        : null;

    out.push({
      id: rowId,
      recipientUid,
      recipientName,
      relationType,
      ...(teamName ? { teamName } : {}),
      amount,
      status,
      ...(note ? { note } : {}),
      paidAtMs,
      updatedAtMs: nowMs,
    });
  }

  if (out.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu penerima pembayaran yang valid.');
  }

  return out;
}

export function serializePersonalPayment(row: typeof personalPayments.$inferSelect) {
  const recipients = Array.isArray(row.recipients)
    ? (row.recipients as PersonalPaymentRecipient[])
    : [];
  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName ?? '',
    title: row.title,
    category: sanitizeCategory(row.category),
    note: row.note ?? '',
    paymentMode: sanitizeMode(row.paymentMode, recipients.length),
    recipients,
    isCompleted: Boolean(row.isCompleted),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function syncPersonalPaymentEarningsLedger(
  paymentRow: typeof personalPayments.$inferSelect,
  previousRecipients: PersonalPaymentRecipient[] = [],
  options: { notifyNewlyPaid?: boolean } = {},
) {
  const recipients = Array.isArray(paymentRow.recipients)
    ? (paymentRow.recipients as PersonalPaymentRecipient[])
    : [];
  const prevPaidByUid = new Map<string, boolean>();
  for (const prev of previousRecipients) {
    if (prev.recipientUid && prev.status === 'paid') {
      prevPaidByUid.set(prev.recipientUid, true);
    }
  }

  const paidByUid = new Map<string, number>();
  for (const rec of recipients) {
    if (rec.recipientUid && rec.status === 'paid' && rec.amount > 0) {
      paidByUid.set(
        rec.recipientUid,
        (paidByUid.get(rec.recipientUid) ?? 0) + Math.round(rec.amount),
      );
    }
  }

  const existingEntries = await db
    .select()
    .from(earningsLedger)
    .where(
      and(
        eq(earningsLedger.sourceId, paymentRow.id),
        eq(earningsLedger.role, 'personal'),
      ),
    );

  const existingByUid = new Map(existingEntries.map((e) => [e.userId, e]));
  const now = new Date();
  const catLabel = CATEGORY_LABELS[sanitizeCategory(paymentRow.category)];
  const sourceTitle = `${catLabel}: ${paymentRow.title}`;

  const toDeleteIds: string[] = [];
  for (const existing of existingEntries) {
    if (!paidByUid.has(existing.userId)) {
      toDeleteIds.push(existing.id);
    }
  }
  if (toDeleteIds.length > 0) {
    await db.delete(earningsLedger).where(inArray(earningsLedger.id, toDeleteIds));
  }

  const newlyPaidNotifications: Array<{
    userId: string;
    amount: number;
  }> = [];

  for (const [uid, amount] of paidByUid.entries()) {
    const ledgerId = `personal:${paymentRow.id}:${uid}`;
    await db
      .insert(earningsLedger)
      .values({
        id: ledgerId,
        userId: uid,
        role: 'personal',
        sourceId: paymentRow.id,
        sourceTitle,
        amount,
        isRecapDeleted: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: earningsLedger.id,
        set: {
          sourceTitle,
          amount,
          isRecapDeleted: false,
          updatedAt: now,
        },
      });

    if (options.notifyNewlyPaid && !prevPaidByUid.has(uid) && !existingByUid.has(uid)) {
      newlyPaidNotifications.push({ userId: uid, amount });
    }
  }

  if (newlyPaidNotifications.length > 0) {
    const ownerDisplay = paymentRow.ownerName || 'Rekan tim';
    const formatter = new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    });
    await createNotificationsBatchDb(
      newlyPaidNotifications.map((item) => ({
        userId: item.userId,
        category: 'recap',
        title: 'Pembayaran personal diterima',
        message: `${ownerDisplay} menandai pembayaran "${paymentRow.title}" (${formatter.format(item.amount)}) sebagai Sudah Dibayar.`,
        link: '/finance?tab=pendapatan',
      })),
    );
  }
}

export async function listUserPersonalPaymentsDb(ownerId: string) {
  try {
    await ensurePersonalPaymentsTableDb();
    const rows = await db
      .select()
      .from(personalPayments)
      .where(eq(personalPayments.ownerId, ownerId))
      .orderBy(desc(personalPayments.createdAt));
    return rows.map(serializePersonalPayment);
  } catch (error) {
    logDbError('listUserPersonalPaymentsDb', error);
    throw new Error('Gagal memuat daftar pembayaran personal.', { cause: error });
  }
}

export async function createPersonalPaymentDb(input: {
  ownerId: string;
  ownerName: string;
  title: unknown;
  category: unknown;
  note?: unknown;
  paymentMode?: unknown;
  recipients: unknown;
}) {
  const cleanTitle =
    typeof input.title === 'string' ? input.title.trim().slice(0, 150) : '';
  if (!cleanTitle) {
    throw new AppHttpError(400, 'Judul pembayaran personal wajib diisi.');
  }

  const category = sanitizeCategory(input.category);
  const cleanNote =
    typeof input.note === 'string' ? input.note.trim().slice(0, 300) : '';
  const cleanOwnerName = input.ownerName.trim().slice(0, 80) || 'Pengguna';

  try {
    await ensurePersonalPaymentsTableDb();
    const recipients = await sanitizeRecipients(input.ownerId, input.recipients);
    const paymentMode = sanitizeMode(input.paymentMode, recipients.length);
    const id = generateId();
    const now = new Date();

    const inserted = await db
      .insert(personalPayments)
      .values({
        id,
        ownerId: input.ownerId,
        ownerName: cleanOwnerName,
        title: cleanTitle,
        category,
        note: cleanNote,
        paymentMode,
        recipients,
        isCompleted: false,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const row = inserted[0];
    await syncPersonalPaymentEarningsLedger(row, [], { notifyNewlyPaid: true });
    return serializePersonalPayment(row);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createPersonalPaymentDb', error);
    throw new Error('Gagal membuat pembayaran personal.', { cause: error });
  }
}

export async function updatePersonalPaymentDb(
  paymentId: string,
  ownerId: string,
  patch: {
    title?: unknown;
    category?: unknown;
    note?: unknown;
  },
) {
  if (!isSafeId(paymentId)) {
    throw new AppHttpError(400, 'ID pembayaran personal tidak valid.');
  }

  try {
    await ensurePersonalPaymentsTableDb();
    const existingRows = await db
      .select()
      .from(personalPayments)
      .where(and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Pembayaran personal tidak ditemukan.');
    }

    const nextTitle =
      patch.title !== undefined
        ? String(patch.title ?? '').trim().slice(0, 150)
        : existing.title;
    if (!nextTitle) {
      throw new AppHttpError(400, 'Judul pembayaran personal wajib diisi.');
    }

    const nextCategory =
      patch.category !== undefined
        ? sanitizeCategory(patch.category)
        : sanitizeCategory(existing.category);
    const nextNote =
      patch.note !== undefined
        ? String(patch.note ?? '').trim().slice(0, 300)
        : existing.note;

    const updated = await db
      .update(personalPayments)
      .set({
        title: nextTitle,
        category: nextCategory,
        note: nextNote,
        updatedAt: new Date(),
      })
      .where(and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)))
      .returning();

    const row = updated[0];
    const existingRecs = Array.isArray(existing.recipients)
      ? (existing.recipients as PersonalPaymentRecipient[])
      : [];
    await syncPersonalPaymentEarningsLedger(row, existingRecs, {
      notifyNewlyPaid: false,
    });
    return serializePersonalPayment(row);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updatePersonalPaymentDb', error);
    throw new Error('Gagal memperbarui pembayaran personal.', { cause: error });
  }
}

export async function updatePersonalPaymentRecipientsDb(
  paymentId: string,
  ownerId: string,
  rawRecipients: unknown,
) {
  if (!isSafeId(paymentId)) {
    throw new AppHttpError(400, 'ID pembayaran personal tidak valid.');
  }

  try {
    await ensurePersonalPaymentsTableDb();
    const existingRows = await db
      .select()
      .from(personalPayments)
      .where(and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Pembayaran personal tidak ditemukan.');
    }

    const prevRecipients = Array.isArray(existing.recipients)
      ? (existing.recipients as PersonalPaymentRecipient[])
      : [];
    const nextRecipients = await sanitizeRecipients(
      ownerId,
      rawRecipients,
      prevRecipients,
    );
    const nextMode = nextRecipients.length > 1 ? 'bulk' : 'single';

    const updated = await db
      .update(personalPayments)
      .set({
        paymentMode: nextMode,
        recipients: nextRecipients,
        updatedAt: new Date(),
      })
      .where(and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)))
      .returning();

    const row = updated[0];
    await syncPersonalPaymentEarningsLedger(row, prevRecipients, {
      notifyNewlyPaid: true,
    });
    return serializePersonalPayment(row);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updatePersonalPaymentRecipientsDb', error);
    throw new Error('Gagal memperbarui daftar penerima pembayaran.', { cause: error });
  }
}

export async function updatePersonalPaymentCompletionDb(
  paymentId: string,
  ownerId: string,
  completed: boolean,
) {
  if (!isSafeId(paymentId)) {
    throw new AppHttpError(400, 'ID pembayaran personal tidak valid.');
  }

  try {
    await ensurePersonalPaymentsTableDb();
    const isCompleted = Boolean(completed);
    const now = new Date();
    const updated = await db
      .update(personalPayments)
      .set({
        isCompleted,
        completedAt: isCompleted ? now : null,
        updatedAt: now,
      })
      .where(and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Pembayaran personal tidak ditemukan.');
    }
    return serializePersonalPayment(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updatePersonalPaymentCompletionDb', error);
    throw new Error('Gagal memperbarui status selesai pembayaran personal.', {
      cause: error,
    });
  }
}

export async function deletePersonalPaymentDb(paymentId: string, ownerId: string) {
  if (!isSafeId(paymentId)) {
    throw new AppHttpError(400, 'ID pembayaran personal tidak valid.');
  }

  try {
    await ensurePersonalPaymentsTableDb();
    await db.transaction(async (tx) => {
      const deleted = await tx
        .delete(personalPayments)
        .where(
          and(eq(personalPayments.id, paymentId), eq(personalPayments.ownerId, ownerId)),
        )
        .returning({ id: personalPayments.id });

      if (!deleted[0]) {
        throw new AppHttpError(404, 'Pembayaran personal tidak ditemukan.');
      }

      await tx
        .delete(earningsLedger)
        .where(
          and(
            eq(earningsLedger.sourceId, paymentId),
            eq(earningsLedger.role, 'personal'),
          ),
        );
    });
    await deletePaymentProofsBySourceDb('personal_payment', paymentId);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deletePersonalPaymentDb', error);
    throw new Error('Gagal menghapus pembayaran personal.', { cause: error });
  }
}
