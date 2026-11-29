import { useEffect, useMemo, useState } from 'react';
import { History, Loader2, Search, X } from 'lucide-react';
import {
  SUBMISSION_TARGET_STATUS_META,
  subscribeFormSubmissionTargets,
} from '@/src/services/submissionTargetService';
import type {
  SubmissionTargetHistoryEntry,
  SubmissionTargetRecord,
  SubmissionTargetStatus,
} from '@/src/types/form';
import { formatIndonesianDateTime } from '@/src/utils/date';

interface SubmissionTargetStatusViewProps {
  formId: string;
  shareToken?: string;
}

type StatusFilter = 'all' | SubmissionTargetStatus;

const HISTORY_ACTION_LABELS: Record<SubmissionTargetHistoryEntry['action'], string> = {
  created: 'Target dibuat',
  updated: 'Target diperbarui',
  overdue: 'Melewati deadline',
  completed: 'Target selesai',
  completed_late: 'Selesai terlambat',
  cancelled: 'Target dibatalkan',
};

function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function getProgressBarClass(status: SubmissionTargetStatus): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-500';
    case 'overdue':
      return 'bg-red-500';
    case 'completed_late':
      return 'bg-amber-500';
    case 'cancelled':
      return 'bg-slate-300';
    default:
      return 'bg-brand-600';
  }
}

export function SubmissionTargetStatusView({
  formId,
  shareToken,
}: SubmissionTargetStatusViewProps) {
  const [targets, setTargets] = useState<SubmissionTargetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [historyTarget, setHistoryTarget] = useState<SubmissionTargetRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    setDenied(false);
    setTargets([]);
    setHistoryTarget(null);

    const unsub = subscribeFormSubmissionTargets(
      formId,
      (nextTargets) => {
        setTargets(nextTargets);
        setLoading(false);
      },
      () => {
        setDenied(true);
        setTargets([]);
        setLoading(false);
      },
      shareToken,
    );

    return () => {
      unsub();
    };
  }, [formId, shareToken]);

  const counts = useMemo(() => {
    let inProgress = 0;
    let overdue = 0;
    let completed = 0;
    let completedLate = 0;
    let cancelled = 0;

    for (const item of targets) {
      if (item.status === 'in_progress') inProgress += 1;
      else if (item.status === 'overdue') overdue += 1;
      else if (item.status === 'completed') completed += 1;
      else if (item.status === 'completed_late') completedLate += 1;
      else if (item.status === 'cancelled') cancelled += 1;
    }

    return {
      total: targets.length,
      inProgress,
      overdue,
      completed,
      completedLate,
      cancelled,
    };
  }, [targets]);

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return targets.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return item.userName.toLowerCase().includes(q);
    });
  }, [searchQuery, statusFilter, targets]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl py-14 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat status target responden...</p>
      </div>
    );
  }

  if (denied) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Anda tidak memiliki izin untuk melihat status target responden.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Metrics */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Pemantauan Target</p>
          <p className="text-base font-semibold text-slate-900 mt-0.5">
            Target Responden
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-4 sm:gap-6 text-xs">
          <div>
            <p className="text-slate-500">Total Target</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {counts.total}
            </p>
          </div>
          <div>
            <p className="text-slate-500">In Progress</p>
            <p className="text-base font-semibold font-mono tabular-nums text-brand-700">
              {counts.inProgress}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Overdue</p>
            <p className="text-base font-semibold font-mono tabular-nums text-red-600">
              {counts.overdue}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Completed</p>
            <p className="text-base font-semibold font-mono tabular-nums text-emerald-700">
              {counts.completed}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Completed Late</p>
            <p className="text-base font-semibold font-mono tabular-nums text-amber-700">
              {counts.completedLate}
            </p>
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama responden..."
              aria-label="Cari target responden"
              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter status target"
            className="px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
          >
            <option value="all">Semua Status ({counts.total})</option>
            <option value="in_progress">In Progress ({counts.inProgress})</option>
            <option value="overdue">Overdue ({counts.overdue})</option>
            <option value="completed">Completed ({counts.completed})</option>
            <option value="completed_late">Completed Late ({counts.completedLate})</option>
            {counts.cancelled > 0 && (
              <option value="cancelled">Dibatalkan ({counts.cancelled})</option>
            )}
          </select>
        </div>

        {targets.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            Belum ada responden yang menetapkan target pengisian untuk formulir ini.
          </div>
        ) : filteredTargets.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-slate-500">
            Tidak ada target yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Responden</th>
                  <th className="py-3 px-4 whitespace-nowrap">Progres</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Deadline</th>
                  <th className="py-3 px-4 whitespace-nowrap">Dibuat</th>
                  <th className="py-3 px-4 whitespace-nowrap">Selesai</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Riwayat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTargets.map((item) => {
                  const statusMeta = SUBMISSION_TARGET_STATUS_META[item.status];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {item.userName}
                      </td>
                      <td className="py-3 px-4 min-w-[190px]">
                        <div className="flex items-center justify-between gap-3 text-xs font-mono tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {item.completedQuantity}/{item.targetQuantity}
                          </span>
                          <span className="text-slate-500">
                            {item.remainingQuantity > 0
                              ? `Sisa ${item.remainingQuantity} · ${item.progressPercent}%`
                              : `${item.progressPercent}%`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${getProgressBarClass(item.status)}`}
                            style={{ width: `${item.progressPercent}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        <span className={`font-medium ${statusMeta.textClass}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                        {item.deadlineAt ? formatIndonesianDateTime(item.deadlineAt) : '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                        {formatIndonesianDateTime(item.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                        {item.completedAt ? formatIndonesianDateTime(item.completedAt) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          Riwayat
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setHistoryTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-md w-full border border-slate-200 max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  Riwayat Target · {historyTarget.userName}
                </h2>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {historyTarget.completedQuantity}/{historyTarget.targetQuantity} ·{' '}
                  {SUBMISSION_TARGET_STATUS_META[historyTarget.status].label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                aria-label="Tutup riwayat target"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {historyTarget.history.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  Belum ada catatan perubahan.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {historyTarget.history.map((entry, idx) => (
                    <li key={`${entry.at}-${idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {HISTORY_ACTION_LABELS[entry.action] ?? entry.action}
                        </span>
                        <span className="text-slate-500 font-mono tabular-nums shrink-0">
                          {formatIsoDateTime(entry.at)}
                        </span>
                      </div>
                      {(entry.targetQuantity !== undefined || entry.deadlineAt !== undefined) && (
                        <p className="text-xs text-slate-600 font-mono tabular-nums">
                          {entry.targetQuantity !== undefined
                            ? `Target: ${entry.targetQuantity}`
                            : ''}
                          {entry.targetQuantity !== undefined && entry.deadlineAt
                            ? ' · '
                            : ''}
                          {entry.deadlineAt
                            ? `Deadline: ${formatIsoDateTime(entry.deadlineAt)}`
                            : ''}
                        </p>
                      )}
                      {entry.note && (
                        <p className="text-xs text-slate-500">{entry.note}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
