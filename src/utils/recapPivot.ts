import { isNonInputQuestionType } from '@/src/types/form';
import type { RecapSubmissionItem } from '@/src/types/recap';
import { toCompatTimestamp } from '@/src/types/timestamp';
import { extractSubmissionTeamName } from '@/src/services/recapService';
import { APPROVAL_STATUS_META, normalizeApprovalStatus } from '@/src/utils/approvement';
import { CUSTOM_CONDITION_UNASSIGNED_KEY } from '@/src/utils/customCondition';
import {
  formatDateAnswer,
  formatMetricsRowAsText,
  isConsentAnswer,
  isMetricsRowAnswer,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
  parseNumericValue,
} from '@/src/utils/formFieldUtils';

export type PivotAggregation =
  | 'count'
  | 'pct_total'
  | 'pct_row'
  | 'pct_col'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max';

export type PivotSortMode = 'total_desc' | 'total_asc' | 'label_asc';

export interface PivotDimensionOption {
  key: string;
  label: string;
  kind: 'system' | 'question';
  chronological?: boolean;
}

export interface PivotMetricOption {
  key: string;
  label: string;
  isNumericField: boolean;
}

export interface PivotSlicers {
  formIds: string[] | null;
  teamKeys: string[] | null;
  userKeys: string[] | null;
  approvalKeys: string[] | null;
  stageKeys: string[] | null;
  conditionKeys: string[] | null;
}

export const INITIAL_PIVOT_SLICERS: PivotSlicers = {
  formIds: null,
  teamKeys: null,
  userKeys: null,
  approvalKeys: null,
  stageKeys: null,
  conditionKeys: null,
};

export interface PivotAxisBucket {
  key: string;
  label: string;
  isEmpty?: boolean;
  sortRank?: number;
  chronologicalKey?: string;
}

export interface PivotCellData {
  count: number;
  numericCount: number;
  sum: number;
  avg: number;
  min: number | null;
  max: number | null;
  displayValue: number;
  formattedValue: string;
  submissions: RecapSubmissionItem[];
}

export interface PivotRowResult {
  bucket: PivotAxisBucket;
  cells: Record<string, PivotCellData>;
  total: PivotCellData;
}

export interface PivotMatrixResult {
  rowDimensionLabel: string;
  colDimensionLabel: string;
  metricLabel: string;
  aggregationLabel: string;
  hasColumnAxis: boolean;
  columns: PivotAxisBucket[];
  rows: PivotRowResult[];
  colTotals: Record<string, PivotCellData>;
  grandTotal: PivotCellData;
  maxCellValue: number;
  totalMatchingSubmissions: number;
}

export const PIVOT_AGGREGATION_LABELS: Record<PivotAggregation, string> = {
  count: 'Jumlah (Count)',
  pct_total: '% dari Grand Total',
  pct_row: '% per Baris',
  pct_col: '% per Kolom',
  sum: 'Total (Sum)',
  avg: 'Rata-rata (Avg)',
  min: 'Minimum (Min)',
  max: 'Maksimum (Max)',
};

const SYSTEM_DIM_LABELS: Record<string, string> = {
  __none__: 'Tanpa Kolom (Ringkasan Tunggal)',
  __formTitle__: 'Formulir',
  __userName__: 'Pengguna',
  __teamName__: 'Partner / Tim',
  __submittedDate__: 'Tanggal Submit',
  __submittedMonth__: 'Bulan Submit',
  __approvalStatus__: 'Status Review & Approval',
  __customCondition__: 'Kondisi Kustom',
  __stageProgress__: 'Progres Halaman',
  __takeItem__: 'Take Item',
};

function formatNumberId(val: number, maxDecimals = 0): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

export function formatPivotValue(
  value: number,
  aggregation: PivotAggregation,
): string {
  if (
    aggregation === 'pct_total' ||
    aggregation === 'pct_row' ||
    aggregation === 'pct_col'
  ) {
    return `${formatNumberId(value, 1)}%`;
  }
  if (aggregation === 'avg') {
    return formatNumberId(value, Number.isInteger(value) ? 0 : 2);
  }
  return formatNumberId(value, Number.isInteger(value) ? 0 : 2);
}

