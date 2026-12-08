import {
  isNonInputQuestionType,
  type ApprovementRole,
  type BatchGroup,
  type ChoiceSettings,
  type ConsentQuestionSettings,
  type ContentBlockSettings,
  type CopySnippetSettings,
  type DateQuestionSettings,
  type FileAttachmentSettings,
  type FormQuestion,
  type FormSummary,
  type FormTemplateQuestionSnapshot,
  type FormTemplateSettingsSnapshot,
  type FormTemplateSummary,
  type ImageContentSettings,
  type LinkCardSettings,
  type MetricsRowSettings,
  type NumberQuestionSettings,
  type PageBreakSettings,
  type QuestionType,
  type ReadOnlyTextSettings,
  type SectionSettings,
  type SharedFormRecord,
  type TeamChoiceSettings,
  type UploadSettings,
  type VideoEmbedSettings,
  type WhatsAppQuestionSettings,
} from '@/src/types/form';
import type { SocialMediaQuestionSettings } from '@/src/types/socialMedia';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  buildSessionHeaders,
  createPollingSubscription,
  createRealtimeSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';
import {
  CONTENT_ATTACHMENT_MAX_DATA_URL_LENGTH,
  CONTENT_ATTACHMENT_MAX_RAW_BYTES,
} from '@/src/utils/contentMedia';

export const FORM_TITLE_MAX_LENGTH = 150;
export const FORM_DESC_MAX_LENGTH = 2000;
export const QUESTION_TITLE_MAX_LENGTH = 200;
export const QUESTION_DESC_MAX_LENGTH = 500;
export const CHOICE_OPTION_MAX_LENGTH = 150;
export const CHOICE_MAX_OPTIONS = 30;
export const FORM_RESPONSE_LIMIT_MAX = 100000;
export const FORM_FEE_MAX = 1_000_000_000;
export const MAX_BATCHES_PER_GROUP = 50;

export async function createDraftForm(
  ownerId: string,
  ownerName: string,
  initialResponseLimit: number | null = null,
): Promise<string> {
  const sanitizedLimit =
    typeof initialResponseLimit === 'number' && initialResponseLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(initialResponseLimit))
      : null;

  const res = await apiFetch<{ id: string }>('/api/forms', {
    method: 'POST',
    body: {
      ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
      initialResponseLimit: sanitizedLimit,
    },
  });

  notifyTopic('forms:mine', `forms:mine:${ownerId}`);
  return res.id;
}

export function subscribeForm(
  formId: string,
  onData: (form: FormSummary | null) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
  allowGuest = false,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(formId)}`
    : `/api/forms/${encodeURIComponent(formId)}`;

  return createRealtimeSubscription(
    `form:${formId}`,
    async () => {
      const res = await apiFetch<{ form: FormSummary | null }>(endpoint, {
        authMode: shareToken || allowGuest ? 'optional' : 'required',
      });
      return res.form ? hydrateTimestamps(res.form) : null;
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (
        (isPermissionDeniedError(error) ||
          (error instanceof ApiError && error.status === 404 && Boolean(shareToken))) &&
        onPermissionDenied
      ) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading form:', error);
    },
    { shareToken, allowGuest },
  );
}

export function subscribeFormQuestions(
  formId: string,
  onData: (questions: FormQuestion[]) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
  allowGuest = false,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(formId)}/questions`
    : `/api/forms/${encodeURIComponent(formId)}/questions`;

  return createRealtimeSubscription(
    `form:${formId}:questions`,
    async () => {
      const res = await apiFetch<{ questions: FormQuestion[] }>(endpoint, {
        authMode: shareToken || allowGuest ? 'optional' : 'required',
      });
      const items = hydrateTimestamps(res.questions ?? []);
      items.sort((a, b) => a.order - b.order);
      return items;
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (
        (isPermissionDeniedError(error) ||
          (error instanceof ApiError && error.status === 404 && Boolean(shareToken))) &&
        onPermissionDenied
      ) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading form questions:', error);
    },
    { shareToken, allowGuest },
  );
}

