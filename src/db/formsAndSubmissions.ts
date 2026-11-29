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
  notifySubmissionTargetOutcome,
  reconcileSubmissionTargetProgressTx,
} from './submissionTargets.ts';
import {
  batchGroups,
  formQuestions,
  forms,
  liveSheetShares,
  submissionTargets,
  submissions,
  takeItems,
  users,
} from './schema.ts';
import type {
  ApprovalStatus,
  ApprovementRole,
  BatchGroupItem,
  ChoiceSettings,
  ContentBlockSettings,
  ContentBlockStep,
  ContentBlockVariant,
  FormStatus,
  QuestionType,
  ReadOnlyTextSettings,
  TeamChoiceSettings,
  TextDisplaySize,
  TextDisplayStyle,
  UploadSettings,
} from '../types/form.ts';
import type { SocialMediaQuestionSettings, SocialPlatform } from '../types/socialMedia.ts';
import { isValidContentBlockImageUrl } from '../utils/imageCompression.ts';
import {
  sanitizeRichHtml,
  stripRichHtmlToPlainText,
} from '../utils/richText.ts';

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
  'read_only_text',
  'content_block',
  'separator',
]);

function isNonInputQuestionType(type: string): boolean {
  return type === 'read_only_text' || type === 'content_block' || type === 'separator';
}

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

const APPROVEMENT_ROLE_ORDER: ApprovementRole[] = ['owner', 'partner', 'client'];
const VALID_APPROVEMENT_ROLES = new Set<ApprovementRole>(APPROVEMENT_ROLE_ORDER);
const VALID_APPROVAL_DECISIONS = new Set<Exclude<ApprovalStatus, 'pending'>>([
  'approved',
  'revision',
  'rejected',
]);