function getSubmissionAnswerByTitleOrId(
  sub: RecapSubmissionItem,
  normalizedTitleKey: string,
): unknown {
  if (normalizedTitleKey.startsWith('qid:')) {
    const qId = normalizedTitleKey.slice(4);
    return sub.answers?.[qId];
  }
  const targetTitle = normalizedTitleKey.startsWith('qtitle:')
    ? normalizedTitleKey.slice(7)
    : normalizedTitleKey;

  if (sub.questionSnapshots && sub.questionSnapshots.length > 0) {
    const matched = sub.questionSnapshots.find(
      (q) => q.title.trim().toLowerCase() === targetTitle,
    );
    if (matched) {
      return sub.answers?.[matched.id];
    }
  }
  return sub.answers?.[targetTitle];
}

export function extractPivotDimensionValues(
  sub: RecapSubmissionItem,
  dimensionKey: string,
): PivotAxisBucket[] {
  if (dimensionKey === '__none__') {
    return [{ key: '__all__', label: 'Jumlah' }];
  }

  if (dimensionKey === '__formTitle__') {
    const title = (sub.formTitle ?? '').trim() || 'Formulir';
    return [{ key: title.toLowerCase(), label: title }];
  }

  if (dimensionKey === '__userName__') {
    const name = (sub.userName ?? '').trim();
    if (!name) {
      return [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
    }
    return [{ key: name.toLowerCase(), label: name }];
  }

  if (dimensionKey === '__teamName__') {
    const team = extractSubmissionTeamName(sub);
    if (!team) {
      return [{ key: '__no_team__', label: '(Tanpa Tim)', isEmpty: true }];
    }
    return [{ key: team.trim().toLowerCase(), label: team.trim() }];
  }

  if (dimensionKey === '__submittedDate__') {
    const ts = toCompatTimestamp(sub.submittedAt);
    if (!ts) {
      return [{ key: '__no_date__', label: '(Tanpa Tanggal)', isEmpty: true }];
    }
    const d = ts.toDate();
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
    return [{ key: dateKey, label, chronologicalKey: dateKey }];
  }

  if (dimensionKey === '__submittedMonth__') {
    const ts = toCompatTimestamp(sub.submittedAt);
    if (!ts) {
      return [{ key: '__no_date__', label: '(Tanpa Tanggal)', isEmpty: true }];
    }
    const d = ts.toDate();
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('id-ID', {
      month: 'short',
      year: 'numeric',
    }).format(d);
    return [{ key: monthKey, label, chronologicalKey: monthKey }];
  }

  if (dimensionKey === '__approvalStatus__') {
    const status = normalizeApprovalStatus(sub.approvalStatus);
    const meta = APPROVAL_STATUS_META[status];
    const rankMap: Record<string, number> = {
      approved: 4,
      pending: 3,
      revision: 2,
      rejected: 1,
    };
    return [
      {
        key: status,
        label: meta.label,
        sortRank: rankMap[status] ?? 0,
      },
    ];
  }

  if (dimensionKey === '__customCondition__') {
    const condId = (sub.customConditionId ?? '').trim();
    const condLabel = (sub.customConditionLabel ?? '').trim();
    if (!condId || !condLabel) {
      return [
        {
          key: CUSTOM_CONDITION_UNASSIGNED_KEY,
          label: 'Tanpa Kondisi',
          isEmpty: true,
        },
      ];
    }
    return [{ key: condId, label: condLabel }];
  }

  if (dimensionKey === '__stageProgress__') {
    const sp = sub.stageProgress;
    if (sp && sp.totalStages > 1) {
      const key = `${sp.submittedCount}/${sp.totalStages}`;
      const label = sp.isFullySubmitted
        ? `Selesai (${sp.submittedCount}/${sp.totalStages})`
        : `${sp.submittedCount}/${sp.totalStages} halaman`;
      const sortRank = (sp.submittedCount / sp.totalStages) * 10000 + sp.totalStages;
      return [{ key, label, sortRank }];
    }
    return [
      {
        key: '__non_staged__',
        label: 'Standar (1 Halaman)',
        isEmpty: true,
        sortRank: -1,
      },
    ];
  }

  if (dimensionKey === '__takeItem__') {
    const items = sub.takeItems ?? [];
    if (items.length === 0) {
      return [{ key: '__empty__', label: '(Tanpa Take Item)', isEmpty: true }];
    }
    const seen = new Set<string>();
    const out: PivotAxisBucket[] = [];
    for (const item of items) {
      const label = (item.label ?? '').trim() || 'Item';
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ key, label });
      }
    }
    return out;
  }

  // Dynamic form question dimension
  const val = getSubmissionAnswerByTitleOrId(sub, dimensionKey);
  if (
    val === undefined ||
    val === null ||
    val === '' ||
    (Array.isArray(val) && val.length === 0)
  ) {
    return [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
  }

  if (isUploadedFileAnswerArray(val)) {
    return val.map((fileItem) => {
      const label = (fileItem.fileName || 'File terlampir').trim();
      return { key: label.toLowerCase(), label };
    });
  }

  if (isUploadedFileAnswer(val)) {
    const label = (val.fileName || 'File terlampir').trim();
    return [{ key: label.toLowerCase(), label }];
  }

  if (Array.isArray(val)) {
    const seen = new Set<string>();
    const buckets: PivotAxisBucket[] = [];
    for (const item of val) {
      const text = String(item ?? '').trim();
      if (!text) continue;
      const key = text.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        buckets.push({ key, label: text });
      }
    }
    return buckets.length > 0
      ? buckets
      : [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
  }

  if (isTeamChoiceAnswer(val)) {
    const label = (val.teamName || 'Tim dipilih').trim();
    return [{ key: label.toLowerCase(), label }];
  }

  if (isMetricsRowAnswer(val)) {
    const text = formatMetricsRowAsText(val).trim();
    if (!text) return [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
    return [{ key: text.toLowerCase(), label: text }];
  }

  if (isConsentAnswer(val)) {
    const label = val.agreed ? 'Disetujui' : 'Tidak dicentang';
    return [{ key: label.toLowerCase(), label }];
  }

  if (isSocialMediaAnswer(val)) {
    const text = Object.values(val)
      .map((item) => `${item.platform}: @${item.username}`)
      .join(', ')
      .trim();
    if (!text) return [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
    return [{ key: text.toLowerCase(), label: text }];
  }

  // Check ISO date string (YYYY-MM-DD) for date questions
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    const formatted = formatDateAnswer(val);
    if (formatted) {
      return [
        {
          key: val.trim().slice(0, 10),
          label: formatted,
          chronologicalKey: val.trim().slice(0, 10),
        },
      ];
    }
  }

  if (typeof val === 'object' && val !== null) {
    const text = JSON.stringify(val);
    return [{ key: text, label: text }];
  }

  const text = String(val).trim();
  if (!text) {
    return [{ key: '__empty__', label: '(Kosong)', isEmpty: true }];
  }
  return [{ key: text.toLowerCase(), label: text }];
}

export function extractPivotNumericMetricValue(
  sub: RecapSubmissionItem,
  metricKey: string,
): number | null {
  if (metricKey === '__count__') return 1;

  if (metricKey.startsWith('nummetric:')) {
    const rest = metricKey.slice(10);
    const sepIdx = rest.indexOf('::');
    if (sepIdx === -1) return null;
    const qKey = rest.slice(0, sepIdx);
    const fieldKey = rest.slice(sepIdx + 2);
    const val = getSubmissionAnswerByTitleOrId(sub, qKey);
    if (!isMetricsRowAnswer(val)) return null;
    return parseNumericValue(val.values?.[fieldKey]);
  }

  const val = getSubmissionAnswerByTitleOrId(sub, metricKey);
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'object') return null;
  return parseNumericValue(val);
}