export async function updateFormMetadata(
  formId: string,
  input: {
    title: string;
    description: string;
    bannerUrl?: string;
    nextVersion?: number;
  },
): Promise<void> {
  const cleanTitle = (input.title.trim() || 'Formulir Tanpa Judul').slice(
    0,
    FORM_TITLE_MAX_LENGTH,
  );
  const cleanDescription = input.description.slice(0, FORM_DESC_MAX_LENGTH);

  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/metadata`, {
    method: 'PATCH',
    body: {
      title: cleanTitle,
      description: cleanDescription,
      ...(typeof input.bannerUrl === 'string' ? { bannerUrl: input.bannerUrl } : {}),
      ...(typeof input.nextVersion === 'number' && input.nextVersion >= 1
        ? { nextVersion: input.nextVersion }
        : {}),
    },
  });

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormResponseLimit(
  formId: string,
  responseLimit: number | null,
): Promise<void> {
  const sanitized =
    responseLimit === null
      ? null
      : Math.min(FORM_RESPONSE_LIMIT_MAX, Math.max(1, Math.round(responseLimit)));

  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/response-limit`,
    {
      method: 'PATCH',
      body: { responseLimit: sanitized },
    },
  );

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormPerUserResponseLimit(
  formId: string,
  perUserResponseLimit: number | null,
): Promise<void> {
  const sanitized =
    perUserResponseLimit === null
      ? null
      : Math.min(
          FORM_RESPONSE_LIMIT_MAX,
          Math.max(1, Math.round(perUserResponseLimit)),
        );

  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/response-limit`,
    {
      method: 'PATCH',
      body: { perUserResponseLimit: sanitized },
    },
  );

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormSchedule(
  formId: string,
  schedule: {
    submissionOpenAt: string | null;
    submissionCloseAt: string | null;
  },
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/schedule`, {
    method: 'PATCH',
    body: schedule,
  });

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormApprovement(
  formId: string,
  config: {
    approvementEnabled: boolean;
    approvementRoles: ApprovementRole[];
  },
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/approvement`, {
    method: 'PATCH',
    body: {
      approvementEnabled: Boolean(config.approvementEnabled),
      approvementRoles: config.approvementRoles,
    },
  });

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormEditAnswers(
  formId: string,
  allowEditAnswers: boolean,
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/edit-answers`, {
    method: 'PATCH',
    body: { allowEditAnswers: Boolean(allowEditAnswers) },
  });

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormSubmissionTargetConfig(
  formId: string,
  config: {
    submissionTargetEnabled: boolean;
    submissionTargetDescription: string;
    submissionTargetDeadlineEnabled: boolean;
    submissionTargetDeadlineMode?: 'respondent' | 'owner';
    submissionTargetFixedDeadlineAt: string | null;
  },
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/submission-target-config`,
    {
      method: 'PATCH',
      body: {
        submissionTargetEnabled: Boolean(config.submissionTargetEnabled),
        submissionTargetDescription: config.submissionTargetDescription.trim().slice(0, 1000),
        submissionTargetDeadlineEnabled: Boolean(config.submissionTargetDeadlineEnabled),
        submissionTargetDeadlineMode: 'owner',
        submissionTargetFixedDeadlineAt: config.submissionTargetFixedDeadlineAt ?? null,
      },
    },
  );

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function updateFormTakeItemConfig(
  formId: string,
  config: {
    takeItemListId: string | null;
    takeItemListTitle: string | null;
  },
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/take-item-config`,
    {
      method: 'PATCH',
      body: {
        takeItemListId: config.takeItemListId,
        takeItemListTitle: config.takeItemListTitle
          ? config.takeItemListTitle.slice(0, 200)
          : null,
      },
    },
  );

  notifyTopic(`form:${formId}`, 'forms:mine');
}

