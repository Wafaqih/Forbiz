import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  AppHttpError,
  isAppHttpError,
  isSafeConnectionId,
  isSafeId,
  isTransientDbError,
  logDbError,
  sanitizeExternalUrl,
  sanitizeHttpOnlyUrl,
} from './errors.ts';
import { consumeFormQuotaTx } from './billing.ts';
import { db } from './index.ts';
import { createNotificationDb } from './notifications.ts';
import { getSystemFormPresetByKey } from '../config/formPresets.ts';
import { PLAN_DEFINITIONS } from '../config/plans.ts';
import {
  notifySubmissionTargetOutcome,
  reconcileSubmissionTargetProgressTx,
  syncAllTakeItemSubmissionTargetsForFormTx,
  type TargetProgressOutcome,
} from './submissionTargets.ts';
import {
  batchGroups,
  formDistributions,
  formQuestions,
  formTemplates,
  forms,
  liveSheetShares,
  sensitiveFileAccessLogs,
  submissionTargets,
  submissions,
  takeItemLists,
  takeItems,
  users,
  type FormTemplateQuestionSnapshot,
  type FormTemplateSettingsSnapshot,
} from './schema.ts';
import {
  hashVaultPassword,
  isSensitiveStoragePath,
  verifyVaultPassword,
} from '../lib/sensitiveVault.ts';
import type {
  ApprovalStatus,
  ApprovementRole,
  BatchGroupItem,
  ChoiceSettings,
  ConsentQuestionSettings,
  ContentBlockSettings,
  ContentBlockStep,
  ContentBlockVariant,
  DateQuestionSettings,
  FormStatus,
  MetricsFieldType,
  MetricsRowField,
  MetricsRowSettings,
  NumberMode,
  NumberQuestionSettings,
  QuestionType,
  ReadOnlyTextSettings,
  TeamChoiceSettings,
  TextDisplaySize,
  TextDisplayStyle,
  UploadSettings,
  WhatsAppQuestionSettings,
} from '../types/form.ts';
import type { SocialMediaQuestionSettings, SocialPlatform } from '../types/socialMedia.ts';
import type {
  DashboardPerformanceSummary,
  DashboardRoleSummary,
  DashboardTargetSummary,
} from '../types/dashboard.ts';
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
  'number',
  'date',
  'choice',
  'dropdown',
  'checkbox',
  'upload_file',
  'metrics_row',
  'consent',
  'whatsapp',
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
    perUserResponseLimit: row.perUserResponseLimit ?? null,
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
    hasSensitiveVaultPassword: Boolean(row.sensitiveVaultPasswordHash),
    sensitiveVaultUpdatedAt: row.sensitiveVaultUpdatedAt
      ? row.sensitiveVaultUpdatedAt.toISOString()
      : null,
    allowEditAnswers: Boolean(row.allowEditAnswers),
    bannerUrl: row.bannerUrl ?? '',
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
    ...(row.numberSettings ? { numberSettings: row.numberSettings as NumberQuestionSettings } : {}),
    ...(row.dateSettings ? { dateSettings: row.dateSettings as DateQuestionSettings } : {}),
    ...(row.metricsSettings ? { metricsSettings: row.metricsSettings as MetricsRowSettings } : {}),
    ...(row.consentSettings ? { consentSettings: row.consentSettings as ConsentQuestionSettings } : {}),
    ...(row.whatsappSettings ? { whatsappSettings: row.whatsappSettings as WhatsAppQuestionSettings } : {}),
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