export function discoverPivotOptions(
  submissions: RecapSubmissionItem[],
  options?: {
    hasApprovement?: boolean;
    hasStagedForms?: boolean;
    hasCustomConditions?: boolean;
  },
): {
  dimensions: PivotDimensionOption[];
  metrics: PivotMetricOption[];
} {
  const hasApprovement =
    Boolean(options?.hasApprovement) ||
    submissions.some((s) => Boolean(s.approvalStatus));
  const hasStagedForms =
    Boolean(options?.hasStagedForms) ||
    submissions.some((s) => Boolean(s.stageProgress && s.stageProgress.totalStages > 1));
  const hasCustomConditions =
    Boolean(options?.hasCustomConditions) ||
    submissions.some((s) => Boolean(s.customConditionId));
  const hasTakeItems = submissions.some(
    (s) => Array.isArray(s.takeItems) && s.takeItems.length > 0,
  );
  const hasDates = submissions.some((s) => Boolean(toCompatTimestamp(s.submittedAt)));

  const dimensions: PivotDimensionOption[] = [
    { key: '__formTitle__', label: 'Formulir', kind: 'system' },
    { key: '__userName__', label: 'Pengguna', kind: 'system' },
    { key: '__teamName__', label: 'Partner / Tim', kind: 'system' },
  ];

  if (hasDates) {
    dimensions.push(
      {
        key: '__submittedDate__',
        label: 'Tanggal Submit',
        kind: 'system',
        chronological: true,
      },
      {
        key: '__submittedMonth__',
        label: 'Bulan Submit',
        kind: 'system',
        chronological: true,
      },
    );
  }

  if (hasApprovement) {
    dimensions.push({
      key: '__approvalStatus__',
      label: 'Status Review & Approval',
      kind: 'system',
    });
  }

  if (hasCustomConditions) {
    dimensions.push({
      key: '__customCondition__',
      label: 'Kondisi Kustom',
      kind: 'system',
    });
  }

  if (hasStagedForms) {
    dimensions.push({
      key: '__stageProgress__',
      label: 'Progres Halaman',
      kind: 'system',
    });
  }

  if (hasTakeItems) {
    dimensions.push({
      key: '__takeItem__',
      label: 'Take Item',
      kind: 'system',
    });
  }

  // Discover dynamic questions from questionSnapshots across submissions
  const questionMap = new Map<
    string,
    {
      key: string;
      label: string;
      type: string;
      minOrder: number;
      numericCount: number;
      nonEmptyCount: number;
      metricSubFields: Map<string, number>;
    }
  >();

  for (const sub of submissions) {
    const snaps = [...(sub.questionSnapshots ?? [])].sort(
      (a, b) => a.order - b.order,
    );
    for (const q of snaps) {
      if (isNonInputQuestionType(q.type)) continue;
      const cleanTitle = (q.title ?? '').trim();
      const dimKey = cleanTitle
        ? `qtitle:${cleanTitle.toLowerCase()}`
        : `qid:${q.id}`;
      const displayLabel = cleanTitle || `Pertanyaan (${q.id})`;

      let entry = questionMap.get(dimKey);
      if (!entry) {
        entry = {
          key: dimKey,
          label: displayLabel,
          type: q.type,
          minOrder: q.order,
          numericCount: 0,
          nonEmptyCount: 0,
          metricSubFields: new Map(),
        };
        questionMap.set(dimKey, entry);
      } else if (q.order < entry.minOrder) {
        entry.minOrder = q.order;
      }

      const rawVal = sub.answers?.[q.id];
      if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
        entry.nonEmptyCount += 1;
        if (typeof rawVal !== 'object' && parseNumericValue(rawVal) !== null) {
          entry.numericCount += 1;
        } else if (isMetricsRowAnswer(rawVal)) {
          for (const [subKey, subVal] of Object.entries(rawVal.values ?? {})) {
            if (parseNumericValue(subVal) !== null) {
              entry.metricSubFields.set(
                subKey,
                (entry.metricSubFields.get(subKey) ?? 0) + 1,
              );
            }
          }
        }
      }
    }
  }

  const sortedQuestions = Array.from(questionMap.values()).sort(
    (a, b) => a.minOrder - b.minOrder || a.label.localeCompare(b.label, 'id'),
  );

  for (const q of sortedQuestions) {
    // Only add as categorical dimension if it's not strictly an upload_file with unique filenames everywhere,
    // though even short_text/choice/dropdown/date/team/consent are super useful as pivot dimensions.
    dimensions.push({
      key: q.key,
      label: q.label,
      kind: 'question',
      chronological: q.type === 'date',
    });
  }

  const metrics: PivotMetricOption[] = [
    { key: '__count__', label: 'Jumlah Jawaban', isNumericField: false },
  ];

  for (const q of sortedQuestions) {
    const isExplicitNumeric = q.type === 'number';
    const isMostlyNumeric =
      q.nonEmptyCount > 0 && q.numericCount / q.nonEmptyCount >= 0.7;

    if (isExplicitNumeric || (isMostlyNumeric && q.type !== 'whatsapp' && q.type !== 'date')) {
      metrics.push({
        key: q.key,
        label: q.label,
        isNumericField: true,
      });
    }

    for (const [subFieldKey, count] of q.metricSubFields.entries()) {
      if (count > 0 && !/^[a-f0-9-]{16,}$/i.test(subFieldKey)) {
        metrics.push({
          key: `nummetric:${q.key}::${subFieldKey}`,
          label: `${q.label} · ${subFieldKey}`,
          isNumericField: true,
        });
      }
    }
  }

  return { dimensions, metrics };
}

