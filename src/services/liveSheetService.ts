import type {
  FormQuestion,
  FormSummary,
  QuestionAnswerValue,
  SubmissionRecord,
  TeamChoiceAnswer,
  UploadedFileAnswer,
} from '@/src/types/form';
import type { SocialMediaAnswer } from '@/src/types/socialMedia';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  apiFetch,
  createRealtimeSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';
import { formatApprovalActionLabel } from '@/src/utils/approvement';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';
import * as XLSX from 'xlsx';

export interface SheetColumn {
  id: string;
  title: string;
  isArchived: boolean;
}

export interface SummaryRow {
  key: string;
  label: string;
  count: number;
  isEmpty?: boolean;
}

export type SummaryGroupBy =
  | '__userName__'
  | '__submittedDate__'
  | string;

export function buildSheetSummary(
  submissions: SubmissionRecord[],
  groupBy: SummaryGroupBy,
): { rows: SummaryRow[]; totalMatches: number } {
  const buckets = new Map<
    string,
    { label: string; count: number; isEmpty: boolean }
  >();

  const addEntry = (rawLabel: string, isEmpty = false, explicitKey?: string) => {
    const cleanLabel = rawLabel.trim();
    const key = explicitKey ?? (isEmpty ? '__empty__' : cleanLabel.toLowerCase());
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, {
        label: isEmpty ? '(Kosong)' : cleanLabel,
        count: 1,
        isEmpty,
      });
    }
  };

  let totalMatches = 0;

  for (const sub of submissions) {
    if (groupBy === '__userName__') {
      const name = (sub.userName ?? '').trim();
      if (!name) {
        addEntry('', true);
      } else {
        addEntry(name);
      }
      totalMatches += 1;
      continue;
    }

    if (groupBy === '__submittedDate__') {
      const ts = sub.submittedAt;
      if (ts && typeof ts.toDate === 'function') {
        const d = ts.toDate();
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        addEntry(formatIndonesianDate(ts), false, dateKey);
      } else {
        addEntry('-', true, '__no_date__');
      }
      totalMatches += 1;
      continue;
    }

    const val = sub.answers?.[groupBy];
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
    } else if (isUploadedFileAnswer(val)) {
      addEntry(
        isSensitiveFileAnswer(val)
          ? 'Sensitif Content (Terkunci)'
          : val.fileName || 'File terlampir',
      );
      totalMatches += 1;
    } else if (isTeamChoiceAnswer(val)) {
      addEntry(val.teamName || 'Tim dipilih');
      totalMatches += 1;
    } else {
      const text = String(val).trim();
      if (!text) {
        addEntry('', true);
      } else {
        addEntry(text);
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

  return { rows, totalMatches };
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
  },
): Promise<SubmissionRecord> {
  const res = await apiFetch<{ submission: SubmissionRecord }>(
    `/api/submissions/${encodeURIComponent(submissionId)}/approval`,
    {
      method: 'PATCH',
      body: {
        decision: input.decision,
        note: (input.note ?? '').trim().slice(0, 500),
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

export function buildDynamicSheetColumns(
  currentQuestions: FormQuestion[],
  submissions: SubmissionRecord[],
): SheetColumn[] {
  const activeQuestions = currentQuestions.filter(
    (q) =>
      q.type !== 'read_only_text' &&
      q.type !== 'content_block' &&
      q.type !== 'separator',
  );
  const columns: SheetColumn[] = activeQuestions.map((q) => ({
    id: q.id,
    title: q.title,
    isArchived: false,
  }));

  const knownIds = new Set(columns.map((c) => c.id));

  for (const sub of submissions) {
    const snapshots = [...(sub.questionSnapshots ?? [])]
      .filter(
        (snap) =>
          snap.type !== 'read_only_text' &&
          snap.type !== 'content_block' &&
          snap.type !== 'separator',
      )
      .sort((a, b) => a.order - b.order);
    for (const snap of snapshots) {
      if (!knownIds.has(snap.id)) {
        knownIds.add(snap.id);
        columns.push({
          id: snap.id,
          title: snap.title,
          isArchived: true,
        });
      }
    }
  }

  return columns;
}

export function isUploadedFileAnswer(
  val: QuestionAnswerValue | undefined,
): val is UploadedFileAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    'fileName' in val &&
    ('downloadURL' in val || 'isSensitive' in val)
  );
}

export function isSensitiveFileAnswer(
  val: QuestionAnswerValue | undefined,
): boolean {
  return (
    isUploadedFileAnswer(val) &&
    (Boolean(val.isSensitive) || Boolean(val.locked) || !val.downloadURL)
  );
}

export function isTeamChoiceAnswer(
  val: QuestionAnswerValue | undefined,
): val is TeamChoiceAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    'teamName' in val &&
    'connectionId' in val
  );
}

