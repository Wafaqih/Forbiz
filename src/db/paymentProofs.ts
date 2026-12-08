import crypto from 'node:crypto';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { getEffectiveEntitlementForUser } from './billing.ts';
import {
  AppHttpError,
  isAppHttpError,
  isSafeId,
  isTransientDbError,
  logDbError,
} from './errors.ts';
import { db } from './index.ts';
import {
  paymentProofs,
  personalPayments,
  recaps,
  recapShares,
} from './schema.ts';
import {
  deleteEncryptedSensitiveObject,
  deletePaymentProofFilesForSource,
  readAndDecryptSensitiveFile,
} from '../lib/sensitiveVault.ts';
import type {
  PaymentProofRecord,
  PaymentProofScope,
  PaymentProofSourceType,
  PersonalPaymentRecipient,
  ReceivedPaymentProofItem,
} from '../types/recap.ts';

function generateProofId(): string {
  return `pp_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
}

let paymentProofsTableEnsured = false;

export async function ensurePaymentProofsTableDb(): Promise<void> {
  if (paymentProofsTableEnsured) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS payment_proofs (
        id text PRIMARY KEY,
        owner_id text NOT NULL,
        owner_name text NOT NULL DEFAULT '',
        source_type text NOT NULL,
        source_id text NOT NULL,
        scope text NOT NULL DEFAULT 'general',
        row_key text,
        group_by text,
        row_label text,
        target_uid text,
        shared_with_recipient boolean NOT NULL DEFAULT true,
        caption text NOT NULL DEFAULT '',
        file_name text NOT NULL,
        content_type text NOT NULL,
        file_size integer NOT NULL DEFAULT 0,
        storage_path text NOT NULL,
        storage_provider text NOT NULL DEFAULT 'vault',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS payment_proofs_source_idx
      ON payment_proofs (source_type, source_id)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS payment_proofs_owner_idx
      ON payment_proofs (owner_id)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS payment_proofs_target_idx
      ON payment_proofs (target_uid)
    `);
    paymentProofsTableEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    paymentProofsTableEnsured = true;
  }
}

export function isValidPaymentProofSourceType(
  val: unknown,
): val is PaymentProofSourceType {
  return val === 'recap' || val === 'recap_share' || val === 'personal_payment';
}

export function isValidPaymentProofScope(val: unknown): val is PaymentProofScope {
  return val === 'general' || val === 'row';
}

export function isSafeSourceId(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length >= 1 &&
    val.length <= 260 &&
    /^[a-zA-Z0-9_-]+$/.test(val)
  );
}

const UNLIMITED_GENERAL_SAFETY_CAP = 100;
const UNLIMITED_ROW_SAFETY_CAP = 50;

export function detectAllowedPaymentProofFile(
  fileName: string,
  declaredMime: string,
  buffer: Buffer,
): { valid: true; contentType: string } | { valid: false; error: string } {
  const lowerName = fileName.toLowerCase();
  if (/\.(html?|svg|js|mjs|cjs|exe|bat|cmd|sh|php|jsp|xml)$/i.test(lowerName)) {
    return {
      valid: false,
      error: 'Jenis file tidak diizinkan. Gunakan gambar (JPG, PNG, WEBP) atau PDF.',
    };
  }

  if (buffer.length < 4) {
    return { valid: false, error: 'File bukti pembayaran terlalu kecil atau rusak.' };
  }

  // Magic-byte verification for JPG, PNG, WEBP, PDF
  const isJpeg =
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (isJpeg) {
    return { valid: true, contentType: 'image/jpeg' };
  }
  if (isPng) {
    return { valid: true, contentType: 'image/png' };
  }
  if (isWebp) {
    return { valid: true, contentType: 'image/webp' };
  }
  if (isPdf) {
    return { valid: true, contentType: 'application/pdf' };
  }

  const cleanMime = declaredMime.toLowerCase();
  if (
    cleanMime === 'image/jpeg' ||
    cleanMime === 'image/png' ||
    cleanMime === 'image/webp' ||
    cleanMime === 'application/pdf'
  ) {
    return {
      valid: false,
      error: 'Isi file tidak cocok dengan format gambar (JPG/PNG/WEBP) atau PDF yang valid.',
    };
  }

  return {
    valid: false,
    error: 'Format bukti pembayaran harus berupa gambar (JPG, PNG, WEBP) atau PDF.',
  };
}

