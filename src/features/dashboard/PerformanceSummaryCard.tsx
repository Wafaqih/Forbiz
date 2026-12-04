import { BarChart3 } from 'lucide-react';
import type {
  DashboardPerformanceContext,
  DashboardPerformanceSummary,
} from '@/src/types/dashboard';

interface PerformanceSummaryCardProps {
  summary: DashboardPerformanceSummary | null;
  loading: boolean;
  error: string | null;
  context: DashboardPerformanceContext;
  onContextChange: (next: DashboardPerformanceContext) => void;
  includeArchived: boolean;
  onIncludeArchivedChange: (next: boolean) => void;
}

function formatReviewDuration(minutes: number): string {
  if (minutes < 1) return '< 1 mnt';
  if (minutes < 60) return `${minutes} mnt`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) {
    return remMinutes > 0 ? `${hours} jam ${remMinutes} mnt` : `${hours} jam`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} hr ${remHours} jam` : `${days} hr`;
}

export function PerformanceSummaryCard({
  summary,
  loading,
  error,
  context,
  onContextChange,
  includeArchived,
  onIncludeArchivedChange,
}: PerformanceSummaryCardProps) {
  const role = summary ? summary[context] : null;
  const showArchiveToggle = Boolean(
    summary && (summary.archivedFormsCount > 0 || includeArchived),
  );

  const hasActivity = Boolean(
    role &&
      (context === 'managed'
        ? role.formsTotal > 0 ||
          role.submissionsTotal > 0 ||
          role.targets.totalTargets > 0
        : role.submissionsTotal > 0 || role.targets.totalTargets > 0),
  );

  const hasTargets = Boolean(role && role.targets.totalTargets > 0);

  return (
    <section
      aria-label="Ringkasan Kinerja"
      className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                Ringkasan Kinerja
              </h2>

              {showArchiveToggle && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={includeArchived}
                    onChange={(e) => onIncludeArchivedChange(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                  />
                  <span>Sertakan arsip</span>
                </label>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau volume formulir, tingkat selesai, dan antrean pemeriksaan.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Konteks ringkasan kinerja"
          className="grid grid-cols-2 sm:inline-grid w-full sm:w-auto p-1 bg-slate-100 border border-slate-200/80 rounded-full shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={context === 'managed'}
            onClick={() => onContextChange('managed')}
            className={`px-4 min-h-10 sm:min-h-9 text-xs rounded-full transition-all duration-200 motion-reduce:transition-none whitespace-nowrap cursor-pointer ${
              context === 'managed'
                ? 'bg-white text-brand-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
          >
            Dikelola
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={context === 'assigned'}
            onClick={() => onContextChange('assigned')}
            className={`px-4 min-h-10 sm:min-h-9 text-xs rounded-full transition-all duration-200 motion-reduce:transition-none whitespace-nowrap cursor-pointer ${
              context === 'assigned'
                ? 'bg-white text-brand-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
          >
            Dikerjakan
          </button>
        </div>
      </div>

      {loading && !summary ? (
        <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-2.5">
              <div className="h-3.5 w-24 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-8 w-20 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-3 w-36 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ))}
        </div>
      ) : error && !summary ? (
        <p className="mt-5 pt-5 border-t border-slate-100 text-sm text-red-600">
          {error}
        </p>
      ) : !role || !hasActivity ? (
        <p className="mt-5 pt-5 border-t border-slate-100 text-sm text-slate-500">
          {context === 'managed'
            ? 'Belum ada aktivitas formulir yang Anda kelola.'
            : 'Belum ada pengisian atau target tugas yang Anda kerjakan.'}
        </p>
      ) : (
        <div
          className={`mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 ${
            hasTargets ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
          } divide-y sm:divide-y-0 sm:divide-x divide-slate-100`}
        >
          {/* 1. Volume */}
          <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0 min-w-0">
            <div className="text-xs font-medium text-slate-500">
              {context === 'managed' ? 'Formulir' : 'Pengiriman'}
            </div>
            <div className="mt-1.5 text-2xl sm:text-[28px] leading-tight tracking-tight font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums text-slate-900">
              {context === 'managed'
                ? role.formsTotal.toLocaleString('id-ID')
                : role.submissionsTotal.toLocaleString('id-ID')}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 tabular-nums">
              {context === 'managed' ? (
                <>
                  <span>{role.formsPublished.toLocaleString('id-ID')} aktif</span>
                  {role.formsDraft > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{role.formsDraft.toLocaleString('id-ID')} draf</span>
                    </>
                  )}
                  {role.formsClosed > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{role.formsClosed.toLocaleString('id-ID')} ditutup</span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span>{role.formsTotal.toLocaleString('id-ID')} formulir</span>
                  {role.formsPublished > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{role.formsPublished.toLocaleString('id-ID')} aktif</span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          {/* 2. Penyelesaian */}
          <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0 min-w-0">
            <div className="text-xs font-medium text-slate-500">
              {context === 'managed' ? 'Respons Selesai' : 'Tingkat Selesai'}
            </div>
            <div
              className={`mt-1.5 text-2xl sm:text-[28px] leading-tight tracking-tight font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums ${
                role.submissionsTotal > 0 && role.completionRatePercent === 100
                  ? 'text-emerald-600'
                  : 'text-slate-900'
              }`}
            >
              {role.submissionsTotal > 0 ? `${role.completionRatePercent}%` : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {role.submissionsTotal > 0 ? (
                <span className="tabular-nums">
                  {role.completedCount.toLocaleString('id-ID')} dari{' '}
                  {role.submissionsTotal.toLocaleString('id-ID')}{' '}
                  {context === 'managed' ? 'respons' : 'pengiriman'}
                </span>
              ) : (
                <span>Belum ada pengiriman</span>
              )}
            </div>
          </div>

          {/* 3. Antrean Review & Revisi */}
          <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0 min-w-0">
            <div className="text-xs font-medium text-slate-500">
              Antrean Review
            </div>
            <div
              className={`mt-1.5 text-2xl sm:text-[28px] leading-tight tracking-tight font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums ${
                context === 'managed' && role.pendingReviewCount > 0
                  ? 'text-amber-600'
                  : 'text-slate-900'
              }`}
            >
              {role.pendingReviewCount.toLocaleString('id-ID')}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 tabular-nums">
              {role.revisionCount > 0 && (
                <span className="text-amber-600 font-medium">
                  {role.revisionCount.toLocaleString('id-ID')} revisi
                </span>
              )}
              {role.rejectedCount > 0 && (
                <>
                  {role.revisionCount > 0 && <span aria-hidden="true">·</span>}
                  <span>
                    {role.rejectedCount.toLocaleString('id-ID')} ditolak
                  </span>
                </>
              )}
              {role.avgReviewMinutes !== null && (
                <>
                  {(role.revisionCount > 0 || role.rejectedCount > 0) && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span>
                    Rata-rata {formatReviewDuration(role.avgReviewMinutes)}
                  </span>
                </>
              )}
              {role.revisionCount === 0 &&
                role.rejectedCount === 0 &&
                role.avgReviewMinutes === null && (
                  <span>
                    {role.pendingReviewCount > 0
                      ? 'Menunggu pemeriksaan'
                      : 'Tidak ada antrean'}
                  </span>
                )}
            </div>
          </div>

          {/* 4. Target Kuantitas (Hanya tampil jika ada target) */}
          {hasTargets && (
            <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0 min-w-0">
              <div className="text-xs font-medium text-slate-500">
                Target Kuantitas
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums">
                <span className="text-2xl sm:text-[28px] leading-tight tracking-tight text-slate-900">
                  {role.targets.completedQuantity.toLocaleString('id-ID')}/
                  {role.targets.totalQuantity.toLocaleString('id-ID')}
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {role.targets.quantityPercent}%
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                {role.targets.inProgress > 0 && (
                  <span>{role.targets.inProgress.toLocaleString('id-ID')} berjalan</span>
                )}
                {role.targets.completed + role.targets.completedLate > 0 && (
                  <>
                    {role.targets.inProgress > 0 && <span aria-hidden="true">·</span>}
                    <span>
                      {(
                        role.targets.completed + role.targets.completedLate
                      ).toLocaleString('id-ID')}{' '}
                      selesai
                    </span>
                  </>
                )}
                {role.targets.overdue > 0 && (
                  <>
                    {(role.targets.inProgress > 0 ||
                      role.targets.completed + role.targets.completedLate > 0) && (
                      <span aria-hidden="true">·</span>
                    )}
                    <span className="text-red-600 font-medium">
                      {role.targets.overdue.toLocaleString('id-ID')} terlambat
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
