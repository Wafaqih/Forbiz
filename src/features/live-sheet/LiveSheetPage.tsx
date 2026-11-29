import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Pencil,
  Search,
  Share2,
  Table2,
  Trash2,
} from 'lucide-react';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { ApprovementReviewModal } from '@/src/features/live-sheet/ApprovementReviewModal';
import { LiveSheetSummaryCard } from '@/src/features/live-sheet/LiveSheetSummaryCard';
import { ShareLiveSheetModal } from '@/src/features/live-sheet/ShareLiveSheetModal';
import { SubmissionInspectorModal } from '@/src/features/live-sheet/SubmissionInspectorModal';
import { SubmissionTargetStatusView } from '@/src/features/live-sheet/SubmissionTargetStatusView';
import { TakeItemStatusView } from '@/src/features/live-sheet/TakeItemStatusView';
import {
  subscribeBatchGroup,
  subscribeForm,
  subscribeFormQuestions,
  updateBatchGroupTitle,
} from '@/src/services/formBuilderService';
import {
  buildDynamicSheetColumns,
  deleteFormSubmission,
  exportBatchGroupToExcel,
  exportSubmissionsToCsv,
  formatAnswerAsText,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  subscribeFormSubmissions,
  updateSubmissionApproval,
} from '@/src/services/liveSheetService';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import { formatFollowersCount } from '@/src/types/socialMedia';
import {
  subscribeLiveSheetSecret,
  type LiveSheetSecret,
} from '@/src/services/liveSheetShareService';
import {
  getPaymentInfo,
  subscribeMyTeamConnections,
} from '@/src/services/teamService';
import type {
  ApprovalStatus,
  BatchGroup,
  FormQuestion,
  FormSummary,
  SubmissionRecord,
} from '@/src/types/form';
import type { PaymentInfo } from '@/src/types/user';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';

type SortField = 'submittedAt' | 'userName';
type SortDirection = 'asc' | 'desc';