export function sanitizeApprovementRoles(raw: unknown): ApprovementRole[] {
  const arr = Array.isArray(raw) ? raw : [];
  const chosen = new Set<ApprovementRole>();
  for (const item of arr) {
    if (typeof item === 'string' && VALID_APPROVEMENT_ROLES.has(item as ApprovementRole)) {
      chosen.add(item as ApprovementRole);
    }
  }
  const ordered = APPROVEMENT_ROLE_ORDER.filter((role) => chosen.has(role));
  return ordered.length > 0 ? ordered : ['owner'];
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
    submissionOpenAt: row.submissionOpenAt ? row.submissionOpenAt.toISOString() : null,
    submissionCloseAt: row.submissionCloseAt ? row.submissionCloseAt.toISOString() : null,
    approvementEnabled: Boolean(row.approvementEnabled),
    approvementRoles: sanitizeApprovementRoles(row.approvementRoles),
    submissionTargetEnabled: Boolean(row.submissionTargetEnabled),
    submissionTargetDescription: row.submissionTargetDescription ?? '',
    submissionTargetDeadlineEnabled: Boolean(row.submissionTargetDeadlineEnabled),
    submissionTargetDeadlineMode: (row.submissionTargetDeadlineMode === 'owner'
      ? 'owner'
      : 'respondent') as 'owner' | 'respondent',
    submissionTargetFixedDeadlineAt: row.submissionTargetFixedDeadlineAt
      ? row.submissionTargetFixedDeadlineAt.toISOString()
      : null,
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
    ...(row.readOnlyTextSettings
      ? { readOnlyTextSettings: row.readOnlyTextSettings as ReadOnlyTextSettings }
      : {}),
    ...(row.contentBlockSettings
      ? { contentBlockSettings: row.contentBlockSettings as ContentBlockSettings }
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

export function serializeSubmission(
  row: typeof submissions.$inferSelect,
  approvementEnabled?: boolean,
) {
  const status: ApprovalStatus =
    row.approvalStatus === 'approved' ||
    row.approvalStatus === 'revision' ||
    row.approvalStatus === 'rejected'
      ? row.approvalStatus
      : 'pending';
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
    ...(approvementEnabled !== undefined ? { approvementEnabled } : {}),
    approvalStatus: status,
    approvalNote: row.approvalNote ?? '',
    approvalByRole: (row.approvalByRole as ApprovementRole | null) ?? null,
    approvalByUid: row.approvalByUid ?? null,
    approvalByName: row.approvalByName ?? null,
    approvalUpdatedAt: row.approvalUpdatedAt ? row.approvalUpdatedAt.toISOString() : null,
    revisionSubmittedAt: row.revisionSubmittedAt
      ? row.revisionSubmittedAt.toISOString()
      : null,
    submissionTargetId: row.submissionTargetId ?? null,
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

const VALID_TEXT_SIZES = new Set<TextDisplaySize>(['sm', 'base', 'lg', 'xl']);
const VALID_TEXT_STYLES = new Set<TextDisplayStyle>(['paragraph', 'bullet', 'numbered']);

export function sanitizeReadOnlyTextSettings(
  ro?: Partial<ReadOnlyTextSettings>,
): ReadOnlyTextSettings {
  const fontSize: TextDisplaySize = VALID_TEXT_SIZES.has(ro?.fontSize as TextDisplaySize)
    ? (ro?.fontSize as TextDisplaySize)
    : 'base';
  const displayStyle: TextDisplayStyle = VALID_TEXT_STYLES.has(
    ro?.displayStyle as TextDisplayStyle,
  )
    ? (ro?.displayStyle as TextDisplayStyle)
    : 'paragraph';

  const hasHtml = typeof ro?.html === 'string';
  const html = hasHtml ? sanitizeRichHtml((ro?.html as string).slice(0, 20000)) : undefined;
  const rawText = typeof ro?.text === 'string' ? ro.text.slice(0, 5000) : '';
  const text = hasHtml ? stripRichHtmlToPlainText(html || '').slice(0, 5000) : rawText;

  return {
    text,
    ...(hasHtml ? { html } : {}),
    fontSize,
    isBold: Boolean(ro?.isBold),
    isItalic: Boolean(ro?.isItalic),
    displayStyle,
  };
}

function sanitizeContentBlockImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return isValidContentBlockImageUrl(trimmed) ? trimmed : '';
}

export function sanitizeContentBlockSettings(
  cb?: Partial<ContentBlockSettings>,
): ContentBlockSettings {
  const validVariants: ContentBlockVariant[] = ['default', 'info', 'warning', 'success'];
  const variant = validVariants.includes(cb?.variant as ContentBlockVariant)
    ? (cb?.variant as ContentBlockVariant)
    : 'default';

  const title = typeof cb?.title === 'string' ? cb.title.trim().slice(0, 200) : '';
  const hasHtml = typeof cb?.html === 'string';
  const html = hasHtml ? sanitizeRichHtml((cb?.html as string).slice(0, 20000)) : undefined;
  const rawText = typeof cb?.text === 'string' ? cb.text.slice(0, 5000) : '';
  const text = hasHtml ? stripRichHtmlToPlainText(html || '').slice(0, 5000) : rawText;

  const imageUrl = sanitizeContentBlockImageUrl(cb?.imageUrl);
  const stepsEnabled = Boolean(cb?.stepsEnabled);

  const rawSteps = Array.isArray(cb?.steps) ? cb.steps : [];
  const steps: ContentBlockStep[] = rawSteps.slice(0, 15).map((step, index) => {
    const rawId = typeof step?.id === 'string' ? step.id.trim().slice(0, 64) : '';
    const sId = /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : `step_${index + 1}`;
    const sTitle =
      typeof step?.title === 'string'
        ? step.title.trim().slice(0, 200)
        : `Langkah ${index + 1}`;
    const sHasHtml = typeof step?.html === 'string';
    const sHtml = sHasHtml ? sanitizeRichHtml((step?.html as string).slice(0, 10000)) : undefined;
    const sRawText = typeof step?.text === 'string' ? step.text.slice(0, 3000) : '';
    const sText = sHasHtml ? stripRichHtmlToPlainText(sHtml || '').slice(0, 3000) : sRawText;
    const sImageUrl = sanitizeContentBlockImageUrl(step?.imageUrl);

    return {
      id: sId,
      title: sTitle,
      ...(sHasHtml ? { html: sHtml } : {}),
      text: sText,
      ...(sImageUrl ? { imageUrl: sImageUrl } : {}),
    };
  });

  return {
    ...(title ? { title } : {}),
    ...(hasHtml ? { html } : {}),
    text,
    variant,
    ...(imageUrl ? { imageUrl } : {}),
    stepsEnabled,
    steps,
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
    case 'read_only_text':
      return {
        title: '',
        readOnlyTextSettings: {
          text: '',
          html: '',
          fontSize: 'base' as TextDisplaySize,
          isBold: false,
          isItalic: false,
          displayStyle: 'paragraph' as TextDisplayStyle,
        },
      };
    case 'content_block':
      return {
        title: 'Content Block',
        contentBlockSettings: {
          title: 'Informasi Penting',
          html: '',
          text: 'Berikan panduan atau informasi kepada pengisi formulir di sini.',
          variant: 'info' as ContentBlockVariant,
          stepsEnabled: false,
          steps: [],
        },
      };
    case 'separator':
      return { title: 'Separator' };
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
      approvementEnabled: false,
      approvementRoles: ['owner'],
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

function parseScheduleDateInput(value: unknown, label: string): Date | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppHttpError(400, `Format ${label} tidak valid.`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppHttpError(400, `Format ${label} tidak valid.`);
  }
  return parsed;
}

function formatScheduleMessageDate(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export async function updateFormScheduleDb(
  formId: string,
  ownerId: string,
  input: {
    submissionOpenAt?: unknown;
    submissionCloseAt?: unknown;
  },
) {
  try {
    await assertFormEditable(formId, ownerId);
    const openAt = parseScheduleDateInput(input.submissionOpenAt, 'waktu mulai');
    const closeAt = parseScheduleDateInput(input.submissionCloseAt, 'waktu selesai');

    if (openAt && closeAt && closeAt.getTime() <= openAt.getTime()) {
      throw new AppHttpError(
        400,
        'Waktu selesai pengisian harus lebih lambat dari waktu mulai.',
      );
    }

    await db
      .update(forms)
      .set({
        submissionOpenAt: openAt,
        submissionCloseAt: closeAt,
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormScheduleDb:', error);
    throw new Error('Gagal memperbarui jadwal pengisian formulir.', { cause: error });
  }
}

export async function updateFormApprovementDb(
  formId: string,
  ownerId: string,
  input: {
    approvementEnabled?: unknown;
    approvementRoles?: unknown;
  },
) {
  try {
    await assertFormEditable(formId, ownerId);
    const enabled = Boolean(input.approvementEnabled);
    const rawRoles = Array.isArray(input.approvementRoles) ? input.approvementRoles : null;
    const validRawCount = rawRoles
      ? rawRoles.filter(
          (r) => typeof r === 'string' && VALID_APPROVEMENT_ROLES.has(r as ApprovementRole),
        ).length
      : 0;

    if (enabled && rawRoles !== null && validRawCount === 0) {
      throw new AppHttpError(
        400,
        'Pilih minimal satu peran yang dapat melakukan Approvement.',
      );
    }

    const roles = sanitizeApprovementRoles(input.approvementRoles);
    await db
      .update(forms)
      .set({
        approvementEnabled: enabled,
        approvementRoles: roles,
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateFormApprovementDb:', error);
    throw new Error('Gagal memperbarui pengaturan Approvement formulir.', {
      cause: error,
    });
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
        submissionOpenAt: sourceForm.submissionOpenAt ?? null,
        submissionCloseAt: sourceForm.submissionCloseAt ?? null,
        approvementEnabled: Boolean(sourceForm.approvementEnabled),
        approvementRoles: sanitizeApprovementRoles(sourceForm.approvementRoles),
        submissionTargetEnabled: Boolean(sourceForm.submissionTargetEnabled),
        submissionTargetDescription: sourceForm.submissionTargetDescription ?? '',
        submissionTargetDeadlineEnabled: Boolean(sourceForm.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode:
          sourceForm.submissionTargetDeadlineMode === 'owner' ? 'owner' : 'respondent',
        submissionTargetFixedDeadlineAt:
          sourceForm.submissionTargetFixedDeadlineAt ?? null,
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
            title: isNonInputQuestionType(q.type)
              ? q.title.trim().slice(0, QUESTION_TITLE_MAX_LENGTH)
              : (q.title.trim() || 'Pertanyaan Tanpa Judul').slice(
                  0,
                  QUESTION_TITLE_MAX_LENGTH,
                ),
            description: (q.description || '').slice(0, QUESTION_DESC_MAX_LENGTH),
            required: isNonInputQuestionType(q.type) ? false : Boolean(q.required),
            order: idx,
            choiceSettings: q.choiceSettings ?? null,
            uploadSettings: q.uploadSettings ?? null,
            teamChoiceSettings: q.teamChoiceSettings ?? null,
            socialMediaSettings: q.socialMediaSettings ?? null,
            readOnlyTextSettings: q.readOnlyTextSettings ?? null,
            contentBlockSettings: q.contentBlockSettings ?? null,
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
      readOnlyTextSettings:
        'readOnlyTextSettings' in defaults ? defaults.readOnlyTextSettings ?? null : null,
      contentBlockSettings:
        'contentBlockSettings' in defaults ? defaults.contentBlockSettings ?? null : null,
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
    readOnlyTextSettings?: Partial<ReadOnlyTextSettings>;
    contentBlockSettings?: Partial<ContentBlockSettings>;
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
    const qType = question.type as QuestionType;
    const rawTitle = typeof question.title === 'string' ? question.title.trim() : '';
    const cleanTitle = (
      isNonInputQuestionType(qType) ? rawTitle : rawTitle || 'Pertanyaan Tanpa Judul'
    ).slice(0, QUESTION_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof question.description === 'string'
        ? question.description.slice(0, QUESTION_DESC_MAX_LENGTH)
        : '';

    const setPayload: Partial<typeof formQuestions.$inferInsert> = {
      type: qType,
      title: cleanTitle,
      description: cleanDescription,
      required: isNonInputQuestionType(qType) ? false : Boolean(question.required),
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
      readOnlyTextSettings:
        qType === 'read_only_text'
          ? sanitizeReadOnlyTextSettings(question.readOnlyTextSettings)
          : null,
      contentBlockSettings:
        qType === 'content_block'
          ? sanitizeContentBlockSettings(question.contentBlockSettings)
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
    readOnlyTextSettings?: Partial<ReadOnlyTextSettings>;
    contentBlockSettings?: Partial<ContentBlockSettings>;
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
    const rawBaseTitle = typeof source.title === 'string' ? source.title.trim() : '';
    const cleanTitle = isNonInputQuestionType(qType)
      ? (rawBaseTitle ? `${rawBaseTitle} (Salinan)` : '').slice(0, QUESTION_TITLE_MAX_LENGTH)
      : `${rawBaseTitle || 'Pertanyaan'} (Salinan)`.slice(0, QUESTION_TITLE_MAX_LENGTH);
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
      required: isNonInputQuestionType(qType) ? false : Boolean(source.required),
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
      readOnlyTextSettings:
        qType === 'read_only_text' && source.readOnlyTextSettings
          ? sanitizeReadOnlyTextSettings(source.readOnlyTextSettings)
          : null,
      contentBlockSettings:
        qType === 'content_block' && source.contentBlockSettings
          ? sanitizeContentBlockSettings(source.contentBlockSettings)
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

async function recomputeFormResponseCountTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  formId: string,
): Promise<number> {
  const countRows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(submissions)
    .where(
      and(
        eq(submissions.formId, formId),
        sql`${submissions.approvalStatus} <> 'rejected'`,
      ),
    );
  const nextCount = Math.max(0, countRows[0]?.count ?? 0);
  await tx
    .update(forms)
    .set({
      responseCount: nextCount,
      updatedAt: new Date(),
    })
    .where(eq(forms.id, formId));
  return nextCount;
}

function sanitizeQuestionSnapshotsPayload(
  raw: unknown,
  nonInputIds?: Set<string>,
): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).filter((snap) => {
    if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return false;
    const rec = snap as Record<string, unknown>;
    if (typeof rec.type === 'string' && isNonInputQuestionType(rec.type)) {
      return false;
    }
    if (nonInputIds && typeof rec.id === 'string' && nonInputIds.has(rec.id)) {
      return false;
    }
    return true;
  });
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

      const activeCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(submissions)
        .where(
          and(
            eq(submissions.formId, liveForm.id),
            sql`${submissions.approvalStatus} <> 'rejected'`,
          ),
        );
      const currentActiveCount = Math.max(0, activeCountRows[0]?.count ?? 0);

      if (
        typeof liveForm.responseLimit === 'number' &&
        liveForm.responseLimit >= 1 &&
        currentActiveCount >= liveForm.responseLimit
      ) {
        throw new AppHttpError(400, 'Kuota pengisian formulir sudah penuh.');
      }

      const now = new Date();
      if (liveForm.submissionOpenAt && now.getTime() < liveForm.submissionOpenAt.getTime()) {
        throw new AppHttpError(
          400,
          `Formulir belum dibuka untuk pengiriman. Pengisian dibuka pada ${formatScheduleMessageDate(liveForm.submissionOpenAt)}.`,
        );
      }
      if (liveForm.submissionCloseAt && now.getTime() > liveForm.submissionCloseAt.getTime()) {
        throw new AppHttpError(
          400,
          `Waktu pengisian formulir telah berakhir pada ${formatScheduleMessageDate(liveForm.submissionCloseAt)}.`,
        );
      }

      const nonInputRows = await tx
        .select({ id: formQuestions.id })
        .from(formQuestions)
        .where(
          and(
            eq(formQuestions.formId, liveForm.id),
            inArray(formQuestions.type, ['read_only_text', 'content_block', 'separator']),
          ),
        );
      const nonInputIds = new Set(nonInputRows.map((r) => r.id));
      const filteredAnswers = { ...cleanAnswers };
      for (const qId of nonInputIds) {
        delete filteredAnswers[qId];
      }
      const cleanSnapshots = sanitizeQuestionSnapshotsPayload(
        input.questionSnapshots,
        nonInputIds,
      );

      let activeTargetId: string | null = null;
      if (liveForm.submissionTargetEnabled) {
        const activeTargetRows = await tx
          .select({ id: submissionTargets.id })
          .from(submissionTargets)
          .where(
            and(
              eq(submissionTargets.formId, liveForm.id),
              eq(submissionTargets.userId, input.userId),
              inArray(submissionTargets.status, ['in_progress', 'overdue']),
            ),
          )
          .orderBy(desc(submissionTargets.createdAt))
          .limit(1)
          .for('update');
        activeTargetId = activeTargetRows[0]?.id ?? null;
      }

      await tx.insert(submissions).values({
        id: submissionId,
        formId: liveForm.id,
        formTitle: liveForm.title.slice(0, FORM_TITLE_MAX_LENGTH),
        formOwnerId: liveForm.ownerId,
        formOwnerName: liveForm.ownerName.slice(0, 80),
        formVersion: liveForm.currentVersion,
        userId: input.userId,
        userName: cleanUserName,
        answers: filteredAnswers,
        questionSnapshots: cleanSnapshots,
        takeItemListId: null,
        takeItems: [],
        approvalStatus: 'pending',
        approvalNote: '',
        submissionTargetId: activeTargetId,
        submittedAt: now,
      });

      const targetOutcome = activeTargetId
        ? await reconcileSubmissionTargetProgressTx(tx, activeTargetId, now)
        : null;

      const newResponseCount = await recomputeFormResponseCountTx(tx, liveForm.id);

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
        submissionTargetId: activeTargetId,
        targetOutcome,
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

    if (txResult.targetOutcome) {
      void notifySubmissionTargetOutcome(txResult.targetOutcome);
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

    const formRows = await db
      .select({ approvementEnabled: forms.approvementEnabled })
      .from(forms)
      .where(eq(forms.id, sub.formId))
      .limit(1);

    return serializeSubmission(sub, Boolean(formRows[0]?.approvementEnabled));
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

    const formIds = Array.from(new Set(rows.map((r) => r.formId).filter(isSafeId)));
    const approvementMap = new Map<string, boolean>();
    if (formIds.length > 0) {
      const formRows = await db
        .select({ id: forms.id, approvementEnabled: forms.approvementEnabled })
        .from(forms)
        .where(inArray(forms.id, formIds));
      for (const f of formRows) {
        approvementMap.set(f.id, Boolean(f.approvementEnabled));
      }
    }

    return rows.map((row) =>
      serializeSubmission(row, approvementMap.get(row.formId) ?? false),
    );
  } catch (error) {
    console.error('Database query failed in listUserSubmissionsDb:', error);
    throw new Error('Gagal memuat riwayat pengisian formulir.', { cause: error });
  }
}

export async function getUserRevisionSubmissionForFormDb(
  formId: string,
  userId: string,
) {
  if (!isSafeId(formId) || !isSafeId(userId)) return null;
  try {
    const rows = await db
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.formId, formId),
          eq(submissions.userId, userId),
          eq(submissions.approvalStatus, 'revision'),
        ),
      )
      .orderBy(desc(submissions.submittedAt))
      .limit(1);

    const sub = rows[0];
    if (!sub) return null;

    const formRows = await db
      .select({ approvementEnabled: forms.approvementEnabled })
      .from(forms)
      .where(eq(forms.id, formId))
      .limit(1);

    return serializeSubmission(sub, Boolean(formRows[0]?.approvementEnabled));
  } catch (error) {
    console.error('Database query failed in getUserRevisionSubmissionForFormDb:', error);
    throw new Error('Gagal memeriksa status revisi pengisian.', { cause: error });
  }
}

export async function resubmitRevisionDb(input: {
  submissionId: string;
  userId: string;
  userName: string;
  answers: unknown;
  questionSnapshots: unknown;
}) {
  if (!isSafeId(input.submissionId)) {
    throw new AppHttpError(400, 'ID respons tidak valid.');
  }

  const cleanUserName = (input.userName.trim() || 'Pengguna').slice(0, 80);
  const cleanAnswers = sanitizeAnswersPayload(input.answers);

  try {
    const txResult = await db.transaction(async (tx) => {
      const subRows = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, input.submissionId))
        .for('update');

      const sub = subRows[0];
      if (!sub) {
        throw new AppHttpError(404, 'Respons tidak ditemukan.');
      }
      if (sub.userId !== input.userId) {
        throw new AppHttpError(403, 'Anda tidak memiliki izin merevisi respons ini.');
      }
      if (sub.approvalStatus !== 'revision') {
        throw new AppHttpError(
          400,
          'Respons ini tidak dalam status perlu revisi.',
        );
      }

      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, sub.formId))
        .for('update');

      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }
      if (form.isArchived || form.status === 'Draft') {
        throw new AppHttpError(
          400,
          'Formulir tidak tersedia untuk pengiriman revisi.',
        );
      }

      const nonInputRows = await tx
        .select({ id: formQuestions.id })
        .from(formQuestions)
        .where(
          and(
            eq(formQuestions.formId, form.id),
            inArray(formQuestions.type, ['read_only_text', 'content_block', 'separator']),
          ),
        );
      const nonInputIds = new Set(nonInputRows.map((r) => r.id));
      const filteredAnswers = { ...cleanAnswers };
      for (const qId of nonInputIds) {
        delete filteredAnswers[qId];
      }
      const cleanSnapshots = sanitizeQuestionSnapshotsPayload(
        input.questionSnapshots,
        nonInputIds,
      );

      const prevByRole = (sub.approvalByRole as ApprovementRole | null) ?? null;
      const prevByUid = sub.approvalByUid ?? null;
      const now = new Date();

      await tx
        .update(submissions)
        .set({
          userName: cleanUserName,
          answers: filteredAnswers,
          questionSnapshots: cleanSnapshots,
          approvalStatus: 'pending',
          approvalNote: '',
          approvalByRole: null,
          approvalByUid: null,
          approvalByName: null,
          approvalUpdatedAt: now,
          revisionSubmittedAt: now,
        })
        .where(eq(submissions.id, sub.id));

      return {
        submissionId: sub.id,
        formId: form.id,
        formOwnerId: form.ownerId,
        formTitle: form.title,
        batchGroupId: form.batchGroupId ?? null,
        userId: sub.userId,
        userName: cleanUserName,
        prevByRole,
        prevByUid,
      };
    });

    if (
      txResult.prevByRole === 'partner' &&
      txResult.prevByUid &&
      isSafeId(txResult.prevByUid)
    ) {
      const targetFormIds = [txResult.formId];
      if (txResult.batchGroupId && isSafeId(txResult.batchGroupId)) {
        targetFormIds.push(txResult.batchGroupId);
      }
      const shareRows = await db
        .select({
          formId: liveSheetShares.formId,
          partnerShareToken: liveSheetShares.partnerShareToken,
          partnerActive: liveSheetShares.partnerActive,
        })
        .from(liveSheetShares)
        .where(inArray(liveSheetShares.formId, targetFormIds));

      const matchedShare =
        shareRows.find(
          (r) => r.formId === txResult.formId && r.partnerActive && r.partnerShareToken,
        ) ??
        shareRows.find((r) => r.partnerActive && r.partnerShareToken);

      const partnerLink = matchedShare?.partnerShareToken
        ? `/share/${matchedShare.partnerShareToken}`
        : '/';

      void createNotificationDb({
        userId: txResult.prevByUid,
        category: 'approvement',
        title: 'Revisi jawaban dikirim ulang',
        message: `${txResult.userName} telah mengirim ulang revisi untuk "${txResult.formTitle}" dan menunggu review Anda.`,
        link: partnerLink,
      });
    } else {
      void createNotificationDb({
        userId: txResult.formOwnerId,
        category: 'approvement',
        title: 'Revisi jawaban dikirim ulang',
        message: `${txResult.userName} telah mengirim ulang revisi untuk "${txResult.formTitle}" dan menunggu review.`,
        link: `/forms/${txResult.formId}/sheet`,
      });
    }

    return txResult;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in resubmitRevisionDb:', error);
    throw new Error('Gagal mengirim ulang revisi jawaban.', { cause: error });
  }
}

export async function updateSubmissionApprovalDb(input: {
  submissionId: string;
  decision: unknown;
  note?: unknown;
  actorRole: ApprovementRole;
  actorUid?: string | null;
  actorName?: string | null;
  allowedFormIds?: Set<string>;
}) {
  if (!isSafeId(input.submissionId)) {
    throw new AppHttpError(400, 'ID respons tidak valid.');
  }
  if (
    typeof input.decision !== 'string' ||
    !VALID_APPROVAL_DECISIONS.has(input.decision as Exclude<ApprovalStatus, 'pending'>)
  ) {
    throw new AppHttpError(400, 'Status Approvement tidak valid.');
  }

  const decision = input.decision as Exclude<ApprovalStatus, 'pending'>;
  const cleanNote =
    typeof input.note === 'string' ? input.note.trim().slice(0, 500) : '';

  try {
    let resolvedActorName = (input.actorName ?? '').trim().slice(0, 80);
    if (
      (input.actorRole === 'owner' || input.actorRole === 'partner') &&
      !resolvedActorName &&
      input.actorUid &&
      isSafeId(input.actorUid)
    ) {
      const userRows = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.uid, input.actorUid))
        .limit(1);
      resolvedActorName = (userRows[0]?.name ?? '').trim().slice(0, 80);
    }

    const txResult = await db.transaction(async (tx) => {
      const subRows = await tx
        .select()
        .from(submissions)
        .where(eq(submissions.id, input.submissionId))
        .for('update');

      const sub = subRows[0];
      if (!sub) {
        throw new AppHttpError(404, 'Respons tidak ditemukan.');
      }
      if (input.allowedFormIds && !input.allowedFormIds.has(sub.formId)) {
        throw new AppHttpError(
          403,
          'Respons tidak termasuk dalam tautan Live Sheet ini.',
          'PERMISSION_DENIED',
        );
      }

      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, sub.formId))
        .for('update');

      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }
      if (!form.approvementEnabled) {
        throw new AppHttpError(
          400,
          'Fitur Approvement tidak diaktifkan pada formulir ini.',
        );
      }

      const allowedRoles = sanitizeApprovementRoles(form.approvementRoles);
      if (!allowedRoles.includes(input.actorRole)) {
        throw new AppHttpError(
          403,
          'Peran Anda tidak diizinkan melakukan Approvement pada formulir ini.',
          'PERMISSION_DENIED',
        );
      }

      if (input.actorRole === 'owner' && form.ownerId !== input.actorUid) {
        throw new AppHttpError(
          403,
          'Hanya pembuat formulir yang dapat melakukan Approvement sebagai Owner.',
          'PERMISSION_DENIED',
        );
      }
      if (
        input.actorRole === 'partner' &&
        (!input.actorUid || !isSafeId(input.actorUid))
      ) {
        throw new AppHttpError(
          401,
          'Silakan masuk untuk melakukan Approvement sebagai Partner.',
          'UNAUTHENTICATED',
        );
      }

      const finalActorName =
        input.actorRole === 'client'
          ? 'Klien'
          : input.actorRole === 'partner'
            ? resolvedActorName || 'Partner'
            : resolvedActorName || form.ownerName || 'Owner';

      const finalActorUid =
        input.actorRole === 'client' ? null : (input.actorUid ?? null);
      const now = new Date();

      const updatedRows = await tx
        .update(submissions)
        .set({
          approvalStatus: decision,
          approvalNote: cleanNote,
          approvalByRole: input.actorRole,
          approvalByUid: finalActorUid,
          approvalByName: finalActorName,
          approvalUpdatedAt: now,
        })
        .where(eq(submissions.id, sub.id))
        .returning();

      await recomputeFormResponseCountTx(tx, sub.formId);

      const targetOutcome = sub.submissionTargetId
        ? await reconcileSubmissionTargetProgressTx(tx, sub.submissionTargetId, now)
        : null;

      return {
        submission: serializeSubmission(updatedRows[0], true),
        formId: form.id,
        formTitle: form.title,
        formOwnerId: form.ownerId,
        respondentUid: sub.userId,
        respondentName: sub.userName,
        actorName: finalActorName,
        submissionTargetId: sub.submissionTargetId ?? null,
        targetOutcome,
      };
    });

    if (txResult.targetOutcome) {
      void notifySubmissionTargetOutcome(txResult.targetOutcome);
    }

    const actorPhrase =
      input.actorRole === 'client'
        ? 'Klien'
        : input.actorRole === 'partner'
          ? `Partner (${txResult.actorName})`
          : `Owner (${txResult.actorName})`;

    const decisionVerb =
      decision === 'approved'
        ? 'disetujui'
        : decision === 'revision'
          ? 'perlu revisi'
          : 'ditolak';

    const noteSuffix = cleanNote ? ` Catatan: "${cleanNote}"` : '';

    void createNotificationDb({
      userId: txResult.respondentUid,
      category: 'approvement',
      title:
        decision === 'approved'
          ? 'Pengiriman disetujui'
          : decision === 'revision'
            ? 'Pengiriman perlu revisi'
            : 'Pengiriman ditolak',
      message: `Jawaban Anda pada "${txResult.formTitle}" ditandai ${decisionVerb} oleh ${actorPhrase}.${noteSuffix}`,
      link:
        decision === 'revision'
          ? `/f/${txResult.formId}?revise=${txResult.submission.id}`
          : `/submitted/${txResult.submission.id}`,
    });

    if (
      input.actorRole !== 'owner' &&
      txResult.formOwnerId &&
      txResult.formOwnerId !== input.actorUid
    ) {
      void createNotificationDb({
        userId: txResult.formOwnerId,
        category: 'approvement',
        title: `Respons ${decisionVerb} oleh ${input.actorRole === 'client' ? 'Klien' : txResult.actorName}`,
        message: `Pengiriman dari ${txResult.respondentName} pada "${txResult.formTitle}" ditandai ${decisionVerb} oleh ${actorPhrase}.${noteSuffix}`,
        link: `/forms/${txResult.formId}/sheet`,
      });
    }

    return {
      submission: txResult.submission,
      formId: txResult.formId,
      formOwnerId: txResult.formOwnerId,
      respondentUid: txResult.respondentUid,
      submissionTargetId: txResult.submissionTargetId,
    };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    console.error('Database query failed in updateSubmissionApprovalDb:', error);
    throw new Error('Gagal memperbarui status Approvement.', { cause: error });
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

    const approvementEnabled = Boolean(formRows[0]?.approvementEnabled);
    return rows.map((row) => serializeSubmission(row, approvementEnabled));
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
        .select({ id: forms.id })
        .from(forms)
        .where(eq(forms.id, sub.formId))
        .for('update');

      if (formRows[0]) {
        await recomputeFormResponseCountTx(tx, sub.formId);
      }

      if (sub.submissionTargetId) {
        await reconcileSubmissionTargetProgressTx(tx, sub.submissionTargetId);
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
        submissionTargetId: sub.submissionTargetId ?? null,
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