export function applyPivotSlicers(
  submissions: RecapSubmissionItem[],
  slicers: PivotSlicers,
): RecapSubmissionItem[] {
  const formSet = slicers.formIds ? new Set(slicers.formIds) : null;
  const teamSet = slicers.teamKeys ? new Set(slicers.teamKeys) : null;
  const userSet = slicers.userKeys ? new Set(slicers.userKeys) : null;
  const approvalSet = slicers.approvalKeys ? new Set(slicers.approvalKeys) : null;
  const stageSet = slicers.stageKeys ? new Set(slicers.stageKeys) : null;
  const conditionSet = slicers.conditionKeys
    ? new Set(slicers.conditionKeys)
    : null;

  if (
    !formSet &&
    !teamSet &&
    !userSet &&
    !approvalSet &&
    !stageSet &&
    !conditionSet
  ) {
    return submissions;
  }

  return submissions.filter((sub) => {
    if (formSet && !formSet.has(sub.formId)) return false;

    if (teamSet) {
      const team = extractSubmissionTeamName(sub);
      const key = team ? team.trim().toLowerCase() : '__no_team__';
      if (!teamSet.has(key)) return false;
    }

    if (userSet) {
      const name = (sub.userName ?? '').trim();
      const key = name ? name.toLowerCase() : '__empty__';
      if (!userSet.has(key)) return false;
    }

    if (approvalSet) {
      const status = normalizeApprovalStatus(sub.approvalStatus);
      if (!approvalSet.has(status)) return false;
    }

    if (stageSet) {
      const sp = sub.stageProgress;
      const key =
        sp && sp.totalStages > 1
          ? `${sp.submittedCount}/${sp.totalStages}`
          : '__non_staged__';
      if (!stageSet.has(key)) return false;
    }

    if (conditionSet) {
      const key =
        (sub.customConditionId ?? '').trim() || CUSTOM_CONDITION_UNASSIGNED_KEY;
      if (!conditionSet.has(key)) return false;
    }

    return true;
  });
}

