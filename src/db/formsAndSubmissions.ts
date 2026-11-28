import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeConnectionId,
  isSafeId,
  sanitizeExternalUrl,
  sanitizeHttpOnlyUrl,
} from './errors.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import {
  batchGroups,
  formQuestions,
  forms,
  submissions,
  takeItems,
} from './schema.ts';
import type {
  BatchGroupItem,
  ChoiceSettings,
  FormStatus,
  QuestionType,
  TeamChoiceSettings,
  UploadSettings,
} from '../types/form.ts';
import type { SocialMediaQuestionSettings, SocialPlatform } from '../types/socialMedia.ts';

export const FORM_TITLE_MAX_LENGTH = 150;
export const FORM_DESC_MAX_LENGTH = 2000;
export const QUESTION_TITLE_MAX_LENGTH = 200;
export const QUESTION_DESC_MAX_LENGTH = 500;
export const CHOICE_OPTION_MAX_LENGTH = 150;
export const CHOICE_MAX_OPTIONS = 30;
export const FORM_RESPONSE_LIMIT_MAX = 100000;
export const FORM_FEE_MAX = 1_000_000_000;
export const MAX_BATCHES_PER_GROUP = 50;

const VALID_QUESTION_TYPES = new Set<QuestionType>([
  'short_text',
  'long_text',
  'choice',
  'upload_file',
  'choice_team',
  'social_media',
]);

const VALID_UPLOAD_CATEGORIES = new Set<UploadSettings['acceptedTypes'][number]>([
  'any',
  'image',
  'pdf',
  'document',
  'spreadsheet',
]);

const VALID_SOCIAL_PLATFORMS = new Set<SocialPlatform>([
  'Instagram',
  'Tiktok',
  'Youtube',
  'X',
  'Threads',
  'Facebook',
]);

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