export function isSocialMediaAnswer(
  val: QuestionAnswerValue | undefined,
): val is SocialMediaAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    !isUploadedFileAnswer(val) &&
    !isTeamChoiceAnswer(val) &&
    Object.values(val).some(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'platform' in item &&
        'username' in item,
    )
  );
}

export function formatSocialMediaAnswerAsText(
  val: QuestionAnswerValue | undefined,
): string {
  if (!isSocialMediaAnswer(val)) return '';
  return Object.values(val)
    .map((item) => `${item.platform}: @${item.username}`)
    .join(', ');
}

export function formatAnswerAsText(val: QuestionAnswerValue | undefined): string {
  if (val === undefined || val === '') return '';
  if (Array.isArray(val)) return val.join(', ');
  if (isUploadedFileAnswer(val)) {
    return isSensitiveFileAnswer(val)
      ? '[SENSITIF CONTENT - DILINDUNGI PASSWORD]'
      : val.downloadURL;
  }
  if (isTeamChoiceAnswer(val)) return val.teamName;
  if (isSocialMediaAnswer(val)) return formatSocialMediaAnswerAsText(val);
  return String(val);
}

function escapeCsvCell(raw: string): string {
  const escaped = raw.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportSubmissionsToCsv(
  formTitle: string,
  columns: SheetColumn[],
  submissions: SubmissionRecord[],
  options?: { includeApprovement?: boolean },
): void {
  const includeApprovement =
    options?.includeApprovement ??
    submissions.some(
      (s) =>
        Boolean(s.approvementEnabled) ||
        (Boolean(s.approvalStatus) && s.approvalStatus !== 'pending'),
    );

  const headers = [
    'Nama Pengguna',
    'Waktu Pengiriman',
    ...columns.map((c) => (c.isArchived ? `${c.title} (Versi Lama)` : c.title)),
    ...(includeApprovement ? ['Status Review & Approval', 'Catatan Review & Approval'] : []),
  ];

  const rows = submissions.map((sub) => {
    const answerCells = columns.map((col) =>
      formatAnswerAsText(sub.answers?.[col.id]),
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
      (q) =>
        q.type !== 'read_only_text' &&
        q.type !== 'content_block' &&
        q.type !== 'separator',
    );
    let visibleSubmissions: SubmissionRecord[] = submissions;

    if (isClientMode) {
      const hiddenQuestionIds = new Set<string>();
      for (const q of questions) {
        if (
          q.type === 'choice_team' ||
          q.type === 'read_only_text' ||
          q.type === 'content_block' ||
          q.type === 'separator'
        ) {
          hiddenQuestionIds.add(q.id);
        }
      }
      for (const sub of submissions) {
        for (const snap of sub.questionSnapshots ?? []) {
          if (
            snap.type === 'choice_team' ||
            snap.type === 'read_only_text' ||
            snap.type === 'content_block' ||
            snap.type === 'separator'
          ) {
            hiddenQuestionIds.add(snap.id);
          }
        }
        for (const [key, val] of Object.entries(sub.answers ?? {})) {
          if (isTeamChoiceAnswer(val)) hiddenQuestionIds.add(key);
        }
      }
      visibleQuestions = questions.filter(
        (q) =>
          q.type !== 'choice_team' &&
          q.type !== 'read_only_text' &&
          q.type !== 'content_block' &&
          q.type !== 'separator',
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
              snap.type !== 'choice_team' &&
              snap.type !== 'read_only_text' &&
              snap.type !== 'content_block' &&
              snap.type !== 'separator',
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

    const headers = [
      'Nama Pengguna',
      'Waktu Pengiriman',
      ...columns.map((c) => (c.isArchived ? `${c.title} (Versi Lama)` : c.title)),
      ...(includeApprovement ? ['Status Review & Approval', 'Catatan Review & Approval'] : []),
    ];

    const rows = visibleSubmissions.map((sub) => {
      const answerCells = columns.map((col) =>
        formatAnswerAsText(sub.answers?.[col.id]),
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