export function subscribeFormPrivateFee(
  formId: string,
  onData: (fee: number) => void,
  onPermissionDenied?: () => void,
): Unsubscribe {
  return createPollingSubscription(
    `form:${formId}:fee`,
    async () => {
      const res = await apiFetch<{ fee: number }>(
        `/api/forms/${encodeURIComponent(formId)}/fee`,
      );
      return Math.min(FORM_FEE_MAX, Math.max(0, Math.round(Number(res.fee) || 0)));
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) return;
      if (isPermissionDeniedError(error) && onPermissionDenied) {
        onPermissionDenied();
        return;
      }
      console.error('Failed polling form fee:', error);
    },
    10000,
  );
}

export async function updateFormPrivateFee(
  formId: string,
  _ownerId: string,
  fee: number,
): Promise<void> {
  const sanitized = Math.min(
    FORM_FEE_MAX,
    Math.max(0, Math.round(Number(fee) || 0)),
  );
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/fee`, {
    method: 'PUT',
    body: { fee: sanitized },
  });

  notifyTopic(`form:${formId}:fee`);
}

export async function publishForm(formId: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/publish`, {
    method: 'POST',
  });
  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function closeForm(formId: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/close`, {
    method: 'POST',
  });
  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function setFormArchived(
  formId: string,
  archived: boolean,
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/archive`, {
    method: 'POST',
    body: { archived },
  });
  notifyTopic(`form:${formId}`, 'forms:mine');
}

export async function setBatchGroupArchived(
  groupId: string,
  archived: boolean,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/batch-groups/${encodeURIComponent(groupId)}/archive`,
    {
      method: 'POST',
      body: { archived },
    },
  );
  notifyTopic(`batch-group:${groupId}`, 'forms:mine');
}

export function subscribeBatchGroup(
  groupId: string,
  onData: (group: BatchGroup | null) => void,
  onPermissionDenied?: () => void,
  shareToken?: string,
): Unsubscribe {
  const endpoint = shareToken
    ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/batch-group`
    : `/api/batch-groups/${encodeURIComponent(groupId)}`;

  return createRealtimeSubscription(
    `batch-group:${groupId}`,
    async () => {
      const res = await apiFetch<{ group: BatchGroup | null }>(endpoint, {
        authMode: shareToken ? 'optional' : 'required',
      });
      if (!res.group) return null;
      const hydrated = hydrateTimestamps(res.group);
      const sortedItems = [...(hydrated.items ?? [])].sort(
        (a, b) => a.batchNumber - b.batchNumber,
      );
      return { ...hydrated, items: sortedItems };
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) {
        if (shareToken && onPermissionDenied) onPermissionDenied();
        return;
      }
      if (isPermissionDeniedError(error) && onPermissionDenied) {
        onPermissionDenied();
        return;
      }
      console.error('Failed loading batch group:', error);
    },
    { shareToken },
  );
}

export async function updateBatchGroupTitle(
  groupId: string,
  title: string,
): Promise<BatchGroup> {
  const res = await apiFetch<{ group: BatchGroup }>(
    `/api/batch-groups/${encodeURIComponent(groupId)}`,
    {
      method: 'PATCH',
      body: { title },
    },
  );
  notifyTopic(`batch-group:${groupId}`, 'forms:mine');
  return hydrateTimestamps(res.group);
}

export async function createFormBatch(
  sourceForm: FormSummary,
  ownerId: string,
  ownerName: string,
  _maxBatchesPerGroup: number = MAX_BATCHES_PER_GROUP,
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/forms/${encodeURIComponent(sourceForm.id)}/batches`,
    {
      method: 'POST',
      body: {
        ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
      },
    },
  );

  const groupId = sourceForm.batchGroupId || sourceForm.id;
  notifyTopic(
    `batch-group:${groupId}`,
    `form:${sourceForm.id}`,
    'forms:mine',
    `forms:mine:${ownerId}`,
  );
  return res.id;
}

export async function deleteFormWithQuestions(formId: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}`, {
    method: 'DELETE',
  });
  notifyTopic(`form:${formId}`, `batch-group:${formId}`, 'forms:mine');
}