interface RawAccumulator {
  count: number;
  numericCount: number;
  sum: number;
  min: number | null;
  max: number | null;
  submissionIds: Set<string>;
  submissions: RecapSubmissionItem[];
}

function createEmptyAccumulator(): RawAccumulator {
  return {
    count: 0,
    numericCount: 0,
    sum: 0,
    min: null,
    max: null,
    submissionIds: new Set(),
    submissions: [],
  };
}

function pushToAccumulator(
  acc: RawAccumulator,
  sub: RecapSubmissionItem,
  numericVal: number | null,
  isCountMetric: boolean,
): void {
  acc.count += 1;
  if (!acc.submissionIds.has(sub.submissionId)) {
    acc.submissionIds.add(sub.submissionId);
    acc.submissions.push(sub);
  }
  if (!isCountMetric && numericVal !== null) {
    acc.numericCount += 1;
    acc.sum += numericVal;
    acc.min = acc.min === null ? numericVal : Math.min(acc.min, numericVal);
    acc.max = acc.max === null ? numericVal : Math.max(acc.max, numericVal);
  }
}

function finalizeCell(
  acc: RawAccumulator | undefined,
  aggregation: PivotAggregation,
  isCountMetric: boolean,
  rowDenom: number,
  colDenom: number,
  grandDenom: number,
): PivotCellData {
  if (!acc || acc.count === 0) {
    return {
      count: 0,
      numericCount: 0,
      sum: 0,
      avg: 0,
      min: null,
      max: null,
      displayValue: 0,
      formattedValue: '-',
      submissions: [],
    };
  }

  const avg = acc.numericCount > 0 ? acc.sum / acc.numericCount : 0;
  let displayValue = acc.count;

  if (isCountMetric) {
    if (aggregation === 'pct_total') {
      displayValue = grandDenom > 0 ? (acc.count / grandDenom) * 100 : 0;
    } else if (aggregation === 'pct_row') {
      displayValue = rowDenom > 0 ? (acc.count / rowDenom) * 100 : 0;
    } else if (aggregation === 'pct_col') {
      displayValue = colDenom > 0 ? (acc.count / colDenom) * 100 : 0;
    } else {
      displayValue = acc.count;
    }
  } else {
    if (aggregation === 'sum') {
      displayValue = acc.sum;
    } else if (aggregation === 'avg') {
      displayValue = avg;
    } else if (aggregation === 'min') {
      displayValue = acc.min ?? 0;
    } else if (aggregation === 'max') {
      displayValue = acc.max ?? 0;
    } else {
      displayValue = acc.numericCount;
    }
  }

  const hasValidValue = isCountMetric
    ? acc.count > 0
    : aggregation === 'count'
      ? acc.numericCount > 0
      : acc.numericCount > 0;

  return {
    count: acc.count,
    numericCount: acc.numericCount,
    sum: acc.sum,
    avg,
    min: acc.min,
    max: acc.max,
    displayValue,
    formattedValue: hasValidValue
      ? formatPivotValue(displayValue, aggregation)
      : '-',
    submissions: acc.submissions,
  };
}