export function serializeFormSummary(row: typeof forms.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    status: row.status as 'Draft' | 'Published' | 'Closed',
    isArchived: Boolean(row.isArchived),
    ...(row.archivedAt ? { archivedAt: row.archivedAt.toISOString() } : {}),
    currentVersion: row.currentVersion,
    responseCount: row.responseCount,
    responseLimit: row.responseLimit ?? null,
    takeItemListId: row.takeItemListId ?? null,
    takeItemListTitle: row.takeItemListTitle ?? null,
    batchGroupId: row.batchGroupId ?? null,
    batchNumber: row.batchNumber ?? null,
    ...(row.publishedAt ? { publishedAt: row.publishedAt.toISOString() } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeFormQuestion(row: typeof formQuestions.$inferSelect) {
  return {
    id: row.id,
    type: row.type as QuestionType,
    title: row.title,
    description: row.description ?? '',
    required: row.required,
    order: row.order,
    ...(row.choiceSettings ? { choiceSettings: row.choiceSettings as ChoiceSettings } : {}),
    ...(row.uploadSettings ? { uploadSettings: row.uploadSettings as UploadSettings } : {}),
    ...(row.teamChoiceSettings
      ? { teamChoiceSettings: row.teamChoiceSettings as TeamChoiceSettings }
      : {}),
    ...(row.socialMediaSettings
      ? { socialMediaSettings: row.socialMediaSettings as SocialMediaQuestionSettings }
      : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeBatchGroup(row: typeof batchGroups.$inferSelect) {
  const sortedItems = [...(row.items ?? [])].sort(
    (a, b) => a.batchNumber - b.batchNumber,
  );
  return {
    groupId: row.groupId,
    ownerId: row.ownerId,
    title: row.title ?? 'Grup Sheet',
    items: sortedItems,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeSubmission(row: typeof submissions.$inferSelect) {
  return {
    id: row.id,
    formId: row.formId,
    formTitle: row.formTitle,
    formOwnerId: row.formOwnerId,
    formOwnerName: row.formOwnerName,
    formVersion: row.formVersion,
    userId: row.userId,
    userName: row.userName,
    answers: (row.answers as Record<string, unknown>) ?? {},
    questionSnapshots: (row.questionSnapshots as unknown[]) ?? [],
    takeItemListId: row.takeItemListId ?? null,
    takeItems: (row.takeItems as unknown[]) ?? [],
    submittedAt: row.submittedAt.toISOString(),
  };
}

export function sanitizeChoiceSettings(cs?: Partial<ChoiceSettings>): ChoiceSettings {
  const rawOptions = Array.isArray(cs?.options) ? cs.options : [];
  const validOptions = rawOptions
    .map((opt) => (typeof opt === 'string' ? opt.trim().slice(0, CHOICE_OPTION_MAX_LENGTH) : ''))
    .filter((opt) => opt.length > 0)
    .slice(0, CHOICE_MAX_OPTIONS);

  return {
    allowMultiple: Boolean(cs?.allowMultiple),
    options: validOptions.length > 0 ? validOptions : ['Pilihan 1'],
    allowOther: cs?.allowOther !== false,
  };
}

export function sanitizeUploadSettings(us?: Partial<UploadSettings>): UploadSettings {
  const rawTypes = Array.isArray(us?.acceptedTypes) ? us.acceptedTypes : [];
  const filtered = rawTypes
    .filter((t): t is UploadSettings['acceptedTypes'][number] =>
      VALID_UPLOAD_CATEGORIES.has(t),
    )
    .slice(0, 5);
  const clampedSize = Math.min(25, Math.max(1, Math.round(Number(us?.maxSizeMB) || 5)));

  return {
    acceptedTypes: filtered.length > 0 ? filtered : ['any'],
    maxSizeMB: clampedSize,
  };
}

export function sanitizeTeamChoiceSettings(
  tcs?: Partial<TeamChoiceSettings>,
): TeamChoiceSettings {
  const raw = Array.isArray(tcs?.teams) ? tcs.teams : [];
  const seen = new Set<string>();
  const sanitized = [];

  for (const item of raw) {
    const connectionId = typeof item?.connectionId === 'string' ? item.connectionId.trim() : '';
    const memberId = typeof item?.memberId === 'string' ? item.memberId.trim() : '';
    const teamName = typeof item?.teamName === 'string' ? item.teamName.trim().slice(0, 100) : '';
    if (
      !isSafeConnectionId(connectionId) ||
      !isSafeId(memberId) ||
      !teamName ||
      seen.has(connectionId)
    ) {
      continue;
    }
    seen.add(connectionId);
    sanitized.push({ connectionId, memberId, teamName });
    if (sanitized.length >= 30) break;
  }

  return {
    teams: sanitized,
    allowOther: tcs?.allowOther !== false,
  };
}

export function sanitizeSocialMediaSettings(
  sms?: Partial<SocialMediaQuestionSettings>,
): SocialMediaQuestionSettings {
  const raw = Array.isArray(sms?.platforms) ? sms.platforms : [];
  const platforms = Array.from(
    new Set(
      raw.filter((p): p is SocialPlatform =>
        VALID_SOCIAL_PLATFORMS.has(p as SocialPlatform),
      ),
    ),
  );
  return {
    platforms,
    allowManual: Boolean(sms?.allowManual),
  };
}

function getDefaultQuestionPayload(type: QuestionType, uploadMaxSizeMB = 5) {
  switch (type) {
    case 'short_text':
      return { title: 'Pertanyaan Teks Singkat' };
    case 'long_text':
      return { title: 'Pertanyaan Teks Panjang' };
    case 'choice':
      return {
        title: 'Pertanyaan Pilihan',
        choiceSettings: {
          allowMultiple: false,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: true,
        },
      };
    case 'upload_file':
      return {
        title: 'Unggah File',
        uploadSettings: {
          acceptedTypes: ['any'] as UploadSettings['acceptedTypes'],
          maxSizeMB: Math.min(25, Math.max(1, Math.round(uploadMaxSizeMB) || 5)),
        },
      };
    case 'choice_team':
      return {
        title: 'Pilih Tim',
        teamChoiceSettings: { teams: [], allowOther: true },
      };
    case 'social_media':
      return {
        title: 'Media Sosial',
        socialMediaSettings: {
          platforms: [] as SocialPlatform[],
          allowManual: false,
        },
      };
  }
}

async function assertFormOwner(formId: string, ownerId: string) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  const rows = await db.select().from(forms).where(eq(forms.id, formId)).limit(1);
  const form = rows[0];
  if (!form) {
    throw new AppHttpError(404, 'Formulir tidak ditemukan.');
  }
  if (form.ownerId !== ownerId) {
    throw new AppHttpError(403, 'Anda tidak memiliki akses ke formulir ini.', 'PERMISSION_DENIED');
  }
  return form;
}

async function assertFormEditable(formId: string, ownerId: string) {
  const form = await assertFormOwner(formId, ownerId);
  if (form.isArchived) {
    throw new AppHttpError(
      400,
      'Formulir yang diarsipkan bersifat hanya-baca. Pulihkan dari arsip terlebih dahulu untuk mengubahnya.',
    );
  }
  return form;
}

export async function listUserFormsDb(
  ownerId: string,
  limitCount?: number,
  options?: { excludeArchived?: boolean },
) {
  try {
    const whereClause = options?.excludeArchived
      ? and(eq(forms.ownerId, ownerId), eq(forms.isArchived, false))
      : eq(forms.ownerId, ownerId);

    const query = db
      .select()
      .from(forms)
      .where(whereClause)
      .orderBy(desc(forms.updatedAt));

    const rows =
      typeof limitCount === 'number' && limitCount > 0
        ? await query.limit(Math.min(500, Math.floor(limitCount)))
        : await query;

    return rows.map(serializeFormSummary);
  } catch (error) {
    console.error('Database query failed in listUserFormsDb:', error);
    throw new Error('Gagal memuat daftar formulir.', { cause: error });
  }
}

export async function createDraftFormDb(
  ownerId: string,
  ownerName: string,
  initialResponseLimit: number | null = null,
) {
  const sanitizedLimit =
    typeof initialResponseLimit === 'number' &&
    Number.isFinite(initialResponseLimit) &&
    initialResponseLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(initialResponseLimit))
      : null;

  const id = generateId();
  const now = new Date();
  const cleanOwnerName = (ownerName.trim() || 'Pengguna').slice(0, 80);

  try {
    await db.insert(forms).values({
      id,
      title: 'Formulir Tanpa Judul',
      description: '',
      ownerId,
      ownerName: cleanOwnerName,
      status: 'Draft',
      currentVersion: 1,
      responseCount: 0,
      responseLimit: sanitizedLimit,
      fee: 0,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  } catch (error) {
    console.error('Database query failed in createDraftFormDb:', error);
    throw new Error('Gagal membuat draf formulir.', { cause: error });
  }
}

export async function getFormByIdDb(formId: string) {
  if (!isSafeId(formId)) return null;
  try {
    const rows = await db.select().from(forms).where(eq(forms.id, formId)).limit(1);
    return rows[0] ? serializeFormSummary(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getFormByIdDb:', error);
    throw new Error('Gagal memuat formulir.', { cause: error });
  }
}

export async function listFormQuestionsDb(formId: string) {
  if (!isSafeId(formId)) return [];
  try {
    const rows = await db
      .select()
      .from(formQuestions)
      .where(eq(formQuestions.formId, formId))
      .orderBy(asc(formQuestions.order));
    return rows.map(serializeFormQuestion);
  } catch (error) {
    console.error('Database query failed in listFormQuestionsDb:', error);
    throw new Error('Gagal memuat daftar pertanyaan formulir.', { cause: error });
  }
}

export async function updateFormMetadataDb(
  formId: string,
  ownerId: string,
  input: { title?: unknown; description?: unknown; nextVersion?: unknown },
) {
  try {
    await assertFormEditable(formId, ownerId);
    const cleanTitle = (
      (typeof input.title === 'string' ? input.title.trim() : '') ||
      'Formulir Tanpa Judul'
    ).slice(0, FORM_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof input.description === 'string'
        ? input.description.slice(0, FORM_DESC_MAX_LENGTH)
        : '';

    const setValues: Partial<typeof forms.$inferInsert> = {
      title: cleanTitle,
      description: cleanDescription,
      updatedAt: new Date(),
    };

    if (
      typeof input.nextVersion === 'number' &&
      Number.isFinite(input.nextVersion) &&
      input.nextVersion >= 1
    ) {
      setValues.currentVersion = Math.floor(input.nextVersion);
    }

    await db.update(forms).set(setValues).where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormMetadataDb:', error);
    throw new Error('Gagal menyimpan detail formulir.', { cause: error });
  }
}

export async function updateFormResponseLimitDb(
  formId: string,
  ownerId: string,
  responseLimit: number | null,
) {
  try {
    await assertFormEditable(formId, ownerId);
    const sanitized =
      responseLimit === null
        ? null
        : Math.min(FORM_RESPONSE_LIMIT_MAX, Math.max(1, Math.round(responseLimit)));

    await db
      .update(forms)
      .set({
        responseLimit: sanitized,
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormResponseLimitDb:', error);
    throw new Error('Gagal memperbarui batas respons formulir.', { cause: error });
  }
}

export async function updateFormTakeItemConfigDb(
  formId: string,
  ownerId: string,
  config: { takeItemListId: string | null; takeItemListTitle: string | null },
) {
  try {
    await assertFormEditable(formId, ownerId);
    const cleanListId =
      config.takeItemListId && isSafeId(config.takeItemListId)
        ? config.takeItemListId
        : null;
    const cleanTitle = config.takeItemListTitle
      ? config.takeItemListTitle.trim().slice(0, 200)
      : null;

    await db
      .update(forms)
      .set({
        takeItemListId: cleanListId,
        takeItemListTitle: cleanListId ? cleanTitle : null,
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormTakeItemConfigDb:', error);
    throw new Error('Gagal memperbarui pengaturan Take Item formulir.', {
      cause: error,
    });
  }
}

export async function getFormPrivateFeeDb(formId: string, ownerId: string) {
  try {
    const form = await assertFormOwner(formId, ownerId);
    return Math.min(FORM_FEE_MAX, Math.max(0, Math.round(form.fee ?? 0)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in getFormPrivateFeeDb:', error);
    throw new Error('Gagal memuat konfigurasi fee formulir.', { cause: error });
  }
}

export async function updateFormPrivateFeeDb(
  formId: string,
  ownerId: string,
  fee: number,
) {
  try {
    await assertFormOwner(formId, ownerId);
    const sanitized = Math.min(
      FORM_FEE_MAX,
      Math.max(0, Math.round(Number(fee) || 0)),
    );
    await db
      .update(forms)
      .set({
        fee: sanitized,
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormPrivateFeeDb:', error);
    throw new Error('Gagal menyimpan fee formulir.', { cause: error });
  }
}

export async function publishFormDb(formId: string, ownerId: string) {
  try {
    const ownedForm = await assertFormEditable(formId, ownerId);
    const now = new Date();
    await db
      .update(forms)
      .set({
        status: 'Published',
        publishedAt: ownedForm.publishedAt ?? now,
        updatedAt: now,
      })
      .where(eq(forms.id, formId));
    return ownedForm.batchGroupId ?? null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in publishFormDb:', error);
    throw new Error('Gagal menerbitkan formulir.', { cause: error });
  }
}

export async function closeFormDb(formId: string, ownerId: string) {
  try {
    const ownedForm = await assertFormOwner(formId, ownerId);
    await db
      .update(forms)
      .set({
        status: 'Closed',
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
    return ownedForm.batchGroupId ?? null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in closeFormDb:', error);
    throw new Error('Gagal menutup formulir.', { cause: error });
  }
}

export async function setFormArchivedDb(
  formId: string,
  ownerId: string,
  archived: boolean,
) {
  try {
    const ownedForm = await assertFormOwner(formId, ownerId);
    const now = new Date();
    const nextStatus =
      archived && ownedForm.status === 'Published' ? 'Closed' : ownedForm.status;

    await db
      .update(forms)
      .set({
        isArchived: archived,
        archivedAt: archived ? now : null,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(forms.id, formId));

    return ownedForm.batchGroupId ?? null;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in setFormArchivedDb:', error);
    throw new Error(
      archived ? 'Gagal mengarsipkan formulir.' : 'Gagal memulihkan formulir dari arsip.',
      { cause: error },
    );
  }
}

export async function setBatchGroupArchivedDb(
  groupId: string,
  ownerId: string,
  archived: boolean,
) {
  if (!isSafeId(groupId)) {
    throw new AppHttpError(400, 'ID grup sheet tidak valid.');
  }
  try {
    const now = new Date();
    const updatedRows = await db
      .update(forms)
      .set({
        isArchived: archived,
        archivedAt: archived ? now : null,
        ...(archived
          ? {
              status: sql`CASE WHEN ${forms.status} = 'Published' THEN 'Closed' ELSE ${forms.status} END`,
            }
          : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(forms.ownerId, ownerId),
          or(eq(forms.batchGroupId, groupId), eq(forms.id, groupId)),
        ),
      )
      .returning({ id: forms.id });

    if (updatedRows.length === 0) {
      throw new AppHttpError(404, 'Grup sheet tidak ditemukan atau tidak memiliki akses.');
    }

    return updatedRows.map((row) => row.id);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in setBatchGroupArchivedDb:', error);
    throw new Error(
      archived ? 'Gagal mengarsipkan grup sheet.' : 'Gagal memulihkan grup sheet dari arsip.',
      { cause: error },
    );
  }
}

export async function enrichBatchGroupWithStatuses(
  row: typeof batchGroups.$inferSelect,
) {
  const base = serializeBatchGroup(row);
  const itemIds = base.items
    .map((item) => item.formId)
    .filter((id) => isSafeId(id));

  if (itemIds.length === 0) {
    return base;
  }

  const formRows = await db
    .select({ id: forms.id, status: forms.status, title: forms.title })
    .from(forms)
    .where(inArray(forms.id, itemIds));

  const statusById = new Map<string, FormStatus>();
  const titleById = new Map<string, string>();
  for (const f of formRows) {
    statusById.set(f.id, f.status as FormStatus);
    titleById.set(f.id, f.title);
  }

  return {
    ...base,
    items: base.items.map((item) => ({
      ...item,
      ...(statusById.has(item.formId) ? { status: statusById.get(item.formId) } : {}),
      ...(titleById.has(item.formId) ? { title: titleById.get(item.formId) } : {}),
    })),
  };
}

export async function getBatchGroupDb(groupId: string) {
  if (!isSafeId(groupId)) return null;
  try {
    const rows = await db
      .select()
      .from(batchGroups)
      .where(eq(batchGroups.groupId, groupId))
      .limit(1);
    return rows[0] ? await enrichBatchGroupWithStatuses(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getBatchGroupDb:', error);
    throw new Error('Gagal memuat grup sheet formulir.', { cause: error });
  }
}

export async function createFormBatchDb(
  sourceFormId: string,
  ownerId: string,
  ownerName: string,
  maxBatchesPerGroup: number = MAX_BATCHES_PER_GROUP,
) {
  if (!isSafeId(sourceFormId)) {
    throw new AppHttpError(400, 'ID formulir sumber tidak valid.');
  }

  const effectiveMaxBatches = Math.min(
    MAX_BATCHES_PER_GROUP,
    Math.max(1, Math.round(maxBatchesPerGroup)),
  );

  try {
    return await db.transaction(async (tx) => {
      const sourceRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, sourceFormId))
        .for('update');

      const sourceForm = sourceRows[0];
      if (!sourceForm) {
        throw new AppHttpError(404, 'Formulir sumber tidak ditemukan.');
      }
      if (sourceForm.ownerId !== ownerId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin menduplikasi sheet formulir ini.');
      }

      const groupId = sourceForm.batchGroupId || sourceForm.id;
      const groupRows = await tx
        .select()
        .from(batchGroups)
        .where(eq(batchGroups.groupId, groupId))
        .for('update');

      let existingItems: BatchGroupItem[] = [];
      let nextBatchNumber = 2;

      if (groupRows[0]) {
        existingItems = [...(groupRows[0].items ?? [])].sort(
          (a, b) => a.batchNumber - b.batchNumber,
        );
        if (existingItems.length >= effectiveMaxBatches) {
          throw new AppHttpError(
            400,
            `Maksimal ${effectiveMaxBatches} sheet per grup formulir.`,
          );
        }
        const maxNum = existingItems.reduce(
          (max, item) => Math.max(max, item.batchNumber),
          0,
        );
        nextBatchNumber = maxNum + 1;
      } else {
        if (effectiveMaxBatches < 2) {
          throw new AppHttpError(
            400,
            `Maksimal ${effectiveMaxBatches} sheet per grup formulir.`,
          );
        }
        existingItems = [
          {
            formId: sourceForm.id,
            batchNumber: sourceForm.batchNumber ?? 1,
          },
        ];
        nextBatchNumber = (sourceForm.batchNumber ?? 1) + 1;
      }

      const newFormId = generateId();
      const now = new Date();
      const cleanTitle = (sourceForm.title.trim() || 'Formulir Tanpa Judul').slice(
        0,
        FORM_TITLE_MAX_LENGTH,
      );
      const cleanDescription = (sourceForm.description || '').slice(
        0,
        FORM_DESC_MAX_LENGTH,
      );
      const cleanOwnerName = (ownerName.trim() || sourceForm.ownerName || 'Pengguna').slice(
        0,
        80,
      );

      await tx.insert(forms).values({
        id: newFormId,
        title: cleanTitle,
        description: cleanDescription,
        ownerId,
        ownerName: cleanOwnerName,
        status: 'Draft',
        currentVersion: 1,
        responseCount: 0,
        responseLimit: sourceForm.responseLimit ?? null,
        batchGroupId: groupId,
        batchNumber: nextBatchNumber,
        fee: Math.min(FORM_FEE_MAX, Math.max(0, Math.round(sourceForm.fee ?? 0))),
        createdAt: now,
        updatedAt: now,
      });

      if (!sourceForm.batchGroupId) {
        await tx
          .update(forms)
          .set({
            batchGroupId: groupId,
            batchNumber: sourceForm.batchNumber ?? 1,
            updatedAt: now,
          })
          .where(eq(forms.id, sourceForm.id));
      }

      const nextItems: BatchGroupItem[] = [
        ...existingItems,
        { formId: newFormId, batchNumber: nextBatchNumber },
      ];

      await tx
        .insert(batchGroups)
        .values({
          groupId,
          ownerId,
          title: groupRows[0]?.title || sourceForm.title.trim() || 'Grup Sheet',
          items: nextItems,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: batchGroups.groupId,
          set: {
            items: nextItems,
            updatedAt: now,
          },
        });

      const sourceQuestions = await tx
        .select()
        .from(formQuestions)
        .where(eq(formQuestions.formId, sourceForm.id))
        .orderBy(asc(formQuestions.order));

      if (sourceQuestions.length > 0) {
        await tx.insert(formQuestions).values(
          sourceQuestions.map((q, idx) => ({
            id: generateId(),
            formId: newFormId,
            type: q.type,
            title: (q.title.trim() || 'Pertanyaan Tanpa Judul').slice(
              0,
              QUESTION_TITLE_MAX_LENGTH,
            ),
            description: (q.description || '').slice(0, QUESTION_DESC_MAX_LENGTH),
            required: Boolean(q.required),
            order: idx,
            choiceSettings: q.choiceSettings ?? null,
            uploadSettings: q.uploadSettings ?? null,
            teamChoiceSettings: q.teamChoiceSettings ?? null,
            socialMediaSettings: q.socialMediaSettings ?? null,
            createdAt: now,
            updatedAt: now,
          })),
        );
      }

      return { id: newFormId, groupId };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in createFormBatchDb:', error);
    throw new Error('Gagal membuat sheet formulir baru.', { cause: error });
  }
}

export async function updateBatchGroupTitleDb(
  groupId: string,
  ownerId: string,
  title: string,
) {
  if (!isSafeId(groupId)) {
    throw new AppHttpError(400, 'ID grup sheet tidak valid.');
  }
  const cleanTitle = (title.trim() || 'Grup Sheet').slice(0, 150);
  const now = new Date();

  try {
    const rows = await db
      .update(batchGroups)
      .set({ title: cleanTitle, updatedAt: now })
      .where(and(eq(batchGroups.groupId, groupId), eq(batchGroups.ownerId, ownerId)))
      .returning();

    if (!rows[0]) {
      throw new AppHttpError(404, 'Grup sheet tidak ditemukan atau Anda tidak memiliki izin.');
    }
    return serializeBatchGroup(rows[0]);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateBatchGroupTitleDb:', error);
    throw new Error('Gagal memperbarui judul grup sheet.', { cause: error });
  }
}

export async function deleteFormWithQuestionsDb(formId: string, ownerId: string) {
  try {
    await db.transaction(async (tx) => {
      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, formId))
        .for('update');

      const form = formRows[0];
      if (!form) return;
      if (form.ownerId !== ownerId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin menghapus formulir ini.');
      }

      await tx.delete(formQuestions).where(eq(formQuestions.formId, formId));
      await tx.delete(forms).where(eq(forms.id, formId));

      if (form.batchGroupId) {
        const groupId = form.batchGroupId;
        const groupRows = await tx
          .select()
          .from(batchGroups)
          .where(eq(batchGroups.groupId, groupId))
          .for('update');

        const group = groupRows[0];
        if (group) {
          const remaining = (group.items ?? []).filter((item) => item.formId !== formId);
          const now = new Date();
          if (remaining.length === 0) {
            await tx.delete(batchGroups).where(eq(batchGroups.groupId, groupId));
          } else if (remaining.length === 1 && remaining[0].formId === groupId) {
            await tx.delete(batchGroups).where(eq(batchGroups.groupId, groupId));
            await tx
              .update(forms)
              .set({
                batchGroupId: null,
                batchNumber: null,
                updatedAt: now,
              })
              .where(eq(forms.id, remaining[0].formId));
          } else {
            await tx
              .update(batchGroups)
              .set({
                items: remaining,
                updatedAt: now,
              })
              .where(eq(batchGroups.groupId, groupId));
          }
        }
      }
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in deleteFormWithQuestionsDb:', error);
    throw new Error('Gagal menghapus formulir.', { cause: error });
  }
}

export async function addFormQuestionDb(
  formId: string,
  ownerId: string,
  type: unknown,
  order: number,
  uploadMaxSizeMB = 5,
) {
  if (typeof type !== 'string' || !VALID_QUESTION_TYPES.has(type as QuestionType)) {
    throw new AppHttpError(400, 'Tipe pertanyaan tidak valid.');
  }

  try {
    await assertFormEditable(formId, ownerId);
    const defaults = getDefaultQuestionPayload(type as QuestionType, uploadMaxSizeMB);
    const id = generateId();
    const now = new Date();

    await db.insert(formQuestions).values({
      id,
      formId,
      type,
      title: defaults.title,
      description: '',
      required: false,
      order: Math.max(0, Math.floor(Number(order) || 0)),
      choiceSettings: defaults.choiceSettings ?? null,
      uploadSettings: defaults.uploadSettings ?? null,
      teamChoiceSettings: defaults.teamChoiceSettings ?? null,
      socialMediaSettings: defaults.socialMediaSettings ?? null,
      createdAt: now,
      updatedAt: now,
    });

    return id;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in addFormQuestionDb:', error);
    throw new Error('Gagal menambahkan pertanyaan.', { cause: error });
  }
}

export async function saveFormQuestionDb(
  formId: string,
  ownerId: string,
  questionId: string,
  question: {
    type?: unknown;
    title?: unknown;
    description?: unknown;
    required?: unknown;
    order?: unknown;
    choiceSettings?: Partial<ChoiceSettings>;
    uploadSettings?: Partial<UploadSettings>;
    teamChoiceSettings?: Partial<TeamChoiceSettings>;
    socialMediaSettings?: Partial<SocialMediaQuestionSettings>;
  },
) {
  if (!isSafeId(questionId)) {
    throw new AppHttpError(400, 'ID pertanyaan tidak valid.');
  }
  if (
    typeof question.type !== 'string' ||
    !VALID_QUESTION_TYPES.has(question.type as QuestionType)
  ) {
    throw new AppHttpError(400, 'Tipe pertanyaan tidak valid.');
  }

  try {
    await assertFormEditable(formId, ownerId);
    const cleanTitle = (
      (typeof question.title === 'string' ? question.title.trim() : '') ||
      'Pertanyaan Tanpa Judul'
    ).slice(0, QUESTION_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof question.description === 'string'
        ? question.description.slice(0, QUESTION_DESC_MAX_LENGTH)
        : '';

    const qType = question.type as QuestionType;
    const setPayload: Partial<typeof formQuestions.$inferInsert> = {
      type: qType,
      title: cleanTitle,
      description: cleanDescription,
      required: Boolean(question.required),
      order: Math.min(500, Math.max(0, Math.floor(Number(question.order) || 0))),
      choiceSettings:
        qType === 'choice' ? sanitizeChoiceSettings(question.choiceSettings) : null,
      uploadSettings:
        qType === 'upload_file' ? sanitizeUploadSettings(question.uploadSettings) : null,
      teamChoiceSettings:
        qType === 'choice_team'
          ? sanitizeTeamChoiceSettings(question.teamChoiceSettings)
          : null,
      socialMediaSettings:
        qType === 'social_media'
          ? sanitizeSocialMediaSettings(question.socialMediaSettings)
          : null,
      updatedAt: new Date(),
    };

    const updated = await db
      .update(formQuestions)
      .set(setPayload)
      .where(and(eq(formQuestions.id, questionId), eq(formQuestions.formId, formId)))
      .returning();

    if (!updated[0]) {
      throw new AppHttpError(404, 'Pertanyaan tidak ditemukan.');
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in saveFormQuestionDb:', error);
    throw new Error('Gagal menyimpan pertanyaan.', { cause: error });
  }
}

export async function duplicateFormQuestionDb(
  formId: string,
  ownerId: string,
  source: {
    type?: unknown;
    title?: unknown;
    description?: unknown;
    required?: unknown;
    choiceSettings?: Partial<ChoiceSettings>;
    uploadSettings?: Partial<UploadSettings>;
    teamChoiceSettings?: Partial<TeamChoiceSettings>;
    socialMediaSettings?: Partial<SocialMediaQuestionSettings>;
  },
  newOrder: number,
) {
  if (
    typeof source.type !== 'string' ||
    !VALID_QUESTION_TYPES.has(source.type as QuestionType)
  ) {
    throw new AppHttpError(400, 'Tipe pertanyaan tidak valid.');
  }

  try {
    await assertFormEditable(formId, ownerId);
    const qType = source.type as QuestionType;
    const baseTitle =
      typeof source.title === 'string' && source.title.trim()
        ? source.title.trim()
        : 'Pertanyaan';
    const cleanTitle = `${baseTitle} (Salinan)`.slice(0, QUESTION_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof source.description === 'string'
        ? source.description.slice(0, QUESTION_DESC_MAX_LENGTH)
        : '';

    const id = generateId();
    const now = new Date();
    await db.insert(formQuestions).values({
      id,
      formId,
      type: qType,
      title: cleanTitle,
      description: cleanDescription,
      required: Boolean(source.required),
      order: Math.min(500, Math.max(0, Math.floor(Number(newOrder) || 0))),
      choiceSettings:
        qType === 'choice' && source.choiceSettings
          ? sanitizeChoiceSettings(source.choiceSettings)
          : null,
      uploadSettings:
        qType === 'upload_file' && source.uploadSettings
          ? sanitizeUploadSettings(source.uploadSettings)
          : null,
      teamChoiceSettings:
        qType === 'choice_team' && source.teamChoiceSettings
          ? sanitizeTeamChoiceSettings(source.teamChoiceSettings)
          : null,
      socialMediaSettings:
        qType === 'social_media' && source.socialMediaSettings
          ? sanitizeSocialMediaSettings(source.socialMediaSettings)
          : null,
      createdAt: now,
      updatedAt: now,
    });

    return id;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in duplicateFormQuestionDb:', error);
    throw new Error('Gagal menduplikasi pertanyaan.', { cause: error });
  }
}

export async function deleteFormQuestionDb(
  formId: string,
  ownerId: string,
  questionId: string,
) {
  if (!isSafeId(questionId)) {
    throw new AppHttpError(400, 'ID pertanyaan tidak valid.');
  }
  try {
    await assertFormEditable(formId, ownerId);
    await db
      .delete(formQuestions)
      .where(and(eq(formQuestions.id, questionId), eq(formQuestions.formId, formId)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in deleteFormQuestionDb:', error);
    throw new Error('Gagal menghapus pertanyaan.', { cause: error });
  }
}

export async function reorderFormQuestionsDb(
  formId: string,
  ownerId: string,
  orderedQuestionIds: unknown[],
) {
  const validIds = orderedQuestionIds.filter(isSafeId);
  try {
    await assertFormEditable(formId, ownerId);
    const now = new Date();
    await db.transaction(async (tx) => {
      for (let i = 0; i < validIds.length; i += 1) {
        await tx
          .update(formQuestions)
          .set({ order: i, updatedAt: now })
          .where(
            and(
              eq(formQuestions.id, validIds[i]),
              eq(formQuestions.formId, formId),
            ),
          );
      }
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in reorderFormQuestionsDb:', error);
    throw new Error('Gagal mengubah urutan pertanyaan.', { cause: error });
  }
}

// ============================================================================
// Submissions
// ============================================================================

function sanitizeAnswersPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 100)) {
    if (!key) continue;
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      'downloadURL' in value
    ) {
      const fileAns = value as Record<string, unknown>;
      clean[key] = {
        fileName: String(fileAns.fileName ?? 'file').slice(0, 200),
        fileSize: Math.max(0, Math.round(Number(fileAns.fileSize) || 0)),
        contentType: String(fileAns.contentType ?? 'application/octet-stream').slice(0, 120),
        storagePath: String(fileAns.storagePath ?? '').slice(0, 300),
        downloadURL: sanitizeHttpOnlyUrl(fileAns.downloadURL),
      };
    } else if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !('connectionId' in value)
    ) {
      const obj = value as Record<string, unknown>;
      const entries = Object.entries(obj);
      const looksLikeSocial = entries.some(
        ([, item]) =>
          item &&
          typeof item === 'object' &&
          !Array.isArray(item) &&
          'platform' in item &&
          'username' in item,
      );
      if (looksLikeSocial) {
        const cleanSocial: Record<string, unknown> = {};
        for (const [platKey, item] of entries.slice(0, 10)) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          const socialItem = item as Record<string, unknown>;
          const platform = String(socialItem.platform ?? platKey);
          if (!VALID_SOCIAL_PLATFORMS.has(platform as SocialPlatform)) continue;
          const username = String(socialItem.username ?? '')
            .trim()
            .replace(/^@+/, '')
            .slice(0, 100);
          if (!username) continue;
          const accountUrl = socialItem.accountUrl
            ? sanitizeExternalUrl(socialItem.accountUrl, 500)
            : '';
          cleanSocial[platform] = {
            platform,
            username,
            accountUrl,
          };
        }
        if (Object.keys(cleanSocial).length > 0) {
          clean[key] = cleanSocial;
        }
      } else {
        clean[key] = value;
      }
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export async function submitFormResponseDb(input: {
  submissionId?: unknown;
  formId: string;
  userId: string;
  userName: string;
  answers: unknown;
  questionSnapshots: unknown;
}) {
  if (!isSafeId(input.formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }

  const submissionId = isSafeId(input.submissionId)
    ? input.submissionId
    : generateId();
  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);
  const cleanAnswers = sanitizeAnswersPayload(input.answers);
  const cleanSnapshots = Array.isArray(input.questionSnapshots)
    ? input.questionSnapshots.slice(0, 100)
    : [];

  try {
    const txResult = await db.transaction(async (tx) => {
      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, input.formId))
        .for('update');

      const liveForm = formRows[0];
      if (!liveForm) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }
      if (liveForm.status !== 'Published' || liveForm.isArchived) {
        throw new AppHttpError(
          400,
          'Formulir sudah ditutup, diarsipkan, atau tidak lagi menerima jawaban.',
        );
      }
      if (
        typeof liveForm.responseLimit === 'number' &&
        liveForm.responseLimit >= 1 &&
        liveForm.responseCount >= liveForm.responseLimit
      ) {
        throw new AppHttpError(400, 'Kuota pengisian formulir sudah penuh.');
      }

      const now = new Date();
      await tx.insert(submissions).values({
        id: submissionId,
        formId: liveForm.id,
        formTitle: liveForm.title.slice(0, FORM_TITLE_MAX_LENGTH),
        formOwnerId: liveForm.ownerId,
        formOwnerName: liveForm.ownerName.slice(0, 80),
        formVersion: liveForm.currentVersion,
        userId: input.userId,
        userName: cleanUserName,
        answers: cleanAnswers,
        questionSnapshots: cleanSnapshots,
        takeItemListId: null,
        takeItems: [],
        submittedAt: now,
      });

      const newResponseCount = liveForm.responseCount + 1;
      await tx
        .update(forms)
        .set({
          responseCount: newResponseCount,
          updatedAt: now,
        })
        .where(eq(forms.id, liveForm.id));

      const isNowQuotaFull =
        typeof liveForm.responseLimit === 'number' &&
        liveForm.responseLimit >= 1 &&
        newResponseCount >= liveForm.responseLimit;

      return {
        submissionId,
        formId: liveForm.id,
        formOwnerId: liveForm.ownerId,
        formOwnerName: liveForm.ownerName,
        formTitle: liveForm.title,
        responseLimit: liveForm.responseLimit,
        isNowQuotaFull,
      };
    });

    if (txResult.isNowQuotaFull) {
      void createNotificationDb({
        userId: txResult.formOwnerId,
        category: 'recap',
        eventKey: `form_quota_reached:${txResult.formId}:${txResult.responseLimit}`,
        title: 'Kuota formulir terpenuhi',
        message: `Formulir "${txResult.formTitle}" telah mencapai batas kuota maksimal (${txResult.responseLimit} responden).`,
        link: `/forms/${txResult.formId}`,
      });
    }

    return txResult;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in submitFormResponseDb:', error);
    throw new Error('Gagal mengirim jawaban formulir.', { cause: error });
  }
}

export async function getSubmissionByIdDb(submissionId: string, viewerUid: string) {
  if (!isSafeId(submissionId)) return null;
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId))
      .limit(1);

    const sub = rows[0];
    if (!sub) return null;
    if (sub.userId !== viewerUid && sub.formOwnerId !== viewerUid) {
      throw new AppHttpError(403, 'Anda tidak memiliki akses melihat detail respons ini.');
    }

    return serializeSubmission(sub);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in getSubmissionByIdDb:', error);
    throw new Error('Gagal memuat detail respons.', { cause: error });
  }
}

export async function listUserSubmissionsDb(userId: string, limitCount?: number) {
  try {
    const query = db
      .select()
      .from(submissions)
      .where(eq(submissions.userId, userId))
      .orderBy(desc(submissions.submittedAt));

    const rows =
      typeof limitCount === 'number' && limitCount > 0
        ? await query.limit(Math.min(500, Math.floor(limitCount)))
        : await query;

    return rows.map(serializeSubmission);
  } catch (error) {
    console.error('Database query failed in listUserSubmissionsDb:', error);
    throw new Error('Gagal memuat riwayat pengisian formulir.', { cause: error });
  }
}

export async function listFormSubmissionsDb(formId: string, ownerId: string) {
  if (!isSafeId(formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  try {
    const formRows = await db.select().from(forms).where(eq(forms.id, formId)).limit(1);
    if (formRows[0] && formRows[0].ownerId !== ownerId) {
      throw new AppHttpError(403, 'Anda tidak memiliki akses ke respons formulir ini.');
    }

    const rows = await db
      .select()
      .from(submissions)
      .where(
        and(eq(submissions.formId, formId), eq(submissions.formOwnerId, ownerId)),
      )
      .orderBy(desc(submissions.submittedAt));

    return rows.map(serializeSubmission);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in listFormSubmissionsDb:', error);
    throw new Error('Gagal memuat respons formulir.', { cause: error });
  }
}

export async function deleteFormSubmissionDb(submissionId: string, ownerId: string) {
  if (!isSafeId(submissionId)) {
    throw new AppHttpError(400, 'ID respons tidak valid.');
  }

  try {
    return await db.transaction(async (tx) => {
      const subRows = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, submissionId))
        .for('update');

      const sub = subRows[0];
      if (!sub) return null;
      if (sub.formOwnerId !== ownerId) {
        throw new AppHttpError(403, 'Hanya pembuat formulir yang dapat menghapus respons ini.');
      }

      const rawTakeItems = Array.isArray(sub.takeItems)
        ? (sub.takeItems as Array<{ listId?: string; itemId?: string }>)
        : [];
      const fallbackListId = sub.takeItemListId ?? null;

      const resolvedTakeEntries = rawTakeItems
        .map((item) => ({
          listId: item.listId || fallbackListId || '',
          itemId: item.itemId || '',
        }))
        .filter((item) => item.listId && isSafeId(item.itemId));

      const itemIdsToCheck = Array.from(
        new Set(resolvedTakeEntries.map((item) => item.itemId)),
      );
      const releasedListIds = Array.from(
        new Set(resolvedTakeEntries.map((item) => item.listId).filter(isSafeId)),
      );

      await tx.delete(submissions).where(eq(submissions.id, submissionId));

      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, sub.formId))
        .for('update');

      if (formRows[0] && formRows[0].responseCount > 0) {
        await tx
          .update(forms)
          .set({
            responseCount: formRows[0].responseCount - 1,
            updatedAt: new Date(),
          })
          .where(eq(forms.id, sub.formId));
      }

      if (itemIdsToCheck.length > 0) {
        const now = new Date();
        await tx
          .update(takeItems)
          .set({
            status: 'available',
            takenBy: null,
            takenByName: null,
            takenUntil: null,
            submissionId: null,
            claimedAt: null,
            updatedAt: now,
          })
          .where(
            and(
              inArray(takeItems.id, itemIdsToCheck),
              eq(takeItems.status, 'claimed'),
              eq(takeItems.submissionId, submissionId),
            ),
          );
      }

      const storagePaths: string[] = [];
      if (sub.answers && typeof sub.answers === 'object' && !Array.isArray(sub.answers)) {
        for (const ans of Object.values(sub.answers as Record<string, unknown>)) {
          if (
            ans &&
            typeof ans === 'object' &&
            !Array.isArray(ans) &&
            typeof (ans as Record<string, unknown>).storagePath === 'string'
          ) {
            const pathVal = String((ans as Record<string, unknown>).storagePath).trim();
            if (pathVal) {
              storagePaths.push(pathVal);
            }
          }
        }
      }

      return {
        formId: sub.formId,
        formOwnerId: sub.formOwnerId,
        userId: sub.userId,
        releasedListIds,
        storagePaths,
      };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in deleteFormSubmissionDb:', error);
    throw new Error('Gagal menghapus respons formulir.', { cause: error });
  }
}