export async function addFormQuestion(
  formId: string,
  type: QuestionType,
  order: number,
  uploadMaxSizeMB = 5,
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/forms/${encodeURIComponent(formId)}/questions`,
    {
      method: 'POST',
      body: {
        type,
        order: Math.max(0, Math.floor(order)),
        uploadMaxSizeMB,
      },
    },
  );

  notifyTopic(`form:${formId}:questions`);
  return res.id;
}

export async function saveFormQuestion(
  formId: string,
  question: FormQuestion,
): Promise<void> {
  const rawTitle = question.title.trim();
  const isNonInput = isNonInputQuestionType(question.type);
  const cleanTitle = (
    isNonInput ? rawTitle : rawTitle || 'Pertanyaan Tanpa Judul'
  ).slice(0, QUESTION_TITLE_MAX_LENGTH);
  const cleanDescription = question.description.slice(0, QUESTION_DESC_MAX_LENGTH);

  const payload: {
    type: QuestionType;
    title: string;
    description: string;
    required: boolean;
    order: number;
    choiceSettings?: ChoiceSettings;
    uploadSettings?: UploadSettings;
    teamChoiceSettings?: TeamChoiceSettings;
    socialMediaSettings?: SocialMediaQuestionSettings;
    readOnlyTextSettings?: ReadOnlyTextSettings;
    contentBlockSettings?: ContentBlockSettings;
    imageSettings?: ImageContentSettings;
    copySnippetSettings?: CopySnippetSettings;
    fileAttachmentSettings?: FileAttachmentSettings;
    videoEmbedSettings?: VideoEmbedSettings;
    linkCardSettings?: LinkCardSettings;
    sectionSettings?: SectionSettings;
    pageBreakSettings?: PageBreakSettings;
    numberSettings?: NumberQuestionSettings;
    dateSettings?: DateQuestionSettings;
    metricsSettings?: MetricsRowSettings;
    consentSettings?: ConsentQuestionSettings;
    whatsappSettings?: WhatsAppQuestionSettings;
  } = {
    type: question.type,
    title: cleanTitle,
    description: cleanDescription,
    required: isNonInput ? false : Boolean(question.required),
    order: Math.max(0, Math.floor(question.order)),
  };

  if (
    question.type === 'choice' ||
    question.type === 'checkbox' ||
    question.type === 'dropdown'
  ) {
    payload.choiceSettings = question.choiceSettings;
  } else if (question.type === 'upload_file') {
    payload.uploadSettings = question.uploadSettings;
  } else if (question.type === 'choice_team') {
    payload.teamChoiceSettings = question.teamChoiceSettings;
  } else if (question.type === 'social_media') {
    payload.socialMediaSettings = question.socialMediaSettings;
  } else if (question.type === 'read_only_text') {
    payload.readOnlyTextSettings = question.readOnlyTextSettings;
  } else if (question.type === 'content_block') {
    payload.contentBlockSettings = question.contentBlockSettings;
  } else if (question.type === 'image') {
    payload.imageSettings = question.imageSettings;
  } else if (question.type === 'copy_snippet') {
    payload.copySnippetSettings = question.copySnippetSettings;
  } else if (question.type === 'file_attachment') {
    payload.fileAttachmentSettings = question.fileAttachmentSettings;
  } else if (question.type === 'video_embed') {
    payload.videoEmbedSettings = question.videoEmbedSettings;
  } else if (question.type === 'link_card') {
    payload.linkCardSettings = question.linkCardSettings;
  } else if (question.type === 'section') {
    payload.sectionSettings = question.sectionSettings;
  } else if (question.type === 'page_break') {
    payload.pageBreakSettings = question.pageBreakSettings;
  } else if (question.type === 'number') {
    payload.numberSettings = question.numberSettings;
  } else if (question.type === 'date') {
    payload.dateSettings = question.dateSettings;
  } else if (question.type === 'metrics_row') {
    payload.metricsSettings = question.metricsSettings;
  } else if (question.type === 'consent') {
    payload.consentSettings = question.consentSettings;
  } else if (question.type === 'whatsapp') {
    payload.whatsappSettings = question.whatsappSettings;
  }

  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/questions/${encodeURIComponent(question.id)}`,
    {
      method: 'PUT',
      body: payload,
    },
  );

  notifyTopic(`form:${formId}:questions`);
}

