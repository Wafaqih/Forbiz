import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  MessageCircle,
  Search,
  Table2,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { ApprovementReviewModal } from '@/src/features/live-sheet/ApprovementReviewModal';
import { LiveSheetSummaryCard } from '@/src/features/live-sheet/LiveSheetSummaryCard';
import { SubmissionInspectorModal } from '@/src/features/live-sheet/SubmissionInspectorModal';
import { SubmissionTargetStatusView } from '@/src/features/live-sheet/SubmissionTargetStatusView';
import { TakeItemStatusView } from '@/src/features/live-sheet/TakeItemStatusView';
import {
  subscribeBatchGroup,
  subscribeForm,
  subscribeFormQuestions,
} from '@/src/services/formBuilderService';
import {
  buildDynamicSheetColumns,
  exportBatchGroupToExcel,
  exportSubmissionsToCsv,
  formatAnswerAsText,
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
} from '@/src/services/liveSheetService';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import {
  getSharedLiveSheetInfo,
  registerSharedLiveSheetViewer,
  resolveShareAccessMode,
  subscribeSharedFormSubmissions,
  subscribeSharedLiveSheetStatus,
  updateSharedSubmissionApproval,
  type LiveSheetShare,
} from '@/src/services/liveSheetShareService';
import type {
  ApprovalStatus,
  BatchGroup,
  FormQuestion,
  FormSummary,
  SubmissionRecord,
} from '@/src/types/form';
import { formatFollowersCount } from '@/src/types/socialMedia';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';
import {
  buildWhatsAppUrl,
  formatDateAnswer,
  formatMetricsRowAsText,
  formatNumberValue,
  formatWhatsAppDisplay,
} from '@/src/utils/formFieldUtils';

type SortField = 'submittedAt' | 'userName';
type SortDirection = 'asc' | 'desc';

