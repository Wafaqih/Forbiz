import {
  isNonInputQuestionType,
  type ApprovalStatus,
  type CustomConditionDefinition,
  type FormQuestion,
  type FormSummary,
  type QuestionAnswerValue,
  type SubmissionRecord,
} from '@/src/types/form';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  apiFetch,
  createRealtimeSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import {
  CUSTOM_CONDITION_NOTE_MAX,
  CUSTOM_CONDITION_UNASSIGNED_KEY,
} from '@/src/utils/customCondition';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';
import {
  formatMetricsRowAsText,
  formatQuestionAnswerText,
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
  parseNumericValue,
} from '@/src/utils/formFieldUtils';
import * as XLSX from 'xlsx';

export {
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
};

export interface SheetColumn {
  id: string;
  title: string;
  isArchived: boolean;
  question?: FormQuestion;
}

export interface SummaryRow {
  key: string;
  label: string;
  count: number;
  isEmpty?: boolean;
}

export interface NumericColumnSummary {
  count: number;
  sum: number;
  average: number;
  min: number;
  max: number;
  mode: 'number' | 'currency';
  allowDecimal?: boolean;
  unit?: string;
}

export type SummaryGroupBy =
  | '__userName__'
  | '__submittedDate__'
  | '__approvalStatus__'
  | '__customCondition__'
  | string;

export interface SummaryEntry {
  key: string;
  label: string;
  isEmpty: boolean;
}

export type ApprovalStatusResolver = (
  sub: SubmissionRecord,
) => ApprovalStatus | string | null | undefined;

function createSummaryEntry(
  rawLabel: string,
  isEmpty = false,
  explicitKey?: string,
): SummaryEntry {
  const cleanLabel = rawLabel.trim();
  const key = explicitKey ?? (isEmpty ? '__empty__' : cleanLabel.toLowerCase());
  return {
    key,
    label: isEmpty ? '(Kosong)' : cleanLabel,
    isEmpty,
  };
}

export function extractSubmissionSummaryEntries(
  sub: SubmissionRecord,
  groupBy: SummaryGroupBy,
  activeQuestion?: FormQuestion,
  getApprovalStatus?: ApprovalStatusResolver,
): SummaryEntry[] {
  if (groupBy === '__userName__') {
    const name = (sub.userName ?? '').trim();
    return [name ? createSummaryEntry(name) : createSummaryEntry('', true)];
  }

  if (groupBy === '__submittedDate__') {
    const ts = sub.submittedAt;
    if (ts && typeof ts.toDate === 'function') {
      const d = ts.toDate();
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return [createSummaryEntry(formatIndonesianDate(ts), false, dateKey)];
    }
    return [createSummaryEntry('-', true, '__no_date__')];
  }

  if (groupBy === '__approvalStatus__') {
    const raw = getApprovalStatus ? getApprovalStatus(sub) : sub.approvalStatus;
    if (raw === null) {
      return [
        {
          key: '__not_submitted__',
          label: 'Belum Mengisi',
          isEmpty: true,
        },
      ];
    }
    const normalized = normalizeApprovalStatus(raw);
    return [
      {
        key: normalized,
        label: APPROVAL_STATUS_META[normalized].label,
        isEmpty: false,
      },
    ];
  }

  if (groupBy === '__customCondition__') {
    const condId = (sub.customConditionId ?? '').trim();
    if (!condId) {
      return [
        {
          key: CUSTOM_CONDITION_UNASSIGNED_KEY,
          label: 'Tanpa Kondisi',
          isEmpty: true,
        },
      ];
    }
    return [
      {
        key: condId,
        label: (sub.customConditionLabel ?? '').trim() || 'Kondisi Kustom',
        isEmpty: false,
      },
    ];
  }

  const val = sub.answers?.[groupBy];

  if (
    val === undefined ||
    val === null ||
    val === '' ||
    (Array.isArray(val) && val.length === 0)
  ) {
    return [createSummaryEntry('', true)];
  }

  if (isUploadedFileAnswerArray(val)) {
    return val.map((item) =>
      createSummaryEntry(
        isSensitiveFileObject(item)
          ? 'Sensitif Content (Terkunci)'
          : item.fileName || 'File terlampir',
      ),
    );
  }

  if (Array.isArray(val)) {
    const entries: SummaryEntry[] = [];
    for (const item of val) {
      const text = String(item ?? '').trim();
      if (text) {
        entries.push(createSummaryEntry(text));
      }
    }
    return entries.length > 0 ? entries : [createSummaryEntry('', true)];
  }

  if (isUploadedFileAnswer(val)) {
    return [
      createSummaryEntry(
        isSensitiveFileObject(val)
          ? 'Sensitif Content (Terkunci)'
          : val.fileName || 'File terlampir',
      ),
    ];
  }

  if (isTeamChoiceAnswer(val)) {
    return [createSummaryEntry(val.teamName || 'Tim dipilih')];
  }

  if (isMetricsRowAnswer(val)) {
    const text = formatMetricsRowAsText(val, activeQuestion?.metricsSettings).trim();
    return [text ? createSummaryEntry(text) : createSummaryEntry('', true)];
  }

  if (isConsentAnswer(val)) {
    return [createSummaryEntry(val.agreed ? 'Disetujui' : 'Tidak dicentang')];
  }

  if (isSocialMediaAnswer(val)) {
    const text = formatSocialMediaAnswerAsText(val).trim();
    return [text ? createSummaryEntry(text) : createSummaryEntry('', true)];
  }

  const text = formatAnswerAsText(val, activeQuestion).trim();
  return [text ? createSummaryEntry(text) : createSummaryEntry('', true)];
}