export async function duplicateFormQuestion(
  formId: string,
  source: FormQuestion,
  newOrder: number,
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/forms/${encodeURIComponent(formId)}/questions/duplicate`,
    {
      method: 'POST',
      body: {
        source,
        newOrder: Math.max(0, Math.floor(newOrder)),
      },
    },
  );

  notifyTopic(`form:${formId}:questions`);
  return res.id;
}

export async function uploadContentAttachmentFile(
  formId: string,
  questionId: string,
  file: File,
): Promise<{
  fileName: string;
  fileUrl: string;
  fileSize: number;
  contentType: string;
}> {
  if (!file || file.size <= 0) {
    throw new Error('File tidak valid atau kosong.');
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 25 MB.');
  }

  const safeFormId =
    /^[a-zA-Z0-9_-]{3,80}$/.test(formId) ? formId : 'template_assets';
  const safeQuestionId =
    /^[a-zA-Z0-9_-]{3,80}$/.test(questionId) ? questionId : 'attachment';

  try {
    const signRes = await fetch('/api/cloudinary/sign', {
      method: 'POST',
      credentials: 'include',
      headers: buildSessionHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({
        formId: safeFormId,
        submissionId: 'content_assets',
        questionId: safeQuestionId,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        fileSize: file.size,
      }),
    });

    if (signRes.ok) {
      const config = (await signRes.json()) as {
        mode: 'signed' | 'unsigned';
        cloudName: string;
        apiKey?: string;
        timestamp?: number;
        signature?: string;
        uploadPreset?: string;
        folder: string;
        publicId: string;
        resourceType?: string;
      };

      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', config.folder);
      formData.append('public_id', config.publicId);
      if (config.mode === 'signed' && config.apiKey && config.timestamp && config.signature) {
        formData.append('api_key', config.apiKey);
        formData.append('timestamp', String(config.timestamp));
        formData.append('signature', config.signature);
      } else if (config.uploadPreset) {
        formData.append('upload_preset', config.uploadPreset);
      }

      const resourceType = config.resourceType || 'auto';
      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`;
      const uploadRes = await fetch(endpoint, { method: 'POST', body: formData });
      const payload = (await uploadRes.json()) as {
        secure_url?: string;
        bytes?: number;
        error?: { message?: string };
      };
      if (uploadRes.ok && payload.secure_url) {
        return {
          fileName: file.name.slice(0, 180),
          fileUrl: payload.secure_url,
          fileSize: payload.bytes ?? file.size,
          contentType: file.type || 'application/octet-stream',
        };
      }
    }
  } catch {
    // Fall through to inline data URL fallback for small files
  }

  if (file.size <= CONTENT_ATTACHMENT_MAX_RAW_BYTES) {
    const allowedDataUrlPrefix =
      /^data:(application\/(pdf|vnd\.openxmlformats-officedocument\.[a-z0-9.-]+|vnd\.ms-excel|msword|zip)|text\/(plain|csv)|image\/(png|jpeg|jpg|webp|gif));base64,/i;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Gagal membaca file.'));
      reader.readAsDataURL(file);
    });
    if (
      allowedDataUrlPrefix.test(dataUrl) &&
      dataUrl.length <= CONTENT_ATTACHMENT_MAX_DATA_URL_LENGTH
    ) {
      return {
        fileName: file.name.slice(0, 180),
        fileUrl: dataUrl,
        fileSize: file.size,
        contentType: file.type || 'application/octet-stream',
      };
    }
  }

  throw new Error(
    'Penyimpanan file cloud belum aktif untuk file besar. Gunakan tautan URL (misalnya Google Drive) untuk file di atas 500 KB.',
  );
}