function getBucketLabel(
  dimensions: PivotDimensionOption[],
  key: string,
): string {
  return (
    dimensions.find((d) => d.key === key)?.label ??
    SYSTEM_DIM_LABELS[key] ??
    key
  );
}

function sortBuckets(
  buckets: PivotAxisBucket[],
  totalsByKey: Map<string, number>,
  sortMode: PivotSortMode,
  isChronological: boolean,
): PivotAxisBucket[] {
  return [...buckets].sort((a, b) => {
    if (Boolean(a.isEmpty) !== Boolean(b.isEmpty)) {
      return a.isEmpty ? 1 : -1;
    }

    if (sortMode === 'label_asc') {
      if (isChronological && a.chronologicalKey && b.chronologicalKey) {
        return a.chronologicalKey.localeCompare(b.chronologicalKey);
      }
      if (typeof a.sortRank === 'number' && typeof b.sortRank === 'number' && a.sortRank !== b.sortRank) {
        return b.sortRank - a.sortRank;
      }
      return a.label.localeCompare(b.label, 'id');
    }

    const totalA = totalsByKey.get(a.key) ?? 0;
    const totalB = totalsByKey.get(b.key) ?? 0;
    if (totalA !== totalB) {
      return sortMode === 'total_asc' ? totalA - totalB : totalB - totalA;
    }

    if (isChronological && a.chronologicalKey && b.chronologicalKey) {
      return a.chronologicalKey.localeCompare(b.chronologicalKey);
    }
    return a.label.localeCompare(b.label, 'id');
  });
}