export function SharedLiveSheetPage() {
  const { shareToken } = useParams<{ shareToken: string }>();
  const { authStatus } = useAuth();

  const [shareState, setShareState] = useState<
    { kind: 'loading' } | { kind: 'revoked' } | { kind: 'ok'; share: LiveSheetShare }
  >({ kind: 'loading' });
  const [status, setStatus] = useState<'loading' | 'active' | 'revoked'>('loading');
  const [shareRootId, setShareRootId] = useState<string | null>(null);
  const [formTitleFallback, setFormTitleFallback] = useState('');

  const [batchGroup, setBatchGroup] = useState<BatchGroup | null>(null);
  const [batchGroupReady, setBatchGroupReady] = useState(false);
  const [selectedBatchFormId, setSelectedBatchFormId] = useState<string | null>(null);

  const [form, setForm] = useState<FormSummary | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [dataReady, setDataReady] = useState(false);

  const [activeTab, setActiveTab] = useState<'responses' | 'take_item' | 'targets'>('responses');
  const [searchQuery, setSearchQuery] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'all' | ApprovalStatus>('all');
  const [sortField, setSortField] = useState<SortField>('submittedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [selectedSubmission, setSelectedSubmission] =
    useState<SubmissionRecord | null>(null);
  const [reviewSubmission, setReviewSubmission] =
    useState<SubmissionRecord | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);
  const [exportingGroup, setExportingGroup] = useState(false);

  const batchTabListRef = useRef<HTMLDivElement | null>(null);
  const batchTabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!shareToken) {
      setShareState({ kind: 'revoked' });
      return;
    }

    let active = true;
    let unsubStatus: (() => void) | undefined;
    setShareState({ kind: 'loading' });
    setBatchGroup(null);
    setBatchGroupReady(false);
    setSelectedBatchFormId(null);
    setDataReady(false);

    const init = async () => {
      try {
        const info = await getSharedLiveSheetInfo(shareToken);
        if (!active) return;

        if (info.state !== 'ok') {
          setShareState({ kind: 'revoked' });
          return;
        }

        setShareState({ kind: 'ok', share: info.share });

        unsubStatus = subscribeSharedLiveSheetStatus(
          shareToken,
          () => {
            if (active) setShareState({ kind: 'revoked' });
          },
          (updatedShare) => {
            if (active) setShareState({ kind: 'ok', share: updatedShare });
          },
        );
      } catch {
        if (active) setShareState({ kind: 'revoked' });
      }
    };

    void init();
    return () => {
      active = false;
      unsubStatus?.();
    };
  }, [shareToken]);

  const accessMode =
    shareState.kind === 'ok'
      ? resolveShareAccessMode(shareState.share.accessMode)
      : 'public';
  const isClientMode = accessMode === 'client';
  const isPartnerMode = accessMode === 'partner';
  const partnerNeedsAuth = isPartnerMode && authStatus !== 'authenticated';

  useEffect(() => {
    if (shareState.kind === 'loading') {
      setStatus('loading');
      return;
    }

    if (shareState.kind === 'revoked') {
      setStatus('revoked');
      return;
    }

    const { share } = shareState;
    setShareRootId(share.formId);
    setFormTitleFallback(share.formTitle);
    setStatus('active');
  }, [shareState]);

  useEffect(() => {
    if (
      status === 'active' &&
      isPartnerMode &&
      authStatus === 'authenticated' &&
      shareState.kind === 'ok'
    ) {
      void registerSharedLiveSheetViewer(shareState.share, '').catch(() => {
        // Non-blocking viewer registration
      });
    }
  }, [authStatus, isPartnerMode, shareState, status]);

  useEffect(() => {
    if (status !== 'active' || !shareRootId || partnerNeedsAuth) return;

    setBatchGroupReady(false);
    const unsubGroup = subscribeBatchGroup(
      shareRootId,
      (nextGroup) => {
        setBatchGroup(nextGroup);
        setBatchGroupReady(true);
      },
      () => {
        setBatchGroup(null);
        setBatchGroupReady(true);
      },
      shareToken,
    );

    return () => {
      unsubGroup();
    };
  }, [partnerNeedsAuth, shareRootId, shareToken, status]);

  const batches = useMemo(() => batchGroup?.items ?? [], [batchGroup]);
  const hasMultipleBatches = batches.length > 1;

  const activeFormId = useMemo(() => {
    if (!shareRootId) return null;
    if (batches.length > 0) {
      if (
        selectedBatchFormId &&
        batches.some((b) => b.formId === selectedBatchFormId)
      ) {
        return selectedBatchFormId;
      }
      return batches[0].formId;
    }
    return shareRootId;
  }, [batches, selectedBatchFormId, shareRootId]);

  useEffect(() => {
    if (status !== 'active' || !batchGroupReady || !shareToken || partnerNeedsAuth) {
      return;
    }

    if (!activeFormId) {
      setForm(null);
      setQuestions([]);
      setSubmissions([]);
      setDataReady(true);
      return;
    }

    setDataReady(false);
    setSelectedSubmission(null);
    setReviewSubmission(null);
    setApprovalFilter('all');
    let questionsReady = false;
    let submissionsReady = false;
    const checkReady = () => {
      if (questionsReady && submissionsReady) setDataReady(true);
    };

    const handleDenied = () => {
      setStatus((prev) => (prev === 'active' ? 'revoked' : prev));
    };

    const unsubForm = subscribeForm(
      activeFormId,
      (nextForm) => {
        setForm(nextForm);
      },
      handleDenied,
      shareToken,
    );

    const unsubQuestions = subscribeFormQuestions(
      activeFormId,
      (nextQuestions) => {
        setQuestions(nextQuestions);
        questionsReady = true;
        checkReady();
      },
      handleDenied,
      shareToken,
    );

    const unsubSubmissions = subscribeSharedFormSubmissions(
      shareToken,
      activeFormId,
      (nextSubmissions) => {
        setSubmissions(nextSubmissions);
        submissionsReady = true;
        checkReady();
      },
      handleDenied,
    );

    return () => {
      unsubForm();
      unsubQuestions();
      unsubSubmissions();
    };
  }, [accessMode, activeFormId, batchGroupReady, partnerNeedsAuth, shareToken, status]);

  const canViewTargetsTab = Boolean(isPartnerMode && form?.submissionTargetEnabled);

  useEffect(() => {
    if (
      (!form?.takeItemListId && activeTab === 'take_item') ||
      (!canViewTargetsTab && activeTab === 'targets')
    ) {
      setActiveTab('responses');
    }
  }, [activeTab, canViewTargetsTab, form?.takeItemListId]);

  useEffect(() => {
    if (!hasMultipleBatches || !activeFormId) return;
    const container = batchTabListRef.current;
    const activeButton = batchTabButtonRefs.current[activeFormId];
    if (!container || !activeButton) return;

    const containerRect = container.getBoundingClientRect();
    const buttonRect = activeButton.getBoundingClientRect();

    if (buttonRect.left < containerRect.left) {
      container.scrollBy({
        left: buttonRect.left - containerRect.left - 12,
        behavior: 'smooth',
      });
    } else if (buttonRect.right > containerRect.right) {
      container.scrollBy({
        left: buttonRect.right - containerRect.right + 12,
        behavior: 'smooth',
      });
    }
  }, [activeFormId, hasMultipleBatches, batches.length]);

  const teamChoiceQuestionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of questions) {
      if (q.type === 'choice_team') ids.add(q.id);
    }
    for (const sub of submissions) {
      for (const snap of sub.questionSnapshots ?? []) {
        if (snap.type === 'choice_team') ids.add(snap.id);
      }
      for (const [key, val] of Object.entries(sub.answers ?? {})) {
        if (isTeamChoiceAnswer(val)) ids.add(key);
      }
    }
    return ids;
  }, [questions, submissions]);

  const visibleQuestions = useMemo(
    () =>
      isClientMode
        ? questions.filter((q) => q.type !== 'choice_team')
        : questions,
    [isClientMode, questions],
  );

  const visibleSubmissions = useMemo(() => {
    if (!isClientMode) return submissions;
    return submissions.map((sub) => {
      const nextAnswers: typeof sub.answers = {};
      for (const [key, val] of Object.entries(sub.answers ?? {})) {
        if (teamChoiceQuestionIds.has(key) || isTeamChoiceAnswer(val)) continue;
        nextAnswers[key] = val;
      }
      return {
        ...sub,
        answers: nextAnswers,
        questionSnapshots: (sub.questionSnapshots ?? []).filter(
          (snap) => snap.type !== 'choice_team',
        ),
      };
    });
  }, [isClientMode, submissions, teamChoiceQuestionIds]);

  const columns = useMemo(
    () => buildDynamicSheetColumns(visibleQuestions, visibleSubmissions),
    [visibleQuestions, visibleSubmissions],
  );

  const hasApprovementColumn = useMemo(
    () =>
      Boolean(form?.approvementEnabled) ||
      visibleSubmissions.some(
        (s) => Boolean(s.approvalStatus) && s.approvalStatus !== 'pending',
      ),
    [form?.approvementEnabled, visibleSubmissions],
  );

  const canReview = Boolean(
    (isClientMode || isPartnerMode) &&
      form?.approvementEnabled &&
      form.approvementRoles?.includes(accessMode),
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const byStatus =
      hasApprovementColumn && approvalFilter !== 'all'
        ? visibleSubmissions.filter(
            (sub) => normalizeApprovalStatus(sub.approvalStatus) === approvalFilter,
          )
        : visibleSubmissions;

    const filtered = q
      ? byStatus.filter((sub) => {
          if (sub.userName.toLowerCase().includes(q)) return true;
          return columns.some((col) =>
            formatAnswerAsText(sub.answers?.[col.id], col.question)
              .toLowerCase()
              .includes(q),
          );
        })
      : [...byStatus];

    filtered.sort((a, b) => {
      if (sortField === 'userName') {
        const cmp = a.userName.localeCompare(b.userName, 'id');
        return sortDirection === 'asc' ? cmp : -cmp;
      }
      const aTime = a.submittedAt?.toMillis?.() ?? 0;
      const bTime = b.submittedAt?.toMillis?.() ?? 0;
      return sortDirection === 'asc' ? aTime - bTime : bTime - aTime;
    });

    return filtered;
  }, [
    approvalFilter,
    columns,
    hasApprovementColumn,
    searchQuery,
    sortDirection,
    sortField,
    visibleSubmissions,
  ]);

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'userName' ? 'asc' : 'desc');
    }
  };

  const handleSubmitReview = async (
    decision: 'approved' | 'revision' | 'rejected',
    note: string,
  ) => {
    if (!shareToken || !reviewSubmission || reviewSaving) return;
    setReviewSaving(true);
    setReviewError(null);
    try {
      const updated = await updateSharedSubmissionApproval(
        shareToken,
        reviewSubmission.id,
        { decision, note },
      );
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setSelectedSubmission((prev) =>
        prev?.id === updated.id ? updated : prev,
      );
      setReviewSubmission(null);
    } catch (error) {
      setReviewError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status Review & Approval.',
      );
    } finally {
      setReviewSaving(false);
    }
  };

  const isLoggedIn = authStatus === 'authenticated';
  const partnerAuthLoading = isPartnerMode && authStatus === 'loading';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-14 flex items-center justify-between">
        <Link
          to="/"
          className="flex items-center"
        >
          <img
            src="/assets/logo/Forbuz-logo-new.png"
            alt="Forbuz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        <Link
          to="/"
          className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          {isLoggedIn ? 'Ke Dashboard' : 'Masuk'}
        </Link>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8">
        {status === 'loading' ||
        partnerAuthLoading ||
        (status === 'active' && !partnerNeedsAuth && !batchGroupReady) ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
          </div>
        ) : status === 'revoked' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Tautan Live Sheet Tidak Aktif
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Tautan tidak ditemukan atau sudah dinonaktifkan oleh pemilik formulir.
            </p>
            <Link
              to="/"
              className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              {isLoggedIn ? 'Kembali ke Dashboard' : 'Masuk ke Forbuz'}
            </Link>
          </div>
        ) : partnerNeedsAuth ? (
          <div className="max-w-md mx-auto py-4">
            <AuthFormCard reason="Masuk ke Forbuz untuk mengakses Live Sheet Partner." />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {batchGroup?.title || (form?.title ?? formTitleFallback)}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                  <span className="font-sans">
                    {isPartnerMode
                      ? 'Akses Partner'
                      : isClientMode
                        ? 'Akses Klien'
                        : 'Pemantauan Realtime (Hanya Baca)'}
                  </span>
                  {dataReady && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {typeof form?.responseLimit === 'number' && form.responseLimit >= 1
                          ? `${submissions.length}/${form.responseLimit} respons`
                          : `${submissions.length} respons`}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {(isClientMode || isPartnerMode) && (
                <button
                  type="button"
                  disabled={
                    hasMultipleBatches
                      ? exportingGroup || !dataReady
                      : !dataReady || filteredAndSorted.length === 0
                  }
                  onClick={async () => {
                    if (hasMultipleBatches && batches.length > 0) {
                      setExportingGroup(true);
                      try {
                        await exportBatchGroupToExcel(
                          batchGroup?.title || form?.title || formTitleFallback,
                          batches,
                          shareToken,
                          isClientMode,
                        );
                      } catch (err) {
                        console.error('Gagal mengekspor grup sheet:', err);
                      } finally {
                        setExportingGroup(false);
                      }
                    } else {
                      const baseTitle = form?.title ?? formTitleFallback;
                      exportSubmissionsToCsv(baseTitle, columns, filteredAndSorted, {
                        includeApprovement: hasApprovementColumn,
                      });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {exportingGroup ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {hasMultipleBatches
                    ? exportingGroup
                      ? 'Mengekspor...'
                      : 'Export Group Sheet (.xlsx)'
                    : 'Export CSV'}
                </button>
              )}
            </div>

            {hasMultipleBatches && (
              <div
                ref={batchTabListRef}
                role="tablist"
                aria-label="Pilih Sheet Live Sheet"
                className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto max-md:[scrollbar-width:none] max-md:[-ms-overflow-style:none] max-md:[&::-webkit-scrollbar]:hidden"
              >
                {batches.map((b) => {
                  const isSelected = activeFormId === b.formId;
                  return (
                    <button
                      key={b.formId}
                      ref={(el) => {
                        batchTabButtonRefs.current[b.formId] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedBatchFormId(b.formId)}
                      className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'border-brand-600 text-brand-700'
                          : 'border-transparent text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {b.title || `Sheet ${b.batchNumber}`}
                    </button>
                  );
                })}
              </div>
            )}

            {!dataReady ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
                <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
              </div>
            ) : (
              <>
                {(form?.takeItemListId || canViewTargetsTab) && (
                  <div
                    role="tablist"
                    aria-label="Tampilan Live Sheet"
                    className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto max-md:[scrollbar-width:none] max-md:[-ms-overflow-style:none] max-md:[&::-webkit-scrollbar]:hidden"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'responses'}
                      onClick={() => setActiveTab('responses')}
                      className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                        activeTab === 'responses'
                          ? 'border-brand-600 text-brand-700'
                          : 'border-transparent text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Respons Formulir
                    </button>
                    {form?.takeItemListId && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'take_item'}
                        onClick={() => setActiveTab('take_item')}
                        className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                          activeTab === 'take_item'
                            ? 'border-brand-600 text-brand-700'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Status Item
                      </button>
                    )}
                    {canViewTargetsTab && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'targets'}
                        onClick={() => setActiveTab('targets')}
                        className={`shrink-0 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                          activeTab === 'targets'
                            ? 'border-brand-600 text-brand-700'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Target Responden
                      </button>
                    )}
                  </div>
                )}

                {form?.takeItemListId && activeTab === 'take_item' ? (
                  <TakeItemStatusView listId={form.takeItemListId} shareToken={shareToken} />
                ) : canViewTargetsTab && form && activeTab === 'targets' ? (
                  <SubmissionTargetStatusView formId={form.id} shareToken={shareToken} />
                ) : (
                  <>
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                      <div className="relative flex-1 max-w-sm">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Cari nama pengirim atau jawaban..."
                          aria-label="Cari respons"
                          className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
                        />
                      </div>

                      {hasApprovementColumn && (
                        <select
                          value={approvalFilter}
                          onChange={(e) =>
                            setApprovalFilter(e.target.value as 'all' | ApprovalStatus)
                          }
                          aria-label="Filter status review & approval"
                          className="px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
                        >
                          <option value="all">Semua Status</option>
                          <option value="pending">Menunggu Review</option>
                          <option value="approved">Disetujui</option>
                          <option value="revision">Perlu Revisi</option>
                          <option value="rejected">Ditolak</option>
                        </select>
                      )}
                    </div>

                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      Menampilkan {filteredAndSorted.length} dari {submissions.length}
                    </span>
                  </div>

                  {submissions.length === 0 ? (
                    <div className="py-14 px-6 text-center max-w-md mx-auto">
                      <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
                        <Table2 className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-medium text-slate-900">
                        Belum ada respons masuk
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Respons baru akan tampil otomatis di halaman ini secara realtime.
                      </p>
                    </div>
                  ) : filteredAndSorted.length === 0 ? (
                    <div className="py-12 px-6 text-center text-sm text-slate-500">
                      Tidak ada respons yang cocok dengan filter saat ini.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                            <th className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('userName')}
                                className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                              >
                                <span>Nama Pengguna</span>
                                {sortField === 'userName' &&
                                  (sortDirection === 'asc' ? (
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  ))}
                              </button>
                            </th>
                            <th className="py-3 px-4 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('submittedAt')}
                                className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                              >
                                <span>Waktu Pengiriman</span>
                                {sortField === 'submittedAt' &&
                                  (sortDirection === 'asc' ? (
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  ))}
                              </button>
                            </th>
                            {columns.map((col) => (
                              <th
                                key={col.id}
                                className="py-3 px-4 whitespace-nowrap max-w-[220px] truncate"
                                title={
                                  col.isArchived ? `${col.title} (Versi Lama)` : col.title
                                }
                              >
                                {col.title}
                                {col.isArchived && (
                                  <span className="ml-1 text-slate-400 font-normal">
                                    (Lama)
                                  </span>
                                )}
                              </th>
                            ))}
                            {hasApprovementColumn && (
                              <th className="py-3 px-4 whitespace-nowrap">
                                Status Review &amp; Approval
                              </th>
                            )}
                            <th className="py-3 px-4 text-right whitespace-nowrap">
                              {canReview ? 'Aksi' : 'Detail'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredAndSorted.map((sub) => {
                            return (
                              <tr
                                key={sub.id}
                                className="hover:bg-slate-50 transition-colors align-top"
                              >
                                <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                                  {sub.userName}
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                                  {formatIndonesianDateTime(sub.submittedAt)}
                                </td>
                                {columns.map((col) => {
                                  const val = sub.answers?.[col.id];
                                  const renderFileCell = (
                                    fileItem: { fileName: string; downloadURL: string; isSensitive?: boolean; locked?: boolean },
                                  ) =>
                                    isSensitiveFileObject(fileItem) ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                        <span>Sensitif Content · Hanya Owner</span>
                                      </span>
                                    ) : (
                                      <a
                                        href={fileItem.downloadURL}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-brand-600 hover:text-brand-700 font-medium truncate max-w-[200px]"
                                      >
                                        <span className="truncate">{fileItem.fileName}</span>
                                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                      </a>
                                    );

                                  return (
                                    <td
                                      key={col.id}
                                      className="py-3 px-4 text-slate-700 max-w-[240px]"
                                    >
                                      {val === undefined ||
                                      val === null ||
                                      val === '' ||
                                      (Array.isArray(val) && val.length === 0) ? (
                                        <span className="text-slate-400">-</span>
                                      ) : isUploadedFileAnswerArray(val) ? (
                                        <div className="flex flex-col items-start gap-1">
                                          {val.map((fileItem, fileIdx) => (
                                            <div key={`${fileItem.fileName}-${fileIdx}`}>
                                              {renderFileCell(fileItem)}
                                            </div>
                                          ))}
                                        </div>
                                      ) : Array.isArray(val) ? (
                                        <span className="line-clamp-2">
                                          {val.join(', ')}
                                        </span>
                                      ) : isUploadedFileAnswer(val) ? (
                                        renderFileCell(val)
                                      ) : isTeamChoiceAnswer(val) ? (
                                        <span className="line-clamp-2">
                                          {val.teamName}
                                        </span>
                                      ) : isMetricsRowAnswer(val) ? (
                                        <span
                                          className="line-clamp-2 text-xs text-slate-700"
                                          title={formatMetricsRowAsText(
                                            val,
                                            col.question?.metricsSettings,
                                          )}
                                        >
                                          {formatMetricsRowAsText(
                                            val,
                                            col.question?.metricsSettings,
                                          ) || '-'}
                                        </span>
                                      ) : isConsentAnswer(val) ? (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border ${
                                            val.agreed
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-slate-50 text-slate-600 border-slate-200'
                                          }`}
                                        >
                                          {val.agreed && <Check className="w-3 h-3" />}
                                          {val.agreed ? 'Disetujui' : 'Tidak dicentang'}
                                        </span>
                                      ) : isSocialMediaAnswer(val) ? (
                                        <div className="space-y-1">
                                          {Object.values(val).map((item, idx) => (
                                            <div key={idx} className="flex items-center gap-1.5 flex-wrap text-xs">
                                              <span className="font-semibold text-slate-700">{item.platform}:</span>
                                              {item.accountUrl ? (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setConfirmSocial({
                                                      platform: item.platform,
                                                      username: item.username,
                                                      accountUrl: item.accountUrl ?? '',
                                                    })
                                                  }
                                                  className="font-medium text-brand-600 hover:text-brand-700 underline cursor-pointer"
                                                >
                                                  @{item.username}
                                                </button>
                                              ) : (
                                                <span className="text-slate-800">@{item.username}</span>
                                              )}
                                              {item.followersCount !== null &&
                                                item.followersCount !== undefined && (
                                                  <span className="text-slate-500 tabular-nums">
                                                    ({formatFollowersCount(item.followersCount)})
                                                  </span>
                                                )}
                                            </div>
                                          ))}
                                        </div>
                                      ) : col.question?.type === 'whatsapp' &&
                                        typeof val === 'string' ? (
                                        (() => {
                                          const waUrl = buildWhatsAppUrl(val);
                                          const display =
                                            formatWhatsAppDisplay(val) || val;
                                          return (
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-mono tabular-nums text-xs text-slate-900">
                                                {display}
                                              </span>
                                              {waUrl && (
                                                <a
                                                  href={waUrl}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors"
                                                >
                                                  <MessageCircle className="w-3 h-3" />
                                                  <span>Chat WA</span>
                                                </a>
                                              )}
                                            </div>
                                          );
                                        })()
                                      ) : col.question?.type === 'number' ? (
                                        <span className="font-mono tabular-nums font-medium text-slate-900">
                                          {formatNumberValue(
                                            val,
                                            col.question.numberSettings,
                                          )}
                                        </span>
                                      ) : col.question?.type === 'date' ? (
                                        <span className="line-clamp-2">
                                          {formatDateAnswer(
                                            val,
                                            col.question.dateSettings,
                                          )}
                                        </span>
                                      ) : (
                                        <span className="line-clamp-2">
                                          {String(val)}
                                        </span>
                                      )}
                                    </td>
                                  );
                                })}
                                {hasApprovementColumn && (() => {
                                  const appStatus = normalizeApprovalStatus(sub.approvalStatus);
                                  const meta = APPROVAL_STATUS_META[appStatus];
                                  const actionLabel = formatApprovalActionLabel(
                                    sub.approvalStatus,
                                    sub.approvalByRole,
                                    sub.approvalByName,
                                  );
                                  return (
                                    <td className="py-3 px-4 max-w-[240px]">
                                      <span
                                        className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-md whitespace-nowrap ${meta.badgeClass}`}
                                      >
                                        {actionLabel}
                                      </span>
                                      {sub.approvalNote && (
                                        <p
                                          className="mt-1 text-xs text-slate-500 line-clamp-1"
                                          title={sub.approvalNote}
                                        >
                                          {sub.approvalNote}
                                        </p>
                                      )}
                                    </td>
                                  );
                                })()}
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-3">
                                    {canReview && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReviewError(null);
                                          setReviewSubmission(sub);
                                        }}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                                      >
                                        <ClipboardCheck className="w-3.5 h-3.5" />
                                        Review
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSubmission(sub)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      Detail
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <LiveSheetSummaryCard
                  submissions={filteredAndSorted}
                  columns={columns}
                  questions={visibleQuestions}
                />
                </>
              )}
            </>
            )}
          </div>
        )}
      </main>

      <SubmissionInspectorModal
        submission={selectedSubmission}
        questions={visibleQuestions}
        onClose={() => setSelectedSubmission(null)}
      />

      <ApprovementReviewModal
        submission={reviewSubmission}
        saving={reviewSaving}
        error={reviewError}
        onClose={() => {
          setReviewSubmission(null);
          setReviewError(null);
        }}
        onSubmit={handleSubmitReview}
      />

      {confirmSocial && (
        <SocialAccountConfirmModal
          platform={confirmSocial.platform}
          username={confirmSocial.username}
          accountUrl={confirmSocial.accountUrl}
          onClose={() => setConfirmSocial(null)}
        />
      )}
    </div>
  );
}
