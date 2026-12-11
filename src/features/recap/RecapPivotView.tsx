import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Filter,
  Grid3X3,
  Layers,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { extractSubmissionTeamName } from '@/src/services/recapService';
import type { RecapSubmissionItem } from '@/src/types/recap';
import { APPROVAL_STATUS_META, normalizeApprovalStatus } from '@/src/utils/approvement';
import {
  CUSTOM_CONDITION_UNASSIGNED_KEY,
  getCustomConditionToneMeta,
} from '@/src/utils/customCondition';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { formatQuestionAnswerText } from '@/src/utils/formFieldUtils';
import {
  applyPivotSlicers,
  buildPivotMatrix,
  discoverPivotOptions,
  INITIAL_PIVOT_SLICERS,
  PIVOT_AGGREGATION_LABELS,
  type PivotAggregation,
  type PivotCellData,
  type PivotMatrixResult,
  type PivotSlicers,
  type PivotSortMode,
} from '@/src/utils/recapPivot';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

export interface PivotExportSnapshot {
  matrix: PivotMatrixResult;
  aggregation: PivotAggregation;
  slicerSummary?: string;
}

interface RecapPivotViewProps {
  submissions: RecapSubmissionItem[];
  hasApprovement: boolean;
  hasStagedForms: boolean;
  hasCustomConditions?: boolean;
  isRecipient?: boolean;
  isQuotaMode: boolean;
  contextKey: string;
  onExportSnapshotChange?: (snapshot: PivotExportSnapshot) => void;
}

interface SlicerOption {
  key: string;
  label: string;
}

function toggleSlicerItem(
  current: string[] | null,
  itemKey: string,
  allKeys: string[],
): string[] | null {
  const nextSet = new Set(current === null ? allKeys : current);
  if (nextSet.has(itemKey)) {
    nextSet.delete(itemKey);
  } else {
    nextSet.add(itemKey);
  }
  if (nextSet.size >= allKeys.length) return null;
  return Array.from(nextSet);
}

const COUNT_AGGREGATIONS: PivotAggregation[] = [
  'count',
  'pct_total',
  'pct_row',
  'pct_col',
];

const NUMERIC_AGGREGATIONS: PivotAggregation[] = [
  'sum',
  'avg',
  'min',
  'max',
  'count',
];

