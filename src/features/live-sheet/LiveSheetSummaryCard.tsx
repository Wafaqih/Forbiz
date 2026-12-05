import { useMemo, useState } from 'react';
import {
  buildSheetSummary,
  type SheetColumn,
  type SummaryGroupBy,
} from '@/src/services/liveSheetService';
import type { FormQuestion, SubmissionRecord } from '@/src/types/form';
import { formatNumberValue } from '@/src/utils/formFieldUtils';

interface LiveSheetSummaryCardProps {
  submissions: SubmissionRecord[];
  columns: SheetColumn[];
  questions?: FormQuestion[];
}

export function LiveSheetSummaryCard({
  submissions,
  columns,
  questions,
}: LiveSheetSummaryCardProps) {
  const [groupBy, setGroupBy] = useState<SummaryGroupBy>('__userName__');

  const options = useMemo(() => {
    const items: Array<{ value: SummaryGroupBy; label: string }> = [
      { value: '__userName__', label: 'Nama Pengguna' },
      { value: '__submittedDate__', label: 'Waktu Pengiriman' },
      ...columns.map((col) => ({
        value: col.id,
        label: col.isArchived ? `${col.title} (Lama)` : col.title,
      })),
    ];
    return items;
  }, [columns]);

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
    () => buildSheetSummary(submissions, activeGroupBy, activeQuestion),
    [activeGroupBy, activeQuestion, submissions],
  );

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

  return (
    <section
      aria-labelledby="live-sheet-summary-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2
          id="live-sheet-summary-heading"
          className="text-sm font-semibold text-slate-900"
        >
          Ringkasan
        </h2>

        <select
          value={activeGroupBy}
          onChange={(e) => setGroupBy(e.target.value)}
          aria-label="Ringkasan berdasarkan"
          className="w-full sm:w-auto sm:min-w-[220px] max-w-xs px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {numStat && (
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/70 border-b border-slate-200">
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">
              Total ({numStat.count} nilai)
            </p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {formatStat(numStat.sum)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Rata-rata</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {formatStat(numStat.average, true)}
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Min – Maks</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {formatStat(numStat.min)} – {formatStat(numStat.max)}
            </p>
          </div>
        </div>
      )}

      <div className="max-h-80 overflow-y-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
            <tr className="text-xs font-medium text-slate-600">
              <th className="py-3 px-4">{activeLabel}</th>
              <th className="py-3 px-4 text-right whitespace-nowrap w-28">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {summary.rows.map((row) => (
              <tr key={row.key} className="hover:bg-slate-50 transition-colors">
                <td
                  className={`py-2.5 px-4 ${
                    row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                  }`}
                >
                  {row.label}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                  {row.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50 border-t border-slate-200 text-sm">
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
    </section>
  );
}
