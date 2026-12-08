import {
  isNonInputQuestionType,
  type FormQuestion,
  type FormSummary,
  type MetricsRowAnswer,
  type QuestionAnswerValue,
  type QuestionSnapshot,
  type SubmissionRecord,
  type UploadedFileAnswer,
  type UploadFileCategory,
  type UploadSettings,
} from '@/src/types/form';
import type {
  SocialMediaAnswer,
  SocialPlatform,
} from '@/src/types/socialMedia';
import {
  SOCIAL_URL_MAX_LENGTH,
  SOCIAL_USERNAME_MAX_LENGTH,
} from '@/src/services/socialMediaService';
import { uploadSensitiveSubmissionFile } from '@/src/services/sensitiveFileService';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  ApiError,
  apiFetch,
  buildSessionHeaders,
  createRealtimeSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';
import {
  isConsentAnswer,
  isMetricsRowAnswer,
  normalizeWhatsAppNumber,
  parseNumericValue,
} from '@/src/utils/formFieldUtils';

export type FormFetchResult =
  | { state: 'ok'; form: FormSummary }
  | { state: 'not_found' }
  | { state: 'unavailable' };

export function isFormQuotaFull(
  form: Pick<FormSummary, 'responseCount' | 'responseLimit'>,
): boolean {
  return (
    typeof form.responseLimit === 'number' &&
    form.responseLimit >= 1 &&
    form.responseCount >= form.responseLimit
  );
}

export type FormScheduleState = 'open' | 'before_open' | 'after_close';

export function getFormScheduleState(
  form: Pick<FormSummary, 'submissionOpenAt' | 'submissionCloseAt'>,
  nowMs: number = Date.now(),
): FormScheduleState {
  const openMs = form.submissionOpenAt?.toMillis?.() ?? null;
  const closeMs = form.submissionCloseAt?.toMillis?.() ?? null;
  if (openMs !== null && nowMs < openMs) {
    return 'before_open';
  }
  if (closeMs !== null && nowMs > closeMs) {
    return 'after_close';
  }
  return 'open';
}

export async function getFormForSubmission(
  formId: string,
): Promise<FormFetchResult> {
  try {
    const res = await apiFetch<{ form: FormSummary | null }>(
      `/api/forms/${encodeURIComponent(formId)}`,
      { authMode: 'optional' },
    );
    if (!res.form) {
      return { state: 'not_found' };
    }
    return {
      state: 'ok',
      form: hydrateTimestamps(res.form),
    };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return { state: 'unavailable' };
    }
    if (error instanceof ApiError && error.status === 404) {
      return { state: 'not_found' };
    }
    throw error;
  }
}

export async function getFormQuestionsForSubmission(
  formId: string,
): Promise<FormQuestion[]> {
  const res = await apiFetch<{ questions: FormQuestion[] }>(
    `/api/forms/${encodeURIComponent(formId)}/questions`,
    { authMode: 'optional' },
  );
  const items = hydrateTimestamps(res.questions ?? []);
  items.sort((a, b) => a.order - b.order);
  return items;
}

function fileMatchesCategory(file: File, category: UploadFileCategory): boolean {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  switch (category) {
    case 'any':
      return true;
    case 'image':
      return (
        mime.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(name)
      );
    case 'pdf':
      return mime === 'application/pdf' || name.endsWith('.pdf');
    case 'document':
      return (
        mime.includes('word') ||
        mime === 'text/plain' ||
        /\.(doc|docx|txt|rtf|odt)$/.test(name)
      );
    case 'spreadsheet':
      return (
        mime.includes('sheet') ||
        mime.includes('excel') ||
        mime === 'text/csv' ||
        /\.(xls|xlsx|csv|ods)$/.test(name)
      );
  }
}

export function validateFileAgainstSettings(
  file: File,
  settings?: UploadSettings,
): { valid: boolean; error?: string } {
  const maxMB = settings?.maxSizeMB ?? 5;
  const maxBytes = maxMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `Ukuran file melebihi batas maksimal ${maxMB} MB.`,
    };
  }

  if (
    settings?.isSensitive &&
    /\.(html?|svg|js|mjs|cjs|exe|bat|cmd|sh|php|jsp)$/i.test(file.name)
  ) {
    return {
      valid: false,
      error: 'Jenis file tersebut tidak diizinkan untuk unggahan sensitif.',
    };
  }

  const accepted = settings?.acceptedTypes ?? ['any'];
  if (!accepted.includes('any')) {
    const matched = accepted.some((cat) => fileMatchesCategory(file, cat));
    if (!matched) {
      return {
        valid: false,
        error: 'Jenis file tidak sesuai dengan pengaturan formulir.',
      };
    }
  }

  return { valid: true };
}

