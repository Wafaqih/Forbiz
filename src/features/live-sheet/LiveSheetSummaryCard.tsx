import { useId, useMemo, useState } from 'react';
import {
  BarChart3,
  ChartArea,
  ChartBar,
  ChartColumn,
  ChevronDown,
  ChevronUp,
  CircleDot,
  LayoutGrid,
  PieChart,
  Table2,
  X,
} from 'lucide-react';
import {
  buildSheetSummary,
  type ApprovalStatusResolver,
  type SheetColumn,
  type SummaryGroupBy,
  type SummaryRow,
} from '@/src/services/liveSheetService';
import type {
  CustomConditionDefinition,
  CustomConditionTone,
  FormQuestion,
  SubmissionRecord,
} from '@/src/types/form';
import { CUSTOM_CONDITION_UNASSIGNED_KEY } from '@/src/utils/customCondition';
import { formatNumberValue } from '@/src/utils/formFieldUtils';

export interface SummaryCrossFilter {
  groupBy: SummaryGroupBy;
  groupLabel: string;
  rowKey: string;
  rowLabel: string;
}

interface LiveSheetSummaryCardProps {
  submissions: SubmissionRecord[];
  columns: SheetColumn[];
  questions?: FormQuestion[];
  hasApprovement?: boolean;
  hasCustomConditions?: boolean;
  customConditions?: CustomConditionDefinition[];
  getApprovalStatus?: ApprovalStatusResolver;
  activeFilter?: SummaryCrossFilter | null;
  onSelectFilter?: (filter: SummaryCrossFilter | null) => void;
  onClose?: () => void;
  className?: string;
}

type SummaryViewMode = 'chart' | 'table';
type ChartVariant =
  | 'horizontal_bar'
  | 'vertical_bar'
  | 'pie'
  | 'donut'
  | 'area'
  | 'treemap';

const DEFAULT_CHART_LIMIT = 8;

const CHART_SERIES_COLORS = [
  '#2563EB', // Brand Blue
  '#0284C7', // Sky Blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#4F46E5', // Indigo
  '#DB2777', // Rose
  '#0D9488', // Teal
  '#7C3AED', // Violet
] as const;

const EMPTY_SERIES_COLOR = '#94A3B8';
const OTHERS_SERIES_COLOR = '#CBD5E1';

const CHART_VARIANT_OPTIONS: Array<{
  id: ChartVariant;
  label: string;
  fullLabel: string;
  Icon: typeof ChartBar;
}> = [
  {
    id: 'horizontal_bar',
    label: 'Batang',
    fullLabel: 'Diagram Batang Horizontal',
    Icon: ChartBar,
  },
  {
    id: 'vertical_bar',
    label: 'Kolom',
    fullLabel: 'Diagram Batang Vertikal',
    Icon: ChartColumn,
  },
  {
    id: 'pie',
    label: 'Pie',
    fullLabel: 'Diagram Lingkaran (Pie)',
    Icon: PieChart,
  },
  {
    id: 'donut',
    label: 'Donat',
    fullLabel: 'Diagram Donat',
    Icon: CircleDot,
  },
  {
    id: 'area',
    label: 'Garis',
    fullLabel: 'Diagram Garis & Area',
    Icon: ChartArea,
  },
  {
    id: 'treemap',
    label: 'Treemap',
    fullLabel: 'Diagram Blok Proporsi (Treemap)',
    Icon: LayoutGrid,
  },
];

const CONDITION_TONE_BAR_CLASSES: Record<CustomConditionTone, string> = {
  blue: 'bg-blue-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  violet: 'bg-violet-600',
  teal: 'bg-teal-600',
  rose: 'bg-rose-600',
  slate: 'bg-slate-500',
};

const CONDITION_TONE_HEX_COLORS: Record<CustomConditionTone, string> = {
  blue: '#2563EB',
  emerald: '#059669',
  amber: '#D97706',
  red: '#DC2626',
  violet: '#7C3AED',
  teal: '#0D9488',
  rose: '#E11D48',
  slate: '#64748B',
};

function getBarColorClass(
  groupBy: SummaryGroupBy,
  row: SummaryRow,
  conditionToneMap?: Map<string, CustomConditionTone>,
): string {
  if (row.isEmpty) {
    return 'bg-slate-300 dark:bg-slate-600';
  }
  if (groupBy === '__approvalStatus__') {
    if (row.key === 'approved') return 'bg-emerald-600';
    if (row.key === 'revision') return 'bg-amber-500';
    if (row.key === 'rejected') return 'bg-red-500';
    return 'bg-slate-500';
  }
  if (groupBy === '__customCondition__') {
    const tone = conditionToneMap?.get(row.key);
    return tone ? CONDITION_TONE_BAR_CLASSES[tone] : 'bg-brand-600';
  }
  return 'bg-brand-600';
}

function getSeriesHexColor(
  groupBy: SummaryGroupBy,
  row: SummaryRow,
  index: number,
  conditionToneMap?: Map<string, CustomConditionTone>,
): string {
  if (row.isEmpty) return EMPTY_SERIES_COLOR;
  if (groupBy === '__approvalStatus__') {
    if (row.key === 'approved') return '#16A34A';
    if (row.key === 'revision') return '#D97706';
    if (row.key === 'rejected') return '#DC2626';
    return '#64748B';
  }
  if (groupBy === '__customCondition__') {
    if (row.key === CUSTOM_CONDITION_UNASSIGNED_KEY) return EMPTY_SERIES_COLOR;
    const tone = conditionToneMap?.get(row.key);
    if (tone) return CONDITION_TONE_HEX_COLORS[tone];
  }
  return CHART_SERIES_COLORS[index % CHART_SERIES_COLORS.length];
}