export function buildPivotMatrix(params: {
  submissions: RecapSubmissionItem[];
  rowDimension: string;
  colDimension: string;
  metricKey: string;
  aggregation: PivotAggregation;
  dimensions: PivotDimensionOption[];
  metrics: PivotMetricOption[];
  sortMode?: PivotSortMode;
  rowSearch?: string;
  hideEmpty?: boolean;
}): PivotMatrixResult {
  const {
    submissions,
    rowDimension,
    colDimension,
    metricKey,
    aggregation,
    dimensions,
    metrics,
    sortMode = 'total_desc',
    rowSearch = '',
    hideEmpty = true,
  } = params;

  const isCountMetric = metricKey === '__count__';
  const hasColumnAxis = colDimension !== '__none__';

  const rowBucketsMap = new Map<string, PivotAxisBucket>();
  const colBucketsMap = new Map<string, PivotAxisBucket>();

  const cellMap = new Map<string, RawAccumulator>();
  const rowTotalAccMap = new Map<string, RawAccumulator>();
  const colTotalAccMap = new Map<string, RawAccumulator>();
  const grandTotalAcc = createEmptyAccumulator();

  for (const sub of submissions) {
    const numericVal = isCountMetric
      ? 1
      : extractPivotNumericMetricValue(sub, metricKey);

    const rBuckets = extractPivotDimensionValues(sub, rowDimension);
    const cBuckets = extractPivotDimensionValues(sub, colDimension);

    pushToAccumulator(grandTotalAcc, sub, numericVal, isCountMetric);

    for (const r of rBuckets) {
      if (!rowBucketsMap.has(r.key)) {
        rowBucketsMap.set(r.key, r);
      }
      let rAcc = rowTotalAccMap.get(r.key);
      if (!rAcc) {
        rAcc = createEmptyAccumulator();
        rowTotalAccMap.set(r.key, rAcc);
      }
      pushToAccumulator(rAcc, sub, numericVal, isCountMetric);
    }

    for (const c of cBuckets) {
      if (!colBucketsMap.has(c.key)) {
        colBucketsMap.set(c.key, c);
      }
      let cAcc = colTotalAccMap.get(c.key);
      if (!cAcc) {
        cAcc = createEmptyAccumulator();
        colTotalAccMap.set(c.key, cAcc);
      }
      pushToAccumulator(cAcc, sub, numericVal, isCountMetric);
    }

    for (const r of rBuckets) {
      for (const c of cBuckets) {
        const cellKey = `${r.key}\u0000${c.key}`;
        let cellAcc = cellMap.get(cellKey);
        if (!cellAcc) {
          cellAcc = createEmptyAccumulator();
          cellMap.set(cellKey, cellAcc);
        }
        pushToAccumulator(cellAcc, sub, numericVal, isCountMetric);
      }
    }
  }

  const grandDenom = grandTotalAcc.count;

  const getRawSortableValue = (acc: RawAccumulator | undefined): number => {
    if (!acc) return 0;
    if (isCountMetric) return acc.count;
    if (aggregation === 'sum') return acc.sum;
    if (aggregation === 'avg') return acc.numericCount > 0 ? acc.sum / acc.numericCount : 0;
    if (aggregation === 'min') return acc.min ?? 0;
    if (aggregation === 'max') return acc.max ?? 0;
    return acc.numericCount;
  };

  const rowSortableTotals = new Map<string, number>();
  for (const [key, acc] of rowTotalAccMap.entries()) {
    rowSortableTotals.set(key, getRawSortableValue(acc));
  }

  const colSortableTotals = new Map<string, number>();
  for (const [key, acc] of colTotalAccMap.entries()) {
    colSortableTotals.set(key, getRawSortableValue(acc));
  }

  const rowDimMeta = dimensions.find((d) => d.key === rowDimension);
  const colDimMeta = dimensions.find((d) => d.key === colDimension);

  const normalizedSearch = rowSearch.trim().toLowerCase();

  let rowBuckets = Array.from(rowBucketsMap.values());
  if (hideEmpty && !isCountMetric) {
    rowBuckets = rowBuckets.filter((b) => (rowTotalAccMap.get(b.key)?.numericCount ?? 0) > 0);
  }
  if (normalizedSearch) {
    rowBuckets = rowBuckets.filter((b) =>
      b.label.toLowerCase().includes(normalizedSearch),
    );
  }
  rowBuckets = sortBuckets(
    rowBuckets,
    rowSortableTotals,
    sortMode,
    Boolean(rowDimMeta?.chronological),
  );

  let colBuckets = Array.from(colBucketsMap.values());
  if (hideEmpty && !isCountMetric) {
    colBuckets = colBuckets.filter((b) => (colTotalAccMap.get(b.key)?.numericCount ?? 0) > 0);
  }
  // Columns look cleanest sorted chronologically if date/month, else by total descending
  const colSortMode: PivotSortMode = colDimMeta?.chronological
    ? 'label_asc'
    : 'total_desc';
  colBuckets = sortBuckets(
    colBuckets,
    colSortableTotals,
    colSortMode,
    Boolean(colDimMeta?.chronological),
  );

  let maxCellValue = 0;

  const rows: PivotRowResult[] = rowBuckets.map((rBucket) => {
    const rTotalAcc = rowTotalAccMap.get(rBucket.key);
    const rowDenom = rTotalAcc?.count ?? 0;
    const cells: Record<string, PivotCellData> = {};

    for (const cBucket of colBuckets) {
      const cTotalAcc = colTotalAccMap.get(cBucket.key);
      const colDenom = cTotalAcc?.count ?? 0;
      const cellAcc = cellMap.get(`${rBucket.key}\u0000${cBucket.key}`);
      const finalized = finalizeCell(
        cellAcc,
        aggregation,
        isCountMetric,
        rowDenom,
        colDenom,
        grandDenom,
      );
      if (hasColumnAxis && finalized.displayValue > maxCellValue) {
        maxCellValue = finalized.displayValue;
      }
      cells[cBucket.key] = finalized;
    }

    const rowTotalCell = finalizeCell(
      rTotalAcc,
      aggregation,
      isCountMetric,
      rowDenom,
      grandDenom,
      grandDenom,
    );

    if (!hasColumnAxis && rowTotalCell.displayValue > maxCellValue) {
      maxCellValue = rowTotalCell.displayValue;
    }

    return {
      bucket: rBucket,
      cells,
      total: rowTotalCell,
    };
  });

  const colTotals: Record<string, PivotCellData> = {};
  for (const cBucket of colBuckets) {
    const cTotalAcc = colTotalAccMap.get(cBucket.key);
    const colDenom = cTotalAcc?.count ?? 0;
    colTotals[cBucket.key] = finalizeCell(
      cTotalAcc,
      aggregation,
      isCountMetric,
      grandDenom,
      colDenom,
      grandDenom,
    );
  }

  const grandTotal = finalizeCell(
    grandTotalAcc,
    aggregation,
    isCountMetric,
    grandDenom,
    grandDenom,
    grandDenom,
  );

  const metricLabel =
    metrics.find((m) => m.key === metricKey)?.label ?? 'Jumlah Jawaban';

  return {
    rowDimensionLabel: getBucketLabel(dimensions, rowDimension),
    colDimensionLabel: getBucketLabel(dimensions, colDimension),
    metricLabel,
    aggregationLabel: PIVOT_AGGREGATION_LABELS[aggregation],
    hasColumnAxis,
    columns: colBuckets,
    rows,
    colTotals,
    grandTotal,
    maxCellValue,
    totalMatchingSubmissions: submissions.length,
  };
}
