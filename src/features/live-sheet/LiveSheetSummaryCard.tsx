import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, Table2, X } from 'lucide-react';
import {
  buildSheetSummary,
  type ApprovalStatusResolver,
  type SheetColumn,
  type SummaryGroupBy,
  type SummaryRow,
} from '@/src/services/liveSheetService';
import type { FormQuestion, SubmissionRecord } from '@/src/types/form';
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
  getApprovalStatus?: ApprovalStatusResolver;
  activeFilter?: SummaryCrossFilter | null;
  onSelectFilter?: (filter: SummaryCrossFilter | null) => void;
  onClose?: () => void;
  className?: string;
}

type SummaryViewMode = 'chart' | 'table';

const DEFAULT_CHART_LIMIT = 8;

function getBarColorClass(groupBy: SummaryGroupBy, row: SummaryRow): string {
  if (row.isEmpty) {
    return 'bg-slate-300 dark:bg-slate-600';
  }
  if (groupBy === '__approvalStatus__') {
    if (row.key === 'approved') return 'bg-emerald-600';
    if (row.key === 'revision') return 'bg-amber-500';
    if (row.key === 'rejected') return 'bg-red-500';
    return 'bg-slate-500';
  }
  return 'bg-brand-600';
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

export function LiveSheetSummaryCard({
  submissions,
  columns,
  questions,
  hasApprovement = false,
  getApprovalStatus,
  activeFilter = null,
  onSelectFilter,
  onClose,
  className = '',
}: LiveSheetSummaryCardProps) {
  const [groupBy, setGroupBy] = useState<SummaryGroupBy>('__userName__');
  const [viewMode, setViewMode] = useState<SummaryViewMode>('chart');
  const [showAllBars, setShowAllBars] = useState(false);

  const options = useMemo(() => {
    const items: Array<{ value: SummaryGroupBy; label: string }> = [
      { value: '__userName__', label: 'Nama Pengguna' },
      { value: '__submittedDate__', label: 'Waktu Pengiriman' },
      ...(hasApprovement
        ? [{ value: '__approvalStatus__', label: 'Status Review & Approval' }]
        : []),
      ...columns.map((col) => ({
        value: col.id,
        label: col.isArchived ? `${col.title} (Lama)` : col.title,
      })),
    ];
    return items;
  }, [columns, hasApprovement]);

  const activeGroupBy = useMemo(() => {
    const exists = options.some((opt) => opt.value === groupBy);
    return exists ? groupBy : '__userName__';
  }, [groupBy, options]);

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

  const maxCount = Math.max(1, ...summary.rows.map((r) => r.count));
  const totalForPercent = Math.max(1, summary.totalMatches);
  const visibleChartRows = showAllBars
    ? summary.rows
    : summary.rows.slice(0, DEFAULT_CHART_LIMIT);
  const hasHiddenChartRows = summary.rows.length > DEFAULT_CHART_LIMIT;
  const allUniqueValues =
    summary.rows.length > 5 && summary.rows.every((r) => r.count === 1);

  return (
    <section
      aria-labelledby="live-sheet-summary-heading"
      className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${className}`}
    >
      {/* Header */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="live-sheet-summary-heading"
            className="text-sm font-semibold text-slate-900"
          >
            Ringkasan & Grafik
          </h2>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Mode tampilan ringkasan"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200"
            >
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                aria-pressed={viewMode === 'chart'}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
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
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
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
          className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Numeric KPI strip */}
      {numStat && (
        <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70 border-b border-slate-200">
          <div className="px-3 py-2.5 min-w-0">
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
          <div className="px-3 py-2.5 min-w-0">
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
          <div className="px-3 py-2.5 min-w-0">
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
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
          {isFilteringThisGroup && activeFilter ? (
            <>
              <span className="text-brand-700 font-medium truncate">
                Menyaring: <span className="font-semibold">{activeFilter.rowLabel}</span>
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
              Klik {viewMode === 'chart' ? 'batang grafik' : 'baris'} untuk menyaring tabel
            </span>
          )}
        </div>
      )}

      {viewMode === 'chart' ? (
        <div className="p-4 space-y-3">
          {activeGroupBy === '__submittedDate__' ? (
            <TimelineBarChart
              rows={chronologicalRows}
              maxCount={maxCount}
              activeFilterKey={isFilteringThisGroup ? activeFilter?.rowKey ?? null : null}
              isInteractive={isInteractive}
              onToggleRow={handleToggleRowFilter}
            />
          ) : (
            <>
              {allUniqueValues && (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Setiap respons memiliki nilai berbeda pada kolom ini. Gunakan pencarian tabel atau pilih kolom kategori untuk melihat distribusi.
                </p>
              )}
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
                {visibleChartRows.map((row) => {
                  const pct = Math.round((row.count / totalForPercent) * 100);
                  const widthPct = Math.max(4, Math.round((row.count / maxCount) * 100));
                  const isRowSelected =
                    isFilteringThisGroup && activeFilter?.rowKey === row.key;
                  const isDimmed = isFilteringThisGroup && !isRowSelected;
                  const barColor = getBarColorClass(activeGroupBy, row);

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

              {hasHiddenChartRows && (
                <button
                  type="button"
                  onClick={() => setShowAllBars((prev) => !prev)}
                  className="w-full py-1.5 px-3 text-xs font-medium text-brand-700 hover:bg-brand-50 rounded-lg border border-slate-200 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  {showAllBars ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Tampilkan 8 teratas</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Tampilkan semua ({summary.rows.length} kelompok)</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{summary.rows.length} kelompok</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              Total {summary.totalMatches}
            </span>
          </div>
        </div>
      ) : (
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">{activeLabel}</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap w-24">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {summary.rows.map((row) => {
                const isRowSelected =
                  isFilteringThisGroup && activeFilter?.rowKey === row.key;
                const isDimmed = isFilteringThisGroup && !isRowSelected;
                return (
                  <tr
                    key={row.key}
                    onClick={
                      isInteractive ? () => handleToggleRowFilter(row) : undefined
                    }
                    className={`transition-colors ${
                      isInteractive ? 'cursor-pointer' : ''
                    } ${
                      isRowSelected
                        ? 'bg-brand-50'
                        : isInteractive
                          ? 'hover:bg-slate-50'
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
            <tfoot className="bg-slate-50 border-t border-slate-200 text-xs">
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

interface TimelineBarChartProps {
  rows: SummaryRow[];
  maxCount: number;
  activeFilterKey: string | null;
  isInteractive: boolean;
  onToggleRow: (row: SummaryRow) => void;
}

function TimelineBarChart({
  rows,
  maxCount,
  activeFilterKey,
  isInteractive,
  onToggleRow,
}: TimelineBarChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const hoveredRow = useMemo(
    () => rows.find((r) => r.key === (hoveredKey ?? activeFilterKey)) ?? null,
    [activeFilterKey, hoveredKey, rows],
  );

  const barAreaHeight = 136;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs min-h-5">
        <span className="text-slate-500">Distribusi harian</span>
        {hoveredRow ? (
          <span className="font-medium text-slate-800 font-mono tabular-nums">
            {hoveredRow.label}:{' '}
            <span className="text-brand-700 font-semibold">
              {hoveredRow.count}
            </span>
          </span>
        ) : (
          <span className="text-slate-400 font-mono tabular-nums">
            Maks {maxCount}/hari
          </span>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="relative flex items-end gap-1.5 pt-5 px-1 border-b border-slate-200"
          style={{
            height: `${barAreaHeight + 24}px`,
            minWidth: rows.length > 9 ? `${rows.length * 36}px` : '100%',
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
                className={`group relative z-10 flex-1 min-w-[26px] flex flex-col items-center justify-end h-full focus:outline-none ${
                  isInteractive ? 'cursor-pointer' : 'cursor-default'
                } ${isDimmed ? 'opacity-45 hover:opacity-80' : ''}`}
              >
                <span className="mb-1 text-[10px] font-mono tabular-nums font-medium text-slate-600 group-hover:text-slate-900">
                  {row.count}
                </span>
                <div
                  className={`w-full max-w-[30px] rounded-t-md transition-all ${
                    row.isEmpty
                      ? 'bg-slate-300 dark:bg-slate-600'
                      : isSelected
                        ? 'bg-brand-700 ring-2 ring-brand-300'
                        : 'bg-brand-500 group-hover:bg-brand-600'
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
            minWidth: rows.length > 9 ? `${rows.length * 36}px` : '100%',
          }}
        >
          {rows.map((row, idx) => {
            const showLabel =
              rows.length <= 7 ||
              idx === 0 ||
              idx === rows.length - 1 ||
              idx % Math.ceil(rows.length / 5) === 0 ||
              activeFilterKey === row.key;
            return (
              <span
                key={row.key}
                className={`flex-1 min-w-[26px] text-center text-[10px] truncate tabular-nums ${
                  activeFilterKey === row.key
                    ? 'font-semibold text-brand-700'
                    : 'text-slate-500'
                }`}
              >
                {showLabel ? formatShortDateAxis(row.key, row.label) : ''}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
