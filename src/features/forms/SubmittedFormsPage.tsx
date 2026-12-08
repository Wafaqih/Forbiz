import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Eye, FileText, Pencil } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { subscribeUserSubmissions } from '@/src/services/dashboardService';
import type { SubmissionSummary } from '@/src/types/form';
import {
  APPROVAL_STATUS_META,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';

export function SubmittedFormsPage() {
  const { profile } = useAuth();
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setSubmissions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = subscribeUserSubmissions(profileUid, (items) => {
      setSubmissions(items);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [profileUid]);

  const showStatusColumn = submissions.some(
    (item) =>
      Boolean(item.approvementEnabled) ||
      (Boolean(item.approvalStatus) && item.approvalStatus !== 'pending') ||
      Boolean(item.stageStates && Object.keys(item.stageStates).length > 0),
  );

  const summaryStats = useMemo(() => {
    const uniqueForms = new Set<string>();
    let approvedCount = 0;
    let revisionCount = 0;
    let pendingCount = 0;

    for (const item of submissions) {
      if (item.formId) uniqueForms.add(item.formId);
      const hasStageStates = Boolean(
        item.stageStates && Object.keys(item.stageStates).length > 0,
      );
      const hasApprovement =
        Boolean(item.approvementEnabled) ||
        (Boolean(item.approvalStatus) && item.approvalStatus !== 'pending') ||
        hasStageStates;
      if (hasApprovement) {
        const normalized = normalizeApprovalStatus(item.approvalStatus);
        if (normalized === 'approved') approvedCount += 1;
        else if (normalized === 'revision') revisionCount += 1;
        else if (normalized === 'pending') pendingCount += 1;
      }
    }

    return {
      uniqueFormsCount: uniqueForms.size,
      approvedCount,
      revisionCount,
      pendingCount,
    };
  }, [submissions]);

  const getItemStageMeta = (item: SubmissionSummary) => {
    const stageList = Object.values(item.stageStates ?? {}).sort(
      (a, b) => a.stageIndex - b.stageIndex,
    );
    const hasStages = stageList.length > 1 || (stageList.length === 1 && item.stageStates !== undefined);
    const approvedStages = stageList.filter(
      (st) => st.approvalStatus === 'approved' || (!st.approvementEnabled && st.approvalStatus === 'pending'),
    ).length;
    const revisionStage = stageList.find((st) => st.approvalStatus === 'revision') ?? null;
    const rejectedStage = stageList.find((st) => st.approvalStatus === 'rejected') ?? null;
    return {
      stageList,
      hasStages,
      approvedStages,
      revisionStage,
      rejectedStage,
    };
  };

  return (
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      {/* Ambient soft-blue decorative curves behind content */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
      >
        <path
          fill="currentColor"
          d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
        />
      </svg>

      <div className="max-w-5xl mx-auto relative z-10 space-y-7 fb-panel-enter">
        {/* Hero Intro */}
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0 max-w-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
                <ClipboardCheck className="w-6 h-6" />
              </div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Formulir Diisi
              </h1>
            </div>
            <p className="mt-3 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Riwayat formulir yang pernah Anda kirim.
            </p>
          </div>

          {/* Subtle geometric accent matching Finance hero proportion on wider screens */}
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center justify-center relative w-28 h-24 shrink-0 pointer-events-none select-none"
          >
            <div className="absolute inset-0 rounded-full bg-brand-200/40 dark:bg-brand-500/15 blur-xl" />
            <div className="relative w-20 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-lg shadow-brand-600/25 -rotate-6 flex items-center justify-center border border-white/30">
              <div className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center text-white">
                <ClipboardCheck className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {loading ? (
          <div className="space-y-5" aria-label="Memuat riwayat formulir">
            <div className="h-40 rounded-[26px] bg-brand-100/70 border border-brand-200/60 animate-pulse" />
            <div className="fb-finance-surface rounded-3xl border border-slate-200/80 p-5 sm:p-6 space-y-3">
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : submissions.length === 0 ? (
          <div className="fb-finance-surface rounded-[28px] border border-slate-200/80 p-7 sm:p-11 text-center space-y-4">
            <div className="w-14 h-14 bg-brand-50 border border-brand-100 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
              <ClipboardCheck className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Belum ada pengiriman formulir
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                Formulir yang Anda isi dan kirim melalui tautan akan tampil di sini.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Highlight Summary Card */}
            <section className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 320 220"
                className="pointer-events-none select-none absolute -right-4 -bottom-6 w-56 sm:w-72 h-auto text-white opacity-[0.09]"
              >
                <circle cx="210" cy="140" r="110" fill="currentColor" />
                <circle cx="135" cy="165" r="72" fill="currentColor" />
              </svg>

              <div className="relative z-10 min-w-0 space-y-3">
                <div className="inline-flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-5 h-5 text-white" />
                  </span>
                  <span className="text-sm font-semibold text-white/95">
                    Riwayat Pengiriman
                  </span>
                </div>

                <div>
                  <p className="text-3xl sm:text-[40px] leading-tight font-bold font-display tracking-tight tabular-nums text-white">
                    {submissions.length} Pengiriman Formulir
                  </p>
                  <p className="mt-1.5 text-xs sm:text-sm text-blue-50/90 leading-relaxed tabular-nums">
                    {summaryStats.uniqueFormsCount} formulir berbeda
                    {showStatusColumn && summaryStats.approvedCount > 0
                      ? ` · ${summaryStats.approvedCount} disetujui`
                      : ''}
                    {showStatusColumn && summaryStats.pendingCount > 0
                      ? ` · ${summaryStats.pendingCount} menunggu review`
                      : ''}
                    {showStatusColumn && summaryStats.revisionCount > 0
                      ? ` · ${summaryStats.revisionCount} perlu revisi`
                      : ''}
                  </p>
                </div>
              </div>
            </section>

            {/* Submissions Surface Card */}
            <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </span>
                  <h2 className="text-base font-semibold text-slate-900">
                    Daftar Pengiriman
                  </h2>
                </div>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {submissions.length} item
                </span>
              </div>

              {/* Mobile Cards View (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {submissions.map((item) => {
                  const stageMeta = getItemStageMeta(item);
                  const hasApprovement =
                    Boolean(item.approvementEnabled) ||
                    (Boolean(item.approvalStatus) &&
                      item.approvalStatus !== 'pending') ||
                    stageMeta.hasStages;
                  const status = normalizeApprovalStatus(item.approvalStatus);
                  const statusMeta = APPROVAL_STATUS_META[status];
                  const isRevision = status === 'revision' || Boolean(stageMeta.revisionStage);
                  const reviseHref = stageMeta.revisionStage
                    ? `/f/${item.formId}?stage=${encodeURIComponent(stageMeta.revisionStage.stageId)}&revise=${item.id}`
                    : `/f/${item.formId}?revise=${item.id}`;
                  const canContinueStages = stageMeta.hasStages && !stageMeta.rejectedStage;

                  return (
                    <div key={item.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                            {item.formTitle}
                          </p>
                          <p className="text-xs text-slate-500 mt-1 tabular-nums">
                            {item.formOwnerName} ·{' '}
                            {formatIndonesianDateTime(item.submittedAt)}
                          </p>
                          {stageMeta.hasStages && (
                            <p className="text-xs text-slate-600 mt-1 tabular-nums">
                              {stageMeta.stageList.length} halaman dikirim
                              {stageMeta.approvedStages > 0
                                ? ` · ${stageMeta.approvedStages} disetujui`
                                : ''}
                              {stageMeta.revisionStage
                                ? ` · Revisi: ${stageMeta.revisionStage.stageTitle}`
                                : ''}
                            </p>
                          )}
                        </div>
                        {showStatusColumn && hasApprovement && (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border shrink-0 whitespace-nowrap ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {isRevision ? (
                          <Link
                            to={reviseHref}
                            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-full transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>
                              {stageMeta.revisionStage
                                ? `Revisi ${stageMeta.revisionStage.stageTitle}`
                                : 'Edit Revisi'}
                            </span>
                          </Link>
                        ) : canContinueStages ? (
                          <Link
                            to={`/f/${item.formId}`}
                            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors"
                          >
                            <span>Buka Halaman</span>
                          </Link>
                        ) : null}
                        <Link
                          to={`/submitted/${item.id}`}
                          className="inline-flex items-center gap-1.5 min-h-10 px-4 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat Jawaban</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr className="text-xs font-medium text-slate-600">
                      <th className="py-3 px-5">Judul Formulir</th>
                      <th className="py-3 px-4">Pemilik</th>
                      {showStatusColumn && <th className="py-3 px-4">Status</th>}
                      <th className="py-3 px-4 text-right">Tanggal Pengiriman</th>
                      <th className="py-3 px-5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {submissions.map((item) => {
                      const stageMeta = getItemStageMeta(item);
                      const hasApprovement =
                        Boolean(item.approvementEnabled) ||
                        (Boolean(item.approvalStatus) &&
                          item.approvalStatus !== 'pending') ||
                        stageMeta.hasStages;
                      const status = normalizeApprovalStatus(item.approvalStatus);
                      const statusMeta = APPROVAL_STATUS_META[status];
                      const isRevision = status === 'revision' || Boolean(stageMeta.revisionStage);
                      const reviseHref = stageMeta.revisionStage
                        ? `/f/${item.formId}?stage=${encodeURIComponent(stageMeta.revisionStage.stageId)}&revise=${item.id}`
                        : `/f/${item.formId}?revise=${item.id}`;
                      const canContinueStages = stageMeta.hasStages && !stageMeta.rejectedStage;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <p className="font-medium text-slate-900">
                              {item.formTitle}
                            </p>
                            {stageMeta.hasStages && (
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                {stageMeta.stageList.length} halaman dikirim
                                {stageMeta.approvedStages > 0
                                  ? ` · ${stageMeta.approvedStages} disetujui`
                                  : ''}
                                {stageMeta.revisionStage
                                  ? ` · Revisi: ${stageMeta.revisionStage.stageTitle}`
                                  : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {item.formOwnerName}
                          </td>
                          {showStatusColumn && (
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {hasApprovement ? (
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </td>
                          )}
                          <td className="py-3.5 px-4 text-right text-slate-500 whitespace-nowrap font-mono tabular-nums text-xs">
                            {formatIndonesianDateTime(item.submittedAt)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {isRevision ? (
                                <Link
                                  to={reviseHref}
                                  className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-full transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit Revisi</span>
                                </Link>
                              ) : canContinueStages ? (
                                <Link
                                  to={`/f/${item.formId}`}
                                  className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors"
                                >
                                  <span>Buka Halaman</span>
                                </Link>
                              ) : null}
                              <Link
                                to={`/submitted/${item.id}`}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Lihat Jawaban</span>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