function formatShortDateAxis(dateKey: string, fallbackLabel: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return fallbackLabel;
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const day = Number(match[3]);
  const monthIdx = Number(match[2]) - 1;
  const month = monthNames[monthIdx] ?? match[2];
  return `${day} ${month}`;
}

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = endAngle - startAngle;
  const largeArc = sweep > 180 ? 1 : 0;
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);

  if (innerR <= 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

interface TreemapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function layoutTreemap<T extends { count: number }>(
  items: T[],
  rect: TreemapRect,
): Array<{ item: T } & TreemapRect> {
  if (items.length === 0) return [];
  if (items.length === 1) {
    return [{ item: items[0], ...rect }];
  }
  const total = items.reduce((sum, it) => sum + Math.max(0, it.count), 0);
  if (total <= 0) return [];

  let running = 0;
  let splitIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < items.length; i++) {
    running += items[i - 1].count;
    const diff = Math.abs(running - total / 2);
    if (diff < bestDiff) {
      bestDiff = diff;
      splitIdx = i;
    }
  }

  const leftItems = items.slice(0, splitIdx);
  const rightItems = items.slice(splitIdx);
  const leftSum = leftItems.reduce((s, it) => s + it.count, 0);
  const ratio = leftSum / total;

  const effectiveW = rect.w * 1.45;
  const effectiveH = rect.h;

  if (effectiveW >= effectiveH) {
    const w1 = rect.w * ratio;
    return [
      ...layoutTreemap(leftItems, { x: rect.x, y: rect.y, w: w1, h: rect.h }),
      ...layoutTreemap(rightItems, {
        x: rect.x + w1,
        y: rect.y,
        w: rect.w - w1,
        h: rect.h,
      }),
    ];
  }

  const h1 = rect.h * ratio;
  return [
    ...layoutTreemap(leftItems, { x: rect.x, y: rect.y, w: rect.w, h: h1 }),
    ...layoutTreemap(rightItems, {
      x: rect.x,
      y: rect.y + h1,
      w: rect.w,
      h: rect.h - h1,
    }),
  ];
}