export function sanitizeChoiceSettings(
  cs?: Partial<ChoiceSettings>,
  forceMultiple = false,
): ChoiceSettings {
  const rawOptions = Array.isArray(cs?.options) ? cs.options : [];
  const validOptions = rawOptions
    .map((opt) => (typeof opt === 'string' ? opt.trim().slice(0, CHOICE_OPTION_MAX_LENGTH) : ''))
    .filter((opt) => opt.length > 0)
    .slice(0, CHOICE_MAX_OPTIONS);

  return {
    allowMultiple: forceMultiple ? true : Boolean(cs?.allowMultiple),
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
  const allowMultiple = Boolean(us?.allowMultiple);
  const maxFiles = allowMultiple
    ? Math.min(10, Math.max(2, Math.round(Number(us?.maxFiles) || 5)))
    : undefined;

  return {
    acceptedTypes: filtered.length > 0 ? filtered : ['any'],
    maxSizeMB: clampedSize,
    isSensitive: Boolean(us?.isSensitive),
    ...(allowMultiple ? { allowMultiple: true, maxFiles } : {}),
  };
}

export function sanitizeNumberSettings(
  ns?: Partial<NumberQuestionSettings>,
): NumberQuestionSettings {
  const mode: NumberMode = ns?.mode === 'currency' ? 'currency' : 'number';
  const rawMin = ns?.min;
  const rawMax = ns?.max;
  const min =
    typeof rawMin === 'number' && Number.isFinite(rawMin)
      ? Math.max(-1_000_000_000_000, Math.min(1_000_000_000_000, rawMin))
      : null;
  let max =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.max(-1_000_000_000_000, Math.min(1_000_000_000_000, rawMax))
      : null;
  if (min !== null && max !== null && max < min) {
    max = min;
  }
  const allowDecimal = Boolean(ns?.allowDecimal);
  const unit =
    mode === 'number' && typeof ns?.unit === 'string'
      ? ns.unit.trim().slice(0, 24)
      : '';

  return {
    mode,
    min,
    max,
    allowDecimal,
    ...(unit ? { unit } : {}),
  };
}

export function sanitizeDateSettings(
  ds?: Partial<DateQuestionSettings>,
): DateQuestionSettings {
  return {
    includeTime: Boolean(ds?.includeTime),
  };
}

const VALID_METRICS_FIELD_TYPES = new Set<MetricsFieldType>([
  'text',
  'number',
  'currency',
]);

export function sanitizeMetricsSettings(
  ms?: Partial<MetricsRowSettings>,
): MetricsRowSettings {
  const rawFields = Array.isArray(ms?.fields) ? ms.fields : [];
  const seenIds = new Set<string>();
  const fields: MetricsRowField[] = [];

  for (let i = 0; i < rawFields.slice(0, 6).length; i += 1) {
    const item = rawFields[i];
    if (!item || typeof item !== 'object') continue;
    const rawId = typeof item.id === 'string' ? item.id.trim().slice(0, 48) : '';
    let fieldId = /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : `col_${i + 1}`;
    while (seenIds.has(fieldId)) {
      fieldId = `${fieldId}_${i + 1}`;
    }
    seenIds.add(fieldId);

    const label =
      (typeof item.label === 'string' ? item.label.trim() : '').slice(0, 80) ||
      `Metrik ${fields.length + 1}`;
    const type: MetricsFieldType = VALID_METRICS_FIELD_TYPES.has(
      item.type as MetricsFieldType,
    )
      ? (item.type as MetricsFieldType)
      : 'number';
    const unit =
      type !== 'currency' && typeof item.unit === 'string'
        ? item.unit.trim().slice(0, 20)
        : '';

    fields.push({
      id: fieldId,
      label,
      type,
      ...(unit ? { unit } : {}),
      required: Boolean(item.required),
    });
  }

  if (fields.length === 0) {
    fields.push(
      { id: 'metric_1', label: 'Target', type: 'number', required: false },
      { id: 'metric_2', label: 'Realisasi', type: 'number', required: false },
    );
  }

  return { fields };
}

export function sanitizeConsentSettings(
  cs?: Partial<ConsentQuestionSettings>,
): ConsentQuestionSettings {
  const statement =
    typeof cs?.statement === 'string' ? cs.statement.trim().slice(0, 1500) : '';
  const checkboxLabel =
    (typeof cs?.checkboxLabel === 'string' ? cs.checkboxLabel.trim() : '').slice(
      0,
      200,
    ) || 'Saya menyetujui pernyataan di atas';

  return {
    statement,
    checkboxLabel,
  };
}

export function sanitizeWhatsAppSettings(
  ws?: Partial<WhatsAppQuestionSettings>,
): WhatsAppQuestionSettings {
  const rawCode =
    typeof ws?.defaultCountryCode === 'string' ? ws.defaultCountryCode.trim() : '';
  const digits = rawCode.replace(/\D/g, '').slice(0, 4);
  return {
    defaultCountryCode: digits ? `+${digits}` : '+62',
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
    case 'number':
      return {
        title: 'Angka / Nominal',
        numberSettings: {
          mode: 'number' as NumberMode,
          min: null,
          max: null,
          allowDecimal: false,
        },
      };
    case 'date':
      return {
        title: 'Tanggal',
        dateSettings: {
          includeTime: false,
        },
      };
    case 'choice':
      return {
        title: 'Pertanyaan Pilihan',
        choiceSettings: {
          allowMultiple: false,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: true,
        },
      };
    case 'dropdown':
      return {
        title: 'Pilihan Dropdown',
        choiceSettings: {
          allowMultiple: false,
          options: ['Opsi 1', 'Opsi 2', 'Opsi 3'],
          allowOther: false,
        },
      };
    case 'checkbox':
      return {
        title: 'Pertanyaan Checkbox',
        choiceSettings: {
          allowMultiple: true,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: false,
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
    case 'metrics_row':
      return {
        title: 'Ringkasan Metrik',
        metricsSettings: {
          fields: [
            { id: 'metric_1', label: 'Target', type: 'number' as MetricsFieldType, required: false },
            { id: 'metric_2', label: 'Realisasi', type: 'number' as MetricsFieldType, required: false },
          ],
        },
      };
    case 'consent':
      return {
        title: 'Konfirmasi & Persetujuan',
        consentSettings: {
          statement: 'Saya menyatakan bahwa data yang saya kirimkan adalah benar dan dapat dipertanggungjawabkan.',
          checkboxLabel: 'Saya menyetujui pernyataan di atas',
        },
      };
    case 'whatsapp':
      return {
        title: 'Nomor WhatsApp',
        whatsappSettings: {
          defaultCountryCode: '+62',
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

let formQuotaColumnsEnsured = false;

export async function ensureFormQuotaColumnsDb(): Promise<void> {
  if (formQuotaColumnsEnsured) return;
  try {
    await db.execute(
      sql`CREATE TABLE IF NOT EXISTS forms (
        id text PRIMARY KEY,
        title text NOT NULL,
        description text NOT NULL DEFAULT '',
        owner_id text NOT NULL,
        owner_name text NOT NULL,
        status text NOT NULL DEFAULT 'Draft',
        is_archived boolean NOT NULL DEFAULT false,
        archived_at timestamp with time zone,
        current_version integer NOT NULL DEFAULT 1,
        response_count integer NOT NULL DEFAULT 0,
        response_limit integer,
        per_user_response_limit integer,
        take_item_list_id text,
        take_item_list_title text,
        batch_group_id text,
        batch_number integer,
        fee integer NOT NULL DEFAULT 0,
        submission_open_at timestamp with time zone,
        submission_close_at timestamp with time zone,
        approvement_enabled boolean NOT NULL DEFAULT false,
        approvement_roles jsonb NOT NULL DEFAULT '["owner"]'::jsonb,
        submission_target_enabled boolean NOT NULL DEFAULT false,
        submission_target_description text NOT NULL DEFAULT '',
        submission_target_deadline_enabled boolean NOT NULL DEFAULT false,
        submission_target_deadline_mode text NOT NULL DEFAULT 'respondent',
        submission_target_fixed_deadline_at timestamp with time zone,
        sensitive_vault_password_hash text,
        sensitive_vault_version integer NOT NULL DEFAULT 1,
        sensitive_vault_updated_at timestamp with time zone,
        allow_edit_answers boolean NOT NULL DEFAULT false,
        banner_url text NOT NULL DEFAULT '',
        published_at timestamp with time zone,
        created_at timestamp with time zone NOT NULL DEFAULT now(),
        updated_at timestamp with time zone NOT NULL DEFAULT now()
      )`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS current_version integer NOT NULL DEFAULT 1`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS response_count integer NOT NULL DEFAULT 0`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS response_limit integer`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS per_user_response_limit integer`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS take_item_list_id text`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS take_item_list_title text`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS batch_group_id text`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS batch_number integer`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS fee integer NOT NULL DEFAULT 0`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_open_at timestamp with time zone`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_close_at timestamp with time zone`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS approvement_enabled boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS approvement_roles jsonb NOT NULL DEFAULT '["owner"]'::jsonb`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_target_enabled boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_target_description text NOT NULL DEFAULT ''`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_target_deadline_enabled boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_target_deadline_mode text NOT NULL DEFAULT 'respondent'`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS submission_target_fixed_deadline_at timestamp with time zone`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS sensitive_vault_password_hash text`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS sensitive_vault_version integer NOT NULL DEFAULT 1`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS sensitive_vault_updated_at timestamp with time zone`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS allow_edit_answers boolean NOT NULL DEFAULT false`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS banner_url text NOT NULL DEFAULT ''`,
    );
    await db.execute(
      sql`ALTER TABLE forms ADD COLUMN IF NOT EXISTS published_at timestamp with time zone`,
    );
    formQuotaColumnsEnsured = true;
  } catch (err) {
    if (isTransientDbError(err)) return;
    formQuotaColumnsEnsured = true;
  }
}

export async function listUserFormsDb(
  ownerId: string,
  limitCount?: number,
  options?: { excludeArchived?: boolean },
) {
  try {
    await ensureFormQuotaColumnsDb();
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
    if (isTransientDbError(error) || String(error).includes('Connection terminated') || String(error).includes('ECONNREFUSED') || String(error).includes('not running')) {
      return [];
    }
    logDbError('listUserFormsDb', error);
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
    await ensureFormQuotaColumnsDb();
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
    logDbError('createDraftFormDb', error);
    throw new Error('Gagal membuat draf formulir.', { cause: error });
  }
}

export async function getFormByIdDb(formId: string) {
  if (!isSafeId(formId)) return null;
  try {
    await ensureFormQuotaColumnsDb();
    const rows = await db.select().from(forms).where(eq(forms.id, formId)).limit(1);
    return rows[0] ? serializeFormSummary(rows[0]) : null;
  } catch (error) {
    logDbError('getFormByIdDb', error);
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
    logDbError('listFormQuestionsDb', error);
    throw new Error('Gagal memuat daftar pertanyaan formulir.', { cause: error });
  }
}

export async function updateFormMetadataDb(
  formId: string,
  ownerId: string,
  input: { title?: unknown; description?: unknown; bannerUrl?: unknown; nextVersion?: unknown },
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

    if (typeof input.bannerUrl === 'string') {
      const trimmed = input.bannerUrl.trim();
      if (isValidContentBlockImageUrl(trimmed) || trimmed === '') {
        setValues.bannerUrl = trimmed;
      }
    }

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
    logDbError('updateFormMetadataDb', error);
    throw new Error('Gagal menyimpan detail formulir.', { cause: error });
  }
}

export async function updateFormResponseLimitDb(
  formId: string,
  ownerId: string,
  responseLimit?: number | null,
  perUserResponseLimit?: number | null,
) {
  try {
    await ensureFormQuotaColumnsDb();
    await assertFormEditable(formId, ownerId);
    const patch: {
      responseLimit?: number | null;
      perUserResponseLimit?: number | null;
      updatedAt: Date;
    } = {
      updatedAt: new Date(),
    };

    if (responseLimit !== undefined) {
      patch.responseLimit =
        responseLimit === null
          ? null
          : Math.min(FORM_RESPONSE_LIMIT_MAX, Math.max(1, Math.round(responseLimit)));
    }

    if (perUserResponseLimit !== undefined) {
      patch.perUserResponseLimit =
        perUserResponseLimit === null
          ? null
          : Math.min(
              FORM_RESPONSE_LIMIT_MAX,
              Math.max(1, Math.round(perUserResponseLimit)),
            );
    }

    await db
      .update(forms)
      .set(patch)
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateFormResponseLimitDb', error);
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
    logDbError('updateFormScheduleDb', error);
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
    logDbError('updateFormApprovementDb', error);
    throw new Error('Gagal memperbarui pengaturan Approvement formulir.', {
      cause: error,
    });
  }
}

export async function updateFormEditAnswersDb(
  formId: string,
  ownerId: string,
  allowEditAnswers: boolean,
) {
  try {
    await assertFormEditable(formId, ownerId);
    await db
      .update(forms)
      .set({
        allowEditAnswers: Boolean(allowEditAnswers),
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateFormEditAnswersDb', error);
    throw new Error('Gagal memperbarui pengaturan edit jawaban formulir.', {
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

    const outcomes: TargetProgressOutcome[] = [];
    await db.transaction(async (tx) => {
      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, formId))
        .for('update');
      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }

      const now = new Date();
      await tx
        .update(forms)
        .set({
          takeItemListId: cleanListId,
          takeItemListTitle: cleanListId ? cleanTitle : null,
          updatedAt: now,
        })
        .where(eq(forms.id, formId));

      if (
        cleanListId &&
        form.status === 'Published' &&
        !form.isArchived &&
        form.submissionTargetEnabled
      ) {
        const syncOutcomes = await syncAllTakeItemSubmissionTargetsForFormTx(
          tx,
          {
            ...form,
            takeItemListId: cleanListId,
            takeItemListTitle: cleanTitle,
          },
          now,
        );
        outcomes.push(...syncOutcomes);
      }
    });

    await Promise.all(outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)));
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateFormTakeItemConfigDb', error);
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
    logDbError('getFormPrivateFeeDb', error);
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
    logDbError('updateFormPrivateFeeDb', error);
    throw new Error('Gagal menyimpan fee formulir.', { cause: error });
  }
}

export async function publishFormDb(formId: string, ownerId: string) {
  try {
    const ownedForm = await assertFormEditable(formId, ownerId);
    const qRows = await db
      .select({
        type: formQuestions.type,
        uploadSettings: formQuestions.uploadSettings,
      })
      .from(formQuestions)
      .where(eq(formQuestions.formId, formId));

    const hasSensitiveQuestion = qRows.some(
      (q) =>
        q.type === 'upload_file' &&
        Boolean((q.uploadSettings as UploadSettings | null)?.isSensitive),
    );
    if (hasSensitiveQuestion && !ownedForm.sensitiveVaultPasswordHash) {
      throw new AppHttpError(
        400,
        'Formulir memiliki komponen Sensitif Content. Atur Password Brankas terlebih dahulu sebelum menerbitkan.',
      );
    }

    const outcomes: TargetProgressOutcome[] = [];
    const batchGroupId = await db.transaction(async (tx) => {
      const formRows = await tx
        .select()
        .from(forms)
        .where(eq(forms.id, formId))
        .for('update');
      const form = formRows[0];
      if (!form) {
        throw new AppHttpError(404, 'Formulir tidak ditemukan.');
      }

      const now = new Date();
      const publishedAt = form.publishedAt ?? now;
      await tx
        .update(forms)
        .set({
          status: 'Published',
          publishedAt,
          updatedAt: now,
        })
        .where(eq(forms.id, formId));

      if (!form.isArchived && form.submissionTargetEnabled && form.takeItemListId) {
        const syncOutcomes = await syncAllTakeItemSubmissionTargetsForFormTx(
          tx,
          {
            ...form,
            status: 'Published',
            publishedAt,
          },
          now,
        );
        outcomes.push(...syncOutcomes);
      }

      return form.batchGroupId ?? null;
    });

    await Promise.all(outcomes.map((outcome) => notifySubmissionTargetOutcome(outcome)));
    return batchGroupId;
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('publishFormDb', error);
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
    logDbError('closeFormDb', error);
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
    logDbError('setFormArchivedDb', error);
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
    logDbError('setBatchGroupArchivedDb', error);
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
    logDbError('getBatchGroupDb', error);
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
        perUserResponseLimit: sourceForm.perUserResponseLimit ?? null,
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
        sensitiveVaultPasswordHash: sourceForm.sensitiveVaultPasswordHash ?? null,
        sensitiveVaultVersion: sourceForm.sensitiveVaultVersion ?? 1,
        sensitiveVaultUpdatedAt: sourceForm.sensitiveVaultUpdatedAt ?? null,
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
            numberSettings: q.numberSettings ?? null,
            dateSettings: q.dateSettings ?? null,
            metricsSettings: q.metricsSettings ?? null,
            consentSettings: q.consentSettings ?? null,
            whatsappSettings: q.whatsappSettings ?? null,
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
    logDbError('createFormBatchDb', error);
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
    logDbError('updateBatchGroupTitleDb', error);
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
    logDbError('deleteFormWithQuestionsDb', error);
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
      numberSettings: 'numberSettings' in defaults ? defaults.numberSettings ?? null : null,
      dateSettings: 'dateSettings' in defaults ? defaults.dateSettings ?? null : null,
      metricsSettings: 'metricsSettings' in defaults ? defaults.metricsSettings ?? null : null,
      consentSettings: 'consentSettings' in defaults ? defaults.consentSettings ?? null : null,
      whatsappSettings: 'whatsappSettings' in defaults ? defaults.whatsappSettings ?? null : null,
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
    logDbError('addFormQuestionDb', error);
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
    numberSettings?: Partial<NumberQuestionSettings>;
    dateSettings?: Partial<DateQuestionSettings>;
    metricsSettings?: Partial<MetricsRowSettings>;
    consentSettings?: Partial<ConsentQuestionSettings>;
    whatsappSettings?: Partial<WhatsAppQuestionSettings>;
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
        qType === 'choice' || qType === 'dropdown' || qType === 'checkbox'
          ? sanitizeChoiceSettings(
              qType === 'dropdown'
                ? { ...question.choiceSettings, allowMultiple: false }
                : question.choiceSettings,
              qType === 'checkbox',
            )
          : null,
      uploadSettings:
        qType === 'upload_file' ? sanitizeUploadSettings(question.uploadSettings) : null,
      numberSettings:
        qType === 'number' ? sanitizeNumberSettings(question.numberSettings) : null,
      dateSettings:
        qType === 'date' ? sanitizeDateSettings(question.dateSettings) : null,
      metricsSettings:
        qType === 'metrics_row' ? sanitizeMetricsSettings(question.metricsSettings) : null,
      consentSettings:
        qType === 'consent' ? sanitizeConsentSettings(question.consentSettings) : null,
      whatsappSettings:
        qType === 'whatsapp' ? sanitizeWhatsAppSettings(question.whatsappSettings) : null,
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
    logDbError('saveFormQuestionDb', error);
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
    numberSettings?: Partial<NumberQuestionSettings>;
    dateSettings?: Partial<DateQuestionSettings>;
    metricsSettings?: Partial<MetricsRowSettings>;
    consentSettings?: Partial<ConsentQuestionSettings>;
    whatsappSettings?: Partial<WhatsAppQuestionSettings>;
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
        (qType === 'choice' || qType === 'dropdown' || qType === 'checkbox') && source.choiceSettings
          ? sanitizeChoiceSettings(
              qType === 'dropdown'
                ? { ...source.choiceSettings, allowMultiple: false }
                : source.choiceSettings,
              qType === 'checkbox',
            )
          : null,
      uploadSettings:
        qType === 'upload_file' && source.uploadSettings
          ? sanitizeUploadSettings(source.uploadSettings)
          : null,
      numberSettings:
        qType === 'number'
          ? sanitizeNumberSettings(source.numberSettings)
          : null,
      dateSettings:
        qType === 'date'
          ? sanitizeDateSettings(source.dateSettings)
          : null,
      metricsSettings:
        qType === 'metrics_row'
          ? sanitizeMetricsSettings(source.metricsSettings)
          : null,
      consentSettings:
        qType === 'consent'
          ? sanitizeConsentSettings(source.consentSettings)
          : null,
      whatsappSettings:
        qType === 'whatsapp'
          ? sanitizeWhatsAppSettings(source.whatsappSettings)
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
    logDbError('duplicateFormQuestionDb', error);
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
    logDbError('deleteFormQuestionDb', error);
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
    logDbError('reorderFormQuestionsDb', error);
    throw new Error('Gagal mengubah urutan pertanyaan.', { cause: error });
  }
}

// ============================================================================
// Submissions
// ============================================================================

export async function getSensitiveQuestionIdsForFormDb(formId: string): Promise<Set<string>> {
  if (!isSafeId(formId)) return new Set();
  const rows = await db
    .select({
      id: formQuestions.id,
      type: formQuestions.type,
      uploadSettings: formQuestions.uploadSettings,
    })
    .from(formQuestions)
    .where(eq(formQuestions.formId, formId));

  const ids = new Set<string>();
  for (const row of rows) {
    if (
      row.type === 'upload_file' &&
      Boolean((row.uploadSettings as UploadSettings | null)?.isSensitive)
    ) {
      ids.add(row.id);
    }
  }
  return ids;
}

function maskSingleSensitiveFileObject(
  obj: Record<string, unknown>,
  key: string,
  sensitiveQuestionIds?: Set<string>,
): Record<string, unknown> | null {
  const isFileLike =
    'downloadURL' in obj || 'isSensitive' in obj || 'storagePath' in obj;
  if (!isFileLike) return null;
  const isSensitive =
    isSensitiveStoragePath(obj.storagePath) ||
    obj.isSensitive === true ||
    Boolean(sensitiveQuestionIds?.has(key));
  if (!isSensitive) return null;
  return {
    fileName: String(obj.fileName ?? 'file-sensitif').slice(0, 200),
    fileSize: Math.max(0, Math.round(Number(obj.fileSize) || 0)),
    contentType: String(obj.contentType ?? 'application/octet-stream').slice(0, 120),
    storagePath: '',
    downloadURL: '',
    isSensitive: true,
    locked: true,
    ...(obj.storageProvider === 'r2' || obj.storageProvider === 'vault'
      ? { storageProvider: obj.storageProvider }
      : {}),
  };
}

export function maskSensitiveAnswersMap(
  answers: Record<string, unknown>,
  sensitiveQuestionIds?: Set<string>,
): Record<string, unknown> {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return {};
  }
  const masked: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(answers)) {
    if (Array.isArray(val)) {
      const hasFileObjects = val.some(
        (item) =>
          item &&
          typeof item === 'object' &&
          !Array.isArray(item) &&
          ('downloadURL' in item || 'isSensitive' in item || 'storagePath' in item),
      );
      if (hasFileObjects) {
        masked[key] = val.map((item) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const obj = item as Record<string, unknown>;
            return maskSingleSensitiveFileObject(obj, key, sensitiveQuestionIds) ?? obj;
          }
          return item;
        });
        continue;
      }
    }
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const obj = val as Record<string, unknown>;
      const maskedObj = maskSingleSensitiveFileObject(obj, key, sensitiveQuestionIds);
      if (maskedObj) {
        masked[key] = maskedObj;
        continue;
      }
    }
    masked[key] = val;
  }
  return masked;
}

function serializeSubmissionMasked(
  row: typeof submissions.$inferSelect,
  approvementEnabled: boolean | undefined,
  sensitiveQuestionIds?: Set<string>,
) {
  const base = serializeSubmission(row, approvementEnabled);
  return {
    ...base,
    answers: maskSensitiveAnswersMap(base.answers, sensitiveQuestionIds),
  };
}