export async function deleteFormQuestion(
  formId: string,
  questionId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/questions/${encodeURIComponent(questionId)}`,
    { method: 'DELETE' },
  );

  notifyTopic(`form:${formId}:questions`);
}

export async function reorderFormQuestions(
  formId: string,
  orderedQuestionIds: string[],
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/forms/${encodeURIComponent(formId)}/questions/reorder`,
    {
      method: 'PUT',
      body: { orderedQuestionIds },
    },
  );

  notifyTopic(`form:${formId}:questions`);
}

export function subscribeUserFormTemplates(
  ownerId: string,
  onData: (templates: FormTemplateSummary[]) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    `form-templates:mine:${ownerId}`,
    async () => {
      const res = await apiFetch<{ templates: FormTemplateSummary[] }>(
        '/api/form-templates/mine',
      );
      return hydrateTimestamps(res.templates ?? []);
    },
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) return;
      console.error('Failed loading form templates:', error);
    },
  );
}

export async function getFormTemplate(
  templateId: string,
): Promise<FormTemplateSummary> {
  const res = await apiFetch<{ template: FormTemplateSummary }>(
    `/api/form-templates/${encodeURIComponent(templateId)}`,
  );
  return hydrateTimestamps(res.template);
}

export async function createCustomFormTemplate(
  ownerId: string,
  ownerName: string,
  input: {
    name: string;
    description: string;
    questions: FormTemplateQuestionSnapshot[];
    settings?: FormTemplateSettingsSnapshot;
  },
): Promise<FormTemplateSummary> {
  const cleanName = (input.name.trim() || 'Template Formulir').slice(
    0,
    FORM_TITLE_MAX_LENGTH,
  );
  const cleanDescription = input.description.slice(0, FORM_DESC_MAX_LENGTH);

  const res = await apiFetch<{ template: FormTemplateSummary }>(
    '/api/form-templates',
    {
      method: 'POST',
      body: {
        ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
        name: cleanName,
        description: cleanDescription,
        questions: input.questions,
        ...(input.settings !== undefined ? { settings: input.settings } : {}),
      },
    },
  );

  notifyTopic('form-templates:mine', `form-templates:mine:${ownerId}`);
  return hydrateTimestamps(res.template);
}

export async function saveFormAsTemplate(
  formId: string,
  ownerId: string,
  ownerName: string,
  input: { name: string; description: string },
): Promise<FormTemplateSummary> {
  const cleanName = (input.name.trim() || 'Template Formulir').slice(
    0,
    FORM_TITLE_MAX_LENGTH,
  );
  const cleanDescription = input.description.slice(0, FORM_DESC_MAX_LENGTH);

  const res = await apiFetch<{ template: FormTemplateSummary }>(
    `/api/forms/${encodeURIComponent(formId)}/template`,
    {
      method: 'POST',
      body: {
        ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
        name: cleanName,
        description: cleanDescription,
      },
    },
  );

  notifyTopic('form-templates:mine', `form-templates:mine:${ownerId}`);
  return hydrateTimestamps(res.template);
}