export function getAcceptAttribute(settings?: UploadSettings): string | undefined {
  const accepted = settings?.acceptedTypes ?? ['any'];
  if (accepted.includes('any')) return undefined;

  const parts: string[] = [];
  if (accepted.includes('image')) parts.push('image/*');
  if (accepted.includes('pdf')) parts.push('.pdf,application/pdf');
  if (accepted.includes('document')) parts.push('.doc,.docx,.txt,.rtf,.odt');
  if (accepted.includes('spreadsheet')) parts.push('.xls,.xlsx,.csv,.ods');
  return parts.join(',');
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

interface CloudinarySignResponse {
  mode: 'signed' | 'unsigned';
  cloudName: string;
  apiKey?: string;
  timestamp?: number;
  signature?: string;
  uploadPreset?: string;
  folder: string;
  publicId: string;
  resourceType?: string;
}

async function getCloudinaryUploadConfig(
  formId: string,
  submissionId: string,
  questionId: string,
  file: File,
): Promise<CloudinarySignResponse> {
  const signRes = await withTimeout(
    fetch('/api/cloudinary/sign', {
      method: 'POST',
      credentials: 'include',
      headers: buildSessionHeaders({
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({
        formId,
        submissionId,
        questionId,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        fileSize: file.size,
      }),
    }),
    10000,
    'Gagal menghubungi server untuk menyiapkan unggahan Cloudinary.',
  );

  if (signRes.ok) {
    return (await signRes.json()) as CloudinarySignResponse;
  }

  const fallbackCloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as
    | string
    | undefined;
  const fallbackPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as
    | string
    | undefined;
  if (fallbackCloudName && fallbackPreset) {
    const safeName =
      file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'file';
    const isImageOrPdf =
      file.type.startsWith('image/') ||
      file.type.startsWith('video/') ||
      file.type === 'application/pdf' ||
      /\.(png|jpe?g|webp|gif|bmp|svg|pdf)$/i.test(file.name);
    const baseName = isImageOrPdf
      ? safeName.replace(/\.[^.]+$/, '') || 'file'
      : safeName;
    return {
      mode: 'unsigned',
      cloudName: fallbackCloudName.trim(),
      uploadPreset: fallbackPreset.trim(),
      folder: `forbiz/forms/${formId}/${submissionId}`,
      publicId: `${questionId}_${baseName}`.slice(0, 140),
      resourceType: 'auto',
    };
  }

  let errorMsg = 'Gagal menyiapkan unggahan file ke Cloudinary.';
  try {
    const errPayload = (await signRes.json()) as { error?: string };
    if (errPayload.error) {
      errorMsg = errPayload.error;
    }
  } catch {
    // Keep default message
  }
  throw new Error(errorMsg);
}

async function uploadSubmissionFile(
  formId: string,
  submissionId: string,
  questionId: string,
  file: File,
): Promise<UploadedFileAnswer> {
  const config = await getCloudinaryUploadConfig(
    formId,
    submissionId,
    questionId,
    file,
  );

  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', config.folder);
  formData.append('public_id', config.publicId);

  if (config.mode === 'signed') {
    if (!config.apiKey || !config.timestamp || !config.signature) {
      throw new Error('Konfigurasi tanda tangan Cloudinary tidak lengkap.');
    }
    formData.append('api_key', config.apiKey);
    formData.append('timestamp', String(config.timestamp));
    formData.append('signature', config.signature);
  } else {
    if (!config.uploadPreset) {
      throw new Error('Upload preset Cloudinary belum dikonfigurasi.');
    }
    formData.append('upload_preset', config.uploadPreset);
  }

  const resourceType = config.resourceType || 'auto';
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`;

  try {
    const response = await withTimeout(
      fetch(endpoint, {
        method: 'POST',
        body: formData,
      }),
      30000,
      'Upload file ke Cloudinary melebihi batas waktu. Periksa koneksi internet Anda dan coba lagi.',
    );

    const payload = (await response.json()) as {
      secure_url?: string;
      public_id?: string;
      bytes?: number;
      error?: { message?: string };
    };

    if (!response.ok || !payload.secure_url) {
      const rawMessage = payload.error?.message || '';
      if (/file size too large/i.test(rawMessage)) {
        throw new Error(
          'Ukuran file melebihi batas paket Cloudinary (maksimal 10 MB untuk akun gratis).',
        );
      }
      if (/invalid signature|unknown api_key|upload preset/i.test(rawMessage)) {
        throw new Error(
          'Konfigurasi Cloudinary tidak valid. Periksa kembali Cloud Name, API Key/Secret, atau Upload Preset.',
        );
      }
      throw new Error(
        rawMessage ||
          'Gagal mengunggah file ke Cloudinary. Coba lagi beberapa saat lagi.',
      );
    }

    return {
      fileName: file.name,
      fileSize: typeof payload.bytes === 'number' ? payload.bytes : file.size,
      contentType: file.type || 'application/octet-stream',
      storagePath: payload.public_id || `${config.folder}/${config.publicId}`,
      downloadURL: payload.secure_url,
    };
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Gagal mengunggah file ke Cloudinary.');
  }
}

export interface SubmitFormInput {
  form: FormSummary;
  questions: FormQuestion[];
  userId: string;
  userName: string;
  textAndChoiceAnswers: Record<string, QuestionAnswerValue>;
  otherChoiceInputs?: Record<string, string>;
  otherTeamInputs?: Record<string, string>;
  pendingFiles: Record<string, File>;
  pendingMultiFiles?: Record<string, File[]>;
  stageId?: string;
  existingSubmissionId?: string;
}

export interface StageProgressResult {
  submission: SubmissionRecord | null;
  rejectedStage1Submission: SubmissionRecord | null;
}

export interface SubmitFormResult {
  submissionId: string;
}

function generateClientSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  }
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface SubmitRevisionInput {
  submissionId: string;
  form: FormSummary;
  questions: FormQuestion[];
  userId: string;
  userName: string;
  textAndChoiceAnswers: Record<string, QuestionAnswerValue>;
  otherChoiceInputs?: Record<string, string>;
  otherTeamInputs?: Record<string, string>;
  pendingFiles: Record<string, File>;
  existingFileAnswers?: Record<string, UploadedFileAnswer>;
  pendingMultiFiles?: Record<string, File[]>;
  existingMultiFileAnswers?: Record<string, UploadedFileAnswer[]>;
  stageId?: string;
}

async function buildFinalSubmissionAnswers(input: {
  formId: string;
  submissionId: string;
  questions: FormQuestion[];
  textAndChoiceAnswers: Record<string, QuestionAnswerValue>;
  otherChoiceInputs?: Record<string, string>;
  otherTeamInputs?: Record<string, string>;
  pendingFiles: Record<string, File>;
  existingFileAnswers?: Record<string, UploadedFileAnswer>;
  pendingMultiFiles?: Record<string, File[]>;
  existingMultiFileAnswers?: Record<string, UploadedFileAnswer[]>;
}): Promise<{
  finalAnswers: Record<string, QuestionAnswerValue>;
  questionSnapshots: QuestionSnapshot[];
}> {
  const {
    formId,
    submissionId,
    questions,
    textAndChoiceAnswers,
    otherChoiceInputs = {},
    otherTeamInputs = {},
    pendingFiles,
    existingFileAnswers = {},
    pendingMultiFiles = {},
    existingMultiFileAnswers = {},
  } = input;

  const finalAnswers: Record<string, QuestionAnswerValue> = {};

  for (const question of questions) {
    if (isNonInputQuestionType(question.type)) {
      continue;
    }
    if (question.type === 'upload_file') {
      if (question.uploadSettings?.allowMultiple) {
        const existingList = existingMultiFileAnswers[question.id] ?? [];
        const filesToUpload = pendingMultiFiles[question.id] ?? [];
        const maxFiles = Math.min(10, Math.max(2, question.uploadSettings.maxFiles ?? 5));
        const uploadedList: UploadedFileAnswer[] = [];

        for (const file of filesToUpload) {
          if (existingList.length + uploadedList.length >= maxFiles) break;
          const uploaded = question.uploadSettings.isSensitive
            ? await uploadSensitiveSubmissionFile(
                formId,
                submissionId,
                question.id,
                file,
              )
            : await uploadSubmissionFile(
                formId,
                submissionId,
                question.id,
                file,
              );
          uploadedList.push(uploaded);
        }

        const combined = [...existingList, ...uploadedList].slice(0, maxFiles);
        if (combined.length > 0) {
          finalAnswers[question.id] = combined;
        }
      } else {
        const file = pendingFiles[question.id];
        if (file) {
          finalAnswers[question.id] = question.uploadSettings?.isSensitive
            ? await uploadSensitiveSubmissionFile(
                formId,
                submissionId,
                question.id,
                file,
              )
            : await uploadSubmissionFile(
                formId,
                submissionId,
                question.id,
                file,
              );
        } else if (existingFileAnswers[question.id]) {
          finalAnswers[question.id] = existingFileAnswers[question.id];
        }
      }
    } else if (
      question.type === 'choice' ||
      question.type === 'checkbox' ||
      question.type === 'dropdown'
    ) {
      const value = textAndChoiceAnswers[question.id];
      const allowOther = question.choiceSettings?.allowOther !== false;
      const customChoice = (otherChoiceInputs[question.id] ?? '').trim().slice(0, 150);

      if (question.type === 'checkbox' || (question.type === 'choice' && question.choiceSettings?.allowMultiple)) {
        if (Array.isArray(value) && value.length > 0) {
          const resolved = value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => {
              if (item === '__other__') {
                return allowOther ? customChoice : '';
              }
              return item;
            })
            .filter((item) => item.length > 0);
          if (resolved.length > 0) {
            finalAnswers[question.id] = Array.from(new Set(resolved));
          }
        }
      } else if (value === '__other__') {
        if (allowOther && customChoice) {
          finalAnswers[question.id] = customChoice;
        }
      } else if (typeof value === 'string' && value.trim().length > 0) {
        finalAnswers[question.id] = value;
      }
    } else if (question.type === 'choice_team') {
      const value = textAndChoiceAnswers[question.id];
      if (value === '__other__') {
        const customName = (otherTeamInputs[question.id] ?? '').trim().slice(0, 100);
        if (customName && question.teamChoiceSettings?.allowOther !== false) {
          finalAnswers[question.id] = {
            connectionId: 'other',
            memberId: '',
            teamName: customName,
          };
        }
      } else if (typeof value === 'string' && value.trim().length > 0) {
        const matchedTeam = question.teamChoiceSettings?.teams.find(
          (t) => t.connectionId === value,
        );
        if (matchedTeam) {
          finalAnswers[question.id] = {
            connectionId: matchedTeam.connectionId,
            memberId: matchedTeam.memberId,
            teamName: matchedTeam.teamName,
          };
        }
      }
    } else if (question.type === 'social_media') {
      const value = textAndChoiceAnswers[question.id];
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        const allowedPlatforms = new Set<SocialPlatform>(
          question.socialMediaSettings?.platforms ?? [],
        );
        const cleaned: SocialMediaAnswer = {};
        for (const [platKey, entry] of Object.entries(value as SocialMediaAnswer)) {
          if (!entry || typeof entry !== 'object') continue;
          const platform = (entry.platform ?? platKey) as SocialPlatform;
          if (!allowedPlatforms.has(platform)) continue;
          const username = String(entry.username ?? '')
            .trim()
            .replace(/^@+/, '')
            .slice(0, SOCIAL_USERNAME_MAX_LENGTH);
          if (!username) continue;
          const accountUrl = String(entry.accountUrl ?? '')
            .trim()
            .slice(0, SOCIAL_URL_MAX_LENGTH);
          const rawFollowers = entry.followersCount;
          const followersCount =
            typeof rawFollowers === 'number' &&
            Number.isSafeInteger(rawFollowers) &&
            rawFollowers >= 0 &&
            rawFollowers <= 2_000_000_000
              ? rawFollowers
              : null;
          cleaned[platform] = {
            platform,
            username,
            accountUrl,
            ...(followersCount !== null ? { followersCount } : {}),
          };
        }
        if (Object.keys(cleaned).length > 0) {
          finalAnswers[question.id] = cleaned;
        }
      }
    } else if (question.type === 'number') {
      const parsed = parseNumericValue(textAndChoiceAnswers[question.id]);
      if (parsed !== null) {
        finalAnswers[question.id] = parsed;
      }
    } else if (question.type === 'date') {
      const value = textAndChoiceAnswers[question.id];
      if (typeof value === 'string' && value.trim().length > 0) {
        finalAnswers[question.id] = value.trim().slice(0, 32);
      }
    } else if (question.type === 'metrics_row') {
      const rawVal = textAndChoiceAnswers[question.id];
      if (isMetricsRowAnswer(rawVal)) {
        const fields = question.metricsSettings?.fields ?? [];
        const cleanedValues: Record<string, string | number> = {};
        for (const field of fields) {
          const fieldVal = rawVal.values[field.id];
          if (fieldVal === undefined || fieldVal === null) continue;
          if (field.type === 'number' || field.type === 'currency') {
            const parsed = parseNumericValue(fieldVal);
            if (parsed !== null) {
              cleanedValues[field.id] = parsed;
            }
          } else {
            const trimmed = String(fieldVal).trim().slice(0, 300);
            if (trimmed.length > 0) {
              cleanedValues[field.id] = trimmed;
            }
          }
        }
        if (Object.keys(cleanedValues).length > 0) {
          const metricAnswer: MetricsRowAnswer = {
            kind: 'metrics_row',
            values: cleanedValues,
          };
          finalAnswers[question.id] = metricAnswer;
        }
      }
    } else if (question.type === 'consent') {
      const rawVal = textAndChoiceAnswers[question.id];
      if (isConsentAnswer(rawVal) && rawVal.agreed) {
        finalAnswers[question.id] = {
          kind: 'consent',
          agreed: true,
          agreedAt:
            typeof rawVal.agreedAt === 'string' && rawVal.agreedAt
              ? rawVal.agreedAt
              : new Date().toISOString(),
        };
      }
    } else if (question.type === 'whatsapp') {
      const rawVal = textAndChoiceAnswers[question.id];
      if (typeof rawVal === 'string' && rawVal.trim().length > 0) {
        const normalized = normalizeWhatsAppNumber(
          rawVal,
          question.whatsappSettings?.defaultCountryCode ?? '+62',
        );
        if (normalized) {
          finalAnswers[question.id] = normalized;
        }
      }
    } else {
      const value = textAndChoiceAnswers[question.id];
      if (typeof value === 'string' && value.trim().length > 0) {
        finalAnswers[question.id] = value.trim();
      }
    }
  }

  const questionSnapshots: QuestionSnapshot[] = questions
    .filter((q) => !isNonInputQuestionType(q.type))
    .map((q) => ({
      id: q.id,
      title: q.title,
      type: q.type,
      order: q.order,
    }));

  return { finalAnswers, questionSnapshots };
}

export async function submitFormResponse(
  input: SubmitFormInput,
): Promise<SubmitFormResult> {
  const {
    form,
    questions,
    userId,
    userName,
    textAndChoiceAnswers,
    otherChoiceInputs = {},
    otherTeamInputs = {},
    pendingFiles,
    pendingMultiFiles = {},
    stageId,
    existingSubmissionId,
  } = input;
  const submissionId = existingSubmissionId || generateClientSubmissionId();
  const cleanUserName = (userName.trim() || 'Pengguna').slice(0, 80);

  const hasAnyPendingUpload =
    Object.keys(pendingFiles).length > 0 ||
    Object.values(pendingMultiFiles).some((arr) => arr.length > 0);

  if (hasAnyPendingUpload) {
    const preCheck = await getFormForSubmission(form.id);
    if (preCheck.state !== 'ok') {
      throw new Error('Formulir tidak ditemukan.');
    }
    if (preCheck.form.status !== 'Published') {
      throw new Error(
        'Formulir sudah ditutup atau tidak lagi menerima jawaban.',
      );
    }
    if (!existingSubmissionId) {
      if (isFormQuotaFull(preCheck.form)) {
        throw new Error('Kuota pengisian formulir sudah penuh.');
      }
      if (
        typeof preCheck.form.perUserResponseLimit === 'number' &&
        preCheck.form.perUserResponseLimit >= 1
      ) {
        const currentUserCount = await getMyFormSubmissionCount(form.id);
        if (currentUserCount >= preCheck.form.perUserResponseLimit) {
          throw new Error(
            `Anda telah mencapai batas maksimal pengisian (${preCheck.form.perUserResponseLimit} kali) untuk formulir ini.`,
          );
        }
      }
    }
  }

  const { finalAnswers, questionSnapshots } = await buildFinalSubmissionAnswers({
    formId: form.id,
    submissionId,
    questions,
    textAndChoiceAnswers,
    otherChoiceInputs,
    otherTeamInputs,
    pendingFiles,
    pendingMultiFiles,
  });

  const res = await apiFetch<{ submissionId: string }>('/api/submissions', {
    method: 'POST',
    body: {
      submissionId,
      formId: form.id,
      userName: cleanUserName,
      answers: finalAnswers,
      questionSnapshots,
      ...(stageId ? { stageId } : {}),
    },
    timeoutMs: 20000,
  });

  notifyTopic(
    `submissions:form:${form.id}`,
    'submissions:form',
    'submissions:mine',
    `submissions:mine:${userId}`,
    `form:${form.id}`,
    'forms:mine',
    `my-submission-target:${form.id}`,
    `submission-targets:mine:${userId}`,
    `submission-targets:form:${form.id}`,
  );

  return { submissionId: res.submissionId };
}

export async function getMyRevisionSubmission(
  formId: string,
): Promise<SubmissionRecord | null> {
  try {
    const res = await apiFetch<{ submission: SubmissionRecord | null }>(
      `/api/forms/${encodeURIComponent(formId)}/my-revision`,
    );
    return res.submission ? hydrateTimestamps(res.submission) : null;
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403 || error.status === 404)
    ) {
      return null;
    }
    throw error;
  }
}

export async function getMyStageProgress(
  formId: string,
): Promise<StageProgressResult> {
  try {
    const res = await apiFetch<StageProgressResult>(
      `/api/forms/${encodeURIComponent(formId)}/my-stage-progress`,
    );
    return {
      submission: res.submission ? hydrateTimestamps(res.submission) : null,
      rejectedStage1Submission: res.rejectedStage1Submission
        ? hydrateTimestamps(res.rejectedStage1Submission)
        : null,
    };
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403 || error.status === 404)
    ) {
      return { submission: null, rejectedStage1Submission: null };
    }
    throw error;
  }
}

export async function getMyFormSubmissionCount(
  formId: string,
): Promise<number> {
  const res = await apiFetch<{ count: number }>(
    `/api/forms/${encodeURIComponent(formId)}/my-submission-count`,
  );
  return Math.max(0, Number(res.count) || 0);
}

export function subscribeMyFormSubmissionCount(
  formId: string,
  userId: string,
  onData: (count: number) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    ['submissions:mine', `submissions:mine:${userId}`, `form:${formId}`],
    () => getMyFormSubmissionCount(formId),
    onData,
    (error) => {
      if (error instanceof ApiError && error.status === 401) return;
      console.error('Failed loading user submission count:', error);
    },
  );
}

export async function submitRevisionResponse(
  input: SubmitRevisionInput,
): Promise<SubmitFormResult> {
  const {
    submissionId,
    form,
    questions,
    userId,
    userName,
    textAndChoiceAnswers,
    otherChoiceInputs = {},
    otherTeamInputs = {},
    pendingFiles,
    existingFileAnswers = {},
    pendingMultiFiles = {},
    existingMultiFileAnswers = {},
    stageId,
  } = input;
  const cleanUserName = (userName.trim() || 'Pengguna').slice(0, 80);

  const { finalAnswers, questionSnapshots } = await buildFinalSubmissionAnswers({
    formId: form.id,
    submissionId,
    questions,
    textAndChoiceAnswers,
    otherChoiceInputs,
    otherTeamInputs,
    pendingFiles,
    existingFileAnswers,
    pendingMultiFiles,
    existingMultiFileAnswers,
  });

  const res = await apiFetch<{ submissionId: string }>(
    `/api/submissions/${encodeURIComponent(submissionId)}/revise`,
    {
      method: 'PATCH',
      body: {
        userName: cleanUserName,
        answers: finalAnswers,
        questionSnapshots,
        ...(stageId ? { stageId } : {}),
      },
      timeoutMs: 20000,
    },
  );

  notifyTopic(
    `submissions:form:${form.id}`,
    'submissions:form',
    'submissions:mine',
    `submissions:mine:${userId}`,
    `form:${form.id}`,
    'forms:mine',
    `my-submission-target:${form.id}`,
    `submission-targets:mine:${userId}`,
    `submission-targets:form:${form.id}`,
  );

  return { submissionId: res.submissionId };
}

export async function getSubmissionById(
  submissionId: string,
): Promise<SubmissionRecord | null> {
  try {
    const res = await apiFetch<{ submission: SubmissionRecord | null }>(
      `/api/submissions/${encodeURIComponent(submissionId)}`,
    );
    return res.submission ? hydrateTimestamps(res.submission) : null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
      return null;
    }
    throw error;
  }
}