function sanitizeSingleFilePayload(
  fileAns: Record<string, unknown>,
  key: string,
  fileIndex: number | undefined,
  ctx?: {
    formId: string;
    submissionId: string;
    sensitiveQuestionIds: Set<string>;
    existingAnswers?: Record<string, unknown>;
  },
): Record<string, unknown> | null {
  const rawStoragePath = String(fileAns.storagePath ?? '').trim().slice(0, 300);
  const isSensitiveQuestion = Boolean(ctx?.sensitiveQuestionIds.has(key));
  const isSensitivePayload =
    isSensitiveQuestion ||
    fileAns.isSensitive === true ||
    isSensitiveStoragePath(rawStoragePath);

  if (isSensitivePayload) {
    if (!rawStoragePath && ctx?.existingAnswers) {
      const existingVal = ctx.existingAnswers[key];
      if (Array.isArray(existingVal)) {
        const matchExisting =
          (typeof fileIndex === 'number' &&
          existingVal[fileIndex] &&
          typeof existingVal[fileIndex] === 'object'
            ? existingVal[fileIndex]
            : existingVal.find(
                (item) =>
                  item &&
                  typeof item === 'object' &&
                  String((item as Record<string, unknown>).fileName ?? '') ===
                    String(fileAns.fileName ?? ''),
              )) as Record<string, unknown> | undefined;
        if (matchExisting && isSensitiveStoragePath(matchExisting.storagePath)) {
          return matchExisting;
        }
      } else if (
        existingVal &&
        typeof existingVal === 'object' &&
        !Array.isArray(existingVal) &&
        isSensitiveStoragePath((existingVal as Record<string, unknown>).storagePath)
      ) {
        return existingVal as Record<string, unknown>;
      }
    }

    if (!rawStoragePath) {
      return null;
    }

    const expectedPrefix = ctx
      ? `sensitive:sensitive/forms/${ctx.formId}/${ctx.submissionId}/`
      : 'sensitive:sensitive/forms/';
    if (
      !isSensitiveStoragePath(rawStoragePath) ||
      !rawStoragePath.startsWith(expectedPrefix)
    ) {
      throw new AppHttpError(400, 'Referensi sensitif content tidak valid.');
    }

    return {
      fileName: String(fileAns.fileName ?? 'file-sensitif').slice(0, 200),
      fileSize: Math.max(0, Math.round(Number(fileAns.fileSize) || 0)),
      contentType: String(fileAns.contentType ?? 'application/octet-stream').slice(0, 120),
      storagePath: rawStoragePath,
      downloadURL: '',
      isSensitive: true,
      storageProvider: fileAns.storageProvider === 'r2' ? 'r2' : 'vault',
    };
  }

  return {
    fileName: String(fileAns.fileName ?? 'file').slice(0, 200),
    fileSize: Math.max(0, Math.round(Number(fileAns.fileSize) || 0)),
    contentType: String(fileAns.contentType ?? 'application/octet-stream').slice(0, 120),
    storagePath: rawStoragePath,
    downloadURL: sanitizeHttpOnlyUrl(fileAns.downloadURL),
  };
}