export function doesSubmissionMatchSummaryRow(
  sub: SubmissionRecord,
  groupBy: SummaryGroupBy,
  rowKey: string,
  activeQuestion?: FormQuestion,
  getApprovalStatus?: ApprovalStatusResolver,
): boolean {
  const entries = extractSubmissionSummaryEntries(
    sub,
    groupBy,
    activeQuestion,
    getApprovalStatus,
  );
  return entries.some((entry) => entry.key === rowKey);
}

export function buildSheetSummary(
  submissions: SubmissionRecord[],
  groupBy: SummaryGroupBy,
  activeQuestion?: FormQuestion,
  getApprovalStatus?: ApprovalStatusResolver,
): {
  rows: SummaryRow[];
  totalMatches: number;
  numericSummary?: NumericColumnSummary;
} {
  const buckets = new Map<
    string,
    { label: string; count: number; isEmpty: boolean }
  >();

  let totalMatches = 0;
  const numericValues: number[] = [];
  const isNumberColumn = activeQuestion?.type === 'number';

  for (const sub of submissions) {
    if (
      isNumberColumn &&
      groupBy !== '__userName__' &&
      groupBy !== '__submittedDate__' &&
      groupBy !== '__approvalStatus__' &&
      groupBy !== '__customCondition__'
    ) {
      const parsedNum = parseNumericValue(sub.answers?.[groupBy]);
      if (parsedNum !== null) {
        numericValues.push(parsedNum);
      }
    }

    const entries = extractSubmissionSummaryEntries(
      sub,
      groupBy,
      activeQuestion,
      getApprovalStatus,
    );
    for (const entry of entries) {
      const existing = buckets.get(entry.key);
      if (existing) {
        existing.count += 1;
      } else {
        buckets.set(entry.key, {
          label: entry.label,
          count: 1,
          isEmpty: entry.isEmpty,
        });
      }
      totalMatches += 1;
    }
  }

  const rows: SummaryRow[] = Array.from(buckets.entries())
    .map(([key, item]) => ({
      key,
      label: item.label,
      count: item.count,
      isEmpty: item.isEmpty,
    }))
    .sort((a, b) => {
      if (a.isEmpty !== b.isEmpty) {
        return a.isEmpty ? 1 : -1;
      }
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return a.label.localeCompare(b.label, 'id');
    });

  let numericSummary: NumericColumnSummary | undefined;
  if (isNumberColumn && numericValues.length > 0) {
    const sum = numericValues.reduce((acc, n) => acc + n, 0);
    numericSummary = {
      count: numericValues.length,
      sum,
      average: sum / numericValues.length,
      min: Math.min(...numericValues),
      max: Math.max(...numericValues),
      mode: activeQuestion.numberSettings?.mode === 'currency' ? 'currency' : 'number',
      allowDecimal: activeQuestion.numberSettings?.allowDecimal,
      unit: activeQuestion.numberSettings?.unit,
    };
  }

  return { rows, totalMatches, numericSummary };
}