export function serializePaymentProof(
  row: typeof paymentProofs.$inferSelect,
): PaymentProofRecord {
  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName ?? '',
    sourceType: row.sourceType as PaymentProofSourceType,
    sourceId: row.sourceId,
    scope: (row.scope === 'row' ? 'row' : 'general') as PaymentProofScope,
    rowKey: row.rowKey ?? null,
    groupBy: row.groupBy ?? null,
    rowLabel: row.rowLabel ?? null,
    targetUid: row.targetUid ?? null,
    sharedWithRecipient: Boolean(row.sharedWithRecipient),
    caption: row.caption ?? '',
    fileName: row.fileName,
    contentType: row.contentType,
    fileSize: Math.max(0, Number(row.fileSize) || 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertPaymentProofSourceOwner(
  actorUid: string,
  sourceType: PaymentProofSourceType,
  sourceId: string,
): Promise<{ ownerName: string; sourceTitle: string }> {
  if (sourceType === 'recap') {
    const rows = await db
      .select({
        id: recaps.id,
        ownerId: recaps.ownerId,
        ownerName: recaps.ownerName,
        title: recaps.title,
      })
      .from(recaps)
      .where(and(eq(recaps.id, sourceId), eq(recaps.ownerId, actorUid)))
      .limit(1);
    if (!rows[0]) {
      throw new AppHttpError(
        403,
        'Anda tidak memiliki izin menambahkan bukti pada rekap ini.',
      );
    }
    return {
      ownerName: rows[0].ownerName || 'Pemilik Rekap',
      sourceTitle: rows[0].title || 'Rekapitulasi',
    };
  }

  if (sourceType === 'recap_share') {
    const rows = await db
      .select({
        shareId: recapShares.shareId,
        partnerId: recapShares.partnerId,
        partnerName: recapShares.partnerName,
        recapTitle: recapShares.recapTitle,
        status: recapShares.status,
      })
      .from(recapShares)
      .where(
        and(eq(recapShares.shareId, sourceId), eq(recapShares.partnerId, actorUid)),
      )
      .limit(1);
    if (!rows[0] || rows[0].status !== 'accepted') {
      throw new AppHttpError(
        403,
        'Anda tidak memiliki izin menambahkan bukti pada rekap bagikan ini.',
      );
    }
    return {
      ownerName: rows[0].partnerName || 'Partner',
      sourceTitle: rows[0].recapTitle || 'Rekapitulasi',
    };
  }

  const rows = await db
    .select({
      id: personalPayments.id,
      ownerId: personalPayments.ownerId,
      ownerName: personalPayments.ownerName,
      title: personalPayments.title,
    })
    .from(personalPayments)
    .where(
      and(
        eq(personalPayments.id, sourceId),
        eq(personalPayments.ownerId, actorUid),
      ),
    )
    .limit(1);
  if (!rows[0]) {
    throw new AppHttpError(
      403,
      'Anda tidak memiliki izin menambahkan bukti pada pembayaran ini.',
    );
  }
  return {
    ownerName: rows[0].ownerName || 'Pengguna',
    sourceTitle: rows[0].title || 'Pembayaran Langsung',
  };
}

export async function preparePaymentProofUploadDb(input: {
  actorUid: string;
  actorEmail: string;
  actorName: string;
  sourceType: unknown;
  sourceId: unknown;
  scope: unknown;
  rowKey?: unknown;
  groupBy?: unknown;
  rowLabel?: unknown;
  targetUid?: unknown;
  fileName: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{
  proofId: string;
  sourceType: PaymentProofSourceType;
  sourceId: string;
  scope: PaymentProofScope;
  rowKey: string | null;
  groupBy: string | null;
  rowLabel: string | null;
  targetUid: string | null;
  ownerName: string;
  verifiedContentType: string;
}> {
  if (!isValidPaymentProofSourceType(input.sourceType)) {
    throw new AppHttpError(400, 'Tipe sumber pembayaran tidak valid.');
  }
  if (!isSafeSourceId(input.sourceId)) {
    throw new AppHttpError(400, 'ID sumber pembayaran tidak valid.');
  }
  const scope: PaymentProofScope = isValidPaymentProofScope(input.scope)
    ? input.scope
    : 'general';

  const rowKey =
    scope === 'row' && typeof input.rowKey === 'string'
      ? input.rowKey.trim().slice(0, 160)
      : null;
  if (scope === 'row' && !rowKey) {
    throw new AppHttpError(400, 'Baris/penerima untuk bukti pembayaran wajib dipilih.');
  }

  const groupBy =
    scope === 'row' && typeof input.groupBy === 'string'
      ? input.groupBy.trim().slice(0, 80) || null
      : null;
  const rowLabel =
    scope === 'row' && typeof input.rowLabel === 'string'
      ? input.rowLabel.trim().slice(0, 160) || null
      : null;
  const targetUid =
    scope === 'row' &&
    typeof input.targetUid === 'string' &&
    isSafeId(input.targetUid.trim())
      ? input.targetUid.trim()
      : null;

  await ensurePaymentProofsTableDb();

  // 1. Check Subscription Entitlement (Locked on Starter)
  const entitlement = await getEffectiveEntitlementForUser(
    input.actorUid,
    input.actorEmail,
  );
  if (!entitlement.limits.allowPaymentProofs) {
    throw new AppHttpError(
      403,
      'Fitur Bukti Pembayaran tersedia mulai paket Plus. Upgrade paket untuk mengunggah bukti pembayaran.',
      'PAYMENT_PROOF_LOCKED',
    );
  }

  // 2. Check File Size Limit for Tier
  const maxBytes = Math.max(1, entitlement.limits.maxUploadSizeMB) * 1024 * 1024;
  if (input.buffer.length <= 0 || input.buffer.length > maxBytes) {
    throw new AppHttpError(
      400,
      `Ukuran file bukti harus antara 1 byte hingga ${entitlement.limits.maxUploadSizeMB} MB pada paket Anda.`,
      'FILE_TOO_LARGE',
    );
  }

  // 3. Validate File Format + Magic Bytes
  const fileCheck = detectAllowedPaymentProofFile(
    input.fileName,
    input.contentType,
    input.buffer,
  );
  if (!fileCheck.valid) {
    throw new AppHttpError(400, fileCheck.error, 'INVALID_FILE_TYPE');
  }

  // 4. Verify Ownership of Target Source
  const ownership = await assertPaymentProofSourceOwner(
    input.actorUid,
    input.sourceType,
    input.sourceId,
  );

  // 5. Check Tier Count Quotas
  if (scope === 'general') {
    const existing = await db
      .select({ id: paymentProofs.id })
      .from(paymentProofs)
      .where(
        and(
          eq(paymentProofs.sourceType, input.sourceType),
          eq(paymentProofs.sourceId, input.sourceId),
          eq(paymentProofs.scope, 'general'),
        ),
      );
    const limit =
      entitlement.limits.maxPaymentProofsGeneral === null
        ? UNLIMITED_GENERAL_SAFETY_CAP
        : entitlement.limits.maxPaymentProofsGeneral;
    if (existing.length >= limit) {
      const msg =
        entitlement.limits.maxPaymentProofsGeneral === null
          ? `Maksimal ${UNLIMITED_GENERAL_SAFETY_CAP} bukti umum tercapai.`
          : `Batas bukti pembayaran umum (${limit} file) untuk paket Anda sudah tercapai. Upgrade paket untuk kapasitas lebih besar.`;
      throw new AppHttpError(403, msg, 'PAYMENT_PROOF_QUOTA_REACHED');
    }
  } else {
    const existing = await db
      .select({ id: paymentProofs.id })
      .from(paymentProofs)
      .where(
        and(
          eq(paymentProofs.sourceType, input.sourceType),
          eq(paymentProofs.sourceId, input.sourceId),
          eq(paymentProofs.scope, 'row'),
          eq(paymentProofs.rowKey, rowKey!),
        ),
      );
    const limit =
      entitlement.limits.maxPaymentProofsPerRow === null
        ? UNLIMITED_ROW_SAFETY_CAP
        : entitlement.limits.maxPaymentProofsPerRow;
    if (existing.length >= limit) {
      const msg =
        entitlement.limits.maxPaymentProofsPerRow === null
          ? `Maksimal ${UNLIMITED_ROW_SAFETY_CAP} bukti per baris/individu tercapai.`
          : `Batas bukti pembayaran per individu/baris (${limit} file) untuk paket Anda sudah tercapai. Upgrade paket untuk kapasitas lebih besar.`;
      throw new AppHttpError(403, msg, 'PAYMENT_PROOF_QUOTA_REACHED');
    }
  }

  return {
    proofId: generateProofId(),
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    scope,
    rowKey,
    groupBy,
    rowLabel,
    targetUid,
    ownerName: input.actorName.trim().slice(0, 80) || ownership.ownerName,
    verifiedContentType: fileCheck.contentType,
  };
}

export async function createPaymentProofRecordDb(input: {
  proofId: string;
  ownerId: string;
  ownerName: string;
  sourceType: PaymentProofSourceType;
  sourceId: string;
  scope: PaymentProofScope;
  rowKey: string | null;
  groupBy: string | null;
  rowLabel: string | null;
  targetUid: string | null;
  sharedWithRecipient: boolean;
  caption: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  storagePath: string;
  storageProvider: 'r2' | 'vault';
}): Promise<PaymentProofRecord> {
  await ensurePaymentProofsTableDb();
  const now = new Date();
  const inserted = await db
    .insert(paymentProofs)
    .values({
      id: input.proofId,
      ownerId: input.ownerId,
      ownerName: input.ownerName,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      scope: input.scope,
      rowKey: input.rowKey,
      groupBy: input.groupBy,
      rowLabel: input.rowLabel,
      targetUid: input.targetUid,
      sharedWithRecipient: input.sharedWithRecipient,
      caption: input.caption.trim().slice(0, 200),
      fileName: input.fileName.trim().slice(0, 200) || 'bukti-pembayaran',
      contentType: input.contentType,
      fileSize: Math.max(0, Math.round(input.fileSize)),
      storagePath: input.storagePath,
      storageProvider: input.storageProvider,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializePaymentProof(inserted[0]);
}

function isPartnerAuthorizedForSharedRecapProof(
  proof: typeof paymentProofs.$inferSelect,
  viewerUid: string,
  shareInfo: { partnerName: string; connectionId: string },
): boolean {
  if (!proof.sharedWithRecipient) return false;
  if (proof.scope === 'general') return true;
  if (proof.targetUid && proof.targetUid === viewerUid) return true;
  if (proof.groupBy === '__formTitle__') return true;
  const rk = (proof.rowKey ?? '').trim().toLowerCase();
  const rl = (proof.rowLabel ?? '').trim().toLowerCase();
  const partnerLower = shareInfo.partnerName.trim().toLowerCase();
  const connLower = shareInfo.connectionId.trim().toLowerCase();
  if (connLower && (rk === connLower || rl === connLower)) return true;
  if (partnerLower && (rk === partnerLower || rl === partnerLower)) return true;
  return false;
}

function isRecipientAuthorizedForPersonalProof(
  proof: typeof paymentProofs.$inferSelect,
  viewerUid: string,
  matchingRecipients: PersonalPaymentRecipient[],
): boolean {
  if (!proof.sharedWithRecipient) return false;
  if (proof.scope === 'general') return true;
  if (proof.targetUid && proof.targetUid === viewerUid) return true;
  if (proof.rowKey && matchingRecipients.some((r) => r.id === proof.rowKey)) {
    return true;
  }
  return false;
}

export async function listPaymentProofsForSourceDb(
  viewerUid: string,
  sourceType: unknown,
  sourceId: unknown,
): Promise<{
  proofs: PaymentProofRecord[];
  ownerSharedProofs: PaymentProofRecord[];
}> {
  if (!isValidPaymentProofSourceType(sourceType)) {
    throw new AppHttpError(400, 'Tipe sumber pembayaran tidak valid.');
  }
  if (!isSafeSourceId(sourceId)) {
    throw new AppHttpError(400, 'ID sumber pembayaran tidak valid.');
  }

  try {
    await ensurePaymentProofsTableDb();

    if (sourceType === 'recap') {
      const recapRows = await db
        .select({ id: recaps.id, ownerId: recaps.ownerId })
        .from(recaps)
        .where(eq(recaps.id, sourceId))
        .limit(1);
      const recap = recapRows[0];
      if (!recap) {
        return { proofs: [], ownerSharedProofs: [] };
      }
      const rows = await db
        .select()
        .from(paymentProofs)
        .where(
          and(
            eq(paymentProofs.sourceType, 'recap'),
            eq(paymentProofs.sourceId, sourceId),
          ),
        )
        .orderBy(desc(paymentProofs.createdAt));

      if (recap.ownerId === viewerUid) {
        return {
          proofs: rows.map(serializePaymentProof),
          ownerSharedProofs: [],
        };
      }

      const shareRows = await db
        .select()
        .from(recapShares)
        .where(
          and(
            eq(recapShares.recapId, sourceId),
            eq(recapShares.partnerId, viewerUid),
            eq(recapShares.status, 'accepted'),
          ),
        )
        .limit(1);
      const share = shareRows[0];
      if (!share) {
        throw new AppHttpError(403, 'Anda tidak memiliki akses melihat bukti ini.');
      }

      const visible = rows.filter((p) =>
        isPartnerAuthorizedForSharedRecapProof(p, viewerUid, {
          partnerName: share.partnerName,
          connectionId: share.connectionId,
        }),
      );
      return { proofs: visible.map(serializePaymentProof), ownerSharedProofs: [] };
    }

    if (sourceType === 'recap_share') {
      const shareRows = await db
        .select()
        .from(recapShares)
        .where(eq(recapShares.shareId, sourceId))
        .limit(1);
      const share = shareRows[0];
      if (!share) {
        return { proofs: [], ownerSharedProofs: [] };
      }
      const isPartner = share.partnerId === viewerUid;
      const isOwner = share.ownerId === viewerUid;
      if (!isPartner && !isOwner) {
        throw new AppHttpError(403, 'Anda tidak memiliki akses melihat bukti ini.');
      }

      const shareProofRows = await db
        .select()
        .from(paymentProofs)
        .where(
          and(
            eq(paymentProofs.sourceType, 'recap_share'),
            eq(paymentProofs.sourceId, sourceId),
          ),
        )
        .orderBy(desc(paymentProofs.createdAt));

      const proofs = (
        isPartner
          ? shareProofRows
          : shareProofRows.filter((p) => p.sharedWithRecipient)
      ).map(serializePaymentProof);

      let ownerSharedProofs: PaymentProofRecord[] = [];
      if (isPartner && share.status === 'accepted') {
        const parentRows = await db
          .select()
          .from(paymentProofs)
          .where(
            and(
              eq(paymentProofs.sourceType, 'recap'),
              eq(paymentProofs.sourceId, share.recapId),
              eq(paymentProofs.sharedWithRecipient, true),
            ),
          )
          .orderBy(desc(paymentProofs.createdAt));
        ownerSharedProofs = parentRows
          .filter((p) =>
            isPartnerAuthorizedForSharedRecapProof(p, viewerUid, {
              partnerName: share.partnerName,
              connectionId: share.connectionId,
            }),
          )
          .map(serializePaymentProof);
      }

      return { proofs, ownerSharedProofs };
    }

    // personal_payment
    const ppRows = await db
      .select()
      .from(personalPayments)
      .where(eq(personalPayments.id, sourceId))
      .limit(1);
    const pp = ppRows[0];
    if (!pp) {
      return { proofs: [], ownerSharedProofs: [] };
    }

    const rows = await db
      .select()
      .from(paymentProofs)
      .where(
        and(
          eq(paymentProofs.sourceType, 'personal_payment'),
          eq(paymentProofs.sourceId, sourceId),
        ),
      )
      .orderBy(desc(paymentProofs.createdAt));

    if (pp.ownerId === viewerUid) {
      return { proofs: rows.map(serializePaymentProof), ownerSharedProofs: [] };
    }

    const recs = Array.isArray(pp.recipients)
      ? (pp.recipients as PersonalPaymentRecipient[])
      : [];
    const matchingRecs = recs.filter((r) => r.recipientUid === viewerUid);
    if (matchingRecs.length === 0) {
      throw new AppHttpError(403, 'Anda tidak memiliki akses melihat bukti ini.');
    }

    const visible = rows.filter((p) =>
      isRecipientAuthorizedForPersonalProof(p, viewerUid, matchingRecs),
    );
    return { proofs: visible.map(serializePaymentProof), ownerSharedProofs: [] };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    if (isTransientDbError(error)) return { proofs: [], ownerSharedProofs: [] };
    logDbError('listPaymentProofsForSourceDb', error);
    throw new Error('Gagal memuat bukti pembayaran.', { cause: error });
  }
}

export async function listSharedPaymentProofsForUserDb(
  viewerUid: string,
  filter?: {
    role?: 'owner' | 'partner' | 'personal';
    sourceId?: string;
    ledgerId?: string;
  },
): Promise<ReceivedPaymentProofItem[]> {
  try {
    await ensurePaymentProofsTableDb();
    const outMap = new Map<string, ReceivedPaymentProofItem>();

    const roleFilter = filter?.role;
    const sourceFilter =
      typeof filter?.sourceId === 'string' && isSafeSourceId(filter.sourceId)
        ? filter.sourceId
        : null;

    // 1. If filtering specifically for 'owner' role (owner inspecting own recap detail), return own proofs + shared partner proofs
    if (roleFilter === 'owner' && sourceFilter) {
      const [ownRecapProofs, ownerRecapRows] = await Promise.all([
        db
          .select()
          .from(paymentProofs)
          .where(
            and(
              eq(paymentProofs.sourceType, 'recap'),
              eq(paymentProofs.sourceId, sourceFilter),
              eq(paymentProofs.ownerId, viewerUid),
            ),
          )
          .orderBy(desc(paymentProofs.createdAt)),
        db
          .select({ id: recaps.id, title: recaps.title })
          .from(recaps)
          .where(and(eq(recaps.id, sourceFilter), eq(recaps.ownerId, viewerUid)))
          .limit(1),
      ]);
      const title = ownerRecapRows[0]?.title || 'Rekapitulasi';
      for (const row of ownRecapProofs) {
        outMap.set(row.id, { ...serializePaymentProof(row), sourceTitle: title });
      }
      return Array.from(outMap.values());
    }

    // 2. Partner shares received by viewer (proofs shared on parent recap)
    if (!roleFilter || roleFilter === 'partner') {
      const partnerShares = await db
        .select()
        .from(recapShares)
        .where(
          and(
            eq(recapShares.partnerId, viewerUid),
            eq(recapShares.status, 'accepted'),
            ...(sourceFilter ? [eq(recapShares.recapId, sourceFilter)] : []),
          ),
        );

      if (partnerShares.length > 0) {
        const recapIds = Array.from(new Set(partnerShares.map((s) => s.recapId)));
        const shareByRecapId = new Map(partnerShares.map((s) => [s.recapId, s]));
        const parentProofs = await db
          .select()
          .from(paymentProofs)
          .where(
            and(
              eq(paymentProofs.sourceType, 'recap'),
              inArray(paymentProofs.sourceId, recapIds),
              eq(paymentProofs.sharedWithRecipient, true),
            ),
          )
          .orderBy(desc(paymentProofs.createdAt));

        for (const p of parentProofs) {
          const share = shareByRecapId.get(p.sourceId);
          if (!share) continue;
          if (
            isPartnerAuthorizedForSharedRecapProof(p, viewerUid, {
              partnerName: share.partnerName,
              connectionId: share.connectionId,
            })
          ) {
            outMap.set(p.id, {
              ...serializePaymentProof(p),
              sourceTitle: share.recapTitle || 'Rekapitulasi',
            });
          }
        }
      }
    }

    // 3. Personal payments where viewer is a recipient
    if (!roleFilter || roleFilter === 'personal') {
      const ppQuery = db
        .select()
        .from(personalPayments)
        .where(
          and(
            sql`${personalPayments.recipients} @> ${JSON.stringify([{ recipientUid: viewerUid }])}::jsonb`,
            ...(sourceFilter ? [eq(personalPayments.id, sourceFilter)] : []),
          ),
        );
      const personalRows = await ppQuery;
      if (personalRows.length > 0) {
        const ppIds = personalRows.map((p) => p.id);
        const ppMap = new Map(personalRows.map((p) => [p.id, p]));
        const ppProofs = await db
          .select()
          .from(paymentProofs)
          .where(
            and(
              eq(paymentProofs.sourceType, 'personal_payment'),
              inArray(paymentProofs.sourceId, ppIds),
              eq(paymentProofs.sharedWithRecipient, true),
            ),
          )
          .orderBy(desc(paymentProofs.createdAt));

        for (const p of ppProofs) {
          const pp = ppMap.get(p.sourceId);
          if (!pp) continue;
          const recs = Array.isArray(pp.recipients)
            ? (pp.recipients as PersonalPaymentRecipient[])
            : [];
          const matching = recs.filter((r) => r.recipientUid === viewerUid);
          if (isRecipientAuthorizedForPersonalProof(p, viewerUid, matching)) {
            outMap.set(p.id, {
              ...serializePaymentProof(p),
              sourceTitle: pp.title || 'Pembayaran Langsung',
            });
          }
        }
      }
    }

    // 4. Direct targetUid proofs (e.g., individual member/submitter rows in a Recap or Share)
    if (!roleFilter) {
      const directProofs = await db
        .select()
        .from(paymentProofs)
        .where(
          and(
            eq(paymentProofs.targetUid, viewerUid),
            eq(paymentProofs.sharedWithRecipient, true),
            ...(sourceFilter ? [eq(paymentProofs.sourceId, sourceFilter)] : []),
          ),
        )
        .orderBy(desc(paymentProofs.createdAt));

      const missingRecapIds = Array.from(
        new Set(
          directProofs
            .filter((p) => !outMap.has(p.id) && p.sourceType === 'recap')
            .map((p) => p.sourceId),
        ),
      );
      const missingShareIds = Array.from(
        new Set(
          directProofs
            .filter((p) => !outMap.has(p.id) && p.sourceType === 'recap_share')
            .map((p) => p.sourceId),
        ),
      );
      const titleMap = new Map<string, string>();
      if (missingRecapIds.length > 0) {
        const rRows = await db
          .select({ id: recaps.id, title: recaps.title })
          .from(recaps)
          .where(inArray(recaps.id, missingRecapIds));
        for (const r of rRows) titleMap.set(`recap:${r.id}`, r.title);
      }
      if (missingShareIds.length > 0) {
        const sRows = await db
          .select({ shareId: recapShares.shareId, recapTitle: recapShares.recapTitle })
          .from(recapShares)
          .where(inArray(recapShares.shareId, missingShareIds));
        for (const s of sRows) titleMap.set(`recap_share:${s.shareId}`, s.recapTitle);
      }

      for (const p of directProofs) {
        if (p.ownerId === viewerUid || outMap.has(p.id)) continue;
        outMap.set(p.id, {
          ...serializePaymentProof(p),
          sourceTitle:
            titleMap.get(`${p.sourceType}:${p.sourceId}`) || 'Pembayaran Rekapitulasi',
        });
      }
    }

    return Array.from(outMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    if (isTransientDbError(error)) return [];
    logDbError('listSharedPaymentProofsForUserDb', error);
    throw new Error('Gagal memuat bukti pembayaran yang dibagikan.', {
      cause: error,
    });
  }
}

export async function updatePaymentProofDb(
  proofId: string,
  ownerUid: string,
  patch: {
    sharedWithRecipient?: unknown;
    caption?: unknown;
  },
): Promise<PaymentProofRecord> {
  if (!isSafeId(proofId)) {
    throw new AppHttpError(400, 'ID bukti pembayaran tidak valid.');
  }

  try {
    await ensurePaymentProofsTableDb();
    const existingRows = await db
      .select()
      .from(paymentProofs)
      .where(
        and(eq(paymentProofs.id, proofId), eq(paymentProofs.ownerId, ownerUid)),
      )
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Bukti pembayaran tidak ditemukan.');
    }

    const nextShared =
      typeof patch.sharedWithRecipient === 'boolean'
        ? patch.sharedWithRecipient
        : existing.sharedWithRecipient;
    const nextCaption =
      patch.caption !== undefined
        ? String(patch.caption ?? '').trim().slice(0, 200)
        : existing.caption;

    const updated = await db
      .update(paymentProofs)
      .set({
        sharedWithRecipient: nextShared,
        caption: nextCaption,
        updatedAt: new Date(),
      })
      .where(
        and(eq(paymentProofs.id, proofId), eq(paymentProofs.ownerId, ownerUid)),
      )
      .returning();

    return serializePaymentProof(updated[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updatePaymentProofDb', error);
    throw new Error('Gagal memperbarui bukti pembayaran.', { cause: error });
  }
}

export async function deletePaymentProofDb(
  proofId: string,
  ownerUid: string,
): Promise<void> {
  if (!isSafeId(proofId)) {
    throw new AppHttpError(400, 'ID bukti pembayaran tidak valid.');
  }

  try {
    await ensurePaymentProofsTableDb();
    const deleted = await db
      .delete(paymentProofs)
      .where(
        and(eq(paymentProofs.id, proofId), eq(paymentProofs.ownerId, ownerUid)),
      )
      .returning({ storagePath: paymentProofs.storagePath });

    if (!deleted[0]) {
      throw new AppHttpError(404, 'Bukti pembayaran tidak ditemukan.');
    }

    await deleteEncryptedSensitiveObject(deleted[0].storagePath);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deletePaymentProofDb', error);
    throw new Error('Gagal menghapus bukti pembayaran.', { cause: error });
  }
}

export async function getPaymentProofFileForViewerDb(
  proofId: string,
  viewerUid: string,
): Promise<{
  buffer: Buffer;
  fileName: string;
  contentType: string;
}> {
  if (!isSafeId(proofId)) {
    throw new AppHttpError(400, 'ID bukti pembayaran tidak valid.');
  }

  try {
    await ensurePaymentProofsTableDb();
    const rows = await db
      .select()
      .from(paymentProofs)
      .where(eq(paymentProofs.id, proofId))
      .limit(1);
    const proof = rows[0];
    if (!proof) {
      throw new AppHttpError(404, 'Bukti pembayaran tidak ditemukan.');
    }

    let authorized = proof.ownerId === viewerUid;

    if (!authorized && proof.sharedWithRecipient) {
      if (proof.targetUid && proof.targetUid === viewerUid) {
        authorized = true;
      } else if (proof.sourceType === 'recap') {
        const shareRows = await db
          .select()
          .from(recapShares)
          .where(
            and(
              eq(recapShares.recapId, proof.sourceId),
              eq(recapShares.partnerId, viewerUid),
              eq(recapShares.status, 'accepted'),
            ),
          )
          .limit(1);
        const share = shareRows[0];
        if (
          share &&
          isPartnerAuthorizedForSharedRecapProof(proof, viewerUid, {
            partnerName: share.partnerName,
            connectionId: share.connectionId,
          })
        ) {
          authorized = true;
        }
      } else if (proof.sourceType === 'recap_share') {
        const shareRows = await db
          .select()
          .from(recapShares)
          .where(
            and(
              eq(recapShares.shareId, proof.sourceId),
              or(
                eq(recapShares.partnerId, viewerUid),
                eq(recapShares.ownerId, viewerUid),
              ),
            ),
          )
          .limit(1);
        if (shareRows[0]) {
          authorized = true;
        }
      } else if (proof.sourceType === 'personal_payment') {
        const ppRows = await db
          .select()
          .from(personalPayments)
          .where(eq(personalPayments.id, proof.sourceId))
          .limit(1);
        const pp = ppRows[0];
        if (pp) {
          const recs = Array.isArray(pp.recipients)
            ? (pp.recipients as PersonalPaymentRecipient[])
            : [];
          const matching = recs.filter((r) => r.recipientUid === viewerUid);
          if (
            matching.length > 0 &&
            isRecipientAuthorizedForPersonalProof(proof, viewerUid, matching)
          ) {
            authorized = true;
          }
        }
      }
    }

    if (!authorized) {
      throw new AppHttpError(
        403,
        'Anda tidak memiliki izin mengakses file bukti pembayaran ini.',
      );
    }

    const buffer = await readAndDecryptSensitiveFile(proof.storagePath);
    return {
      buffer,
      fileName: proof.fileName,
      contentType: proof.contentType,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getPaymentProofFileForViewerDb', error);
    throw new Error('Gagal membuka file bukti pembayaran.', { cause: error });
  }
}

export async function deletePaymentProofsBySourceDb(
  sourceType: PaymentProofSourceType,
  sourceId: string,
): Promise<void> {
  if (!isSafeSourceId(sourceId)) return;
  try {
    await ensurePaymentProofsTableDb();
    const deleted = await db
      .delete(paymentProofs)
      .where(
        and(
          eq(paymentProofs.sourceType, sourceType),
          eq(paymentProofs.sourceId, sourceId),
        ),
      )
      .returning({
        ownerId: paymentProofs.ownerId,
        storagePath: paymentProofs.storagePath,
      });

    const owners = Array.from(new Set(deleted.map((d) => d.ownerId)));
    const paths = deleted.map((d) => d.storagePath);
    for (const ownerId of owners) {
      await deletePaymentProofFilesForSource(ownerId, sourceType, sourceId, paths);
    }
  } catch (err) {
    console.warn('Best-effort deletePaymentProofsBySourceDb error:', err);
  }
}

export async function deletePaymentProofsForRecapCascadeDb(
  recapId: string,
  shareIds: string[],
): Promise<void> {
  await deletePaymentProofsBySourceDb('recap', recapId);
  for (const shareId of shareIds) {
    await deletePaymentProofsBySourceDb('recap_share', shareId);
  }
}