export function LiveSheetPage() {
  const { formId } = useParams<{ formId: string }>();
  const { profile, entitlement } = useAuth();

  const [routeForm, setRouteForm] = useState<FormSummary | null>(null);
  const [routeFormLoaded, setRouteFormLoaded] = useState(false);

  const [batchGroup, setBatchGroup] = useState<BatchGroup | null>(null);
  const [batchGroupLoaded, setBatchGroupLoaded] = useState(true);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [switchedForm, setSwitchedForm] = useState<FormSummary | null>(null);
  const [switchedFormLoaded, setSwitchedFormLoaded] = useState(true);

  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);

  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [submissionsLoaded, setSubmissionsLoaded] = useState(false);

  const [shareSecret, setShareSecret] = useState<LiveSheetSecret | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [isEditingGroupTitle, setIsEditingGroupTitle] = useState(false);
  const [groupTitleInput, setGroupTitleInput] = useState('');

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [paymentInfoMap, setPaymentInfoMap] = useState<
    Record<string, PaymentInfo | null>
  >({});
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);

  const batchTabListRef = useRef<HTMLDivElement | null>(null);
  const batchTabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    setSelectedFormId(formId ?? null);
    setBatchGroup(null);
    setBatchGroupLoaded(true);
    setSwitchedForm(null);
    setRouteFormLoaded(false);
  }, [formId]);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!formId || !profileUid) return;

    const unsubForm = subscribeForm(formId, (nextForm) => {
      setRouteForm(nextForm);
      setRouteFormLoaded(true);
    });

    return () => {
      unsubForm();
    };
  }, [formId, profileUid]);

  const isFormOwner = Boolean(
    routeForm && profileUid && routeForm.ownerId === profileUid,
  );
  const batchGroupId = routeForm?.batchGroupId ?? null;

  useEffect(() => {
    if (!routeFormLoaded) return;
    if (!batchGroupId || !isFormOwner) {
      setBatchGroup(null);
      setBatchGroupLoaded(true);
      return;
    }

    setBatchGroupLoaded(false);
    const unsubGroup = subscribeBatchGroup(batchGroupId, (nextGroup) => {
      setBatchGroup(nextGroup);
      setBatchGroupLoaded(true);
    });

    return () => {
      unsubGroup();
    };
  }, [batchGroupId, isFormOwner, routeFormLoaded]);

  const batches = useMemo(() => batchGroup?.items ?? [], [batchGroup]);
  const hasMultipleBatches = batches.length > 1;

  const activeFormId = useMemo(() => {
    if (!formId) return null;
    if (batches.length > 0) {
      if (
        selectedFormId &&
        batches.some((b) => b.formId === selectedFormId)
      ) {
        return selectedFormId;
      }
      return batches[0].formId;
    }
    return formId;
  }, [batches, formId, selectedFormId]);

  useEffect(() => {
    if (!batchGroupLoaded || !formId || !isFormOwner) return;

    if (!activeFormId || activeFormId === formId) {
      setSwitchedForm(null);
      setSwitchedFormLoaded(true);
      return;
    }

    setSwitchedFormLoaded(false);
    const unsubSwitched = subscribeForm(activeFormId, (nextForm) => {
      setSwitchedForm(nextForm);
      setSwitchedFormLoaded(true);
    });

    return () => {
      unsubSwitched();
    };
  }, [activeFormId, batchGroupLoaded, formId, isFormOwner]);

  const form = activeFormId === formId ? routeForm : switchedForm;
  const shareTargetId = batchGroupId || formId || null;

  useEffect(() => {
    if (!profileUid || !routeFormLoaded || !batchGroupLoaded) return;

    if (!isFormOwner || !activeFormId) {
      setQuestions([]);
      setSubmissions([]);
      if (!isFormOwner) {
        setShareSecret(null);
      }
      setQuestionsLoaded(true);
      setSubmissionsLoaded(true);
      return;
    }

    setQuestionsLoaded(false);
    setSubmissionsLoaded(false);
    setSelectedSubmission(null);
    setReviewSubmission(null);
    setApprovalFilter('all');
    setConfirmDeleteId(null);

    const unsubQuestions = subscribeFormQuestions(activeFormId, (nextQuestions) => {
      setQuestions(nextQuestions);
      setQuestionsLoaded(true);
    });

    const unsubSubmissions = subscribeFormSubmissions(
      activeFormId,
      profileUid,
      (nextSubmissions) => {
        setSubmissions(nextSubmissions);
        setSubmissionsLoaded(true);
      },
    );

    return () => {
      unsubQuestions();
      unsubSubmissions();
    };
  }, [activeFormId, batchGroupLoaded, isFormOwner, profileUid, routeFormLoaded]);

  useEffect(() => {
    if (!shareTargetId || !profileUid || !routeFormLoaded || !isFormOwner) return;

    const unsubSecret = subscribeLiveSheetSecret(shareTargetId, (nextSecret) => {
      setShareSecret(nextSecret);
    });

    return () => {
      unsubSecret();
    };
  }, [isFormOwner, profileUid, routeFormLoaded, shareTargetId]);

  useEffect(() => {
    if (
      (!form?.takeItemListId && activeTab === 'take_item') ||
      (!form?.submissionTargetEnabled && activeTab === 'targets')
    ) {
      setActiveTab('responses');
    }
  }, [activeTab, form?.submissionTargetEnabled, form?.takeItemListId]);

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

  useEffect(() => {
    if (!profileUid || !isFormOwner) {
      setPaymentInfoMap({});
      return;
    }

    let cancelled = false;
    const unsub = subscribeMyTeamConnections(profileUid, (conns) => {
      const uniqueMemberIds = Array.from(
        new Set([profileUid, ...conns.map((c) => c.memberId)]),
      );
      void Promise.all(
        uniqueMemberIds.map(async (uid) => {
          const info = await getPaymentInfo(uid);
          return [uid, info] as const;
        }),
      )
        .then((entries) => {
          if (cancelled) return;
          const map: Record<string, PaymentInfo | null> = {};
          entries.forEach(([uid, info]) => {
            map[uid] = info;
          });
          setPaymentInfoMap(map);
        })
        .catch((error) => {
          console.error('Failed loading team payment info:', error);
        });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [isFormOwner, profileUid]);

  const columns = useMemo(
    () => buildDynamicSheetColumns(questions, submissions),
    [questions, submissions],
  );

  const hasApprovementColumn = useMemo(
    () =>
      Boolean(form?.approvementEnabled) ||
      submissions.some(
        (s) => Boolean(s.approvalStatus) && s.approvalStatus !== 'pending',
      ),
    [form?.approvementEnabled, submissions],
  );

  const canOwnerReview = Boolean(
    form?.approvementEnabled && form.approvementRoles?.includes('owner'),
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const byStatus =
      hasApprovementColumn && approvalFilter !== 'all'
        ? submissions.filter(
            (sub) => normalizeApprovalStatus(sub.approvalStatus) === approvalFilter,
          )
        : submissions;

    const filtered = q
      ? byStatus.filter((sub) => {
          if (sub.userName.toLowerCase().includes(q)) return true;
          return columns.some((col) =>
            formatAnswerAsText(sub.answers?.[col.id]).toLowerCase().includes(q),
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
    submissions,
  ]);

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'userName' ? 'asc' : 'desc');
    }
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!profile) return;
    setDeletingId(submissionId);
    setDeleteError(null);
    try {
      await deleteFormSubmission(submissionId, profile.uid);
      setConfirmDeleteId(null);
      setSelectedSubmission((prev) => (prev?.id === submissionId ? null : prev));
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : 'Gagal menghapus respons formulir.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmitReview = async (
    decision: 'approved' | 'revision' | 'rejected',
    note: string,
  ) => {
    if (!reviewSubmission || reviewSaving) return;
    setReviewSaving(true);
    setReviewError(null);
    try {
      const updated = await updateSubmissionApproval(reviewSubmission.id, {
        decision,
        note,
      });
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
          : 'Gagal memperbarui status Approvement.',
      );
    } finally {
      setReviewSaving(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke Forbiz untuk mengakses Live Sheet." />
      </div>
    );
  }

  if (!routeFormLoaded || !batchGroupLoaded) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
      </div>
    );
  }

  if (!routeForm || !profile || routeForm.ownerId !== profile.uid) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
        <p className="text-base font-semibold text-slate-900">
          Akses Live Sheet Ditolak
        </p>
        <p className="mt-1 text-sm text-slate-600 mb-5">
          Hanya pemilik formulir yang dapat melihat seluruh respons Live Sheet.
        </p>
        <Link
          to="/forms"
          className="inline-block px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
        >
          Kembali ke Formulir Saya
        </Link>
      </div>
    );
  }

  const isBatchDataLoading =
    !switchedFormLoaded || !questionsLoaded || !submissionsLoaded;
  const displayForm = form ?? routeForm;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <Link
            to="/forms"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Formulir Saya
          </Link>
          {isEditingGroupTitle ? (
            <div className="flex items-center gap-2 mt-1">
              <input
                type="text"
                value={groupTitleInput}
                onChange={(e) => setGroupTitleInput(e.target.value)}
                className="px-2 py-1 text-xl font-bold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-brand-500"
                autoFocus
                onKeyDown={async (e) => {
                  if (e.key === 'Enter' && batchGroupId) {
                    try {
                      await updateBatchGroupTitle(batchGroupId, groupTitleInput);
                      setIsEditingGroupTitle(false);
                    } catch (err) {
                      console.error('Gagal menyimpan judul grup sheet:', err);
                    }
                  } else if (e.key === 'Escape') {
                    setIsEditingGroupTitle(false);
                  }
                }}
              />
              <button
                type="button"
                onClick={async () => {
                  if (batchGroupId) {
                    try {
                      await updateBatchGroupTitle(batchGroupId, groupTitleInput);
                      setIsEditingGroupTitle(false);
                    } catch (err) {
                      console.error('Gagal menyimpan judul grup sheet:', err);
                    }
                  }
                }}
                className="px-2.5 py-1 text-xs font-medium text-white bg-brand-600 rounded hover:bg-brand-700"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setIsEditingGroupTitle(false)}
                className="px-2 py-1 text-xs font-medium text-slate-600 bg-slate-200 rounded hover:bg-slate-300"
              >
                Batal
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 mt-1">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 truncate">
                {batchGroup?.title || displayForm.title}
              </h1>
              {batchGroupId && isFormOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setGroupTitleInput(batchGroup?.title || displayForm.title);
                    setIsEditingGroupTitle(true);
                  }}
                  className="text-slate-400 hover:text-brand-600 p-1 rounded transition-colors cursor-pointer"
                  title="Ubah Nama Grup Sheet"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
            <span className="font-sans">Live Sheet</span>
            {!isBatchDataLoading && form && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {typeof form.responseLimit === 'number' && form.responseLimit >= 1
                    ? `${submissions.length}/${form.responseLimit} respons`
                    : `${submissions.length} respons`}
                </span>
                <span aria-hidden="true">·</span>
                <span>Versi {form.currentVersion}</span>
              </>
            )}
            {(() => {
              const sharedTargets = [
                shareSecret?.active && 'Publik',
                shareSecret?.partnerActive && 'Partner',
                shareSecret?.clientActive && 'Klien',
              ].filter(Boolean) as string[];
              if (sharedTargets.length === 0) return null;
              return (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-brand-600">
                    Dibagikan ({sharedTargets.join(', ')})
                  </span>
                </>
              );
            })()}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            Bagikan
          </button>

          <button
            type="button"
            disabled={isBatchDataLoading || !form || submissions.length === 0}
            onClick={async () => {
              if (!form) return;
              if (hasMultipleBatches && batches.length > 0) {
                try {
                  await exportBatchGroupToExcel(batchGroup?.title || form.title, batches);
                } catch (err) {
                  console.error('Gagal mengekspor grup sheet:', err);
                }
              } else {
                exportSubmissionsToCsv(form.title, columns, filteredAndSorted, {
                  includeApprovement: hasApprovementColumn,
                });
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {hasMultipleBatches ? 'Export Group Sheet (.xlsx)' : 'Export CSV'}
          </button>
        </div>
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
                onClick={() => setSelectedFormId(b.formId)}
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

      {isBatchDataLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
          <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
        </div>
      ) : !form ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
          <p className="text-base font-semibold text-slate-900">
            Formulir Tidak Ditemukan
          </p>
          <p className="mt-1 text-sm text-slate-600 mb-5">
            Formulir tidak ditemukan atau telah dihapus.
          </p>
          <Link
            to="/forms"
            className="inline-block px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
          >
            Kembali ke Formulir Saya
          </Link>
        </div>
      ) : (
        <>
          {(form.takeItemListId || form.submissionTargetEnabled) && (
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
              {form.takeItemListId && (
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
              {form.submissionTargetEnabled && (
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

          {form.takeItemListId && activeTab === 'take_item' ? (
            <TakeItemStatusView listId={form.takeItemListId} />
          ) : form.submissionTargetEnabled && activeTab === 'targets' ? (
            <SubmissionTargetStatusView formId={form.id} />
          ) : (
            <>
          {deleteError && (
            <div
              role="alert"
              className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl"
            >
              {deleteError}
            </div>
          )}

          {/* Search & Table Card */}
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
                    aria-label="Filter status approvement"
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
                  Respons baru yang dikirim responden akan muncul di tabel ini secara realtime.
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
                          Status Approvement
                        </th>
                      )}
                      <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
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
                            return (
                              <td
                                key={col.id}
                                className="py-3 px-4 text-slate-700 max-w-[240px]"
                              >
                                {val === undefined || val === '' ? (
                                  <span className="text-slate-400">-</span>
                                ) : Array.isArray(val) ? (
                                  <span className="line-clamp-2">{val.join(', ')}</span>
                                ) : isUploadedFileAnswer(val) ? (
                                  <a
                                    href={val.downloadURL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-brand-600 hover:text-brand-700 font-medium truncate max-w-[200px]"
                                  >
                                    <span className="truncate">{val.fileName}</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                  </a>
                                ) : isTeamChoiceAnswer(val) ? (
                                  <span className="line-clamp-2">{val.teamName}</span>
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
                                ) : (
                                  <span className="line-clamp-2">{val}</span>
                                )}
                              </td>
                            );
                          })}
                          {hasApprovementColumn && (() => {
                            const status = normalizeApprovalStatus(sub.approvalStatus);
                            const meta = APPROVAL_STATUS_META[status];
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
                            {confirmDeleteId === sub.id ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="text-xs text-red-700">Hapus?</span>
                                <button
                                  type="button"
                                  disabled={deletingId === sub.id}
                                  onClick={() => void handleDeleteSubmission(sub.id)}
                                  className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-md cursor-pointer"
                                >
                                  {deletingId === sub.id ? 'Menghapus...' : 'Ya'}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === sub.id}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-3">
                                {canOwnerReview && (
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
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setConfirmDeleteId(sub.id);
                                  }}
                                  title="Hapus respons"
                                  aria-label={`Hapus respons ${sub.userName}`}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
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
          />
        </>
      )}
        </>
      )}

      <SubmissionInspectorModal
        submission={selectedSubmission}
        paymentInfoMap={paymentInfoMap}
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

      {shareTargetId && form && (
        <ShareLiveSheetModal
          open={shareModalOpen}
          formId={shareTargetId}
          activeFormId={form.id}
          ownerId={profile.uid}
          formTitle={form.title}
          takeItemListId={form.takeItemListId ?? null}
          secret={shareSecret}
          allowLiveSheetShare={entitlement.limits.allowLiveSheetShare}
          onRequestUpgrade={() => setUpgradeModalOpen(true)}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      <UpgradePassModal
        open={upgradeModalOpen}
        initialTier="pic"
        reason="Bagikan Live Sheet ke penonton eksternal tersedia mulai PIC Pass."
        onClose={() => setUpgradeModalOpen(false)}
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