export function subscribeFormSubmissions(
  formId: string,
  _ownerId: string,
  onData: (submissions: SubmissionRecord[]) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    [`submissions:form:${formId}`, 'submissions:form'],
    async () => {
      const res = await apiFetch<{ submissions: SubmissionRecord[] }>(
        `/api/submissions/form/${encodeURIComponent(formId)}`,
      );
      const items = hydrateTimestamps(res.submissions ?? []);
      items.sort((a, b) => {
        const aTime = a.submittedAt?.toMillis?.() ?? 0;
        const bTime = b.submittedAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      return items;
    },
    onData,
  );
}

export async function deleteFormSubmission(
  submissionId: string,
  _ownerId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/submissions/${encodeURIComponent(submissionId)}`,
    { method: 'DELETE' },
  );

  notifyTopic(
    'submissions:form',
    'submissions:mine',
    'forms:mine',
    'take-item:items',
  );
}

export async function updateSubmissionApproval(
  submissionId: string,
  input: {
    decision: 'approved' | 'revision' | 'rejected';
    note?: string;
    stageId?: string;
  },
): Promise<SubmissionRecord> {
  const res = await apiFetch<{ submission: SubmissionRecord }>(
    `/api/submissions/${encodeURIComponent(submissionId)}/approval`,
    {
      method: 'PATCH',
      body: {
        decision: input.decision,
        note: (input.note ?? '').trim().slice(0, 500),
        ...(input.stageId ? { stageId: input.stageId } : {}),
      },
    },
  );
  const hydrated = hydrateTimestamps(res.submission);
  notifyTopic(
    `submissions:form:${hydrated.formId}`,
    'submissions:form',
    'submissions:mine',
    'forms:mine',
  );
  return hydrated;
}

export interface BulkApprovalFailure {
  submissionId: string;
  message: string;
}

export async function bulkUpdateSubmissionApproval(input: {
  submissionIds: string[];
  decision: 'approved' | 'revision' | 'rejected';
  note?: string;
  stageId?: string;
}): Promise<{ updated: SubmissionRecord[]; failed: BulkApprovalFailure[] }> {
  const res = await apiFetch<{
    updated: SubmissionRecord[];
    failed: BulkApprovalFailure[];
  }>('/api/submissions/bulk-approval', {
    method: 'PATCH',
    body: {
      submissionIds: input.submissionIds,
      decision: input.decision,
      note: (input.note ?? '').trim().slice(0, 500),
      ...(input.stageId ? { stageId: input.stageId } : {}),
    },
  });
  const hydrated = (res.updated ?? []).map((item) => hydrateTimestamps(item));
  if (hydrated.length > 0) {
    const formTopics = Array.from(
      new Set(hydrated.map((item) => `submissions:form:${item.formId}`)),
    );
    notifyTopic(...formTopics, 'submissions:form', 'submissions:mine', 'forms:mine');
  }
  return {
    updated: hydrated,
    failed: res.failed ?? [],
  };
}

export async function updateFormCustomConditions(
  formId: string,
  conditions: CustomConditionDefinition[],
): Promise<{
  conditions: CustomConditionDefinition[];
  affectedFormIds: string[];
}> {
  const res = await apiFetch<{
    conditions: CustomConditionDefinition[];
    affectedFormIds: string[];
  }>(`/api/forms/${encodeURIComponent(formId)}/custom-conditions`, {
    method: 'PUT',
    body: { conditions },
  });

  const affectedTopics = (res.affectedFormIds ?? [formId]).flatMap((fId) => [
    `form:${fId}`,
    `submissions:form:${fId}`,
  ]);
  notifyTopic(...affectedTopics, 'forms:mine', 'submissions:form');

  return {
    conditions: res.conditions ?? [],
    affectedFormIds: res.affectedFormIds ?? [formId],
  };
}

export async function applySubmissionsCustomCondition(input: {
  submissionIds: string[];
  conditionId: string | null;
  note?: string;
}): Promise<SubmissionRecord[]> {
  const res = await apiFetch<{ submissions: SubmissionRecord[] }>(
    '/api/submissions/custom-condition',
    {
      method: 'PATCH',
      body: {
        submissionIds: input.submissionIds,
        conditionId: input.conditionId ?? null,
        note: (input.note ?? '').trim().slice(0, CUSTOM_CONDITION_NOTE_MAX),
      },
    },
  );
  const hydrated = (res.submissions ?? []).map((item) => hydrateTimestamps(item));
  if (hydrated.length > 0) {
    const formTopics = Array.from(
      new Set(hydrated.map((item) => `submissions:form:${item.formId}`)),
    );
    notifyTopic(...formTopics, 'submissions:form');
  }
  return hydrated;
}

export function buildDynamicSheetColumns(
  currentQuestions: FormQuestion[],
  submissions: SubmissionRecord[],
): SheetColumn[] {
  const activeQuestions = currentQuestions.filter(
    (q) => !isNonInputQuestionType(q.type),
  );
  const columns: SheetColumn[] = activeQuestions.map((q) => ({
    id: q.id,
    title: q.title,
    isArchived: false,
    question: q,
  }));

  const knownIds = new Set(columns.map((c) => c.id));

  for (const sub of submissions) {
    const snapshots = [...(sub.questionSnapshots ?? [])]
      .filter((snap) => !isNonInputQuestionType(snap.type))
      .sort((a, b) => a.order - b.order);
    for (const snap of snapshots) {
      if (!knownIds.has(snap.id)) {
        knownIds.add(snap.id);
        columns.push({
          id: snap.id,
          title: snap.title,
          isArchived: true,
          question: {
            id: snap.id,
            type: snap.type,
            title: snap.title,
            description: '',
            required: false,
            order: snap.order,
          },
        });
      }
    }
  }

  return columns;
}

export function formatSocialMediaAnswerAsText(
  val: QuestionAnswerValue | undefined,
): string {
  if (!isSocialMediaAnswer(val)) return '';
  return Object.values(val)
    .map((item) => `${item.platform}: @${item.username}`)
    .join(', ');
}

export function formatAnswerAsText(
  val: QuestionAnswerValue | undefined,
  question?: Pick<
    FormQuestion,
    'type' | 'numberSettings' | 'dateSettings' | 'metricsSettings'
  >,
): string {
  return formatQuestionAnswerText(val, question);
}

function escapeCsvCell(raw: string): string {
  const escaped = raw.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportSubmissionsToCsv(
  formTitle: string,
  columns: SheetColumn[],
  submissions: SubmissionRecord[],
  options?: { includeApprovement?: boolean; includeCustomConditions?: boolean },
): void {
  const includeApprovement =
    options?.includeApprovement ??
    submissions.some(
      (s) =>
        Boolean(s.approvementEnabled) ||
        (Boolean(s.approvalStatus) && s.approvalStatus !== 'pending'),
    );
  const includeCustomConditions =
    options?.includeCustomConditions ??
    submissions.some((s) => Boolean(s.customConditionId));

  const headers = [
    'Nama Pengguna',
    'Waktu Pengiriman',
    ...columns.map((c) => (c.isArchived ? `${c.title} (Versi Lama)` : c.title)),
    ...(includeApprovement ? ['Status Review & Approval', 'Catatan Review & Approval'] : []),
    ...(includeCustomConditions ? ['Kondisi Kustom', 'Catatan Kondisi'] : []),
  ];

  const rows = submissions.map((sub) => {
    const answerCells = columns.map((col) =>
      formatAnswerAsText(sub.answers?.[col.id], col.question),
    );

    return [
      sub.userName,
      formatIndonesianDateTime(sub.submittedAt),
      ...answerCells,
      ...(includeApprovement
        ? [
            formatApprovalActionLabel(
              sub.approvalStatus,
              sub.approvalByRole,
              sub.approvalByName,
            ),
            sub.approvalNote ?? '',
          ]
        : []),
      ...(includeCustomConditions
        ? [sub.customConditionLabel ?? '', sub.customConditionNote ?? '']
        : []),
    ];
  });

  const csvLines = [headers, ...rows].map((row) =>
    row.map((cell) => escapeCsvCell(String(cell ?? ''))).join(','),
  );

  // UTF-8 BOM for clean Excel compatibility
  const csvContent = `\uFEFF${csvLines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const safeFileName = (formTitle.trim() || 'forbuz-respons')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeFileName}-respons.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportBatchGroupToExcel(
  formTitle: string,
  batches: Array<{ formId: string; batchNumber: number; title?: string }>,
  shareToken?: string,
  isClientMode?: boolean,
): Promise<void> {
  const wb = XLSX.utils.book_new();

  for (const batch of batches) {
    const fUrl = shareToken
      ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(batch.formId)}`
      : `/api/forms/${encodeURIComponent(batch.formId)}`;
    const qUrl = shareToken
      ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(batch.formId)}/questions`
      : `/api/forms/${encodeURIComponent(batch.formId)}/questions`;
    const sUrl = shareToken
      ? `/api/shared-sheets/${encodeURIComponent(shareToken)}/forms/${encodeURIComponent(batch.formId)}/submissions`
      : `/api/submissions/form/${encodeURIComponent(batch.formId)}`;

    const [formRes, qRes, subRes] = await Promise.all([
      apiFetch<{ form: FormSummary | null }>(fUrl, { authMode: 'optional' }).catch(() => ({ form: null })),
      apiFetch<{ questions: FormQuestion[] }>(qUrl, { authMode: 'optional' }).catch(() => ({ questions: [] })),
      apiFetch<{ submissions: SubmissionRecord[] }>(sUrl, { authMode: 'optional' }).catch(() => ({ submissions: [] })),
    ]);

    const questions = hydrateTimestamps(qRes.questions ?? []);
    questions.sort((a, b) => a.order - b.order);

    const submissions = hydrateTimestamps(subRes.submissions ?? []);
    submissions.sort((a, b) => {
      const aTime = a.submittedAt?.toMillis?.() ?? 0;
      const bTime = b.submittedAt?.toMillis?.() ?? 0;
      return bTime - aTime;
    });

    let visibleQuestions = questions.filter(
      (q) => !isNonInputQuestionType(q.type),
    );
    let visibleSubmissions: SubmissionRecord[] = submissions;

    if (isClientMode) {
      const hiddenQuestionIds = new Set<string>();
      for (const q of questions) {
        if (q.type === 'choice_team' || isNonInputQuestionType(q.type)) {
          hiddenQuestionIds.add(q.id);
        }
      }
      for (const sub of submissions) {
        for (const snap of sub.questionSnapshots ?? []) {
          if (snap.type === 'choice_team' || isNonInputQuestionType(snap.type)) {
            hiddenQuestionIds.add(snap.id);
          }
        }
        for (const [key, val] of Object.entries(sub.answers ?? {})) {
          if (isTeamChoiceAnswer(val)) hiddenQuestionIds.add(key);
        }
      }
      visibleQuestions = questions.filter(
        (q) => q.type !== 'choice_team' && !isNonInputQuestionType(q.type),
      );
      visibleSubmissions = submissions.map((sub): SubmissionRecord => {
        const nextAnswers: Record<string, QuestionAnswerValue> = {};
        for (const [key, val] of Object.entries(sub.answers ?? {})) {
          if (hiddenQuestionIds.has(key) || isTeamChoiceAnswer(val)) continue;
          nextAnswers[key] = val;
        }
        return {
          ...sub,
          answers: nextAnswers,
          questionSnapshots: (sub.questionSnapshots ?? []).filter(
            (snap) =>
              snap.type !== 'choice_team' && !isNonInputQuestionType(snap.type),
          ),
        };
      });
    }

    const columns = buildDynamicSheetColumns(visibleQuestions, visibleSubmissions);
    const includeApprovement =
      Boolean(formRes.form?.approvementEnabled) ||
      visibleSubmissions.some(
        (s) =>
          Boolean(s.approvementEnabled) ||
          (Boolean(s.approvalStatus) && s.approvalStatus !== 'pending'),
      );
    const includeCustomConditions =
      (formRes.form?.customConditions?.length ?? 0) > 0 ||
      visibleSubmissions.some((s) => Boolean(s.customConditionId));

    const headers = [
      'Nama Pengguna',
      'Waktu Pengiriman',
      ...columns.map((c) => (c.isArchived ? `${c.title} (Versi Lama)` : c.title)),
      ...(includeApprovement ? ['Status Review & Approval', 'Catatan Review & Approval'] : []),
      ...(includeCustomConditions ? ['Kondisi Kustom', 'Catatan Kondisi'] : []),
    ];

    const rows = visibleSubmissions.map((sub) => {
      const answerCells = columns.map((col) =>
        formatAnswerAsText(sub.answers?.[col.id], col.question),
      );

      return [
        sub.userName,
        formatIndonesianDateTime(sub.submittedAt),
        ...answerCells,
        ...(includeApprovement
          ? [
              formatApprovalActionLabel(
                sub.approvalStatus,
                sub.approvalByRole,
                sub.approvalByName,
              ),
              sub.approvalNote ?? '',
            ]
          : []),
        ...(includeCustomConditions
          ? [sub.customConditionLabel ?? '', sub.customConditionNote ?? '']
          : []),
      ];
    });

    const sheetData = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    const rawBaseName =
      (batch.title || `Sheet ${batch.batchNumber}`)
        .replace(/[\\/?*[\]:]/g, ' ')
        .trim() || `Sheet ${batch.batchNumber}`;
    let sheetName = rawBaseName.slice(0, 31);
    if (wb.SheetNames.includes(sheetName)) {
      const suffix = ` (${batch.batchNumber})`;
      sheetName = `${rawBaseName.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
      let counter = 2;
      while (wb.SheetNames.includes(sheetName)) {
        const altSuffix = ` (${counter})`;
        sheetName = `${rawBaseName.slice(0, Math.max(1, 31 - altSuffix.length))}${altSuffix}`;
        counter += 1;
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const safeFileName = (formTitle.trim() || 'forbuz-sheet-group')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const totalBatches = batches.length;
  const fileName = `${safeFileName}-${totalBatches}-sheet.xlsx`;

  XLSX.writeFile(wb, fileName);
}