export async function updateFormTemplate(
  templateId: string,
  ownerId: string,
  input: {
    name: string;
    description: string;
    questions?: FormTemplateQuestionSnapshot[];
    settings?: FormTemplateSettingsSnapshot;
  },
): Promise<FormTemplateSummary> {
  const cleanName = (input.name.trim() || 'Template Formulir').slice(
    0,
    FORM_TITLE_MAX_LENGTH,
  );
  const cleanDescription = input.description.slice(0, FORM_DESC_MAX_LENGTH);

  const res = await apiFetch<{ template: FormTemplateSummary }>(
    `/api/form-templates/${encodeURIComponent(templateId)}`,
    {
      method: 'PATCH',
      body: {
        name: cleanName,
        description: cleanDescription,
        ...(input.questions !== undefined ? { questions: input.questions } : {}),
        ...(input.settings !== undefined ? { settings: input.settings } : {}),
      },
    },
  );

  notifyTopic('form-templates:mine', `form-templates:mine:${ownerId}`);
  return hydrateTimestamps(res.template);
}

export async function deleteFormTemplate(
  templateId: string,
  ownerId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/form-templates/${encodeURIComponent(templateId)}`,
    {
      method: 'DELETE',
    },
  );

  notifyTopic('form-templates:mine', `form-templates:mine:${ownerId}`);
}

export async function createFormFromTemplate(
  templateId: string,
  ownerId: string,
  ownerName: string,
  initialResponseLimit: number | null = null,
): Promise<string> {
  const sanitizedLimit =
    typeof initialResponseLimit === 'number' && initialResponseLimit >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, Math.round(initialResponseLimit))
      : null;

  const res = await apiFetch<{ id: string }>(
    `/api/form-templates/${encodeURIComponent(templateId)}/use`,
    {
      method: 'POST',
      body: {
        ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
        initialResponseLimit: sanitizedLimit,
      },
    },
  );

  notifyTopic(
    'forms:mine',
    `forms:mine:${ownerId}`,
    'form-templates:mine',
    `form-templates:mine:${ownerId}`,
    'dashboard:performance',
    `dashboard:performance:${ownerId}`,
  );
  return res.id;
}

export async function createFormFromSystemPreset(
  presetKey: string,
  ownerId: string,
  ownerName: string,
): Promise<string> {
  const res = await apiFetch<{ id: string }>(
    `/api/form-templates/presets/${encodeURIComponent(presetKey)}/use`,
    {
      method: 'POST',
      body: {
        ownerName: (ownerName.trim() || 'Pengguna').slice(0, 80),
      },
    },
  );

  notifyTopic(
    'forms:mine',
    `forms:mine:${ownerId}`,
    'dashboard:performance',
    `dashboard:performance:${ownerId}`,
  );
  return res.id;
}

export async function distributeForm(
  formId: string,
  ownerName: string,
  recipients: Array<{ recipientId: string; recipientName: string; connectionId?: string | null }>,
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/forms/${encodeURIComponent(formId)}/distribute`, {
    method: 'POST',
    body: { ownerName, recipients },
  });
  notifyTopic(`form:${formId}:distributions`, 'forms:shared');
}

export function subscribeSharedFormsToMe(
  userId: string,
  onData: (forms: SharedFormRecord[]) => void,
): Unsubscribe {
  return createPollingSubscription(
    [`forms:shared:${userId}`, 'forms:shared'],
    async () => {
      const res = await apiFetch<{ forms: SharedFormRecord[] }>('/api/forms/shared-to-me');
      return hydrateTimestamps(res.forms ?? []);
    },
    onData,
    undefined,
    8000,
  );
}

export function subscribeFormDistributions(
  formId: string,
  onData: (distributions: SharedFormRecord[]) => void,
): Unsubscribe {
  return createPollingSubscription(
    [`form:${formId}:distributions`],
    async () => {
      const res = await apiFetch<{ distributions: SharedFormRecord[] }>(
        `/api/forms/${encodeURIComponent(formId)}/distributions`,
      );
      return hydrateTimestamps(res.distributions ?? []);
    },
    onData,
    undefined,
    8000,
  );
}

export async function deleteFormDistribution(distributionId: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/form-distributions/${encodeURIComponent(distributionId)}`, {
    method: 'DELETE',
  });
  notifyTopic('forms:shared');
}