function sanitizeAnswersPayload(
  raw: unknown,
  ctx?: {
    formId: string;
    submissionId: string;
    sensitiveQuestionIds: Set<string>;
    existingAnswers?: Record<string, unknown>;
  },
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 100)) {
    if (!key) continue;

    if (Array.isArray(value)) {
      const looksLikeFileArray =
        value.length > 0 &&
        value.every(
          (item) =>
            item &&
            typeof item === 'object' &&
            !Array.isArray(item) &&
            ('downloadURL' in item || 'isSensitive' in item || 'storagePath' in item),
        );
      if (looksLikeFileArray) {
        const sanitizedList: Record<string, unknown>[] = [];
        for (let idx = 0; idx < value.slice(0, 10).length; idx += 1) {
          const item = value[idx] as Record<string, unknown>;
          const cleanFile = sanitizeSingleFilePayload(item, key, idx, ctx);
          if (cleanFile) sanitizedList.push(cleanFile);
        }
        if (sanitizedList.length > 0) {
          clean[key] = sanitizedList;
        }
        continue;
      }
      // String array (e.g., checkbox options)
      clean[key] = value
        .slice(0, 50)
        .map((v) => String(v ?? '').slice(0, 300));
      continue;
    }

    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      ('downloadURL' in value || 'isSensitive' in value)
    ) {
      const cleanFile = sanitizeSingleFilePayload(
        value as Record<string, unknown>,
        key,
        undefined,
        ctx,
      );
      if (cleanFile) {
        clean[key] = cleanFile;
      }
    } else if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (value as { kind?: unknown }).kind === 'metrics_row'
    ) {
      const rawMetrics = value as { values?: unknown };
      const rawValues =
        rawMetrics.values && typeof rawMetrics.values === 'object' && !Array.isArray(rawMetrics.values)
          ? (rawMetrics.values as Record<string, unknown>)
          : {};
      const cleanValues: Record<string, string | number> = {};
      for (const [colKey, colVal] of Object.entries(rawValues).slice(0, 10)) {
        const safeColKey = colKey.trim().slice(0, 64);
        if (!safeColKey) continue;
        if (typeof colVal === 'number' && Number.isFinite(colVal)) {
          cleanValues[safeColKey] = colVal;
        } else if (typeof colVal === 'string') {
          const trimmed = colVal.trim().slice(0, 500);
          if (trimmed !== '') {
            cleanValues[safeColKey] = trimmed;
          }
        }
      }
      clean[key] = {
        kind: 'metrics_row',
        values: cleanValues,
      };
    } else if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (value as { kind?: unknown }).kind === 'consent'
    ) {
      const rawConsent = value as { agreed?: unknown; agreedAt?: unknown };
      const agreed = Boolean(rawConsent.agreed);
      clean[key] = {
        kind: 'consent',
        agreed,
        ...(agreed && typeof rawConsent.agreedAt === 'string' && rawConsent.agreedAt
          ? { agreedAt: rawConsent.agreedAt.slice(0, 40) }
          : {}),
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
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        clean[key] = value;
      }
    } else if (typeof value === 'string') {
      clean[key] = value.slice(0, 10000);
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

  try {
    await ensureFormQuotaColumnsDb();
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

      if (
        typeof liveForm.perUserResponseLimit === 'number' &&
        liveForm.perUserResponseLimit >= 1
      ) {
        const userCountRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(submissions)
          .where(
            and(
              eq(submissions.formId, liveForm.id),
              eq(submissions.userId, input.userId),
              sql`${submissions.approvalStatus} <> 'rejected'`,
            ),
          );
        const userActiveCount = Math.max(0, userCountRows[0]?.count ?? 0);
        if (userActiveCount >= liveForm.perUserResponseLimit) {
          throw new AppHttpError(
            400,
            `Anda telah mencapai batas maksimal pengisian (${liveForm.perUserResponseLimit} kali) untuk formulir ini.`,
          );
        }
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

      const formQRows = await tx
        .select({
          id: formQuestions.id,
          type: formQuestions.type,
          uploadSettings: formQuestions.uploadSettings,
        })
        .from(formQuestions)
        .where(eq(formQuestions.formId, liveForm.id));

      const nonInputIds = new Set<string>();
      const sensitiveQuestionIds = new Set<string>();
      for (const r of formQRows) {
        if (isNonInputQuestionType(r.type)) {
          nonInputIds.add(r.id);
        }
        if (
          r.type === 'upload_file' &&
          Boolean((r.uploadSettings as UploadSettings | null)?.isSensitive)
        ) {
          sensitiveQuestionIds.add(r.id);
        }
      }

      const cleanAnswers = sanitizeAnswersPayload(input.answers, {
        formId: liveForm.id,
        submissionId,
        sensitiveQuestionIds,
      });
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
    logDbError('submitFormResponseDb', error);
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

    const sensitiveQuestionIds = await getSensitiveQuestionIdsForFormDb(sub.formId);
    return serializeSubmissionMasked(
      sub,
      Boolean(formRows[0]?.approvementEnabled),
      sensitiveQuestionIds,
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getSubmissionByIdDb', error);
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
    const sensitiveByForm = new Map<string, Set<string>>();
    if (formIds.length > 0) {
      const [formRows, sensitiveQuestionRows] = await Promise.all([
        db
          .select({ id: forms.id, approvementEnabled: forms.approvementEnabled })
          .from(forms)
          .where(inArray(forms.id, formIds)),
        db
          .select({
            id: formQuestions.id,
            formId: formQuestions.formId,
            type: formQuestions.type,
            uploadSettings: formQuestions.uploadSettings,
          })
          .from(formQuestions)
          .where(inArray(formQuestions.formId, formIds)),
      ]);
      for (const f of formRows) {
        approvementMap.set(f.id, Boolean(f.approvementEnabled));
      }
      for (const q of sensitiveQuestionRows) {
        if (
          q.type === 'upload_file' &&
          Boolean((q.uploadSettings as UploadSettings | null)?.isSensitive)
        ) {
          let set = sensitiveByForm.get(q.formId);
          if (!set) {
            set = new Set();
            sensitiveByForm.set(q.formId, set);
          }
          set.add(q.id);
        }
      }
    }

    return rows.map((row) =>
      serializeSubmissionMasked(
        row,
        approvementMap.get(row.formId) ?? false,
        sensitiveByForm.get(row.formId),
      ),
    );
  } catch (error) {
    logDbError('listUserSubmissionsDb', error);
    throw new Error('Gagal memuat riwayat pengisian formulir.', { cause: error });
  }
}

export async function getUserRevisionSubmissionForFormDb(
  formId: string,
  userId: string,
) {
  if (!isSafeId(formId) || !isSafeId(userId)) return null;
  try {
    const [formRows, sensitiveQuestionIds] = await Promise.all([
      db
        .select({
          approvementEnabled: forms.approvementEnabled,
          allowEditAnswers: forms.allowEditAnswers,
        })
        .from(forms)
        .where(eq(forms.id, formId))
        .limit(1),
      getSensitiveQuestionIdsForFormDb(formId),
    ]);

    const allowEdit = Boolean(formRows[0]?.allowEditAnswers);
    const condition = allowEdit
      ? and(eq(submissions.formId, formId), eq(submissions.userId, userId))
      : and(
          eq(submissions.formId, formId),
          eq(submissions.userId, userId),
          eq(submissions.approvalStatus, 'revision'),
        );

    const rows = await db
      .select()
      .from(submissions)
      .where(condition)
      .orderBy(desc(submissions.submittedAt))
      .limit(1);

    const sub = rows[0];
    if (!sub) return null;

    return serializeSubmissionMasked(
      sub,
      Boolean(formRows[0]?.approvementEnabled),
      sensitiveQuestionIds,
    );
  } catch (error) {
    logDbError('getUserRevisionSubmissionForFormDb', error);
    throw new Error('Gagal memeriksa status revisi pengisian.', { cause: error });
  }
}

export async function getUserFormSubmissionCountDb(
  formId: string,
  userId: string,
): Promise<number> {
  if (!isSafeId(formId) || !isSafeId(userId)) return 0;
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(submissions)
      .where(
        and(
          eq(submissions.formId, formId),
          eq(submissions.userId, userId),
          sql`${submissions.approvalStatus} <> 'rejected'`,
        ),
      );
    return Math.max(0, rows[0]?.count ?? 0);
  } catch (error) {
    logDbError('getUserFormSubmissionCountDb', error);
    throw new Error('Gagal memeriksa jumlah pengisian pengguna.', { cause: error });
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

      const formQRows = await tx
        .select({
          id: formQuestions.id,
          type: formQuestions.type,
          uploadSettings: formQuestions.uploadSettings,
        })
        .from(formQuestions)
        .where(eq(formQuestions.formId, form.id));

      const nonInputIds = new Set<string>();
      const sensitiveQuestionIds = new Set<string>();
      for (const r of formQRows) {
        if (isNonInputQuestionType(r.type)) {
          nonInputIds.add(r.id);
        }
        if (
          r.type === 'upload_file' &&
          Boolean((r.uploadSettings as UploadSettings | null)?.isSensitive)
        ) {
          sensitiveQuestionIds.add(r.id);
        }
      }

      const cleanAnswers = sanitizeAnswersPayload(input.answers, {
        formId: form.id,
        submissionId: sub.id,
        sensitiveQuestionIds,
        existingAnswers: (sub.answers as Record<string, unknown>) ?? {},
      });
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
    logDbError('resubmitRevisionDb', error);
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
        submission: serializeSubmissionMasked(
          updatedRows[0],
          true,
          await getSensitiveQuestionIdsForFormDb(form.id),
        ),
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
    logDbError('updateSubmissionApprovalDb', error);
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

    const [rows, sensitiveQuestionIds] = await Promise.all([
      db
        .select()
        .from(submissions)
        .where(
          and(eq(submissions.formId, formId), eq(submissions.formOwnerId, ownerId)),
        )
        .orderBy(desc(submissions.submittedAt)),
      getSensitiveQuestionIdsForFormDb(formId),
    ]);

    const approvementEnabled = Boolean(formRows[0]?.approvementEnabled);
    return rows.map((row) =>
      serializeSubmissionMasked(row, approvementEnabled, sensitiveQuestionIds),
    );
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('listFormSubmissionsDb', error);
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
    logDbError('deleteFormSubmissionDb', error);
    throw new Error('Gagal menghapus respons formulir.', { cause: error });
  }
}

// ============================================================================
// Sensitif File Vault & Access Audit
// ============================================================================

export async function getUploadQuestionForFormUploadDb(
  formId: string,
  questionId: string,
  callerUid: string,
): Promise<{ uploadSettings: UploadSettings }> {
  if (!isSafeId(formId) || !isSafeId(questionId)) {
    throw new AppHttpError(400, 'ID formulir atau pertanyaan tidak valid.');
  }
  try {
    const formRows = await db
      .select()
      .from(forms)
      .where(eq(forms.id, formId))
      .limit(1);

    const form = formRows[0];
    if (!form || form.isArchived) {
      throw new AppHttpError(404, 'Formulir tidak ditemukan atau tidak aktif.');
    }

    let canUpload = form.status === 'Published';
    if (!canUpload && form.status === 'Closed') {
      const revisionRows = await db
        .select({ id: submissions.id })
        .from(submissions)
        .where(
          and(
            eq(submissions.formId, formId),
            eq(submissions.userId, callerUid),
            eq(submissions.approvalStatus, 'revision'),
          ),
        )
        .limit(1);
      canUpload = Boolean(revisionRows[0]);
    }
    if (!canUpload) {
      throw new AppHttpError(400, 'Formulir belum dibuka atau tidak menerima unggahan.');
    }

    const qRows = await db
      .select()
      .from(formQuestions)
      .where(
        and(eq(formQuestions.id, questionId), eq(formQuestions.formId, formId)),
      )
      .limit(1);

    const q = qRows[0];
    if (!q || q.type !== 'upload_file') {
      throw new AppHttpError(400, 'Komponen unggah file tidak ditemukan.');
    }
    const settings = sanitizeUploadSettings(
      (q.uploadSettings as Partial<UploadSettings> | null) ?? undefined,
    );
    if (!settings.isSensitive) {
      throw new AppHttpError(400, 'Komponen ini bukan berstatus Sensitif Content.');
    }

    return { uploadSettings: settings };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getUploadQuestionForFormUploadDb', error);
    throw new Error('Gagal memverifikasi komponen unggah sensitif.', { cause: error });
  }
}

export async function recordSensitiveFileAccessLogDb(input: {
  formId: string;
  submissionId?: string | null;
  questionId?: string | null;
  fileName?: string;
  actorUid: string;
  actorEmail?: string;
  action: 'view' | 'download' | 'unlock_failed' | 'password_set' | 'password_reset';
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  if (!isSafeId(input.formId) || !isSafeId(input.actorUid)) return;
  try {
    await db.insert(sensitiveFileAccessLogs).values({
      id: generateId(),
      formId: input.formId,
      submissionId: input.submissionId && isSafeId(input.submissionId) ? input.submissionId : '',
      questionId: input.questionId && isSafeId(input.questionId) ? input.questionId : '',
      fileName: String(input.fileName ?? '').slice(0, 200),
      actorUid: input.actorUid,
      actorEmail: String(input.actorEmail ?? '').slice(0, 150),
      action: input.action,
      ipAddress: String(input.ipAddress ?? '').slice(0, 80),
      userAgent: String(input.userAgent ?? '').slice(0, 250),
      createdAt: new Date(),
    });
  } catch (error) {
    console.warn('Best-effort sensitive audit log insert failed:', error);
  }
}

export async function listSensitiveFileAccessLogsDb(
  formId: string,
  ownerId: string,
  limitCount = 50,
) {
  await assertFormOwner(formId, ownerId);
  const safeLimit = Math.min(200, Math.max(1, Math.floor(limitCount)));
  const rows = await db
    .select()
    .from(sensitiveFileAccessLogs)
    .where(eq(sensitiveFileAccessLogs.formId, formId))
    .orderBy(desc(sensitiveFileAccessLogs.createdAt))
    .limit(safeLimit);

  const sorted = [...rows].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );

  return sorted.slice(0, safeLimit).map((row) => ({
    id: row.id,
    formId: row.formId,
    submissionId: row.submissionId || null,
    questionId: row.questionId || null,
    fileName: row.fileName ?? '',
    actorUid: row.actorUid,
    actorEmail: row.actorEmail ?? '',
    action: row.action,
    ipAddress: row.ipAddress ?? '',
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function setFormSensitiveVaultPasswordDb(
  formId: string,
  ownerId: string,
  newPassword: string,
  currentPassword?: string,
  actorMeta?: { email?: string; ipAddress?: string; userAgent?: string },
) {
  const cleanNew = typeof newPassword === 'string' ? newPassword : '';
  if (cleanNew.length < 8 || cleanNew.length > 128) {
    throw new AppHttpError(400, 'Password brankas harus antara 8 hingga 128 karakter.');
  }

  const ownedForm = await assertFormOwner(formId, ownerId);
  if (ownedForm.sensitiveVaultPasswordHash) {
    const cur = typeof currentPassword === 'string' ? currentPassword : '';
    if (!cur || !verifyVaultPassword(cur, ownedForm.sensitiveVaultPasswordHash)) {
      throw new AppHttpError(403, 'Password brankas saat ini tidak sesuai.');
    }
  }

  const nextHash = hashVaultPassword(cleanNew);
  const nextVersion = (ownedForm.sensitiveVaultVersion ?? 1) + 1;
  const now = new Date();

  await db
    .update(forms)
    .set({
      sensitiveVaultPasswordHash: nextHash,
      sensitiveVaultVersion: nextVersion,
      sensitiveVaultUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(forms.id, formId));

  void recordSensitiveFileAccessLogDb({
    formId,
    actorUid: ownerId,
    actorEmail: actorMeta?.email ?? '',
    action: 'password_set',
    ipAddress: actorMeta?.ipAddress,
    userAgent: actorMeta?.userAgent,
  });

  return {
    hasSensitiveVaultPassword: true,
    sensitiveVaultUpdatedAt: now.toISOString(),
    batchGroupId: ownedForm.batchGroupId ?? null,
  };
}

export async function resetFormSensitiveVaultPasswordDb(
  formId: string,
  ownerId: string,
  newPassword: string,
  confirmEmail: string,
  callerEmail?: string,
  actorMeta?: { ipAddress?: string; userAgent?: string },
) {
  const cleanNew = typeof newPassword === 'string' ? newPassword : '';
  if (cleanNew.length < 8 || cleanNew.length > 128) {
    throw new AppHttpError(400, 'Password baru brankas harus antara 8 hingga 128 karakter.');
  }

  const ownedForm = await assertFormOwner(formId, ownerId);
  const userRows = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.uid, ownerId))
    .limit(1);

  const expectedEmail = (userRows[0]?.email || callerEmail || '').trim().toLowerCase();
  const providedEmail = (typeof confirmEmail === 'string' ? confirmEmail : '').trim().toLowerCase();

  if (!expectedEmail) {
    throw new AppHttpError(
      400,
      'Akun Anda belum memiliki email. Tambahkan email atau kaitkan akun Google di menu Akun terlebih dahulu untuk mereset password brankas.',
    );
  }

  if (!providedEmail || expectedEmail !== providedEmail) {
    throw new AppHttpError(
      403,
      'Email konfirmasi tidak cocok dengan email pemilik akun.',
    );
  }

  const nextHash = hashVaultPassword(cleanNew);
  const nextVersion = (ownedForm.sensitiveVaultVersion ?? 1) + 1;
  const now = new Date();

  await db
    .update(forms)
    .set({
      sensitiveVaultPasswordHash: nextHash,
      sensitiveVaultVersion: nextVersion,
      sensitiveVaultUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(forms.id, formId));

  void recordSensitiveFileAccessLogDb({
    formId,
    actorUid: ownerId,
    actorEmail: expectedEmail,
    action: 'password_reset',
    ipAddress: actorMeta?.ipAddress,
    userAgent: actorMeta?.userAgent,
  });

  return {
    hasSensitiveVaultPassword: true,
    sensitiveVaultUpdatedAt: now.toISOString(),
    batchGroupId: ownedForm.batchGroupId ?? null,
  };
}

export async function verifyFormSensitiveVaultPasswordDb(
  formId: string,
  ownerId: string,
  password: string,
): Promise<{
  valid: boolean;
  vaultVersion: number;
  formOwnerId: string;
}> {
  const ownedForm = await assertFormOwner(formId, ownerId);
  if (!ownedForm.sensitiveVaultPasswordHash) {
    throw new AppHttpError(400, 'Password brankas formulir belum diatur.');
  }
  const cleanPassword = typeof password === 'string' ? password : '';
  const valid = verifyVaultPassword(cleanPassword, ownedForm.sensitiveVaultPasswordHash);
  return {
    valid,
    vaultVersion: ownedForm.sensitiveVaultVersion ?? 1,
    formOwnerId: ownedForm.ownerId,
  };
}

export async function getFormSensitiveVaultMetaDb(
  formId: string,
  ownerId: string,
): Promise<{ hasPassword: boolean; vaultVersion: number }> {
  const ownedForm = await assertFormOwner(formId, ownerId);
  return {
    hasPassword: Boolean(ownedForm.sensitiveVaultPasswordHash),
    vaultVersion: ownedForm.sensitiveVaultVersion ?? 1,
  };
}

export async function getSubmissionSensitiveFileForOwnerDb(
  formId: string,
  submissionId: string,
  questionId: string,
  ownerId: string,
  fileIndex?: number,
): Promise<{
  fileName: string;
  contentType: string;
  fileSize: number;
  storagePath: string;
}> {
  if (!isSafeId(formId) || !isSafeId(submissionId) || !isSafeId(questionId)) {
    throw new AppHttpError(400, 'Parameter sensitif content tidak valid.');
  }
  await assertFormOwner(formId, ownerId);

  const subRows = await db
    .select()
    .from(submissions)
    .where(eq(submissions.id, submissionId))
    .limit(1);

  const sub = subRows[0];
  if (!sub || sub.formId !== formId || sub.formOwnerId !== ownerId) {
    throw new AppHttpError(404, 'Respons atau sensitif content tidak ditemukan.');
  }

  const answersObj = (sub.answers as Record<string, unknown>) ?? {};
  const rawAns = answersObj[questionId];
  let resolvedFileObj: Record<string, unknown> | null = null;
  if (Array.isArray(rawAns)) {
    const idx = typeof fileIndex === 'number' && fileIndex >= 0 ? fileIndex : 0;
    const item = rawAns[idx];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      resolvedFileObj = item as Record<string, unknown>;
    }
  } else if (rawAns && typeof rawAns === 'object') {
    resolvedFileObj = rawAns as Record<string, unknown>;
  }

  if (!resolvedFileObj) {
    throw new AppHttpError(404, 'Lampiran sensitif content tidak ditemukan.');
  }

  const storagePath = String(resolvedFileObj.storagePath ?? '').trim();
  if (!isSensitiveStoragePath(storagePath)) {
    throw new AppHttpError(400, 'Lampiran ini bukan file terenkripsi brankas.');
  }

  return {
    fileName: String(resolvedFileObj.fileName ?? 'file-sensitif').slice(0, 200),
    contentType: String(resolvedFileObj.contentType ?? 'application/octet-stream').slice(0, 120),
    fileSize: Math.max(0, Math.round(Number(resolvedFileObj.fileSize) || 0)),
    storagePath,
  };
}

// ============================================================================
// Form Templates
// ============================================================================

let formTemplatesTableReadyPromise: Promise<void> | null = null;

async function ensureFormTemplatesTableReady(): Promise<void> {
  if (!formTemplatesTableReadyPromise) {
    formTemplatesTableReadyPromise = (async () => {
      try {
        const regCheck = await db.execute(
          sql`SELECT to_regclass('public.form_templates') AS reg`,
        );
        const reg = (regCheck as { rows?: Array<{ reg?: unknown }> })?.rows?.[0]?.reg;
        if (reg) return;

        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "form_templates" (
            "id" text PRIMARY KEY NOT NULL,
            "owner_id" text NOT NULL,
            "owner_name" text NOT NULL,
            "name" text NOT NULL,
            "description" text DEFAULT '' NOT NULL,
            "source_form_id" text,
            "source_form_status" text,
            "settings" jsonb NOT NULL,
            "questions" jsonb NOT NULL,
            "usage_count" integer DEFAULT 0 NOT NULL,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL,
            "updated_at" timestamp with time zone DEFAULT now() NOT NULL
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "form_templates_owner_idx" ON "form_templates" ("owner_id");
        `);
      } catch (err) {
        if (isTransientDbError(err)) {
          formTemplatesTableReadyPromise = null;
          throw err;
        }
        // Ignore permission errors if table is managed externally via migrations
      }
    })();
  }
  return formTemplatesTableReadyPromise;
}

function serializeFormTemplate(row: typeof formTemplates.$inferSelect) {
  const questions = Array.isArray(row.questions) ? row.questions : [];
  const settings = (row.settings as FormTemplateSettingsSnapshot) ?? {};
  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    name: row.name,
    description: row.description ?? '',
    sourceFormId: row.sourceFormId ?? null,
    sourceFormStatus: row.sourceFormStatus ?? null,
    questionCount: questions.length,
    usageCount: row.usageCount ?? 0,
    settings,
    questions,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function sanitizeTemplateQuestionSnapshots(
  rawQuestions: unknown,
): FormTemplateQuestionSnapshot[] {
  const arr = Array.isArray(rawQuestions) ? rawQuestions : [];
  const sanitized: FormTemplateQuestionSnapshot[] = [];

  for (const raw of arr.slice(0, 100)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const qType = typeof item.type === 'string' ? item.type : '';
    if (!VALID_QUESTION_TYPES.has(qType as QuestionType)) continue;
    const nonInput = isNonInputQuestionType(qType);
    const rawTitle = typeof item.title === 'string' ? item.title.trim() : '';
    const title = nonInput
      ? rawTitle.slice(0, QUESTION_TITLE_MAX_LENGTH)
      : (rawTitle || 'Pertanyaan Tanpa Judul').slice(0, QUESTION_TITLE_MAX_LENGTH);
    const description =
      typeof item.description === 'string'
        ? item.description.slice(0, QUESTION_DESC_MAX_LENGTH)
        : '';

    const snapshot: FormTemplateQuestionSnapshot = {
      type: qType,
      title,
      description,
      required: nonInput ? false : Boolean(item.required),
      order: sanitized.length,
    };

    if (qType === 'choice' || qType === 'dropdown' || qType === 'checkbox') {
      snapshot.choiceSettings = sanitizeChoiceSettings(
        qType === 'dropdown'
          ? { ...(item.choiceSettings as Partial<ChoiceSettings>), allowMultiple: false }
          : (item.choiceSettings as Partial<ChoiceSettings>),
        qType === 'checkbox',
      );
    } else if (qType === 'upload_file') {
      snapshot.uploadSettings = sanitizeUploadSettings(
        item.uploadSettings as Partial<UploadSettings>,
      );
    } else if (qType === 'number') {
      snapshot.numberSettings = sanitizeNumberSettings(
        item.numberSettings as Partial<NumberQuestionSettings>,
      );
    } else if (qType === 'date') {
      snapshot.dateSettings = sanitizeDateSettings(
        item.dateSettings as Partial<DateQuestionSettings>,
      );
    } else if (qType === 'metrics_row') {
      snapshot.metricsSettings = sanitizeMetricsSettings(
        item.metricsSettings as Partial<MetricsRowSettings>,
      );
    } else if (qType === 'consent') {
      snapshot.consentSettings = sanitizeConsentSettings(
        item.consentSettings as Partial<ConsentQuestionSettings>,
      );
    } else if (qType === 'whatsapp') {
      snapshot.whatsappSettings = sanitizeWhatsAppSettings(
        item.whatsappSettings as Partial<WhatsAppQuestionSettings>,
      );
    } else if (qType === 'choice_team') {
      snapshot.teamChoiceSettings = sanitizeTeamChoiceSettings(
        item.teamChoiceSettings as Partial<TeamChoiceSettings>,
      );
    } else if (qType === 'social_media') {
      snapshot.socialMediaSettings = sanitizeSocialMediaSettings(
        item.socialMediaSettings as Partial<SocialMediaQuestionSettings>,
      );
    } else if (qType === 'read_only_text') {
      snapshot.readOnlyTextSettings = sanitizeReadOnlyTextSettings(
        item.readOnlyTextSettings as Partial<ReadOnlyTextSettings>,
      );
    } else if (qType === 'content_block') {
      snapshot.contentBlockSettings = sanitizeContentBlockSettings(
        item.contentBlockSettings as Partial<ContentBlockSettings>,
      );
    }

    sanitized.push(snapshot);
  }

  return sanitized;
}

function sanitizeTemplateSettingsSnapshot(
  rawSettings: unknown,
  fallback?: FormTemplateSettingsSnapshot,
): FormTemplateSettingsSnapshot {
  const s =
    rawSettings && typeof rawSettings === 'object'
      ? (rawSettings as Record<string, unknown>)
      : {};
  const base = fallback ?? {};

  const rawLimit =
    s.responseLimit !== undefined ? s.responseLimit : base.responseLimit;
  const responseLimit =
    typeof rawLimit === 'number' &&
    Number.isFinite(rawLimit) &&
    rawLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(rawLimit))
      : null;

  const rawPerUserLimit =
    s.perUserResponseLimit !== undefined
      ? s.perUserResponseLimit
      : base.perUserResponseLimit;
  const perUserResponseLimit =
    typeof rawPerUserLimit === 'number' &&
    Number.isFinite(rawPerUserLimit) &&
    rawPerUserLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(rawPerUserLimit))
      : null;

  const rawBanner =
    typeof s.bannerUrl === 'string'
      ? s.bannerUrl.trim()
      : (base.bannerUrl ?? '').trim();
  const bannerUrl =
    isValidContentBlockImageUrl(rawBanner) || rawBanner === '' ? rawBanner : '';

  const rawFee = s.fee !== undefined ? Number(s.fee) : Number(base.fee ?? 0);
  const fee = Math.min(
    FORM_FEE_MAX,
    Math.max(0, Math.round(Number.isFinite(rawFee) ? rawFee : 0)),
  );

  const rawListId =
    s.takeItemListId !== undefined ? s.takeItemListId : base.takeItemListId;
  const takeItemListId =
    typeof rawListId === 'string' && isSafeId(rawListId.trim())
      ? rawListId.trim()
      : null;

  const rawListTitle =
    s.takeItemListTitle !== undefined
      ? s.takeItemListTitle
      : base.takeItemListTitle;
  const takeItemListTitle =
    takeItemListId && typeof rawListTitle === 'string' && rawListTitle.trim()
      ? rawListTitle.trim().slice(0, 200)
      : null;

  const parseOptionalIsoString = (
    raw: unknown,
    fallbackValue?: string | null,
  ): string | null => {
    const candidate = raw !== undefined ? raw : fallbackValue;
    if (typeof candidate !== 'string' || !candidate.trim()) return null;
    const parsed = new Date(candidate);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  };

  const submissionOpenAt = parseOptionalIsoString(
    s.submissionOpenAt,
    base.submissionOpenAt,
  );
  let submissionCloseAt = parseOptionalIsoString(
    s.submissionCloseAt,
    base.submissionCloseAt,
  );
  if (
    submissionOpenAt &&
    submissionCloseAt &&
    new Date(submissionCloseAt).getTime() <= new Date(submissionOpenAt).getTime()
  ) {
    submissionCloseAt = null;
  }

  const submissionTargetEnabled =
    s.submissionTargetEnabled !== undefined
      ? Boolean(s.submissionTargetEnabled)
      : Boolean(base.submissionTargetEnabled);
  const submissionTargetFixedDeadlineAt = submissionTargetEnabled
    ? parseOptionalIsoString(
        s.submissionTargetFixedDeadlineAt,
        base.submissionTargetFixedDeadlineAt,
      )
    : null;
  const submissionTargetDeadlineEnabled = Boolean(
    submissionTargetEnabled &&
      (submissionTargetFixedDeadlineAt !== null ||
        (s.submissionTargetDeadlineEnabled !== undefined
          ? Boolean(s.submissionTargetDeadlineEnabled)
          : Boolean(base.submissionTargetDeadlineEnabled))),
  );

  return {
    responseLimit,
    perUserResponseLimit,
    takeItemListId,
    takeItemListTitle,
    fee,
    submissionOpenAt,
    submissionCloseAt,
    approvementEnabled:
      s.approvementEnabled !== undefined
        ? Boolean(s.approvementEnabled)
        : Boolean(base.approvementEnabled),
    approvementRoles: sanitizeApprovementRoles(
      s.approvementRoles !== undefined
        ? s.approvementRoles
        : base.approvementRoles,
    ),
    submissionTargetEnabled,
    submissionTargetDescription: String(
      s.submissionTargetDescription !== undefined
        ? s.submissionTargetDescription
        : (base.submissionTargetDescription ?? ''),
    ).slice(0, 1000),
    submissionTargetDeadlineEnabled,
    submissionTargetDeadlineMode:
      submissionTargetFixedDeadlineAt !== null ||
      (s.submissionTargetDeadlineMode ?? base.submissionTargetDeadlineMode) ===
        'owner'
        ? 'owner'
        : 'respondent',
    submissionTargetFixedDeadlineAt,
    bannerUrl,
  };
}

export async function listUserFormTemplatesDb(ownerId: string) {
  try {
    await ensureFormTemplatesTableReady();
    const rows = await db
      .select()
      .from(formTemplates)
      .where(eq(formTemplates.ownerId, ownerId))
      .orderBy(desc(formTemplates.updatedAt));
    return rows.map(serializeFormTemplate);
  } catch (error) {
    if (
      isTransientDbError(error) ||
      String(error).includes('Connection terminated') ||
      String(error).includes('ECONNREFUSED') ||
      String(error).includes('not running')
    ) {
      return [];
    }
    logDbError('listUserFormTemplatesDb', error);
    throw new Error('Gagal memuat daftar template formulir.', { cause: error });
  }
}

export async function getFormTemplateByIdDb(
  templateId: string,
  ownerId: string,
) {
  if (!isSafeId(templateId)) {
    throw new AppHttpError(400, 'ID template tidak valid.');
  }
  try {
    await ensureFormTemplatesTableReady();
    const rows = await db
      .select()
      .from(formTemplates)
      .where(eq(formTemplates.id, templateId))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new AppHttpError(404, 'Template formulir tidak ditemukan.');
    }
    if (row.ownerId !== ownerId) {
      throw new AppHttpError(
        403,
        'Anda tidak memiliki izin mengakses template ini.',
        'PERMISSION_DENIED',
      );
    }
    return serializeFormTemplate(row);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('getFormTemplateByIdDb', error);
    throw new Error('Gagal memuat template formulir.', { cause: error });
  }
}

export async function createFormTemplateDb(
  ownerId: string,
  ownerName: string,
  input: {
    name?: unknown;
    description?: unknown;
    questions?: unknown;
    settings?: unknown;
  },
) {
  try {
    await ensureFormTemplatesTableReady();
    const rawName = typeof input.name === 'string' ? input.name.trim() : '';
    const templateName = (rawName || 'Template Formulir').slice(
      0,
      FORM_TITLE_MAX_LENGTH,
    );
    const templateDescription =
      typeof input.description === 'string'
        ? input.description.slice(0, FORM_DESC_MAX_LENGTH)
        : '';

    const questionSnapshots = sanitizeTemplateQuestionSnapshots(input.questions);
    const settingsSnapshot = sanitizeTemplateSettingsSnapshot(input.settings);

    const id = generateId();
    const now = new Date();
    const cleanOwnerName = (ownerName.trim() || 'Pengguna').slice(0, 80);

    const [created] = await db
      .insert(formTemplates)
      .values({
        id,
        ownerId,
        ownerName: cleanOwnerName,
        name: templateName,
        description: templateDescription,
        sourceFormId: null,
        sourceFormStatus: 'Custom',
        settings: settingsSnapshot,
        questions: questionSnapshots,
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeFormTemplate(created);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createFormTemplateDb', error);
    throw new Error('Gagal membuat template formulir.', { cause: error });
  }
}

export async function createFormTemplateFromFormDb(
  formId: string,
  ownerId: string,
  ownerName: string,
  input?: { name?: unknown; description?: unknown },
) {
  try {
    await ensureFormTemplatesTableReady();
    const sourceForm = await assertFormOwner(formId, ownerId);
    const sourceQuestions = await db
      .select()
      .from(formQuestions)
      .where(eq(formQuestions.formId, sourceForm.id))
      .orderBy(asc(formQuestions.order));

    const rawName = typeof input?.name === 'string' ? input.name.trim() : '';
    const templateName = (
      rawName ||
      sourceForm.title.trim() ||
      'Template Formulir'
    ).slice(0, FORM_TITLE_MAX_LENGTH);

    const rawDesc =
      typeof input?.description === 'string'
        ? input.description
        : sourceForm.description ?? '';
    const templateDescription = rawDesc.slice(0, FORM_DESC_MAX_LENGTH);

    const settingsSnapshot: FormTemplateSettingsSnapshot = {
      responseLimit: sourceForm.responseLimit ?? null,
      perUserResponseLimit: sourceForm.perUserResponseLimit ?? null,
      takeItemListId: sourceForm.takeItemListId ?? null,
      takeItemListTitle: sourceForm.takeItemListTitle ?? null,
      fee: Math.min(FORM_FEE_MAX, Math.max(0, Math.round(sourceForm.fee ?? 0))),
      submissionOpenAt: sourceForm.submissionOpenAt
        ? sourceForm.submissionOpenAt.toISOString()
        : null,
      submissionCloseAt: sourceForm.submissionCloseAt
        ? sourceForm.submissionCloseAt.toISOString()
        : null,
      approvementEnabled: Boolean(sourceForm.approvementEnabled),
      approvementRoles: sanitizeApprovementRoles(sourceForm.approvementRoles),
      submissionTargetEnabled: Boolean(sourceForm.submissionTargetEnabled),
      submissionTargetDescription: sourceForm.submissionTargetDescription ?? '',
      submissionTargetDeadlineEnabled: Boolean(
        sourceForm.submissionTargetDeadlineEnabled,
      ),
      submissionTargetDeadlineMode:
        sourceForm.submissionTargetDeadlineMode === 'owner'
          ? 'owner'
          : 'respondent',
      submissionTargetFixedDeadlineAt: sourceForm.submissionTargetFixedDeadlineAt
        ? sourceForm.submissionTargetFixedDeadlineAt.toISOString()
        : null,
      allowEditAnswers: Boolean(sourceForm.allowEditAnswers),
      bannerUrl: sourceForm.bannerUrl ?? '',
    };

    const questionSnapshots: FormTemplateQuestionSnapshot[] = sourceQuestions.map(
      (q, idx) => ({
        type: q.type,
        title: isNonInputQuestionType(q.type)
          ? (q.title || '').trim().slice(0, QUESTION_TITLE_MAX_LENGTH)
          : ((q.title || '').trim() || 'Pertanyaan Tanpa Judul').slice(
              0,
              QUESTION_TITLE_MAX_LENGTH,
            ),
        description: (q.description || '').slice(0, QUESTION_DESC_MAX_LENGTH),
        required: isNonInputQuestionType(q.type) ? false : Boolean(q.required),
        order: idx,
        ...(q.choiceSettings ? { choiceSettings: q.choiceSettings } : {}),
        ...(q.uploadSettings ? { uploadSettings: q.uploadSettings } : {}),
        ...(q.numberSettings ? { numberSettings: q.numberSettings } : {}),
        ...(q.dateSettings ? { dateSettings: q.dateSettings } : {}),
        ...(q.metricsSettings ? { metricsSettings: q.metricsSettings } : {}),
        ...(q.consentSettings ? { consentSettings: q.consentSettings } : {}),
        ...(q.whatsappSettings ? { whatsappSettings: q.whatsappSettings } : {}),
        ...(q.teamChoiceSettings ? { teamChoiceSettings: q.teamChoiceSettings } : {}),
        ...(q.socialMediaSettings ? { socialMediaSettings: q.socialMediaSettings } : {}),
        ...(q.readOnlyTextSettings ? { readOnlyTextSettings: q.readOnlyTextSettings } : {}),
        ...(q.contentBlockSettings ? { contentBlockSettings: q.contentBlockSettings } : {}),
      }),
    );

    const id = generateId();
    const now = new Date();
    const cleanOwnerName = (
      ownerName.trim() ||
      sourceForm.ownerName ||
      'Pengguna'
    ).slice(0, 80);

    const sourceStatus = sourceForm.isArchived ? 'Archived' : sourceForm.status;

    const [created] = await db
      .insert(formTemplates)
      .values({
        id,
        ownerId,
        ownerName: cleanOwnerName,
        name: templateName,
        description: templateDescription,
        sourceFormId: sourceForm.id,
        sourceFormStatus: sourceStatus,
        settings: settingsSnapshot,
        questions: questionSnapshots,
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return serializeFormTemplate(created);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createFormTemplateFromFormDb', error);
    throw new Error('Gagal menyimpan formulir sebagai template.', {
      cause: error,
    });
  }
}

export async function updateFormTemplateDb(
  templateId: string,
  ownerId: string,
  input: {
    name?: unknown;
    description?: unknown;
    questions?: unknown;
    settings?: unknown;
  },
) {
  if (!isSafeId(templateId)) {
    throw new AppHttpError(400, 'ID template tidak valid.');
  }
  try {
    await ensureFormTemplatesTableReady();
    const rows = await db
      .select()
      .from(formTemplates)
      .where(eq(formTemplates.id, templateId))
      .limit(1);
    const existing = rows[0];
    if (!existing) {
      throw new AppHttpError(404, 'Template formulir tidak ditemukan.');
    }
    if (existing.ownerId !== ownerId) {
      throw new AppHttpError(
        403,
        'Anda tidak memiliki izin mengubah template ini.',
        'PERMISSION_DENIED',
      );
    }

    const cleanName = (
      (typeof input.name === 'string' ? input.name.trim() : '') ||
      existing.name ||
      'Template Formulir'
    ).slice(0, FORM_TITLE_MAX_LENGTH);
    const cleanDescription =
      typeof input.description === 'string'
        ? input.description.slice(0, FORM_DESC_MAX_LENGTH)
        : existing.description;

    const nextQuestions = Array.isArray(input.questions)
      ? sanitizeTemplateQuestionSnapshots(input.questions)
      : existing.questions;
    const nextSettings =
      input.settings !== undefined
        ? sanitizeTemplateSettingsSnapshot(
            input.settings,
            existing.settings as FormTemplateSettingsSnapshot,
          )
        : existing.settings;

    const [updated] = await db
      .update(formTemplates)
      .set({
        name: cleanName,
        description: cleanDescription,
        questions: nextQuestions,
        settings: nextSettings,
        updatedAt: new Date(),
      })
      .where(eq(formTemplates.id, templateId))
      .returning();

    return serializeFormTemplate(updated);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateFormTemplateDb', error);
    throw new Error('Gagal memperbarui template formulir.', { cause: error });
  }
}

export async function deleteFormTemplateDb(
  templateId: string,
  ownerId: string,
) {
  if (!isSafeId(templateId)) {
    throw new AppHttpError(400, 'ID template tidak valid.');
  }
  try {
    await ensureFormTemplatesTableReady();
    const deleted = await db
      .delete(formTemplates)
      .where(
        and(
          eq(formTemplates.id, templateId),
          eq(formTemplates.ownerId, ownerId),
        ),
      )
      .returning({ id: formTemplates.id });

    if (deleted.length === 0) {
      throw new AppHttpError(
        404,
        'Template formulir tidak ditemukan atau Anda tidak memiliki izin.',
      );
    }
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('deleteFormTemplateDb', error);
    throw new Error('Gagal menghapus template formulir.', { cause: error });
  }
}

export async function createFormFromTemplateDb(
  templateId: string,
  ownerId: string,
  ownerName: string,
  initialResponseLimit: number | null = null,
) {
  if (!isSafeId(templateId)) {
    throw new AppHttpError(400, 'ID template tidak valid.');
  }

  const maxPlanLimit =
    typeof initialResponseLimit === 'number' &&
    Number.isFinite(initialResponseLimit) &&
    initialResponseLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(initialResponseLimit))
      : null;

  try {
    await ensureFormTemplatesTableReady();
    return await db.transaction(async (tx) => {
      const templateRows = await tx
        .select()
        .from(formTemplates)
        .where(eq(formTemplates.id, templateId))
        .for('update');

      const template = templateRows[0];
      if (!template) {
        throw new AppHttpError(404, 'Template formulir tidak ditemukan.');
      }
      if (template.ownerId !== ownerId) {
        throw new AppHttpError(
          403,
          'Anda tidak memiliki izin menggunakan template ini.',
          'PERMISSION_DENIED',
        );
      }

      const settings = (template.settings as FormTemplateSettingsSnapshot) ?? {};
      const templateQuestions = Array.isArray(template.questions)
        ? template.questions
        : [];

      let resolvedTakeItemListId: string | null = null;
      let resolvedTakeItemListTitle: string | null = null;
      if (settings.takeItemListId && isSafeId(settings.takeItemListId)) {
        const listRows = await tx
          .select({
            id: takeItemLists.id,
            title: takeItemLists.title,
            ownerId: takeItemLists.ownerId,
          })
          .from(takeItemLists)
          .where(eq(takeItemLists.id, settings.takeItemListId))
          .limit(1);
        if (listRows[0] && listRows[0].ownerId === ownerId) {
          resolvedTakeItemListId = listRows[0].id;
          resolvedTakeItemListTitle =
            listRows[0].title || settings.takeItemListTitle || null;
        }
      }

      const rawTemplateLimit =
        typeof settings.responseLimit === 'number' &&
        Number.isFinite(settings.responseLimit) &&
        settings.responseLimit >= 1
          ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(settings.responseLimit))
          : null;

      const resolvedLimit =
        maxPlanLimit !== null
          ? rawTemplateLimit !== null
            ? Math.min(rawTemplateLimit, maxPlanLimit)
            : maxPlanLimit
          : rawTemplateLimit;

      const cleanBannerUrl =
        typeof settings.bannerUrl === 'string' &&
        (isValidContentBlockImageUrl(settings.bannerUrl.trim()) ||
          settings.bannerUrl.trim() === '')
          ? settings.bannerUrl.trim()
          : '';

      const newFormId = generateId();
      const now = new Date();
      const cleanTitle = (
        template.name.trim() || 'Formulir Tanpa Judul'
      ).slice(0, FORM_TITLE_MAX_LENGTH);
      const cleanDescription = (template.description || '').slice(
        0,
        FORM_DESC_MAX_LENGTH,
      );
      const cleanOwnerName = (
        ownerName.trim() ||
        template.ownerName ||
        'Pengguna'
      ).slice(0, 80);

      const parseOptionalDate = (raw?: string | null): Date | null => {
        if (typeof raw !== 'string' || !raw.trim()) return null;
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      };
      const restoredOpenAt = parseOptionalDate(settings.submissionOpenAt);
      const rawCloseAt = parseOptionalDate(settings.submissionCloseAt);
      const restoredCloseAt =
        restoredOpenAt && rawCloseAt && rawCloseAt.getTime() <= restoredOpenAt.getTime()
          ? null
          : rawCloseAt;
      const restoredFixedDeadlineAt = Boolean(settings.submissionTargetEnabled)
        ? parseOptionalDate(settings.submissionTargetFixedDeadlineAt)
        : null;
      const restoredTargetDeadlineEnabled = Boolean(
        settings.submissionTargetEnabled &&
          (restoredFixedDeadlineAt !== null ||
            settings.submissionTargetDeadlineEnabled),
      );

      await tx.insert(forms).values({
        id: newFormId,
        title: cleanTitle,
        description: cleanDescription,
        ownerId,
        ownerName: cleanOwnerName,
        status: 'Draft',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 0,
        responseLimit: resolvedLimit,
        perUserResponseLimit:
          typeof settings.perUserResponseLimit === 'number' &&
          Number.isFinite(settings.perUserResponseLimit) &&
          settings.perUserResponseLimit >= 1
            ? Math.min(
                FORM_RESPONSE_LIMIT_MAX,
                Math.round(settings.perUserResponseLimit),
              )
            : null,
        takeItemListId: resolvedTakeItemListId,
        takeItemListTitle: resolvedTakeItemListTitle,
        batchGroupId: null,
        batchNumber: null,
        fee: Math.min(
          FORM_FEE_MAX,
          Math.max(0, Math.round(Number(settings.fee) || 0)),
        ),
        submissionOpenAt: restoredOpenAt,
        submissionCloseAt: restoredCloseAt,
        approvementEnabled: Boolean(settings.approvementEnabled),
        approvementRoles: sanitizeApprovementRoles(settings.approvementRoles),
        submissionTargetEnabled: Boolean(settings.submissionTargetEnabled),
        submissionTargetDescription: String(
          settings.submissionTargetDescription ?? '',
        ).slice(0, 1000),
        submissionTargetDeadlineEnabled: restoredTargetDeadlineEnabled,
        submissionTargetDeadlineMode:
          restoredFixedDeadlineAt !== null ||
          settings.submissionTargetDeadlineMode === 'owner'
            ? 'owner'
            : 'respondent',
        submissionTargetFixedDeadlineAt: restoredFixedDeadlineAt,
        allowEditAnswers: Boolean(settings.allowEditAnswers),
        bannerUrl: cleanBannerUrl,
        createdAt: now,
        updatedAt: now,
      });

      const validQuestions = templateQuestions.filter((q) =>
        VALID_QUESTION_TYPES.has(q.type as QuestionType),
      );
      if (validQuestions.length > 0) {
        await tx.insert(formQuestions).values(
          validQuestions.map((q, idx) => ({
            id: generateId(),
            formId: newFormId,
            type: q.type,
            title: isNonInputQuestionType(q.type)
              ? (q.title || '').trim().slice(0, QUESTION_TITLE_MAX_LENGTH)
              : ((q.title || '').trim() || 'Pertanyaan Tanpa Judul').slice(
                  0,
                  QUESTION_TITLE_MAX_LENGTH,
                ),
            description: (q.description || '').slice(
              0,
              QUESTION_DESC_MAX_LENGTH,
            ),
            required: isNonInputQuestionType(q.type)
              ? false
              : Boolean(q.required),
            order: idx,
            choiceSettings: q.choiceSettings ?? null,
            uploadSettings: q.uploadSettings ?? null,
            numberSettings: q.numberSettings ?? null,
            dateSettings: q.dateSettings ?? null,
            metricsSettings: q.metricsSettings ?? null,
            consentSettings: q.consentSettings ?? null,
            whatsappSettings: q.whatsappSettings ?? null,
            teamChoiceSettings: q.teamChoiceSettings ?? null,
            socialMediaSettings: q.socialMediaSettings ?? null,
            readOnlyTextSettings: q.readOnlyTextSettings ?? null,
            contentBlockSettings: q.contentBlockSettings ?? null,
            createdAt: now,
            updatedAt: now,
          })),
        );
      }

      await tx
        .update(formTemplates)
        .set({
          usageCount: sql`${formTemplates.usageCount} + 1`,
          updatedAt: now,
        })
        .where(eq(formTemplates.id, template.id));

      return { id: newFormId };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createFormFromTemplateDb', error);
    throw new Error('Gagal membuat formulir dari template.', { cause: error });
  }
}

export async function createFormFromSystemPresetDb(input: {
  presetKey: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
}) {
  const preset = getSystemFormPresetByKey(input.presetKey.trim());
  if (!preset) {
    throw new AppHttpError(404, 'Template bawaan tidak ditemukan.');
  }
  if (!isSafeId(input.ownerId)) {
    throw new AppHttpError(400, 'ID pengguna tidak valid.');
  }

  try {
    return await db.transaction(async (tx) => {
      const existingFormsRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(forms)
        .where(eq(forms.ownerId, input.ownerId));
      const existingFormsCount = Math.max(0, existingFormsRows[0]?.count ?? 0);

      const quota = await consumeFormQuotaTx(
        tx,
        input.ownerId,
        input.ownerEmail,
        existingFormsCount,
      );
      if (!quota.allowed) {
        throw new AppHttpError(
          403,
          quota.message || 'Kuota pembuatan formulir Anda telah tercapai.',
          'QUOTA_EXCEEDED',
        );
      }

      const limits = PLAN_DEFINITIONS[quota.effectiveTier].limits;
      const resolvedLimit =
        limits.maxResponsesPerForm < FORM_RESPONSE_LIMIT_MAX
          ? limits.maxResponsesPerForm
          : null;

      const newFormId = generateId();
      const now = new Date();
      const cleanOwnerName = (input.ownerName.trim() || 'Pengguna').slice(0, 80);

      await tx.insert(forms).values({
        id: newFormId,
        title: preset.name.slice(0, FORM_TITLE_MAX_LENGTH),
        description: preset.description.slice(0, FORM_DESC_MAX_LENGTH),
        ownerId: input.ownerId,
        ownerName: cleanOwnerName,
        status: 'Draft',
        isArchived: false,
        archivedAt: null,
        currentVersion: 1,
        responseCount: 0,
        responseLimit: resolvedLimit,
        perUserResponseLimit: null,
        takeItemListId: null,
        takeItemListTitle: null,
        batchGroupId: null,
        batchNumber: null,
        fee: 0,
        submissionOpenAt: null,
        submissionCloseAt: null,
        approvementEnabled: Boolean(preset.settings.approvementEnabled),
        approvementRoles: sanitizeApprovementRoles(
          preset.settings.approvementRoles,
        ),
        submissionTargetEnabled: Boolean(
          preset.settings.submissionTargetEnabled,
        ),
        submissionTargetDescription: String(
          preset.settings.submissionTargetDescription ?? '',
        ).slice(0, 1000),
        submissionTargetDeadlineEnabled: false,
        submissionTargetDeadlineMode: 'owner',
        submissionTargetFixedDeadlineAt: null,
        bannerUrl: '',
        createdAt: now,
        updatedAt: now,
      });

      const validQuestions = preset.questions.filter((q) =>
        VALID_QUESTION_TYPES.has(q.type as QuestionType),
      );
      if (validQuestions.length > 0) {
        await tx.insert(formQuestions).values(
          validQuestions.map((q, idx) => ({
            id: generateId(),
            formId: newFormId,
            type: q.type,
            title: isNonInputQuestionType(q.type)
              ? (q.title || '').trim().slice(0, QUESTION_TITLE_MAX_LENGTH)
              : ((q.title || '').trim() || 'Pertanyaan Tanpa Judul').slice(
                  0,
                  QUESTION_TITLE_MAX_LENGTH,
                ),
            description: (q.description || '').slice(
              0,
              QUESTION_DESC_MAX_LENGTH,
            ),
            required: isNonInputQuestionType(q.type)
              ? false
              : Boolean(q.required),
            order: idx,
            choiceSettings: q.choiceSettings ?? null,
            uploadSettings:
              q.type === 'upload_file' && q.uploadSettings
                ? {
                    ...q.uploadSettings,
                    maxSizeMB: Math.min(
                      limits.maxUploadSizeMB,
                      Math.max(1, q.uploadSettings.maxSizeMB || 2),
                    ),
                  }
                : (q.uploadSettings ?? null),
            numberSettings: null,
            dateSettings: null,
            metricsSettings: null,
            consentSettings: null,
            whatsappSettings: null,
            teamChoiceSettings: q.teamChoiceSettings ?? null,
            socialMediaSettings: q.socialMediaSettings ?? null,
            readOnlyTextSettings: q.readOnlyTextSettings ?? null,
            contentBlockSettings: q.contentBlockSettings ?? null,
            createdAt: now,
            updatedAt: now,
          })),
        );
      }

      return { id: newFormId };
    });
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('createFormFromSystemPresetDb', error);
    throw new Error('Gagal membuat formulir dari template bawaan.', {
      cause: error,
    });
  }
}

export async function importFormSubmissionsDb(input: {
  formId: string;
  ownerUid: string;
  submissions: Array<{
    submissionId?: string;
    userName?: string;
    submittedAt?: string | Date;
    answers?: Record<string, unknown>;
  }>;
}) {
  if (!isSafeId(input.formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }

  const formRows = await db
    .select()
    .from(forms)
    .where(and(eq(forms.id, input.formId), eq(forms.ownerId, input.ownerUid)))
    .limit(1);

  const liveForm = formRows[0];
  if (!liveForm) {
    throw new AppHttpError(404, 'Formulir tidak ditemukan atau bukan milik Anda.');
  }

  const now = new Date();
  let importedCount = 0;

  try {
    await db.transaction(async (tx) => {
      for (const sub of (input.submissions ?? []).slice(0, 5000)) {
        const submissionId = isSafeId(sub.submissionId) ? sub.submissionId : generateId();
        const userName = (sub.userName ?? 'Responden').trim().slice(0, 80);
        let submittedAt = now;
        if (sub.submittedAt) {
          const parsed = new Date(sub.submittedAt);
          if (!Number.isNaN(parsed.getTime())) {
            submittedAt = parsed;
          }
        }
        const answers = sub.answers && typeof sub.answers === 'object' ? sub.answers : {};

        await tx
          .insert(submissions)
          .values({
            id: submissionId,
            formId: liveForm.id,
            formTitle: liveForm.title.slice(0, FORM_TITLE_MAX_LENGTH),
            formOwnerId: liveForm.ownerId,
            formOwnerName: liveForm.ownerName.slice(0, 80),
            formVersion: liveForm.currentVersion,
            userId: liveForm.ownerId,
            userName,
            answers,
            questionSnapshots: [],
            takeItemListId: null,
            takeItems: [],
            approvalStatus: 'approved',
            approvalNote: 'Diselamatkan dari Live Sheet Export',
            submittedAt,
          })
          .onConflictDoNothing({ target: submissions.id });
        importedCount += 1;
      }

      await recomputeFormResponseCountTx(tx, liveForm.id);
    });

    return { importedCount };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('importFormSubmissionsDb', error);
    throw new Error('Gagal mengimpor data respons formulir.', { cause: error });
  }
}

// ============================================================================
// Form Distributions (Relation Form)
// ============================================================================

let formDistributionsTableReadyPromise: Promise<void> | null = null;

async function ensureFormDistributionsTableReady(): Promise<void> {
  if (!formDistributionsTableReadyPromise) {
    formDistributionsTableReadyPromise = (async () => {
      try {
        const regCheck = await db.execute(
          sql`SELECT to_regclass('public.form_distributions') AS reg`,
        );
        const reg = (regCheck as { rows?: Array<{ reg?: unknown }> })?.rows?.[0]?.reg;
        if (reg) return;

        await db.execute(sql`
          CREATE TABLE IF NOT EXISTS "form_distributions" (
            "id" text PRIMARY KEY NOT NULL,
            "form_id" text NOT NULL,
            "form_title" text NOT NULL,
            "form_description" text DEFAULT '' NOT NULL,
            "owner_id" text NOT NULL,
            "owner_name" text NOT NULL,
            "recipient_id" text NOT NULL,
            "recipient_name" text NOT NULL,
            "connection_id" text,
            "created_at" timestamp with time zone DEFAULT now() NOT NULL
          );
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "form_distributions_form_idx" ON "form_distributions" ("form_id");
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "form_distributions_recipient_idx" ON "form_distributions" ("recipient_id");
        `);
        await db.execute(sql`
          CREATE INDEX IF NOT EXISTS "form_distributions_owner_idx" ON "form_distributions" ("owner_id");
        `);
      } catch (err) {
        if (isTransientDbError(err)) {
          formDistributionsTableReadyPromise = null;
          throw err;
        }
        // Ignore permission errors if table is managed externally via migrations
      }
    })();
  }
  return formDistributionsTableReadyPromise;
}

export async function distributeFormDb(input: {
  formId: string;
  ownerId: string;
  ownerName: string;
  recipients: Array<{
    recipientId: unknown;
    recipientName: unknown;
    connectionId?: unknown;
  }>;
}) {
  if (!isSafeId(input.formId)) {
    throw new AppHttpError(400, 'ID formulir tidak valid.');
  }
  if (!Array.isArray(input.recipients) || input.recipients.length === 0) {
    throw new AppHttpError(400, 'Pilih minimal satu penerima.');
  }

  await ensureFormDistributionsTableReady();

  try {
    const formRows = await db
      .select()
      .from(forms)
      .where(eq(forms.id, input.formId))
      .limit(1);

    const form = formRows[0];
    if (!form) {
      throw new AppHttpError(404, 'Formulir tidak ditemukan.');
    }

    if (form.ownerId !== input.ownerId) {
      const receivedRows = await db
        .select({ id: formDistributions.id })
        .from(formDistributions)
        .where(
          and(
            eq(formDistributions.formId, input.formId),
            eq(formDistributions.recipientId, input.ownerId),
          ),
        )
        .limit(1);

      if (receivedRows.length === 0) {
        throw new AppHttpError(403, 'Anda tidak memiliki akses untuk membagikan formulir ini.');
      }
    }

    if (form.isArchived || form.status !== 'Published') {
      throw new AppHttpError(400, 'Hanya formulir berstatus Published yang dapat dibagikan.');
    }

    const cleanOwnerName = (input.ownerName.trim() || form.ownerName || 'Kreator').slice(0, 80);
    const cleanFormTitle = (form.title.trim() || 'Formulir').slice(0, 150);
    const cleanFormDesc = (form.description || '').slice(0, 500);

    for (const r of input.recipients.slice(0, 50)) {
      const recipientId = typeof r?.recipientId === 'string' ? r.recipientId.trim() : '';
      const recipientName = typeof r?.recipientName === 'string' ? r.recipientName.trim() : 'Anggota';
      const connectionId = typeof r?.connectionId === 'string' ? r.connectionId.trim() : null;

      if (!isSafeId(recipientId) || recipientId === input.ownerId) continue;

      const distId = `${form.id}_${input.ownerId}_${recipientId}`;
      const now = new Date();

      await db
        .insert(formDistributions)
        .values({
          id: distId,
          formId: form.id,
          formTitle: cleanFormTitle,
          formDescription: cleanFormDesc,
          ownerId: input.ownerId,
          ownerName: cleanOwnerName,
          recipientId,
          recipientName: recipientName.slice(0, 80),
          connectionId: connectionId && isSafeConnectionId(connectionId) ? connectionId : null,
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: formDistributions.id,
          set: {
            formTitle: cleanFormTitle,
            formDescription: cleanFormDesc,
            ownerName: cleanOwnerName,
            recipientName: recipientName.slice(0, 80),
            connectionId: connectionId && isSafeConnectionId(connectionId) ? connectionId : null,
          },
        });
    }

    return { ok: true };
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('distributeFormDb', error);
    throw new Error('Gagal membagikan formulir ke anggota.', { cause: error });
  }
}

export async function listSharedFormsForUserDb(userId: string) {
  if (!isSafeId(userId)) return [];
  await ensureFormDistributionsTableReady();

  try {
    const rows = await db
      .select()
      .from(formDistributions)
      .where(eq(formDistributions.recipientId, userId))
      .orderBy(desc(formDistributions.createdAt));

    if (rows.length === 0) return [];

    const formIds = Array.from(new Set(rows.map((r) => r.formId)));
    const [liveForms, userSubs] = await Promise.all([
      db
        .select({
          id: forms.id,
          title: forms.title,
          description: forms.description,
          ownerId: forms.ownerId,
          status: forms.status,
          isArchived: forms.isArchived,
        })
        .from(forms)
        .where(inArray(forms.id, formIds)),
      db
        .select({
          formId: submissions.formId,
        })
        .from(submissions)
        .where(and(eq(submissions.userId, userId), inArray(submissions.formId, formIds))),
    ]);

    const formMap = new Map(liveForms.map((f) => [f.id, f]));
    const subCountMap = new Map<string, number>();
    for (const s of userSubs) {
      subCountMap.set(s.formId, (subCountMap.get(s.formId) ?? 0) + 1);
    }

    return rows
      .filter((r) => {
        const live = formMap.get(r.formId);
        return Boolean(live && !live.isArchived && live.status === 'Published');
      })
      .map((r) => {
        const live = formMap.get(r.formId)!;
        return {
          id: r.id,
          formId: r.formId,
          formTitle: live.title || r.formTitle,
          formDescription: live.description ?? r.formDescription,
          formOwnerId: live.ownerId,
          ownerId: r.ownerId,
          ownerName: r.ownerName,
          recipientId: r.recipientId,
          recipientName: r.recipientName,
          connectionId: r.connectionId,
          mySubmissionCount: subCountMap.get(r.formId) ?? 0,
          createdAt: r.createdAt.toISOString(),
        };
      });
  } catch (error) {
    logDbError('listSharedFormsForUserDb', error);
    return [];
  }
}

export async function listFormDistributionsDb(formId: string, ownerId: string) {
  if (!isSafeId(formId)) return [];
  await ensureFormDistributionsTableReady();

  try {
    const rows = await db
      .select()
      .from(formDistributions)
      .where(and(eq(formDistributions.formId, formId), eq(formDistributions.ownerId, ownerId)))
      .orderBy(desc(formDistributions.createdAt));

    return rows.map((r) => ({
      id: r.id,
      formId: r.formId,
      formTitle: r.formTitle,
      formDescription: r.formDescription,
      ownerId: r.ownerId,
      ownerName: r.ownerName,
      recipientId: r.recipientId,
      recipientName: r.recipientName,
      connectionId: r.connectionId,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    logDbError('listFormDistributionsDb', error);
    return [];
  }
}

export async function deleteFormDistributionDb(distributionId: string, ownerId: string) {
  if (!isSafeConnectionId(distributionId)) {
    throw new AppHttpError(400, 'ID distribusi tidak valid.');
  }
  await ensureFormDistributionsTableReady();

  try {
    await db
      .delete(formDistributions)
      .where(
        and(
          eq(formDistributions.id, distributionId),
          eq(formDistributions.ownerId, ownerId),
        ),
      );
    return { ok: true };
  } catch (error) {
    logDbError('deleteFormDistributionDb', error);
    throw new Error('Gagal membatalkan pembagian formulir.', { cause: error });
  }
}

function createEmptyTargetSummary(): DashboardTargetSummary {
  return {
    totalTargets: 0,
    inProgress: 0,
    completed: 0,
    completedLate: 0,
    overdue: 0,
    totalQuantity: 0,
    completedQuantity: 0,
    quantityPercent: 0,
  };
}

function createEmptyRoleSummary(): DashboardRoleSummary {
  return {
    formsTotal: 0,
    formsPublished: 0,
    formsDraft: 0,
    formsClosed: 0,
    submissionsTotal: 0,
    completedCount: 0,
    pendingReviewCount: 0,
    revisionCount: 0,
    rejectedCount: 0,
    completionRatePercent: 0,
    avgReviewMinutes: null,
    targets: createEmptyTargetSummary(),
  };
}

function normalizeAvgMinutes(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

function buildTargetSummary(row?: {
  totalTargets?: number;
  inProgress?: number;
  completed?: number;
  completedLate?: number;
  overdue?: number;
  totalQuantity?: number;
  completedQuantity?: number;
}): DashboardTargetSummary {
  const totalTargets = Math.max(0, Number(row?.totalTargets ?? 0));
  const inProgress = Math.max(0, Number(row?.inProgress ?? 0));
  const completed = Math.max(0, Number(row?.completed ?? 0));
  const completedLate = Math.max(0, Number(row?.completedLate ?? 0));
  const overdue = Math.max(0, Number(row?.overdue ?? 0));
  const totalQuantity = Math.max(0, Number(row?.totalQuantity ?? 0));
  const completedQuantity = Math.max(0, Number(row?.completedQuantity ?? 0));
  const quantityPercent =
    totalQuantity > 0
      ? Math.min(100, Math.round((completedQuantity / totalQuantity) * 100))
      : 0;

  return {
    totalTargets,
    inProgress,
    completed,
    completedLate,
    overdue,
    totalQuantity,
    completedQuantity,
    quantityPercent,
  };
}

export async function getDashboardPerformanceSummaryDb(
  uid: string,
  options?: { includeArchived?: boolean },
): Promise<DashboardPerformanceSummary> {
  const includeArchived = Boolean(options?.includeArchived);
  const generatedAt = new Date().toISOString();

  if (!isSafeId(uid)) {
    return {
      includeArchived,
      archivedFormsCount: 0,
      generatedAt,
      managed: createEmptyRoleSummary(),
      assigned: createEmptyRoleSummary(),
    };
  }

  try {
    const managedFormWhere = includeArchived
      ? eq(forms.ownerId, uid)
      : and(eq(forms.ownerId, uid), eq(forms.isArchived, false));

    const managedSubWhere = includeArchived
      ? and(eq(forms.ownerId, uid), eq(submissions.formOwnerId, uid))
      : and(
          eq(forms.ownerId, uid),
          eq(submissions.formOwnerId, uid),
          eq(forms.isArchived, false),
        );

    const managedTargetWhere = includeArchived
      ? and(eq(forms.ownerId, uid), sql`${submissionTargets.status} <> 'cancelled'`)
      : and(
          eq(forms.ownerId, uid),
          sql`${submissionTargets.status} <> 'cancelled'`,
          eq(forms.isArchived, false),
        );

    const assignedSubWhere = includeArchived
      ? eq(submissions.userId, uid)
      : and(eq(submissions.userId, uid), eq(forms.isArchived, false));

    const assignedTargetWhere = includeArchived
      ? and(
          eq(submissionTargets.userId, uid),
          sql`${submissionTargets.status} <> 'cancelled'`,
        )
      : and(
          eq(submissionTargets.userId, uid),
          sql`${submissionTargets.status} <> 'cancelled'`,
          eq(forms.isArchived, false),
        );

    const liveOverdueSql = sql`(${submissionTargets.status} = 'overdue' or (${submissionTargets.status} = 'in_progress' and ${submissionTargets.deadlineAt} is not null and ${submissionTargets.deadlineAt} < now() and ${submissionTargets.completedQuantity} < ${submissionTargets.targetQuantity}))`;

    const avgReviewSql = sql<number | null>`avg(case when ${forms.approvementEnabled} = true and ${submissions.approvalStatus} in ('approved', 'revision', 'rejected') and ${submissions.approvalUpdatedAt} is not null and ${submissions.approvalUpdatedAt} >= coalesce(${submissions.revisionSubmittedAt}, ${submissions.submittedAt}) then extract(epoch from (${submissions.approvalUpdatedAt} - coalesce(${submissions.revisionSubmittedAt}, ${submissions.submittedAt}))) / 60.0 else null end)::double precision`;

    const [
      ownedArchivedRows,
      assignedArchivedSubRows,
      assignedArchivedTargetRows,
      managedFormRows,
      managedSubRows,
      managedTargetRows,
      assignedSubRows,
      assignedTargetRows,
      assignedSubFormRows,
      assignedTargetFormRows,
    ] = await Promise.all([
      db
        .select({ formId: forms.id })
        .from(forms)
        .where(and(eq(forms.ownerId, uid), eq(forms.isArchived, true))),
      db
        .selectDistinct({ formId: forms.id })
        .from(submissions)
        .innerJoin(forms, eq(submissions.formId, forms.id))
        .where(and(eq(submissions.userId, uid), eq(forms.isArchived, true))),
      db
        .selectDistinct({ formId: forms.id })
        .from(submissionTargets)
        .innerJoin(forms, eq(submissionTargets.formId, forms.id))
        .where(
          and(
            eq(submissionTargets.userId, uid),
            sql`${submissionTargets.status} <> 'cancelled'`,
            eq(forms.isArchived, true),
          ),
        ),
      db
        .select({
          formsTotal: sql<number>`count(distinct ${forms.id})::int`,
          formsPublished: sql<number>`count(distinct ${forms.id}) filter (where ${forms.status} = 'Published')::int`,
          formsDraft: sql<number>`count(distinct ${forms.id}) filter (where ${forms.status} = 'Draft')::int`,
          formsClosed: sql<number>`count(distinct ${forms.id}) filter (where ${forms.status} = 'Closed')::int`,
        })
        .from(forms)
        .where(managedFormWhere),
      db
        .select({
          submissionsTotal: sql<number>`count(distinct ${submissions.id})::int`,
          completedCount: sql<number>`count(distinct ${submissions.id}) filter (where (${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'approved') or (${forms.approvementEnabled} = false and ${submissions.approvalStatus} <> 'rejected'))::int`,
          pendingReviewCount: sql<number>`count(distinct ${submissions.id}) filter (where ${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'pending')::int`,
          revisionCount: sql<number>`count(distinct ${submissions.id}) filter (where ${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'revision')::int`,
          rejectedCount: sql<number>`count(distinct ${submissions.id}) filter (where ${submissions.approvalStatus} = 'rejected')::int`,
          avgReviewMinutes: avgReviewSql,
        })
        .from(submissions)
        .innerJoin(forms, eq(submissions.formId, forms.id))
        .where(managedSubWhere),
      db
        .select({
          totalTargets: sql<number>`count(distinct ${submissionTargets.id})::int`,
          overdue: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${liveOverdueSql})::int`,
          inProgress: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'in_progress' and not ${liveOverdueSql})::int`,
          completed: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'completed')::int`,
          completedLate: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'completed_late')::int`,
          totalQuantity: sql<number>`coalesce(sum(${submissionTargets.targetQuantity}), 0)::int`,
          completedQuantity: sql<number>`coalesce(sum(${submissionTargets.completedQuantity}), 0)::int`,
        })
        .from(submissionTargets)
        .innerJoin(forms, eq(submissionTargets.formId, forms.id))
        .where(managedTargetWhere),
      db
        .select({
          submissionsTotal: sql<number>`count(distinct ${submissions.id})::int`,
          completedCount: sql<number>`count(distinct ${submissions.id}) filter (where (${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'approved') or (${forms.approvementEnabled} = false and ${submissions.approvalStatus} <> 'rejected'))::int`,
          pendingReviewCount: sql<number>`count(distinct ${submissions.id}) filter (where ${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'pending')::int`,
          revisionCount: sql<number>`count(distinct ${submissions.id}) filter (where ${forms.approvementEnabled} = true and ${submissions.approvalStatus} = 'revision')::int`,
          rejectedCount: sql<number>`count(distinct ${submissions.id}) filter (where ${submissions.approvalStatus} = 'rejected')::int`,
          avgReviewMinutes: avgReviewSql,
        })
        .from(submissions)
        .innerJoin(forms, eq(submissions.formId, forms.id))
        .where(assignedSubWhere),
      db
        .select({
          totalTargets: sql<number>`count(distinct ${submissionTargets.id})::int`,
          overdue: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${liveOverdueSql})::int`,
          inProgress: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'in_progress' and not ${liveOverdueSql})::int`,
          completed: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'completed')::int`,
          completedLate: sql<number>`count(distinct ${submissionTargets.id}) filter (where ${submissionTargets.status} = 'completed_late')::int`,
          totalQuantity: sql<number>`coalesce(sum(${submissionTargets.targetQuantity}), 0)::int`,
          completedQuantity: sql<number>`coalesce(sum(${submissionTargets.completedQuantity}), 0)::int`,
        })
        .from(submissionTargets)
        .innerJoin(forms, eq(submissionTargets.formId, forms.id))
        .where(assignedTargetWhere),
      db
        .selectDistinct({ formId: forms.id, status: forms.status })
        .from(submissions)
        .innerJoin(forms, eq(submissions.formId, forms.id))
        .where(assignedSubWhere),
      db
        .selectDistinct({ formId: forms.id, status: forms.status })
        .from(submissionTargets)
        .innerJoin(forms, eq(submissionTargets.formId, forms.id))
        .where(assignedTargetWhere),
    ]);

    const archivedFormIds = new Set<string>([
      ...ownedArchivedRows.map((r) => r.formId),
      ...assignedArchivedSubRows.map((r) => r.formId),
      ...assignedArchivedTargetRows.map((r) => r.formId),
    ]);

    const mf = managedFormRows[0];
    const ms = managedSubRows[0];
    const managedSubmissionsTotal = Math.max(0, Number(ms?.submissionsTotal ?? 0));
    const managedCompletedCount = Math.max(0, Number(ms?.completedCount ?? 0));

    const managed: DashboardRoleSummary = {
      formsTotal: Math.max(0, Number(mf?.formsTotal ?? 0)),
      formsPublished: Math.max(0, Number(mf?.formsPublished ?? 0)),
      formsDraft: Math.max(0, Number(mf?.formsDraft ?? 0)),
      formsClosed: Math.max(0, Number(mf?.formsClosed ?? 0)),
      submissionsTotal: managedSubmissionsTotal,
      completedCount: managedCompletedCount,
      pendingReviewCount: Math.max(0, Number(ms?.pendingReviewCount ?? 0)),
      revisionCount: Math.max(0, Number(ms?.revisionCount ?? 0)),
      rejectedCount: Math.max(0, Number(ms?.rejectedCount ?? 0)),
      completionRatePercent:
        managedSubmissionsTotal > 0
          ? Math.min(
              100,
              Math.round((managedCompletedCount / managedSubmissionsTotal) * 100),
            )
          : 0,
      avgReviewMinutes: normalizeAvgMinutes(ms?.avgReviewMinutes),
      targets: buildTargetSummary(managedTargetRows[0]),
    };

    const assignedFormStatusMap = new Map<string, string>();
    for (const row of assignedSubFormRows) {
      assignedFormStatusMap.set(row.formId, row.status);
    }
    for (const row of assignedTargetFormRows) {
      if (!assignedFormStatusMap.has(row.formId)) {
        assignedFormStatusMap.set(row.formId, row.status);
      }
    }
    let assignedPublished = 0;
    let assignedDraft = 0;
    let assignedClosed = 0;
    for (const status of assignedFormStatusMap.values()) {
      if (status === 'Published') assignedPublished += 1;
      else if (status === 'Draft') assignedDraft += 1;
      else if (status === 'Closed') assignedClosed += 1;
    }

    const asub = assignedSubRows[0];
    const assignedSubmissionsTotal = Math.max(0, Number(asub?.submissionsTotal ?? 0));
    const assignedCompletedCount = Math.max(0, Number(asub?.completedCount ?? 0));

    const assigned: DashboardRoleSummary = {
      formsTotal: assignedFormStatusMap.size,
      formsPublished: assignedPublished,
      formsDraft: assignedDraft,
      formsClosed: assignedClosed,
      submissionsTotal: assignedSubmissionsTotal,
      completedCount: assignedCompletedCount,
      pendingReviewCount: Math.max(0, Number(asub?.pendingReviewCount ?? 0)),
      revisionCount: Math.max(0, Number(asub?.revisionCount ?? 0)),
      rejectedCount: Math.max(0, Number(asub?.rejectedCount ?? 0)),
      completionRatePercent:
        assignedSubmissionsTotal > 0
          ? Math.min(
              100,
              Math.round((assignedCompletedCount / assignedSubmissionsTotal) * 100),
            )
          : 0,
      avgReviewMinutes: normalizeAvgMinutes(asub?.avgReviewMinutes),
      targets: buildTargetSummary(assignedTargetRows[0]),
    };

    return {
      includeArchived,
      archivedFormsCount: archivedFormIds.size,
      generatedAt,
      managed,
      assigned,
    };
  } catch (error) {
    logDbError('getDashboardPerformanceSummaryDb', error);
    throw new Error('Gagal memuat ringkasan kinerja.', { cause: error });
  }
}