export function LiveSheetSummaryCard({
  submissions,
  columns,
  questions,
  hasApprovement = false,
  hasCustomConditions = false,
  customConditions,
  getApprovalStatus,
  activeFilter = null,
  onSelectFilter,
  onClose,
  className = '',
}: LiveSheetSummaryCardProps) {
  const [groupBy, setGroupBy] = useState<SummaryGroupBy>('__userName__');
  const [viewMode, setViewMode] = useState<SummaryViewMode>('chart');
  const [userChartVariant, setUserChartVariant] = useState<ChartVariant | null>(
    null,
  );
  const [showAllBars, setShowAllBars] = useState(false);

  const conditionToneMap = useMemo(() => {
    const map = new Map<string, CustomConditionTone>();
    for (const c of customConditions ?? []) {
      map.set(c.id, c.tone);
    }
    for (const sub of submissions) {
      if (sub.customConditionId && sub.customConditionTone && !map.has(sub.customConditionId)) {
        map.set(sub.customConditionId, sub.customConditionTone);
      }
    }
    return map;
  }, [customConditions, submissions]);

  const options = useMemo(() => {
    const items: Array<{ value: SummaryGroupBy; label: string }> = [
      { value: '__userName__', label: 'Nama Pengguna' },
      { value: '__submittedDate__', label: 'Waktu Pengiriman' },
      ...(hasApprovement
        ? [{ value: '__approvalStatus__', label: 'Status Review & Approval' }]
        : []),
      ...(hasCustomConditions
        ? [{ value: '__customCondition__', label: 'Kondisi Kustom' }]
        : []),
      ...columns.map((col) => ({
        value: col.id,
        label: col.isArchived ? `${col.title} (Lama)` : col.title,
      })),
    ];
    return items;
  }, [columns, hasApprovement, hasCustomConditions]);

  const activeGroupBy = useMemo(() => {
    const exists = options.some((opt) => opt.value === groupBy);
    return exists ? groupBy : '__userName__';
  }, [groupBy, options]);

  const activeChartVariant: ChartVariant = useMemo(() => {
    if (userChartVariant) return userChartVariant;
    return activeGroupBy === '__submittedDate__'
      ? 'vertical_bar'
      : 'horizontal_bar';
  }, [activeGroupBy, userChartVariant]);

  const activeLabel = useMemo(
    () =>
      options.find((opt) => opt.value === activeGroupBy)?.label ??
      'Nama Pengguna',
    [activeGroupBy, options],
  );

  const activeQuestion = useMemo(
    () =>
      columns.find((col) => col.id === activeGroupBy)?.question ??
      questions?.find((q) => q.id === activeGroupBy),
    [activeGroupBy, columns, questions],
  );

  const summary = useMemo(
    () =>
      buildSheetSummary(
        submissions,
        activeGroupBy,
        activeQuestion,
        getApprovalStatus,
      ),
    [activeGroupBy, activeQuestion, getApprovalStatus, submissions],
  );

  const chronologicalRows = useMemo(() => {
    if (activeGroupBy !== '__submittedDate__') return summary.rows;
    return [...summary.rows].sort((a, b) => {
      if (a.isEmpty !== b.isEmpty) return a.isEmpty ? 1 : -1;
      return a.key.localeCompare(b.key);
    });
  }, [activeGroupBy, summary.rows]);

  const isInteractive = Boolean(onSelectFilter);
  const isFilteringThisGroup = Boolean(
    activeFilter && activeFilter.groupBy === activeGroupBy,
  );

  const handleGroupByChange = (nextGroupBy: SummaryGroupBy) => {
    setGroupBy(nextGroupBy);
    setShowAllBars(false);
    if (activeFilter && activeFilter.groupBy !== nextGroupBy) {
      onSelectFilter?.(null);
    }
  };

  const handleToggleRowFilter = (row: SummaryRow) => {
    if (!onSelectFilter) return;
    if (
      activeFilter &&
      activeFilter.groupBy === activeGroupBy &&
      activeFilter.rowKey === row.key
    ) {
      onSelectFilter(null);
      return;
    }
    onSelectFilter({
      groupBy: activeGroupBy,
      groupLabel: activeLabel,
      rowKey: row.key,
      rowLabel: row.label,
    });
  };

  if (submissions.length === 0) return null;

  const numStat = summary.numericSummary;
  const formatStat = (value: number, forceDecimal = false) =>
    numStat
      ? formatNumberValue(value, {
          mode: numStat.mode,
          allowDecimal: forceDecimal || numStat.allowDecimal,
          unit: numStat.unit,
        })
      : String(value);

  const isDateAxisChart =
    activeGroupBy === '__submittedDate__' &&
    (activeChartVariant === 'vertical_bar' || activeChartVariant === 'area');
  const orderedRows = isDateAxisChart ? chronologicalRows : summary.rows;

  const maxCount = Math.max(1, ...summary.rows.map((r) => r.count));
  const totalForPercent = Math.max(1, summary.totalMatches);
  const visibleChartRows =
    showAllBars || isDateAxisChart
      ? orderedRows
      : orderedRows.slice(0, DEFAULT_CHART_LIMIT);
  const hasHiddenChartRows =
    !isDateAxisChart && summary.rows.length > DEFAULT_CHART_LIMIT;
  const hiddenRowsCount = Math.max(
    0,
    summary.rows.length - visibleChartRows.length,
  );
  const hiddenRowsSum = !showAllBars
    ? orderedRows
        .slice(DEFAULT_CHART_LIMIT)
        .reduce((acc, row) => acc + row.count, 0)
    : 0;
  const allUniqueValues =
    summary.rows.length > 5 && summary.rows.every((r) => r.count === 1);

  const activeFilterKey = isFilteringThisGroup
    ? (activeFilter?.rowKey ?? null)
    : null;

  const chartFilterHintLabel = (() => {
    switch (activeChartVariant) {
      case 'pie':
      case 'donut':
        return 'bagian grafik';
      case 'area':
        return 'titik grafik';
      case 'treemap':
        return 'blok grafik';
      default:
        return 'batang grafik';
    }
  })();

  return (
    <section
      aria-labelledby="live-sheet-summary-heading"
      className={`fb-finance-surface border border-slate-200/80 rounded-2xl overflow-hidden ${className}`}
    >
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-brand-50 border border-brand-200/80 text-brand-600 flex items-center justify-center shrink-0">
              <BarChart3 className="w-3.5 h-3.5" />
            </div>
            <h2
              id="live-sheet-summary-heading"
              className="text-sm font-semibold text-slate-900 truncate"
            >
              Ringkasan &amp; Grafik
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Mode tampilan ringkasan"
              className="inline-flex items-center p-0.5 bg-slate-100/90 rounded-xl border border-slate-200/80"
            >
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                aria-pressed={viewMode === 'chart'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'chart'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Grafik</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-white text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Tabel</span>
              </button>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup panel ringkasan"
                title="Tutup panel"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <select
          value={activeGroupBy}
          onChange={(e) => handleGroupByChange(e.target.value)}
          aria-label="Ringkasan berdasarkan"
          className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {viewMode === 'chart' && (
          <div
            role="group"
            aria-label="Pilih varian grafik"
            className="grid grid-cols-3 sm:grid-cols-6 xl:grid-cols-3 gap-1.5 p-1 bg-transparent rounded-xl border border-slate-200/80"
          >
            {CHART_VARIANT_OPTIONS.map((variant) => {
              const Icon = variant.Icon;
              const isActive = activeChartVariant === variant.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => setUserChartVariant(variant.id)}
                  aria-pressed={isActive}
                  title={variant.fullLabel}
                  className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-lg border transition-all duration-150 cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 active:scale-[0.98] ${
                    isActive
                      ? 'bg-brand-50 text-brand-700 border-brand-200 shadow-xs font-semibold'
                      : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-50/80'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{variant.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Numeric KPI strip */}
      {numStat && (
        <div className="grid grid-cols-3 divide-x divide-slate-200/80 bg-slate-50/70 border-b border-slate-200/80">
          <div className="px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Total ({numStat.count})
            </p>
            <p
              className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 font-mono tabular-nums truncate"
              title={formatStat(numStat.sum)}
            >
              {formatStat(numStat.sum)}
            </p>
          </div>
          <div className="px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Rata-rata
            </p>
            <p
              className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 font-mono tabular-nums truncate"
              title={formatStat(numStat.average, true)}
            >
              {formatStat(numStat.average, true)}
            </p>
          </div>
          <div className="px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium text-slate-500 truncate">
              Min – Maks
            </p>
            <p
              className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 font-mono tabular-nums truncate"
              title={`${formatStat(numStat.min)} – ${formatStat(numStat.max)}`}
            >
              {formatStat(numStat.min)} – {formatStat(numStat.max)}
            </p>
          </div>
        </div>
      )}

      {/* Cross-filter status bar */}
      {isInteractive && (
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between gap-2 text-xs">
          {isFilteringThisGroup && activeFilter ? (
            <>
              <span className="text-brand-700 font-medium truncate">
                Menyaring:{' '}
                <span className="font-semibold">{activeFilter.rowLabel}</span>
              </span>
              <button
                type="button"
                onClick={() => onSelectFilter?.(null)}
                className="text-slate-500 hover:text-slate-900 font-medium shrink-0 cursor-pointer"
              >
                Reset
              </button>
            </>
          ) : (
            <span className="text-slate-500">
              Klik {viewMode === 'chart' ? chartFilterHintLabel : 'baris'} untuk
              menyaring tabel
            </span>
          )}
        </div>
      )}

      {viewMode === 'chart' ? (
        <div className="p-4 space-y-3">
          {allUniqueValues && activeGroupBy !== '__submittedDate__' && (
            <p className="text-xs text-slate-500 leading-relaxed">
              Setiap respons memiliki nilai berbeda pada kolom ini. Gunakan
              pencarian tabel atau pilih kolom kategori untuk melihat distribusi.
            </p>
          )}

          {activeChartVariant === 'horizontal_bar' && (
            <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
              {visibleChartRows.map((row) => {
                const pct = Math.round((row.count / totalForPercent) * 100);
                const widthPct = Math.max(
                  4,
                  Math.round((row.count / maxCount) * 100),
                );
                const isRowSelected = activeFilterKey === row.key;
                const isDimmed = Boolean(activeFilterKey && !isRowSelected);
                const barColor = getBarColorClass(activeGroupBy, row, conditionToneMap);

                return (
                  <button
                    key={row.key}
                    type="button"
                    disabled={!isInteractive}
                    onClick={() => handleToggleRowFilter(row)}
                    aria-pressed={isRowSelected}
                    className={`w-full text-left px-2.5 py-2 rounded-lg transition-all ${
                      isInteractive ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isRowSelected
                        ? 'bg-brand-50 ring-1 ring-brand-300'
                        : isInteractive
                          ? 'hover:bg-slate-50'
                          : ''
                    } ${isDimmed ? 'opacity-50 hover:opacity-85' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`truncate font-medium ${
                          row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                        }`}
                        title={row.label}
                      >
                        {row.label}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-slate-600">
                        <span className="font-semibold text-slate-900">
                          {row.count}
                        </span>{' '}
                        <span className="text-[11px] text-slate-400">
                          ({pct}%)
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeChartVariant === 'vertical_bar' && (
            <VerticalBarChart
              rows={visibleChartRows}
              groupBy={activeGroupBy}
              conditionToneMap={conditionToneMap}
              maxCount={maxCount}
              totalForPercent={totalForPercent}
              isDateAxis={isDateAxisChart}
              activeFilterKey={activeFilterKey}
              isInteractive={isInteractive}
              onToggleRow={handleToggleRowFilter}
            />
          )}

          {(activeChartVariant === 'pie' || activeChartVariant === 'donut') && (
            <PieOrDonutChart
              variant={activeChartVariant}
              rows={visibleChartRows}
              groupBy={activeGroupBy}
              conditionToneMap={conditionToneMap}
              totalMatches={summary.totalMatches}
              hiddenRowsCount={hiddenRowsCount}
              hiddenRowsSum={hiddenRowsSum}
              activeFilterKey={activeFilterKey}
              isInteractive={isInteractive}
              onToggleRow={handleToggleRowFilter}
              onExpandAll={() => setShowAllBars(true)}
            />
          )}

          {activeChartVariant === 'area' && (
            <AreaLineChart
              rows={visibleChartRows}
              maxCount={maxCount}
              totalForPercent={totalForPercent}
              isDateAxis={isDateAxisChart}
              activeFilterKey={activeFilterKey}
              isInteractive={isInteractive}
              onToggleRow={handleToggleRowFilter}
            />
          )}

          {activeChartVariant === 'treemap' && (
            <TreemapChart
              rows={visibleChartRows}
              groupBy={activeGroupBy}
              conditionToneMap={conditionToneMap}
              totalMatches={summary.totalMatches}
              hiddenRowsCount={hiddenRowsCount}
              hiddenRowsSum={hiddenRowsSum}
              activeFilterKey={activeFilterKey}
              isInteractive={isInteractive}
              onToggleRow={handleToggleRowFilter}
              onExpandAll={() => setShowAllBars(true)}
            />
          )}

          {hasHiddenChartRows && (
            <button
              type="button"
              onClick={() => setShowAllBars((prev) => !prev)}
              className="w-full py-2 px-3 text-xs font-medium text-brand-700 hover:bg-brand-50 rounded-xl border border-slate-200/80 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              {showAllBars ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Tampilkan {DEFAULT_CHART_LIMIT} teratas</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>
                    Tampilkan semua ({summary.rows.length} kelompok)
                  </span>
                </>
              )}
            </button>
          )}

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{summary.rows.length} kelompok</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              Total {summary.totalMatches}
            </span>
          </div>
        </div>
      ) : (
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50/90 border-b border-slate-200/80 z-10">
              <tr className="text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">{activeLabel}</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap w-24">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {summary.rows.map((row) => {
                const isRowSelected = activeFilterKey === row.key;
                const isDimmed = Boolean(activeFilterKey && !isRowSelected);
                return (
                  <tr
                    key={row.key}
                    onClick={
                      isInteractive
                        ? () => handleToggleRowFilter(row)
                        : undefined
                    }
                    className={`transition-colors ${
                      isInteractive ? 'cursor-pointer' : ''
                    } ${
                      isRowSelected
                        ? 'bg-brand-50'
                        : isInteractive
                          ? 'hover:bg-slate-50/80'
                          : ''
                    } ${isDimmed ? 'opacity-55 hover:opacity-85' : ''}`}
                  >
                    <td
                      className={`py-2.5 px-4 ${
                        row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                      } ${isRowSelected ? 'font-semibold text-brand-700' : ''}`}
                    >
                      {isInteractive ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleRowFilter(row);
                          }}
                          aria-pressed={isRowSelected}
                          className="text-left w-full cursor-pointer"
                        >
                          {row.label}
                        </button>
                      ) : (
                        row.label
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {row.count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50/70 border-t border-slate-200/80 text-xs">
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-700">
                  Total ({summary.rows.length} kelompok)
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {summary.totalMatches}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

interface VerticalBarChartProps {
  rows: SummaryRow[];
  groupBy: SummaryGroupBy;
  conditionToneMap?: Map<string, CustomConditionTone>;
  maxCount: number;
  totalForPercent: number;
  isDateAxis: boolean;
  activeFilterKey: string | null;
  isInteractive: boolean;
  onToggleRow: (row: SummaryRow) => void;
}

function VerticalBarChart({
  rows,
  groupBy,
  conditionToneMap,
  maxCount,
  totalForPercent,
  isDateAxis,
  activeFilterKey,
  isInteractive,
  onToggleRow,
}: VerticalBarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const hoveredRow = useMemo(
    () => rows.find((r) => r.key === (hoveredKey ?? activeFilterKey)) ?? null,
    [activeFilterKey, hoveredKey, rows],
  );

  const barAreaHeight = 148;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs min-h-5">
        <span className="text-slate-500 shrink-0">
          {isDateAxis ? 'Distribusi harian' : 'Perbandingan kolom'}
        </span>
        {hoveredRow ? (
          <span
            className="font-medium text-slate-800 font-mono tabular-nums truncate text-right"
            title={`${hoveredRow.label}: ${hoveredRow.count}`}
          >
            {hoveredRow.label}:{' '}
            <span className="text-brand-700 font-semibold">
              {hoveredRow.count}
            </span>{' '}
            <span className="text-slate-400">
              ({Math.round((hoveredRow.count / totalForPercent) * 100)}%)
            </span>
          </span>
        ) : (
          <span className="text-slate-400 font-mono tabular-nums shrink-0">
            Maks {maxCount}
            {isDateAxis ? '/hari' : ''}
          </span>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="relative flex items-end gap-1.5 pt-5 px-1 border-b border-slate-200"
          style={{
            height: `${barAreaHeight + 24}px`,
            minWidth: rows.length > 7 ? `${rows.length * 42}px` : '100%',
          }}
        >
          {/* Subtle gridlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-5 bottom-0 flex flex-col justify-between"
          >
            <div className="border-t border-dashed border-slate-200/80 w-full" />
            <div className="border-t border-dashed border-slate-200/80 w-full" />
            <div className="w-full" />
          </div>

          {rows.map((row) => {
            const heightPx = Math.max(
              8,
              Math.round((row.count / maxCount) * (barAreaHeight - 16)),
            );
            const isSelected = activeFilterKey === row.key;
            const isDimmed = Boolean(activeFilterKey && !isSelected);
            const barColor =
              groupBy === '__approvalStatus__' || groupBy === '__customCondition__'
                ? getBarColorClass(groupBy, row, conditionToneMap)
                : row.isEmpty
                  ? 'bg-slate-300 dark:bg-slate-600'
                  : isSelected
                    ? 'bg-brand-700 ring-2 ring-brand-300'
                    : 'bg-brand-500 group-hover:bg-brand-600';

            return (
              <button
                key={row.key}
                type="button"
                disabled={!isInteractive}
                onClick={() => onToggleRow(row)}
                onMouseEnter={() => setHoveredKey(row.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onFocus={() => setHoveredKey(row.key)}
                onBlur={() => setHoveredKey(null)}
                aria-pressed={isSelected}
                aria-label={`${row.label}: ${row.count} respons`}
                title={`${row.label}: ${row.count} respons`}
                className={`group relative z-10 flex-1 min-w-[28px] flex flex-col items-center justify-end h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded-md ${
                  isInteractive ? 'cursor-pointer' : 'cursor-default'
                } ${isDimmed ? 'opacity-45 hover:opacity-80' : ''}`}
              >
                <span className="mb-1 text-[10px] font-mono tabular-nums font-medium text-slate-600 group-hover:text-slate-900">
                  {row.count}
                </span>
                <div
                  className={`w-full max-w-[32px] rounded-t-md transition-all ${barColor} ${
                    isSelected &&
                    (groupBy === '__approvalStatus__' ||
                      groupBy === '__customCondition__')
                      ? 'ring-2 ring-brand-400'
                      : ''
                  }`}
                  style={{ height: `${heightPx}px` }}
                />
              </button>
            );
          })}
        </div>

        {/* X-axis labels */}
        <div
          className="flex items-center gap-1.5 px-1 pt-1.5"
          style={{
            minWidth: rows.length > 7 ? `${rows.length * 42}px` : '100%',
          }}
        >
          {rows.map((row, idx) => {
            const showLabel =
              !isDateAxis ||
              rows.length <= 7 ||
              idx === 0 ||
              idx === rows.length - 1 ||
              idx % Math.ceil(rows.length / 5) === 0 ||
              activeFilterKey === row.key;
            const displayLabel = isDateAxis
              ? formatShortDateAxis(row.key, row.label)
              : row.label;
            return (
              <span
                key={row.key}
                title={row.label}
                className={`flex-1 min-w-[28px] text-center text-[10px] truncate tabular-nums ${
                  activeFilterKey === row.key
                    ? 'font-semibold text-brand-700'
                    : 'text-slate-500'
                }`}
              >
                {showLabel ? displayLabel : ''}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface PieOrDonutChartProps {
  variant: 'pie' | 'donut';
  rows: SummaryRow[];
  groupBy: SummaryGroupBy;
  conditionToneMap?: Map<string, CustomConditionTone>;
  totalMatches: number;
  hiddenRowsCount: number;
  hiddenRowsSum: number;
  activeFilterKey: string | null;
  isInteractive: boolean;
  onToggleRow: (row: SummaryRow) => void;
  onExpandAll: () => void;
}

function PieOrDonutChart({
  variant,
  rows,
  groupBy,
  conditionToneMap,
  totalMatches,
  hiddenRowsCount,
  hiddenRowsSum,
  activeFilterKey,
  isInteractive,
  onToggleRow,
  onExpandAll,
}: PieOrDonutChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const totalForPercent = Math.max(1, totalMatches);
  const cx = 100;
  const cy = 100;
  const outerR = 82;
  const innerR = variant === 'donut' ? 50 : 0;

  const slices = useMemo(() => {
    const items: Array<{
      key: string;
      label: string;
      count: number;
      color: string;
      row: SummaryRow | null;
      isOthers?: boolean;
    }> = rows.map((row, idx) => ({
      key: row.key,
      label: row.label,
      count: row.count,
      color: getSeriesHexColor(groupBy, row, idx, conditionToneMap),
      row,
    }));

    if (hiddenRowsSum > 0 && hiddenRowsCount > 0) {
      items.push({
        key: '__others__',
        label: `Lainnya (${hiddenRowsCount})`,
        count: hiddenRowsSum,
        color: OTHERS_SERIES_COLOR,
        row: null,
        isOthers: true,
      });
    }

    let currentAngle = 0;
    return items.map((item) => {
      const fraction = item.count / totalForPercent;
      const sweep = fraction * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = startAngle + sweep / 2;
      currentAngle = endAngle;
      return {
        ...item,
        fraction,
        sweep,
        pct: Math.round(fraction * 100),
        startAngle,
        endAngle,
        midAngle,
      };
    });
  }, [groupBy, hiddenRowsCount, hiddenRowsSum, rows, totalForPercent]);

  const activeSlice = useMemo(() => {
    const targetKey = hoveredKey ?? activeFilterKey;
    if (!targetKey) return null;
    return slices.find((s) => s.key === targetKey) ?? null;
  }, [activeFilterKey, hoveredKey, slices]);

  return (
    <div className="space-y-3">
      {/* Hover/Selection readout */}
      <div className="flex items-center justify-between gap-2 text-xs min-h-5">
        <span className="text-slate-500 shrink-0">
          {variant === 'donut' ? 'Proporsi donat' : 'Proporsi lingkaran'}
        </span>
        {activeSlice ? (
          <span
            className="font-medium text-slate-800 font-mono tabular-nums truncate text-right"
            title={`${activeSlice.label}: ${activeSlice.count} (${activeSlice.pct}%)`}
          >
            {activeSlice.label}:{' '}
            <span className="text-brand-700 font-semibold">
              {activeSlice.count}
            </span>{' '}
            <span className="text-slate-400">({activeSlice.pct}%)</span>
          </span>
        ) : (
          <span className="text-slate-400 font-mono tabular-nums shrink-0">
            {slices.length} segmen
          </span>
        )}
      </div>

      {/* SVG Pie / Donut */}
      <div className="relative flex items-center justify-center py-1">
        <svg
          viewBox="0 0 200 200"
          role="img"
          aria-label={
            variant === 'donut'
              ? 'Grafik donat distribusi respons'
              : 'Grafik pie distribusi respons'
          }
          className="w-44 h-44 sm:w-48 sm:h-48 overflow-visible"
        >
          {slices.map((slice) => {
            const isSelected = activeFilterKey === slice.key;
            const isHovered = hoveredKey === slice.key;
            const isDimmed = Boolean(
              activeFilterKey && !isSelected && !isHovered,
            );
            const isFullCircle = slice.sweep >= 359.99;

            const offset = isSelected || isHovered ? 4.5 : 0;
            const rad = ((slice.midAngle - 90) * Math.PI) / 180;
            const tx = offset * Math.cos(rad);
            const ty = offset * Math.sin(rad);

            const canClick = slice.isOthers || (isInteractive && slice.row);

            return (
              <g
                key={slice.key}
                transform={`translate(${tx.toFixed(2)}, ${ty.toFixed(2)})`}
                className="transition-transform duration-150 ease-out"
                style={{ opacity: isDimmed ? 0.42 : 1 }}
              >
                {isFullCircle ? (
                  variant === 'donut' ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={(outerR + innerR) / 2}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={outerR - innerR}
                      tabIndex={canClick ? 0 : undefined}
                      role={canClick ? 'button' : undefined}
                      aria-pressed={slice.row ? isSelected : undefined}
                      aria-label={`${slice.label}: ${slice.count} respons (${slice.pct}%)`}
                      onClick={() => {
                        if (slice.isOthers) onExpandAll();
                        else if (slice.row && isInteractive)
                          onToggleRow(slice.row);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (slice.isOthers) onExpandAll();
                          else if (slice.row && isInteractive)
                            onToggleRow(slice.row);
                        }
                      }}
                      onMouseEnter={() => setHoveredKey(slice.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onFocus={() => setHoveredKey(slice.key)}
                      onBlur={() => setHoveredKey(null)}
                      className={`focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-600 ${
                        canClick ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={outerR}
                      fill={slice.color}
                      tabIndex={canClick ? 0 : undefined}
                      role={canClick ? 'button' : undefined}
                      aria-pressed={slice.row ? isSelected : undefined}
                      aria-label={`${slice.label}: ${slice.count} respons (${slice.pct}%)`}
                      onClick={() => {
                        if (slice.isOthers) onExpandAll();
                        else if (slice.row && isInteractive)
                          onToggleRow(slice.row);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (slice.isOthers) onExpandAll();
                          else if (slice.row && isInteractive)
                            onToggleRow(slice.row);
                        }
                      }}
                      onMouseEnter={() => setHoveredKey(slice.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onFocus={() => setHoveredKey(slice.key)}
                      onBlur={() => setHoveredKey(null)}
                      className={`focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-600 ${
                        canClick ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    />
                  )
                ) : (
                  <path
                    d={describePieSlice(
                      cx,
                      cy,
                      outerR,
                      innerR,
                      slice.startAngle,
                      slice.endAngle,
                    )}
                    fill={slice.color}
                    stroke="var(--fb-bg-surface, #ffffff)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    tabIndex={canClick ? 0 : undefined}
                    role={canClick ? 'button' : undefined}
                    aria-pressed={slice.row ? isSelected : undefined}
                    aria-label={`${slice.label}: ${slice.count} respons (${slice.pct}%)`}
                    onClick={() => {
                      if (slice.isOthers) onExpandAll();
                      else if (slice.row && isInteractive)
                        onToggleRow(slice.row);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (slice.isOthers) onExpandAll();
                        else if (slice.row && isInteractive)
                          onToggleRow(slice.row);
                      }
                    }}
                    onMouseEnter={() => setHoveredKey(slice.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(slice.key)}
                    onBlur={() => setHoveredKey(null)}
                    className={`focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-600 ${
                      canClick ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <title>{`${slice.label}: ${slice.count} (${slice.pct}%)`}</title>
                  </path>
                )}
              </g>
            );
          })}

          {variant === 'donut' && (
            <g className="pointer-events-none select-none">
              <text
                x={cx}
                y={cy - 3}
                textAnchor="middle"
                className="fill-slate-900 dark:fill-slate-100 font-mono text-[20px] font-bold"
              >
                {activeSlice ? activeSlice.count : totalMatches}
              </text>
              <text
                x={cx}
                y={cy + 14}
                textAnchor="middle"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
              >
                {activeSlice ? `${activeSlice.pct}%` : 'Total'}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Interactive Legend */}
      <div className="space-y-1 max-h-[210px] overflow-y-auto pr-0.5">
        {slices.map((slice) => {
          const isSelected = activeFilterKey === slice.key;
          const isDimmed = Boolean(activeFilterKey && !isSelected);
          const canClick = slice.isOthers || (isInteractive && slice.row);

          return (
            <button
              key={slice.key}
              type="button"
              disabled={!canClick}
              onClick={() => {
                if (slice.isOthers) onExpandAll();
                else if (slice.row && isInteractive) onToggleRow(slice.row);
              }}
              onMouseEnter={() => setHoveredKey(slice.key)}
              onMouseLeave={() => setHoveredKey(null)}
              aria-pressed={slice.row ? isSelected : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all ${
                canClick ? 'cursor-pointer' : 'cursor-default'
              } ${
                isSelected
                  ? 'bg-brand-50 ring-1 ring-brand-300'
                  : canClick
                    ? 'hover:bg-slate-50'
                    : ''
              } ${isDimmed ? 'opacity-50 hover:opacity-85' : ''}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span
                  className={`truncate font-medium ${
                    slice.row?.isEmpty ? 'text-slate-400' : 'text-slate-800'
                  }`}
                  title={slice.label}
                >
                  {slice.label}
                </span>
              </span>
              <span className="shrink-0 font-mono tabular-nums text-slate-600">
                <span className="font-semibold text-slate-900">
                  {slice.count}
                </span>{' '}
                <span className="text-[11px] text-slate-400">
                  ({slice.pct}%)
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface AreaLineChartProps {
  rows: SummaryRow[];
  maxCount: number;
  totalForPercent: number;
  isDateAxis: boolean;
  activeFilterKey: string | null;
  isInteractive: boolean;
  onToggleRow: (row: SummaryRow) => void;
}

function AreaLineChart({
  rows,
  maxCount,
  totalForPercent,
  isDateAxis,
  activeFilterKey,
  isInteractive,
  onToggleRow,
}: AreaLineChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const areaGradientId = useId();

  const hoveredRow = useMemo(
    () => rows.find((r) => r.key === (hoveredKey ?? activeFilterKey)) ?? null,
    [activeFilterKey, hoveredKey, rows],
  );

  const svgWidth = Math.max(280, rows.length > 7 ? rows.length * 42 : 280);
  const svgHeight = 160;
  const padLeft = 18;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 14;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const points = useMemo(() => {
    const count = rows.length;
    return rows.map((row, idx) => {
      const x =
        count <= 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (count - 1)) * plotW;
      const y = padTop + plotH - (row.count / maxCount) * plotH;
      return { row, x, y, idx };
    });
  }, [maxCount, plotH, plotW, rows]);

  const polylinePoints = points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    if (points.length === 1) {
      const p = points[0];
      return `M ${(p.x - 18).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${(p.x - 18).toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 18).toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 18).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const lineSegments = points
      .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    return `M ${first.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ${lineSegments} L ${last.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;
  }, [plotH, points]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs min-h-5">
        <span className="text-slate-500 shrink-0">
          {isDateAxis ? 'Tren harian' : 'Kurva distribusi'}
        </span>
        {hoveredRow ? (
          <span
            className="font-medium text-slate-800 font-mono tabular-nums truncate text-right"
            title={`${hoveredRow.label}: ${hoveredRow.count}`}
          >
            {hoveredRow.label}:{' '}
            <span className="text-brand-700 font-semibold">
              {hoveredRow.count}
            </span>{' '}
            <span className="text-slate-400">
              ({Math.round((hoveredRow.count / totalForPercent) * 100)}%)
            </span>
          </span>
        ) : (
          <span className="text-slate-400 font-mono tabular-nums shrink-0">
            Maks {maxCount}
            {isDateAxis ? '/hari' : ''}
          </span>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <div style={{ minWidth: `${svgWidth}px` }}>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Grafik garis dan area distribusi respons"
            className="w-full h-40 block overflow-visible"
          >
            <defs>
              <linearGradient
                id={areaGradientId}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal reference gridlines */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padTop + plotH * ratio;
              return (
                <line
                  key={ratio}
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  strokeDasharray={ratio === 1 ? undefined : '3 3'}
                  className="stroke-slate-200 dark:stroke-slate-700"
                  strokeWidth={1}
                />
              );
            })}

            {/* Area fill */}
            {areaPath && (
              <path d={areaPath} fill={`url(#${areaGradientId})`} />
            )}

            {/* Line */}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#2563EB"
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylinePoints}
              />
            )}

            {/* Interactive data points */}
            {points.map(({ row, x, y }) => {
              const isSelected = activeFilterKey === row.key;
              const isHovered = hoveredKey === row.key;
              const isDimmed = Boolean(
                activeFilterKey && !isSelected && !isHovered,
              );
              const showCount =
                isSelected || isHovered || points.length <= 10;

              return (
                <g
                  key={row.key}
                  style={{ opacity: isDimmed ? 0.45 : 1 }}
                >
                  {showCount && (
                    <text
                      x={x}
                      y={y - 9}
                      textAnchor="middle"
                      className={`font-mono text-[10px] font-medium tabular-nums pointer-events-none ${
                        isSelected || isHovered
                          ? 'fill-brand-700 dark:fill-brand-300 font-semibold'
                          : 'fill-slate-600 dark:fill-slate-400'
                      }`}
                    >
                      {row.count}
                    </text>
                  )}

                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected || isHovered ? 5.5 : 4}
                    fill={
                      isSelected || isHovered
                        ? '#2563EB'
                        : 'var(--fb-bg-surface, #ffffff)'
                    }
                    stroke="#2563EB"
                    strokeWidth={2.2}
                    className="transition-all duration-150 pointer-events-none"
                  />

                  {/* Larger hit area for mouse/keyboard/touch */}
                  <circle
                    cx={x}
                    cy={y}
                    r={14}
                    fill="transparent"
                    tabIndex={isInteractive ? 0 : undefined}
                    role={isInteractive ? 'button' : undefined}
                    aria-pressed={isInteractive ? isSelected : undefined}
                    aria-label={`${row.label}: ${row.count} respons`}
                    onClick={() => isInteractive && onToggleRow(row)}
                    onKeyDown={(e) => {
                      if (
                        isInteractive &&
                        (e.key === 'Enter' || e.key === ' ')
                      ) {
                        e.preventDefault();
                        onToggleRow(row);
                      }
                    }}
                    onMouseEnter={() => setHoveredKey(row.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(row.key)}
                    onBlur={() => setHoveredKey(null)}
                    className={`focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-600 ${
                      isInteractive ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <title>{`${row.label}: ${row.count} respons`}</title>
                  </circle>
                </g>
              );
            })}
          </svg>

          {/* X-axis labels */}
          <div className="flex items-center justify-between gap-1 px-1 pt-1">
            {rows.map((row, idx) => {
              const showLabel =
                rows.length <= 6 ||
                idx === 0 ||
                idx === rows.length - 1 ||
                idx % Math.ceil(rows.length / 4) === 0 ||
                activeFilterKey === row.key;
              const displayLabel = isDateAxis
                ? formatShortDateAxis(row.key, row.label)
                : row.label;
              return (
                <span
                  key={row.key}
                  title={row.label}
                  className={`flex-1 min-w-0 text-center text-[10px] truncate tabular-nums ${
                    activeFilterKey === row.key
                      ? 'font-semibold text-brand-700'
                      : 'text-slate-500'
                  }`}
                >
                  {showLabel ? displayLabel : ''}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface TreemapChartProps {
  rows: SummaryRow[];
  groupBy: SummaryGroupBy;
  conditionToneMap?: Map<string, CustomConditionTone>;
  totalMatches: number;
  hiddenRowsCount: number;
  hiddenRowsSum: number;
  activeFilterKey: string | null;
  isInteractive: boolean;
  onToggleRow: (row: SummaryRow) => void;
  onExpandAll: () => void;
}

function TreemapChart({
  rows,
  groupBy,
  conditionToneMap,
  totalMatches,
  hiddenRowsCount,
  hiddenRowsSum,
  activeFilterKey,
  isInteractive,
  onToggleRow,
  onExpandAll,
}: TreemapChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const totalForPercent = Math.max(1, totalMatches);

  const items = useMemo(() => {
    const base: Array<{
      key: string;
      label: string;
      count: number;
      color: string;
      row: SummaryRow | null;
      isOthers?: boolean;
    }> = rows.map((row, idx) => ({
      key: row.key,
      label: row.label,
      count: row.count,
      color: getSeriesHexColor(groupBy, row, idx, conditionToneMap),
      row,
    }));

    if (hiddenRowsSum > 0 && hiddenRowsCount > 0) {
      base.push({
        key: '__others__',
        label: `Lainnya (${hiddenRowsCount})`,
        count: hiddenRowsSum,
        color: '#64748B',
        row: null,
        isOthers: true,
      });
    }

    return base;
  }, [conditionToneMap, groupBy, hiddenRowsCount, hiddenRowsSum, rows]);

  const boxes = useMemo(
    () => layoutTreemap(items, { x: 0, y: 0, w: 100, h: 100 }),
    [items],
  );

  const activeBox = useMemo(() => {
    const targetKey = hoveredKey ?? activeFilterKey;
    if (!targetKey) return null;
    return boxes.find((b) => b.item.key === targetKey) ?? null;
  }, [activeFilterKey, boxes, hoveredKey]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs min-h-5">
        <span className="text-slate-500 shrink-0">Blok proporsi</span>
        {activeBox ? (
          <span
            className="font-medium text-slate-800 font-mono tabular-nums truncate text-right"
            title={`${activeBox.item.label}: ${activeBox.item.count}`}
          >
            {activeBox.item.label}:{' '}
            <span className="text-brand-700 font-semibold">
              {activeBox.item.count}
            </span>{' '}
            <span className="text-slate-400">
              ({Math.round((activeBox.item.count / totalForPercent) * 100)}%)
            </span>
          </span>
        ) : (
          <span className="text-slate-400 font-mono tabular-nums shrink-0">
            {boxes.length} blok
          </span>
        )}
      </div>

      <div
        role="group"
        aria-label="Diagram blok proporsi treemap"
        className="relative w-full h-56 rounded-lg overflow-hidden bg-slate-100"
      >
        {boxes.map(({ item, x, y, w, h }) => {
          const pct = Math.round((item.count / totalForPercent) * 100);
          const isSelected = activeFilterKey === item.key;
          const isHovered = hoveredKey === item.key;
          const isDimmed = Boolean(
            activeFilterKey && !isSelected && !isHovered,
          );
          const canClick = item.isOthers || (isInteractive && item.row);
          const showFullText = w >= 24 && h >= 26;
          const showCompactText = !showFullText && w >= 12 && h >= 16;

          return (
            <button
              key={item.key}
              type="button"
              disabled={!canClick}
              onClick={() => {
                if (item.isOthers) onExpandAll();
                else if (item.row && isInteractive) onToggleRow(item.row);
              }}
              onMouseEnter={() => setHoveredKey(item.key)}
              onMouseLeave={() => setHoveredKey(null)}
              onFocus={() => setHoveredKey(item.key)}
              onBlur={() => setHoveredKey(null)}
              aria-pressed={item.row ? isSelected : undefined}
              aria-label={`${item.label}: ${item.count} respons (${pct}%)`}
              title={`${item.label}: ${item.count} respons (${pct}%)`}
              className={`absolute p-1.5 flex flex-col justify-between text-left text-white overflow-hidden transition-opacity duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus:z-20 ${
                canClick ? 'cursor-pointer' : 'cursor-default'
              }`}
              style={{
                left: `calc(${x}% + 1.5px)`,
                top: `calc(${y}% + 1.5px)`,
                width: `calc(${w}% - 3px)`,
                height: `calc(${h}% - 3px)`,
                backgroundColor: item.color,
                borderRadius: '6px',
                opacity: isDimmed ? 0.42 : isHovered ? 0.92 : 1,
                boxShadow: isSelected
                  ? 'inset 0 0 0 2px rgba(255,255,255,0.95)'
                  : undefined,
              }}
            >
              {showFullText ? (
                <>
                  <span className="text-[11px] font-semibold leading-tight line-clamp-2">
                    {item.label}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums opacity-90 whitespace-nowrap">
                    {item.count} ({pct}%)
                  </span>
                </>
              ) : showCompactText ? (
                <span className="text-[10px] font-mono tabular-nums font-semibold leading-none">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