export function RecapPivotView({
  submissions,
  hasApprovement,
  hasStagedForms,
  hasCustomConditions = false,
  isRecipient = false,
  isQuotaMode,
  contextKey,
  onExportSnapshotChange,
}: RecapPivotViewProps) {
  const effectiveHasCustomConditions = !isRecipient && hasCustomConditions;

  const { dimensions, metrics } = useMemo(
    () =>
      discoverPivotOptions(submissions, {
        hasApprovement,
        hasStagedForms,
        hasCustomConditions: effectiveHasCustomConditions,
      }),
    [effectiveHasCustomConditions, hasApprovement, hasStagedForms, submissions],
  );

  // Determine smart defaults based on data shape
  const defaults = useMemo(() => {
    const distinctForms = new Set(submissions.map((s) => s.formId)).size;
    const distinctUsers = new Set(
      submissions.map((s) => (s.userName ?? '').trim().toLowerCase()).filter(Boolean),
    ).size;
    const distinctTeams = new Set(
      submissions.map((s) => extractSubmissionTeamName(s)).filter(Boolean),
    ).size;

    const defaultRow =
      distinctUsers > 1
        ? '__userName__'
        : distinctTeams > 1
          ? '__teamName__'
          : '__formTitle__';

    let defaultCol = '__formTitle__';
    if (distinctForms <= 1) {
      if (hasApprovement) {
        defaultCol = '__approvalStatus__';
      } else if (distinctTeams > 1 && defaultRow !== '__teamName__') {
        defaultCol = '__teamName__';
      } else if (dimensions.some((d) => d.key === '__submittedDate__')) {
        defaultCol = '__submittedDate__';
      } else {
        defaultCol = '__none__';
      }
    }

    if (defaultCol === defaultRow) {
      defaultCol = '__none__';
    }

    return { row: defaultRow, col: defaultCol };
  }, [dimensions, hasApprovement, submissions]);

  const [rowDimension, setRowDimension] = useState<string>(defaults.row);
  const [colDimension, setColDimension] = useState<string>(defaults.col);
  const [metricKey, setMetricKey] = useState<string>('__count__');
  const [aggregation, setAggregation] = useState<PivotAggregation>('count');
  const [sortMode, setSortMode] = useState<PivotSortMode>('total_desc');
  const [rowSearch, setRowSearch] = useState<string>('');
  const [slicers, setSlicers] = useState<PivotSlicers>(INITIAL_PIVOT_SLICERS);
  const [highlightCells, setHighlightCells] = useState<boolean>(true);
  const [slicerOpen, setSlicerOpen] = useState<boolean>(false);
  const [mobileDisplayMode, setMobileDisplayMode] = useState<'cards' | 'matrix'>(
    'cards',
  );
  const [expandedMobileRows, setExpandedMobileRows] = useState<Record<string, boolean>>(
    {},
  );
  const [drillDown, setDrillDown] = useState<{
    title: string;
    subtitle: string;
    submissions: RecapSubmissionItem[];
  } | null>(null);

  const lastContextRef = useRef<string>('');
  useEffect(() => {
    if (lastContextRef.current !== contextKey) {
      lastContextRef.current = contextKey;
      setRowDimension(defaults.row);
      setColDimension(defaults.col);
      setMetricKey('__count__');
      setAggregation('count');
      setSortMode('total_desc');
      setRowSearch('');
      setSlicers(INITIAL_PIVOT_SLICERS);
      setSlicerOpen(false);
      setExpandedMobileRows({});
      setDrillDown(null);
    }
  }, [contextKey, defaults.col, defaults.row]);

  useEffect(() => {
    if (!slicerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSlicerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slicerOpen]);

  const drillModalRef = useRef<HTMLDivElement>(null);
  const drillTitleId = useId();
  useModalFocusTrap(Boolean(drillDown), drillModalRef, () => setDrillDown(null));

  const activeMetric = useMemo(
    () => metrics.find((m) => m.key === metricKey) ?? metrics[0],
    [metricKey, metrics],
  );

  const availableAggregations = useMemo(
    () => (activeMetric?.isNumericField ? NUMERIC_AGGREGATIONS : COUNT_AGGREGATIONS),
    [activeMetric?.isNumericField],
  );

  const activeAggregation: PivotAggregation = availableAggregations.includes(
    aggregation,
  )
    ? aggregation
    : activeMetric?.isNumericField
      ? 'sum'
      : 'count';

  const activeRowDimension = dimensions.some((d) => d.key === rowDimension)
    ? rowDimension
    : defaults.row;

  const activeColDimension =
    colDimension === '__none__' || dimensions.some((d) => d.key === colDimension)
      ? colDimension
      : defaults.col;

  // Slicer options
  const slicerOptions = useMemo(() => {
    const formsMap = new Map<string, string>();
    const teamsMap = new Map<string, string>();
    const usersMap = new Map<string, string>();
    const approvalsSet = new Set<string>();
    const stagesMap = new Map<string, string>();
    const conditionsMap = new Map<string, string>();
    let hasNoTeam = false;
    let hasEmptyUser = false;
    let hasUnassignedCondition = false;

    for (const sub of submissions) {
      if (sub.formId && !formsMap.has(sub.formId)) {
        formsMap.set(sub.formId, (sub.formTitle ?? '').trim() || 'Formulir');
      }
      const team = extractSubmissionTeamName(sub);
      if (!team) {
        hasNoTeam = true;
      } else {
        const tKey = team.trim().toLowerCase();
        if (!teamsMap.has(tKey)) teamsMap.set(tKey, team.trim());
      }
      const uName = (sub.userName ?? '').trim();
      if (!uName) {
        hasEmptyUser = true;
      } else {
        const uKey = uName.toLowerCase();
        if (!usersMap.has(uKey)) usersMap.set(uKey, uName);
      }
      approvalsSet.add(normalizeApprovalStatus(sub.approvalStatus));
      const sp = sub.stageProgress;
      if (sp && sp.totalStages > 1) {
        const sKey = `${sp.submittedCount}/${sp.totalStages}`;
        if (!stagesMap.has(sKey)) {
          stagesMap.set(
            sKey,
            sp.isFullySubmitted
              ? `${sp.submittedCount}/${sp.totalStages} halaman (Selesai)`
              : `${sp.submittedCount}/${sp.totalStages} halaman`,
          );
        }
      } else if (!stagesMap.has('__non_staged__')) {
        stagesMap.set('__non_staged__', 'Standar (1 Halaman)');
      }

      if (effectiveHasCustomConditions) {
        const condId = (sub.customConditionId ?? '').trim();
        const condLabel = (sub.customConditionLabel ?? '').trim();
        if (!condId || !condLabel) {
          hasUnassignedCondition = true;
        } else if (!conditionsMap.has(condId)) {
          conditionsMap.set(condId, condLabel);
        }
      }
    }

    const forms: SlicerOption[] = Array.from(formsMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));

    const teams: SlicerOption[] = Array.from(teamsMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    if (hasNoTeam) teams.push({ key: '__no_team__', label: 'Tanpa Tim' });

    const users: SlicerOption[] = Array.from(usersMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
    if (hasEmptyUser) users.push({ key: '__empty__', label: '(Kosong)' });

    const approvals: SlicerOption[] = hasApprovement
      ? (['approved', 'pending', 'revision', 'rejected'] as const)
          .filter((k) => approvalsSet.has(k))
          .map((k) => ({ key: k, label: APPROVAL_STATUS_META[k].label }))
      : [];

    const stages: SlicerOption[] = hasStagedForms
      ? Array.from(stagesMap.entries()).map(([key, label]) => ({ key, label }))
      : [];

    const conditions: SlicerOption[] =
      effectiveHasCustomConditions && conditionsMap.size > 0
        ? [
            ...Array.from(conditionsMap.entries())
              .map(([key, label]) => ({ key, label }))
              .sort((a, b) => a.label.localeCompare(b.label, 'id')),
            ...(hasUnassignedCondition
              ? [{ key: CUSTOM_CONDITION_UNASSIGNED_KEY, label: 'Tanpa Kondisi' }]
              : []),
          ]
        : [];

    return { forms, teams, users, approvals, stages, conditions };
  }, [effectiveHasCustomConditions, hasApprovement, hasStagedForms, submissions]);

  const activeSlicerCount = useMemo(() => {
    let count = 0;
    if (slicers.formIds !== null) count += 1;
    if (slicers.teamKeys !== null) count += 1;
    if (slicers.userKeys !== null) count += 1;
    if (slicers.approvalKeys !== null) count += 1;
    if (slicers.stageKeys !== null) count += 1;
    if (slicers.conditionKeys !== null) count += 1;
    return count;
  }, [slicers]);

  const slicerSummary = useMemo(() => {
    const parts: string[] = [];
    const summarize = (
      selected: string[] | null,
      opts: SlicerOption[],
      noun: string,
    ) => {
      if (selected === null) return;
      if (selected.length === 0) {
        parts.push(`0 ${noun}`);
      } else if (selected.length === 1) {
        const found = opts.find((o) => o.key === selected[0]);
        parts.push(found ? found.label : `1 ${noun}`);
      } else {
        parts.push(`${selected.length} ${noun}`);
      }
    };
    summarize(slicers.formIds, slicerOptions.forms, 'Formulir');
    summarize(slicers.teamKeys, slicerOptions.teams, 'Tim');
    summarize(slicers.userKeys, slicerOptions.users, 'Pengguna');
    summarize(slicers.approvalKeys, slicerOptions.approvals, 'Status');
    summarize(slicers.stageKeys, slicerOptions.stages, 'Halaman');
    summarize(slicers.conditionKeys, slicerOptions.conditions, 'Kondisi');
    return parts.length > 0 ? parts.join(' · ') : undefined;
  }, [slicerOptions, slicers]);

  const slicedSubmissions = useMemo(
    () => applyPivotSlicers(submissions, slicers),
    [slicers, submissions],
  );

  const matrix = useMemo(
    () =>
      buildPivotMatrix({
        submissions: slicedSubmissions,
        rowDimension: activeRowDimension,
        colDimension: activeColDimension,
        metricKey: activeMetric?.key ?? '__count__',
        aggregation: activeAggregation,
        dimensions,
        metrics,
        sortMode,
        rowSearch,
      }),
    [
      activeAggregation,
      activeColDimension,
      activeMetric?.key,
      activeRowDimension,
      dimensions,
      metrics,
      rowSearch,
      slicedSubmissions,
      sortMode,
    ],
  );

  useEffect(() => {
    onExportSnapshotChange?.({
      matrix,
      aggregation: activeAggregation,
      slicerSummary,
    });
  }, [activeAggregation, matrix, onExportSnapshotChange, slicerSummary]);

  const systemDimensions = useMemo(
    () => dimensions.filter((d) => d.kind === 'system'),
    [dimensions],
  );
  const questionDimensions = useMemo(
    () => dimensions.filter((d) => d.kind === 'question'),
    [dimensions],
  );

  const isModified =
    activeRowDimension !== defaults.row ||
    activeColDimension !== defaults.col ||
    activeMetric?.key !== '__count__' ||
    activeAggregation !== 'count' ||
    sortMode !== 'total_desc' ||
    rowSearch.trim() !== '' ||
    activeSlicerCount > 0;

  const handleSwapAxes = () => {
    if (activeColDimension === '__none__') return;
    const prevRow = activeRowDimension;
    const prevCol = activeColDimension;
    setRowDimension(prevCol);
    setColDimension(prevRow);
  };

  const handleMetricChange = (nextMetricKey: string) => {
    setMetricKey(nextMetricKey);
    const nextMeta = metrics.find((m) => m.key === nextMetricKey);
    if (nextMeta?.isNumericField) {
      if (!NUMERIC_AGGREGATIONS.includes(aggregation)) {
        setAggregation('sum');
      }
    } else if (!COUNT_AGGREGATIONS.includes(aggregation)) {
      setAggregation('count');
    }
  };

  const handleResetAll = () => {
    setRowDimension(defaults.row);
    setColDimension(defaults.col);
    setMetricKey('__count__');
    setAggregation('count');
    setSortMode('total_desc');
    setRowSearch('');
    setSlicers(INITIAL_PIVOT_SLICERS);
  };

  const openCellDrillDown = (
    rowLabel: string,
    colLabel: string | null,
    cell: PivotCellData,
  ) => {
    if (cell.submissions.length === 0) return;
    setDrillDown({
      title: colLabel ? `${rowLabel} × ${colLabel}` : rowLabel,
      subtitle: `${cell.submissions.length} respons · ${matrix.metricLabel}: ${cell.formattedValue}`,
      submissions: cell.submissions,
    });
  };

  const getHeatBackgroundStyle = (cell: PivotCellData) => {
    if (!highlightCells || matrix.maxCellValue <= 0 || cell.displayValue <= 0) {
      return undefined;
    }
    const ratio = Math.min(1, Math.max(0, cell.displayValue / matrix.maxCellValue));
    // Subtle, calm brand-blue intensity (0.04 to 0.16 alpha)
    const alpha = 0.035 + ratio * 0.125;
    return {
      backgroundColor: `rgba(37, 99, 235, ${alpha.toFixed(3)})`,
    };
  };

  const renderSlicerSection = (
    title: string,
    options: SlicerOption[],
    selected: string[] | null,
    allLabel: string,
    onChange: (next: string[] | null) => void,
  ) => {
    if (options.length === 0) return null;
    const allKeys = options.map((o) => o.key);
    const isAll = selected === null || selected.length >= allKeys.length;
    const selectedSet = isAll ? null : new Set(selected);

    return (
      <div className="py-2">
        <div className="px-3 py-1 text-[11px] font-semibold text-slate-500">
          {title}
        </div>
        <label className="flex items-center gap-2.5 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isAll}
            onChange={() => onChange(isAll ? [] : null)}
            className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
          />
          <span className="truncate">{allLabel}</span>
        </label>
        {options.map((opt) => (
          <label
            key={opt.key}
            className="flex items-center gap-2.5 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={selectedSet ? selectedSet.has(opt.key) : true}
              onChange={() =>
                onChange(toggleSlicerItem(selected, opt.key, allKeys))
              }
              className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer shrink-0"
            />
            <span className="truncate">{opt.label}</span>
          </label>
        ))}
      </div>
    );
  };

  if (submissions.length === 0) {
    return (
      <div className="py-14 px-5 text-center space-y-2">
        <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Table2 className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-slate-700">
          Belum ada data respons untuk dianalisis dalam Tabel Pivot
        </p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Tabel Pivot memerlukan minimal satu jawaban formulir yang masuk pada rekapitulasi ini.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Pivot Configuration Controls */}
      <div className="px-5 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200/80 space-y-3.5">
        {isQuotaMode && (
          <p className="text-xs text-slate-600">
            Tabel Pivot menganalisis {submissions.length} respons aktual yang telah masuk.
          </p>
        )}

        {/* Row 1: Axis & Value Pickers */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Row Dimension */}
          <div className="md:col-span-3">
            <label
              htmlFor="pivot-row-dim"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Baris (Rows)
            </label>
            <select
              id="pivot-row-dim"
              value={activeRowDimension}
              onChange={(e) => setRowDimension(e.target.value)}
              className="w-full min-h-11 md:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              <optgroup label="Dimensi Utama">
                {systemDimensions.map((dim) => (
                  <option key={dim.key} value={dim.key}>
                    {dim.label}
                  </option>
                ))}
              </optgroup>
              {questionDimensions.length > 0 && (
                <optgroup label="Pertanyaan Formulir">
                  {questionDimensions.map((dim) => (
                    <option key={dim.key} value={dim.key}>
                      {dim.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Swap Button */}
          <div className="hidden md:flex md:col-span-1 justify-center">
            <button
              type="button"
              disabled={activeColDimension === '__none__'}
              onClick={handleSwapAxes}
              title="Tukar Baris dan Kolom"
              aria-label="Tukar sumbu Baris dan Kolom"
              className="min-w-9 min-h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-brand-600 hover:border-brand-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          {/* Column Dimension */}
          <div className="md:col-span-3">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="pivot-col-dim"
                className="block text-xs font-medium text-slate-600"
              >
                Kolom (Columns)
              </label>
              <button
                type="button"
                disabled={activeColDimension === '__none__'}
                onClick={handleSwapAxes}
                className="md:hidden inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Tukar</span>
              </button>
            </div>
            <select
              id="pivot-col-dim"
              value={activeColDimension}
              onChange={(e) => setColDimension(e.target.value)}
              className="w-full min-h-11 md:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              <option value="__none__">(Tanpa Kolom — Ringkas 1 Kolom)</option>
              <optgroup label="Dimensi Utama">
                {systemDimensions.map((dim) => (
                  <option key={dim.key} value={dim.key}>
                    {dim.label}
                  </option>
                ))}
              </optgroup>
              {questionDimensions.length > 0 && (
                <optgroup label="Pertanyaan Formulir">
                  {questionDimensions.map((dim) => (
                    <option key={dim.key} value={dim.key}>
                      {dim.label}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Metric Field */}
          <div className="md:col-span-3">
            <label
              htmlFor="pivot-metric-field"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Nilai (Values)
            </label>
            <select
              id="pivot-metric-field"
              value={activeMetric?.key ?? '__count__'}
              onChange={(e) => handleMetricChange(e.target.value)}
              className="w-full min-h-11 md:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              {metrics.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Aggregation Method */}
          <div className="md:col-span-2">
            <label
              htmlFor="pivot-aggregation"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Hitung
            </label>
            <select
              id="pivot-aggregation"
              value={activeAggregation}
              onChange={(e) =>
                setAggregation(e.target.value as PivotAggregation)
              }
              className="w-full min-h-11 md:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              {availableAggregations.map((agg) => (
                <option key={agg} value={agg}>
                  {PIVOT_AGGREGATION_LABELS[agg]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Search, Slicers, Sort, Highlight, Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {/* Search Row */}
            <div className="relative w-full sm:w-56">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={rowSearch}
                onChange={(e) => setRowSearch(e.target.value)}
                placeholder={`Cari ${matrix.rowDimensionLabel.toLowerCase()}...`}
                aria-label={`Cari baris ${matrix.rowDimensionLabel}`}
                className="w-full min-h-10 sm:min-h-9 pl-8 pr-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            {/* Slicer Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={slicerOpen}
                onClick={() => setSlicerOpen((prev) => !prev)}
                className={`min-h-10 sm:min-h-9 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer max-w-[260px] ${
                  activeSlicerCount > 0
                    ? 'border-brand-300 bg-brand-50/70 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {slicerSummary || 'Filter Slicer'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {slicerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setSlicerOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute left-0 mt-1.5 w-72 bg-white rounded-2xl shadow-lg border border-slate-200 z-30 overflow-hidden fb-modal-panel">
                    <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        Filter Data (Slicer)
                      </span>
                      {activeSlicerCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setSlicers(INITIAL_PIVOT_SLICERS)}
                          className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {renderSlicerSection(
                        'Formulir',
                        slicerOptions.forms,
                        slicers.formIds,
                        'Semua Formulir',
                        (next) => setSlicers((p) => ({ ...p, formIds: next })),
                      )}
                      {renderSlicerSection(
                        'Partner / Tim',
                        slicerOptions.teams,
                        slicers.teamKeys,
                        'Semua Tim',
                        (next) => setSlicers((p) => ({ ...p, teamKeys: next })),
                      )}
                      {renderSlicerSection(
                        'Pengguna',
                        slicerOptions.users,
                        slicers.userKeys,
                        'Semua Pengguna',
                        (next) => setSlicers((p) => ({ ...p, userKeys: next })),
                      )}
                      {renderSlicerSection(
                        'Status Review & Approval',
                        slicerOptions.approvals,
                        slicers.approvalKeys,
                        'Semua Status',
                        (next) =>
                          setSlicers((p) => ({ ...p, approvalKeys: next })),
                      )}
                      {renderSlicerSection(
                        'Progres Halaman',
                        slicerOptions.stages,
                        slicers.stageKeys,
                        'Semua Progres',
                        (next) => setSlicers((p) => ({ ...p, stageKeys: next })),
                      )}
                      {renderSlicerSection(
                        'Kondisi Kustom',
                        slicerOptions.conditions,
                        slicers.conditionKeys,
                        'Semua Kondisi',
                        (next) =>
                          setSlicers((p) => ({ ...p, conditionKeys: next })),
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Sort Selector */}
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as PivotSortMode)}
              aria-label="Urutkan baris pivot"
              className="min-h-10 sm:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
            >
              <option value="total_desc">Urut: Tertinggi</option>
              <option value="total_asc">Urut: Terendah</option>
              <option value="label_asc">Urut: A–Z / Kronologis</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHighlightCells((prev) => !prev)}
              aria-pressed={highlightCells}
              className={`min-h-10 sm:min-h-9 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
                highlightCells
                  ? 'border-brand-200 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Sorot Nilai
            </button>

            {isModified && (
              <button
                type="button"
                onClick={handleResetAll}
                className="min-h-10 sm:min-h-9 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile View Switcher (Accordion Cards vs Horizontal Matrix) */}
        {matrix.rows.length > 0 && matrix.hasColumnAxis && (
          <div className="flex md:hidden items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 tabular-nums">
              {matrix.rows.length} baris × {matrix.columns.length} kolom
            </span>
            <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMobileDisplayMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                  mobileDisplayMode === 'cards'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Ringkas</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileDisplayMode('matrix')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                  mobileDisplayMode === 'matrix'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Matriks</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Matrix / Empty Content */}
      {matrix.rows.length === 0 ? (
        <div className="py-12 px-5 text-center space-y-3">
          <p className="text-sm text-slate-500">
            Tidak ada data yang cocok dengan filter atau pencarian saat ini.
          </p>
          {isModified && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Pengaturan Pivot</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Expandable List View */}
          {mobileDisplayMode === 'cards' && (
            <div className="md:hidden">
              <div className="divide-y divide-slate-100">
                {matrix.rows.map((row) => {
                  const isExpanded = Boolean(expandedMobileRows[row.bucket.key]);
                  return (
                    <div key={row.bucket.key} className="bg-white">
                      <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (matrix.hasColumnAxis) {
                              setExpandedMobileRows((prev) => ({
                                ...prev,
                                [row.bucket.key]: !prev[row.bucket.key],
                              }));
                            } else {
                              openCellDrillDown(
                                row.bucket.label,
                                null,
                                row.total,
                              );
                            }
                          }}
                          className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer"
                        >
                          {matrix.hasColumnAxis && (
                            <ChevronRight
                              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                                isExpanded ? 'rotate-90 text-brand-600' : ''
                              }`}
                            />
                          )}
                          <span
                            className={`text-sm font-medium truncate ${
                              row.bucket.isEmpty
                                ? 'text-slate-400'
                                : 'text-slate-800'
                            }`}
                          >
                            {row.bucket.label}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openCellDrillDown(row.bucket.label, null, row.total)
                          }
                          disabled={row.total.submissions.length === 0}
                          className="font-mono tabular-nums font-semibold text-sm text-brand-700 hover:underline shrink-0 cursor-pointer disabled:cursor-default disabled:text-slate-400"
                        >
                          {row.total.formattedValue}
                        </button>
                      </div>

                      {matrix.hasColumnAxis && isExpanded && (
                        <div className="px-4 pb-3.5 pl-10 space-y-1.5 border-t border-slate-100/80 pt-2.5 bg-slate-50/40">
                          {matrix.columns.map((col) => {
                            const cell = row.cells[col.key];
                            const hasData = Boolean(
                              cell && cell.submissions.length > 0 && cell.formattedValue !== '-',
                            );
                            if (!hasData) return null;
                            return (
                              <button
                                key={col.key}
                                type="button"
                                onClick={() =>
                                  cell &&
                                  openCellDrillDown(
                                    row.bucket.label,
                                    col.label,
                                    cell,
                                  )
                                }
                                className="w-full flex items-center justify-between gap-3 py-1 text-xs text-slate-700 hover:text-brand-700 cursor-pointer"
                              >
                                <span className="truncate text-left">
                                  {col.label}
                                </span>
                                <span className="font-mono tabular-nums font-semibold shrink-0">
                                  {cell?.formattedValue}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-700 tabular-nums">
                  Grand Total ({matrix.rows.length} baris)
                </span>
                <span className="font-mono tabular-nums font-bold text-sm text-slate-900">
                  {matrix.grandTotal.formattedValue}
                </span>
              </div>
            </div>
          )}

          {/* Cross-Tab Matrix Table (Desktop always, Mobile when 'matrix' mode selected) */}
          <div
            className={`${
              mobileDisplayMode === 'matrix' ? 'block' : 'hidden md:block'
            } overflow-x-auto md:max-h-[34rem] md:overflow-y-auto`}
          >
            <table className="w-full text-left border-collapse min-w-full">
              <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="sticky left-0 z-30 bg-slate-50 py-3 px-4 sm:px-5 min-w-[180px] max-w-[260px] border-r border-slate-200/80">
                    <span className="block truncate">
                      {matrix.rowDimensionLabel}
                    </span>
                  </th>
                  {matrix.hasColumnAxis ? (
                    <>
                      {matrix.columns.map((col) => (
                        <th
                          key={col.key}
                          title={col.label}
                          className="py-3 px-3.5 text-right min-w-[110px] max-w-[180px] border-r border-slate-100"
                        >
                          <span
                            className={`block truncate ${
                              col.isEmpty ? 'text-slate-400 font-medium' : ''
                            }`}
                          >
                            {col.label}
                          </span>
                        </th>
                      ))}
                      <th className="py-3 px-4 sm:px-5 text-right whitespace-nowrap bg-slate-100/70 text-slate-800 min-w-[100px]">
                        Total
                      </th>
                    </>
                  ) : (
                    <th className="py-3 px-5 text-right whitespace-nowrap min-w-[140px]">
                      {matrix.metricLabel} ({matrix.aggregationLabel})
                    </th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-sm">
                {matrix.rows.map((row) => (
                  <tr
                    key={row.bucket.key}
                    className="group hover:bg-slate-50/80 transition-colors"
                  >
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-2.5 px-4 sm:px-5 font-medium text-left border-r border-slate-200/80 max-w-[260px] transition-colors ${
                        row.bucket.isEmpty ? 'text-slate-400' : 'text-slate-800'
                      }`}
                    >
                      <span className="block truncate" title={row.bucket.label}>
                        {row.bucket.label}
                      </span>
                    </th>

                    {matrix.hasColumnAxis &&
                      matrix.columns.map((col) => {
                        const cell = row.cells[col.key];
                        const isInteractive = Boolean(
                          cell &&
                            cell.submissions.length > 0 &&
                            cell.formattedValue !== '-',
                        );
                        return (
                          <td
                            key={col.key}
                            style={cell ? getHeatBackgroundStyle(cell) : undefined}
                            className="py-2.5 px-3.5 text-right font-mono tabular-nums border-r border-slate-100/80"
                          >
                            {isInteractive && cell ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openCellDrillDown(
                                    row.bucket.label,
                                    col.label,
                                    cell,
                                  )
                                }
                                title={`Lihat ${cell.submissions.length} respons`}
                                className="inline-flex items-center justify-end w-full text-slate-900 hover:text-brand-700 font-medium cursor-pointer focus:outline-none focus-visible:underline"
                              >
                                {cell.formattedValue}
                              </button>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 select-none">
                                -
                              </span>
                            )}
                          </td>
                        );
                      })}

                    <td className="py-2.5 px-4 sm:px-5 text-right font-mono tabular-nums font-semibold bg-slate-50/60 text-slate-900">
                      {row.total.submissions.length > 0 &&
                      row.total.formattedValue !== '-' ? (
                        <button
                          type="button"
                          onClick={() =>
                            openCellDrillDown(row.bucket.label, null, row.total)
                          }
                          title={`Lihat ${row.total.submissions.length} respons`}
                          className="inline-flex items-center justify-end w-full hover:text-brand-700 cursor-pointer focus:outline-none focus-visible:underline"
                        >
                          {row.total.formattedValue}
                        </button>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">
                          -
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot className="sticky bottom-0 z-20 bg-slate-50 border-t border-slate-200 text-xs sm:text-sm">
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 z-30 bg-slate-50 py-3 px-4 sm:px-5 font-semibold text-slate-700 text-left border-r border-slate-200/80 whitespace-nowrap"
                  >
                    Grand Total ({matrix.rows.length})
                  </th>
                  {matrix.hasColumnAxis &&
                    matrix.columns.map((col) => {
                      const colTotal = matrix.colTotals[col.key];
                      return (
                        <td
                          key={col.key}
                          className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-800 border-r border-slate-200/60"
                        >
                          {colTotal?.formattedValue ?? '-'}
                        </td>
                      );
                    })}
                  <td className="py-3 px-4 sm:px-5 text-right font-mono tabular-nums font-bold text-slate-900 bg-slate-100/80">
                    {matrix.grandTotal.formattedValue}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Klik angka pada sel tabel untuk melihat rincian respons pembentuknya.
            </span>
            <span className="font-mono tabular-nums">
              {matrix.totalMatchingSubmissions} respons dianalisis
            </span>
          </div>
        </>
      )}

      {/* Drill-down Submissions Modal */}
      {drillDown && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setDrillDown(null)}
            aria-hidden="true"
          />
          <div
            ref={drillModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={drillTitleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-xl max-w-2xl w-full border border-slate-200/80 max-h-[88dvh] flex flex-col overflow-hidden outline-none fb-modal-panel"
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h3
                  id={drillTitleId}
                  className="text-base sm:text-lg font-bold text-slate-900 truncate"
                >
                  {drillDown.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {drillDown.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillDown(null)}
                aria-label="Tutup rincian sel pivot"
                className="inline-flex items-center justify-center min-w-10 min-h-10 sm:min-w-9 sm:min-h-9 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5 sm:px-6">
              {drillDown.submissions.map((sub, idx) => {
                const teamName = extractSubmissionTeamName(sub);
                const statusMeta = sub.approvalStatus
                  ? APPROVAL_STATUS_META[normalizeApprovalStatus(sub.approvalStatus)]
                  : null;
                const previewSnaps = (sub.questionSnapshots ?? [])
                  .slice()
                  .sort((a, b) => a.order - b.order)
                  .slice(0, 4);

                return (
                  <div
                    key={`${sub.submissionId}-${idx}`}
                    className="py-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {sub.userName || '(Pengguna tidak diketahui)'}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {sub.formTitle}
                          {teamName ? ` · Tim: ${teamName}` : ''}
                          {' · '}
                          {formatIndonesianDateTime(sub.submittedAt)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {statusMeta && (
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        )}
                        {!isRecipient &&
                          sub.customConditionId &&
                          sub.customConditionLabel &&
                          (() => {
                            const toneMeta = getCustomConditionToneMeta(
                              sub.customConditionTone,
                            );
                            return (
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${toneMeta.badgeClass}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${toneMeta.dotClass}`}
                                />
                                <span>{sub.customConditionLabel}</span>
                              </span>
                            );
                          })()}
                      </div>
                    </div>

                    {!isRecipient && sub.customConditionNote && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-1.5">
                        <span className="font-medium text-slate-500">
                          Catatan kondisi:{' '}
                        </span>
                        {sub.customConditionNote}
                      </p>
                    )}

                    {previewSnaps.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-1 text-xs">
                        {previewSnaps.map((q) => {
                          const text = formatQuestionAnswerText(
                            sub.answers?.[q.id],
                            { type: q.type },
                          ).trim();
                          if (!text) return null;
                          return (
                            <div key={q.id} className="min-w-0">
                              <span className="text-slate-400">{q.title}: </span>
                              <span className="text-slate-700 font-medium break-words">
                                {text}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setDrillDown(null)}
                className="min-h-10 sm:min-h-9 px-5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
