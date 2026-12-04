import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Calculator,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Share2,
  Square,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  INITIAL_RECAP_FILTER_STATE,
  RecapGroupFilterControls,
  useRecapFilterData,
  type RecapFilterState,
} from '@/src/components/RecapGroupFilterControls';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { ShareRecapModal } from '@/src/features/recap/ShareRecapModal';
import { subscribeUserForms } from '@/src/services/dashboardService';
import {
  buildMultiFormSummary,
  createRecap,
  deleteRecapRecord,
  filterSubmissionsForPartnerShare,
  getRecapById,
  getRecapIncludeAlreadyRecapped,
  getUserForms,
  respondToRecapShare,
  seedDummyRecapFinance,
  setRecapIncludeAlreadyRecapped,
  subscribeIncomingRecapShares,
  subscribeOwnedRecapShares,
  subscribeUserRecaps,
  updateRecapInFinance,
  updateRecapShareInFinance,
  updateRecapTitle,
} from '@/src/services/recapService';
import type { FormSummary } from '@/src/types/form';
import type {
  RecapApprovalFilter,
  RecapBasis,
  RecapRecord,
  RecapShareRecord,
} from '@/src/types/recap';
import type { UserProfile } from '@/src/types/user';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { exportRecapToPdf } from '@/src/utils/recapPdfExport';
import { exportRecapToSpreadsheet } from '@/src/utils/recapSpreadsheetExport';

const SUMMARY_GROUP_OPTIONS = [
  { value: '__formTitle__', label: 'Formulir' },
  { value: '__userName__', label: 'Pengguna' },
  { value: '__teamName__', label: 'Tim' },
] as const;

const APPROVAL_GROUP_OPTION = {
  value: '__approvalStatus__',
  label: 'Status Review & Approval',
} as const;

const RECAP_APPROVAL_FILTER_LABELS: Record<RecapApprovalFilter, string> = {
  all: 'Semua Jawaban',
  approved: 'Disetujui Saja',
  not_rejected: 'Selain Ditolak',
  pending: 'Menunggu Review',
  revision: 'Perlu Revisi',
  rejected: 'Ditolak',
};

interface RecapSummarySectionProps {
  recap: RecapRecord;
  shareRecord?: RecapShareRecord;
  isRecipient: boolean;
  formsBreakdown: Array<{ formTitle: string; count: number; quota?: number | null }>;
  pdfWatermark: boolean;
}

function RecapSummarySection({
  recap,
  shareRecord,
  isRecipient,
  formsBreakdown,
  pdfWatermark,
}: RecapSummarySectionProps) {
  const submissions = recap.summaryData.submissions ?? [];
  const isQuotaMode = !isRecipient && recap.summaryData.recapBasis === 'quota';
  const defaultGroupBy = isQuotaMode ? '__formTitle__' : '__userName__';
  const hasApprovement = Boolean(recap.summaryData.hasApprovement);
  const options = useMemo(
    () =>
      hasApprovement
        ? [...SUMMARY_GROUP_OPTIONS, APPROVAL_GROUP_OPTION]
        : [...SUMMARY_GROUP_OPTIONS],
    [hasApprovement],
  );

  const [groupBy, setGroupBy] = useState<string>(defaultGroupBy);
  const [filterState, setFilterState] = useState<RecapFilterState>(
    INITIAL_RECAP_FILTER_STATE,
  );
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);

  const contextKey = `${recap.id}:${shareRecord?.id ?? 'owner'}`;
  const lastContextKeyRef = useRef<string>('');

  useEffect(() => {
    if (lastContextKeyRef.current !== contextKey) {
      lastContextKeyRef.current = contextKey;
      setGroupBy(defaultGroupBy);
      setFilterState(INITIAL_RECAP_FILTER_STATE);
      setSummaryError(null);
      setExportDropdownOpen(false);
    }
  }, [contextKey, defaultGroupBy]);

  const activeGroupBy = useMemo(() => {
    const exists = options.some((opt) => opt.value === groupBy);
    return exists ? groupBy : defaultGroupBy;
  }, [defaultGroupBy, groupBy, options]);

  const activeLabel = useMemo(
    () => options.find((opt) => opt.value === activeGroupBy)?.label ?? 'Pengguna',
    [activeGroupBy, options],
  );

  const {
    teamOptions,
    userOptions,
    formOptions,
    hasActiveFilter,
    filteredSubmissions,
    filterLabel: teamFilterLabel,
  } = useRecapFilterData(
    submissions,
    recap.summaryData.submissionsByForm,
    activeGroupBy,
    filterState,
  );

  const summary = useMemo(
    () =>
      buildMultiFormSummary(filteredSubmissions, activeGroupBy, {
        recapBasis: isQuotaMode ? 'quota' : 'responses',
        submissionsByForm: recap.summaryData.submissionsByForm,
        totalQuota: recap.summaryData.totalQuota,
        includeRemainingQuota: !hasActiveFilter,
      }),
    [
      activeGroupBy,
      filteredSubmissions,
      hasActiveFilter,
      isQuotaMode,
      recap.summaryData.submissionsByForm,
      recap.summaryData.totalQuota,
    ],
  );

  const buildPureExportInput = () => ({
    title: recap.title,
    createdAtText: formatIndonesianDateTime(recap.createdAt),
    ownerName: isRecipient ? shareRecord?.ownerName : undefined,
    recapBasis: isQuotaMode ? ('quota' as const) : ('responses' as const),
    totalForms: recap.summaryData.totalForms,
    totalSubmissions: recap.summaryData.totalSubmissions,
    totalQuota: recap.summaryData.totalQuota,
    formsBreakdown,
    groupByLabel: activeLabel,
    teamFilterLabel,
    rows: summary.rows.map((row) => ({
      label: row.label,
      count: row.count,
      unitFee: 0,
      subtotal: 0,
    })),
    totalMatches: summary.totalMatches,
    includePayment: false,
    includePaymentStatus: false,
    grandTotalPayment: 0,
  });

  const handleExportPdf = async () => {
    setExportDropdownOpen(false);
    if (exportingPdf) return;
    setSummaryError(null);
    setExportingPdf(true);
    try {
      await exportRecapToPdf({
        ...buildPureExportInput(),
        watermark: pdfWatermark,
      });
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor PDF rekap.',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportXlsx = () => {
    setExportDropdownOpen(false);
    setSummaryError(null);
    setExportingXlsx(true);
    try {
      exportRecapToSpreadsheet(buildPureExportInput(), 'xlsx');
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor Excel rekap.',
      );
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleExportCsv = () => {
    setExportDropdownOpen(false);
    setSummaryError(null);
    setExportingCsv(true);
    try {
      exportRecapToSpreadsheet(buildPureExportInput(), 'csv');
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor CSV rekap.',
      );
    } finally {
      setExportingCsv(false);
    }
  };

  if (submissions.length === 0 && (!isQuotaMode || summary.rows.length === 0)) {
    return null;
  }

  const isAnyExporting = exportingPdf || exportingXlsx || exportingCsv;

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-slate-900 mr-1">Ringkasan</h2>

          <div className="relative">
            <button
              type="button"
              disabled={isAnyExporting}
              onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isAnyExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Export Rekap</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 ml-0.5" />
            </button>

            {exportDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setExportDropdownOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute left-0 mt-1.5 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-30 text-xs text-slate-700">
                  <button
                    type="button"
                    onClick={() => void handleExportPdf()}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileDown className="w-4 h-4 text-rose-600" />
                    <span>Export ke PDF (.pdf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>Export ke Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>Export ke CSV (.csv)</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <RecapGroupFilterControls
          activeGroupBy={activeGroupBy}
          hasApprovement={hasApprovement}
          onChangeGroupBy={(next) => setGroupBy(next)}
          filterState={filterState}
          onChangeFilterState={setFilterState}
          teamOptions={teamOptions}
          userOptions={userOptions}
          formOptions={formOptions}
          hasActiveFilter={hasActiveFilter}
          filterLabel={teamFilterLabel}
        />
      </div>

      {summaryError && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{summaryError}</span>
        </div>
      )}

      <div className="max-h-[32rem] overflow-y-auto">
        {summary.rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Tidak ada data yang cocok dengan filter yang dipilih.
          </p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="text-xs font-medium text-slate-600">
                <th className="py-3 px-4">{activeLabel}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap w-28">Total</th>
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
                    <span>{row.label}</span>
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
        )}
      </div>
    </section>
  );
}

export function RecapPage() {
  const { profile, entitlement, refreshEntitlement, openAuthPrompt } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRecapId = searchParams.get('recapId');

  const [recaps, setRecaps] = useState<RecapRecord[]>([]);
  const [ownerForms, setOwnerForms] = useState<FormSummary[]>([]);
  const [ownedShares, setOwnedShares] = useState<RecapShareRecord[]>([]);
  const [incomingShares, setIncomingShares] = useState<RecapShareRecord[]>([]);
  const [loadingRecaps, setLoadingRecaps] = useState(true);
  const [loadingIncoming, setLoadingIncoming] = useState(true);
  const [recapBatchFilter, setRecapBatchFilter] = useState<string>('__all__');

  const [activeSelection, setActiveSelection] = useState<{
    recap: RecapRecord;
    shareId?: string;
  } | null>(null);
  const [openingShareId, setOpeningShareId] = useState<string | null>(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [respondingShareId, setRespondingShareId] = useState<string | null>(null);
  const [seedingDummy, setSeedingDummy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');

  const [recapTitle, setRecapTitle] = useState('');
  const [recapBasis, setRecapBasis] = useState<RecapBasis>('responses');
  const [approvalFilter, setApprovalFilter] = useState<RecapApprovalFilter>('all');
  const [formQuotaInputs, setFormQuotaInputs] = useState<Record<string, string>>({});
  const [userForms, setUserForms] = useState<FormSummary[]>([]);
  const [createBatchFilter, setCreateBatchFilter] = useState<string>('__all__');
  const [includeAlreadyRecapped, setIncludeAlreadyRecapped] = useState<boolean>(
    () => getRecapIncludeAlreadyRecapped(profile?.uid),
  );
  const [selectedFormIds, setSelectedFormIds] = useState<string[]>([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setIncludeAlreadyRecapped(getRecapIncludeAlreadyRecapped(profile?.uid));
  }, [profile?.uid]);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const savingTitleRef = useRef(false);
  const titleEditCancelledRef = useRef(false);

  const maxFormsPerRecap = Math.max(1, entitlement.limits.maxFormsPerRecap || 15);

  useEffect(() => {
    if (!profile?.uid) {
      setRecaps([]);
      setOwnerForms([]);
      setOwnedShares([]);
      setIncomingShares([]);
      setLoadingRecaps(false);
      setLoadingIncoming(false);
      return;
    }

    setLoadingRecaps(true);
    setLoadingIncoming(true);

    const unsubRecaps = subscribeUserRecaps(profile.uid, (data) => {
      setRecaps(data);
      setLoadingRecaps(false);
    });

    const unsubOwnerForms = subscribeUserForms(profile.uid, setOwnerForms);

    const unsubOwnedShares = subscribeOwnedRecapShares(
      profile.uid,
      setOwnedShares,
    );

    const unsubIncomingShares = subscribeIncomingRecapShares(
      profile.uid,
      (shares) => {
        setIncomingShares(shares);
        setLoadingIncoming(false);
      },
    );

    return () => {
      unsubRecaps();
      unsubOwnerForms();
      unsubOwnedShares();
      unsubIncomingShares();
    };
  }, [profile?.uid]);

  useEffect(() => {
    if (!requestedRecapId || !profile?.uid) return;
    const matched = recaps.find((r) => r.id === requestedRecapId);
    if (matched) {
      setActiveSelection({ recap: matched });
      setSearchParams({}, { replace: true });
      return;
    }
    if (!loadingRecaps) {
      let cancelled = false;
      void getRecapById(requestedRecapId).then((found) => {
        if (cancelled) return;
        if (found) {
          setActiveSelection({ recap: found });
        }
        setSearchParams({}, { replace: true });
      });
      return () => {
        cancelled = true;
      };
    }
  }, [loadingRecaps, profile?.uid, recaps, requestedRecapId, setSearchParams]);

  const pendingIncomingShares = useMemo(
    () => incomingShares.filter((s) => s.status === 'pending'),
    [incomingShares],
  );

  const acceptedIncomingShares = useMemo(
    () => incomingShares.filter((s) => s.status === 'accepted'),
    [incomingShares],
  );

  const shareCountByRecapId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of ownedShares) {
      if (s.status !== 'declined') {
        counts.set(s.recapId, (counts.get(s.recapId) ?? 0) + 1);
      }
    }
    return counts;
  }, [ownedShares]);

  const ownerFormGroupMap = useMemo(() => {
    const map = new Map<string, { groupId: string; title: string }>();
    for (const f of ownerForms) {
      if (f.batchGroupId) {
        map.set(f.id, {
          groupId: f.batchGroupId,
          title: (f.title || 'Grup Sheet').trim(),
        });
      }
    }
    return map;
  }, [ownerForms]);

  const recapBatchFilterOptions = useMemo(() => {
    const groupsMap = new Map<string, { groupId: string; title: string }>();
    let hasNonBatchRecap = false;

    for (const recap of recaps) {
      let matchedBatch = false;
      for (const fId of recap.selectedFormIds) {
        const info = ownerFormGroupMap.get(fId);
        if (info) {
          matchedBatch = true;
          if (!groupsMap.has(info.groupId)) {
            groupsMap.set(info.groupId, info);
          }
        }
      }
      if (!matchedBatch) {
        hasNonBatchRecap = true;
      }
    }

    return {
      groups: Array.from(groupsMap.values()).sort((a, b) =>
        a.title.localeCompare(b.title, 'id'),
      ),
      hasNonBatchRecap,
    };
  }, [ownerFormGroupMap, recaps]);

  const effectiveRecapBatchFilter = useMemo(() => {
    if (recapBatchFilter === '__all__') return '__all__';
    if (
      recapBatchFilter === '__no_batch__' &&
      recapBatchFilterOptions.hasNonBatchRecap
    ) {
      return '__no_batch__';
    }
    if (
      recapBatchFilterOptions.groups.some((g) => g.groupId === recapBatchFilter)
    ) {
      return recapBatchFilter;
    }
    return '__all__';
  }, [recapBatchFilter, recapBatchFilterOptions]);

  const filteredRecaps = useMemo(() => {
    if (effectiveRecapBatchFilter === '__all__') return recaps;
    if (effectiveRecapBatchFilter === '__no_batch__') {
      return recaps.filter(
        (recap) => !recap.selectedFormIds.some((fId) => ownerFormGroupMap.has(fId)),
      );
    }
    return recaps.filter((recap) =>
      recap.selectedFormIds.some(
        (fId) => ownerFormGroupMap.get(fId)?.groupId === effectiveRecapBatchFilter,
      ),
    );
  }, [effectiveRecapBatchFilter, ownerFormGroupMap, recaps]);

  const recappedFormIds = useMemo(() => {
    const ids = new Set<string>();
    for (const recap of recaps) {
      for (const fId of recap.selectedFormIds ?? []) {
        ids.add(fId);
      }
    }
    return ids;
  }, [recaps]);

  const availableCreateForms = useMemo(() => {
    if (includeAlreadyRecapped) return userForms;
    return userForms.filter((f) => !recappedFormIds.has(f.id));
  }, [includeAlreadyRecapped, recappedFormIds, userForms]);

  const createBatchGroups = useMemo(() => {
    const map = new Map<string, { groupId: string; title: string; count: number }>();
    let hasStandalone = false;
    for (const form of availableCreateForms) {
      if (form.batchGroupId) {
        const existing = map.get(form.batchGroupId);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(form.batchGroupId, {
            groupId: form.batchGroupId,
            title: (form.title || 'Grup Sheet').trim(),
            count: 1,
          });
        }
      } else {
        hasStandalone = true;
      }
    }
    return {
      groups: Array.from(map.values()).sort((a, b) =>
        a.title.localeCompare(b.title, 'id'),
      ),
      hasStandalone,
    };
  }, [availableCreateForms]);

  const filteredCreateForms = useMemo(() => {
    if (createBatchFilter === '__all__') return availableCreateForms;
    if (createBatchFilter === '__no_batch__') {
      return availableCreateForms.filter((f) => !f.batchGroupId);
    }
    return availableCreateForms.filter((f) => f.batchGroupId === createBatchFilter);
  }, [availableCreateForms, createBatchFilter]);

  const hasSelectedApprovementForm = useMemo(
    () =>
      selectedFormIds.some(
        (id) => userForms.find((f) => f.id === id)?.approvementEnabled,
      ),
    [selectedFormIds, userForms],
  );

  const activeRecap = useMemo(() => {
    if (!activeSelection) return null;
    if (!activeSelection.shareId) {
      return (
        recaps.find((r) => r.id === activeSelection.recap.id) ??
        activeSelection.recap
      );
    }
    return activeSelection.recap;
  }, [activeSelection, recaps]);

  const activeShareRecord = useMemo(() => {
    if (!activeSelection?.shareId) return undefined;
    return incomingShares.find((s) => s.id === activeSelection.shareId);
  }, [activeSelection?.shareId, incomingShares]);

  const isRecipient = Boolean(
    activeRecap && profile?.uid && activeRecap.ownerId !== profile.uid,
  );

  useEffect(() => {
    if (activeSelection?.shareId && !loadingIncoming && !activeShareRecord) {
      setActiveSelection(null);
    }
  }, [activeSelection?.shareId, activeShareRecord, loadingIncoming]);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft('');
    titleEditCancelledRef.current = false;
  }, [activeSelection?.recap.id, activeSelection?.shareId]);

  const handleStartEditTitle = () => {
    if (!activeRecap || isRecipient || savingTitleRef.current) return;
    setPageError(null);
    titleEditCancelledRef.current = false;
    setTitleDraft(activeRecap.title);
    setEditingTitle(true);
    window.setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }, 0);
  };

  const handleCancelEditTitle = () => {
    if (savingTitleRef.current) return;
    titleEditCancelledRef.current = true;
    setEditingTitle(false);
    setTitleDraft('');
  };

  const handleSaveTitle = async () => {
    if (
      !activeRecap ||
      !profile?.uid ||
      isRecipient ||
      savingTitleRef.current ||
      titleEditCancelledRef.current
    ) {
      return;
    }
    const trimmed = titleDraft.trim().slice(0, 150);
    if (!trimmed || trimmed === activeRecap.title.trim()) {
      setEditingTitle(false);
      return;
    }
    savingTitleRef.current = true;
    setSavingTitle(true);
    setPageError(null);
    try {
      await updateRecapTitle(activeRecap.id, profile.uid, trimmed);
      setActiveSelection((prev) =>
        prev && prev.recap.id === activeRecap.id
          ? { ...prev, recap: { ...prev.recap, title: trimmed } }
          : prev,
      );
      setEditingTitle(false);
    } catch {
      setPageError('Gagal memperbarui judul rekap.');
    } finally {
      savingTitleRef.current = false;
      setSavingTitle(false);
    }
  };

  const openCreateModalForUser = async (creator: UserProfile) => {
    const activeEntitlement =
      profile?.uid === creator.uid
        ? entitlement
        : (await refreshEntitlement()) ?? entitlement;
    const maxRecaps = activeEntitlement.limits.maxRecaps;
    const limitFormsPerRecap = Math.max(
      1,
      activeEntitlement.limits.maxFormsPerRecap || 15,
    );

    if (maxRecaps === 0) {
      setUpgradeInitialTier('pic');
      setUpgradeReason(
        'Fitur Rekapitulasi tersedia mulai PIC Pass.',
      );
      setUpgradeModalOpen(true);
      return;
    }
    if (maxRecaps !== null && recaps.length >= maxRecaps) {
      const currentPlan = PLAN_DEFINITIONS[activeEntitlement.effectiveTier];
      const nextTier = getNextUpgradeTier(activeEntitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Batas maksimal ${maxRecaps} rekap pada ${currentPlan.name} telah tercapai. Aktifkan ${nextPlan.name} untuk kapasitas rekap lebih besar.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setRecapTitle('Rekapitulasi ' + new Date().toLocaleDateString('id-ID'));
    setRecapBasis('responses');
    setApprovalFilter('all');
    setFormQuotaInputs({});
    setCreateBatchFilter('__all__');
    setSelectedFormIds([]);
    setErrorMsg(null);
    setCreateModalOpen(true);
    setLoadingForms(true);
    try {
      const forms = await getUserForms(creator.uid);
      const eligibleForms = forms.filter(
        (f) => !f.isArchived && (f.status === 'Published' || f.status === 'Closed'),
      );
      setUserForms(eligibleForms);
      const initialQuotaInputs: Record<string, string> = {};
      for (const f of eligibleForms) {
        initialQuotaInputs[f.id] =
          typeof f.responseLimit === 'number' && f.responseLimit >= 1
            ? String(f.responseLimit)
            : '';
      }
      setFormQuotaInputs(initialQuotaInputs);
      const currentInclude = getRecapIncludeAlreadyRecapped(creator.uid);
      setIncludeAlreadyRecapped(currentInclude);
      const initialAvailable = currentInclude
        ? eligibleForms
        : eligibleForms.filter((f) => !recappedFormIds.has(f.id));
      if (initialAvailable.length > 0) {
        setSelectedFormIds(
          initialAvailable.slice(0, limitFormsPerRecap).map((f) => f.id),
        );
      }
    } catch {
      setErrorMsg('Gagal memuat daftar formulir.');
    } finally {
      setLoadingForms(false);
    }
  };

  const handleOpenCreateModal = async () => {
    if (!profile?.uid) {
      openAuthPrompt(
        'Daftar atau masuk untuk membuat rekapitulasi.',
        (freshProfile) => {
          void openCreateModalForUser(freshProfile);
        },
      );
      return;
    }
    await openCreateModalForUser(profile);
  };

  const handleIncludeAlreadyRecappedChange = (nextInclude: boolean) => {
    setIncludeAlreadyRecapped(nextInclude);
    setRecapIncludeAlreadyRecapped(profile?.uid, nextInclude);
    setErrorMsg(null);

    const nextAvailable = nextInclude
      ? userForms
      : userForms.filter((f) => !recappedFormIds.has(f.id));

    const matching =
      createBatchFilter === '__all__'
        ? nextAvailable
        : createBatchFilter === '__no_batch__'
          ? nextAvailable.filter((f) => !f.batchGroupId)
          : nextAvailable.filter((f) => f.batchGroupId === createBatchFilter);

    const hasFilterMatches =
      createBatchFilter === '__all__' || matching.length > 0;
    const effectiveList = hasFilterMatches ? matching : nextAvailable;
    if (!hasFilterMatches) {
      setCreateBatchFilter('__all__');
    }

    setSelectedFormIds(effectiveList.slice(0, maxFormsPerRecap).map((f) => f.id));
  };

  const handleCreateBatchFilterChange = (nextFilter: string) => {
    setCreateBatchFilter(nextFilter);
    setErrorMsg(null);
    const matching =
      nextFilter === '__all__'
        ? availableCreateForms
        : nextFilter === '__no_batch__'
          ? availableCreateForms.filter((f) => !f.batchGroupId)
          : availableCreateForms.filter((f) => f.batchGroupId === nextFilter);
    setSelectedFormIds(matching.slice(0, maxFormsPerRecap).map((f) => f.id));
  };

  const handleToggleAllVisibleForms = () => {
    setErrorMsg(null);
    const visibleIds = filteredCreateForms.map((f) => f.id);
    const allVisibleSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedFormIds.includes(id));

    if (allVisibleSelected) {
      setSelectedFormIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
      return;
    }

    const merged = Array.from(new Set([...selectedFormIds, ...visibleIds]));
    if (merged.length > maxFormsPerRecap) {
      setSelectedFormIds(visibleIds.slice(0, maxFormsPerRecap));
      if (visibleIds.length > maxFormsPerRecap) {
        setErrorMsg(`Maksimal ${maxFormsPerRecap} formulir per rekap pada paket saat ini.`);
      }
      return;
    }
    setSelectedFormIds(merged);
  };

  const handleToggleForm = (formId: string) => {
    if (selectedFormIds.includes(formId)) {
      setErrorMsg(null);
      setSelectedFormIds((prev) => prev.filter((id) => id !== formId));
      return;
    }
    if (selectedFormIds.length >= maxFormsPerRecap) {
      setErrorMsg(`Maksimal ${maxFormsPerRecap} formulir per rekap pada paket saat ini.`);
      return;
    }
    setErrorMsg(null);
    setSelectedFormIds((prev) => [...prev, formId]);
  };

  const handleCreateRecapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.uid) return;
    if (!recapTitle.trim()) {
      setErrorMsg('Judul rekap wajib diisi.');
      return;
    }
    if (selectedFormIds.length === 0) {
      setErrorMsg('Pilih minimal satu formulir untuk direkap.');
      return;
    }
    if (selectedFormIds.length > maxFormsPerRecap) {
      setErrorMsg(`Maksimal ${maxFormsPerRecap} formulir per rekap pada paket saat ini.`);
      return;
    }

    let formQuotas: Record<string, number> | undefined;
    if (recapBasis === 'quota') {
      formQuotas = {};
      for (const formId of selectedFormIds) {
        const parsed = Math.floor(Number(formQuotaInputs[formId]));
        if (!Number.isFinite(parsed) || parsed < 1) {
          setErrorMsg('Tentukan kuota minimal 1 untuk setiap formulir yang dipilih.');
          return;
        }
        formQuotas[formId] = Math.min(1_000_000, parsed);
      }
    }

    setCreating(true);
    setErrorMsg(null);
    try {
      await createRecap({
        ownerId: profile.uid,
        ownerName: profile.name,
        title: recapTitle,
        selectedFormIds,
        recapBasis,
        formQuotas,
        ...(hasSelectedApprovementForm ? { approvalFilter } : {}),
      });
      setCreateModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat rekap.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRecap = async (recapId: string) => {
    if (!profile?.uid || deletingId) return;
    setDeletingId(recapId);
    setPageError(null);
    try {
      await deleteRecapRecord(recapId, profile.uid);
      setConfirmDeleteId(null);
      if (activeRecap?.id === recapId) {
        setActiveSelection(null);
      }
    } catch {
      setPageError('Gagal menghapus rekapan.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRespondShare = async (
    share: RecapShareRecord,
    decision: 'accepted' | 'declined',
  ) => {
    if (!profile || respondingShareId) return;
    setRespondingShareId(share.id);
    setPageError(null);
    try {
      await respondToRecapShare(share.id, profile.name, decision);
    } catch {
      setPageError('Gagal memproses konfirmasi rekap.');
    } finally {
      setRespondingShareId(null);
    }
  };

  const handleOpenSharedRecap = async (share: RecapShareRecord) => {
    if (openingShareId) return;
    setOpeningShareId(share.id);
    setPageError(null);
    try {
      const recapData = await getRecapById(share.recapId);
      if (!recapData) {
        setPageError('Rekap ini sudah tidak tersedia atau telah dihapus oleh pembuatnya.');
        return;
      }
      setActiveSelection({ recap: recapData, shareId: share.id });
    } catch {
      setPageError('Gagal membuka rekap yang dibagikan.');
    } finally {
      setOpeningShareId(null);
    }
  };

  const [pushingToFinance, setPushingToFinance] = useState(false);

  const handlePullActiveRecapToFinance = async (
    recap: RecapRecord,
    share?: RecapShareRecord,
  ) => {
    if (pushingToFinance) return;
    setPushingToFinance(true);
    setPageError(null);
    try {
      if (share) {
        const updatedShare = await updateRecapShareInFinance(share.id, true);
        setIncomingShares((curr) =>
          curr.map((s) => (s.id === updatedShare.id ? updatedShare : s)),
        );
        setActiveSelection((curr) =>
          curr && curr.shareId === share.id
            ? {
                ...curr,
                recap: {
                  ...curr.recap,
                  inFinance: true,
                  inFinanceAt: updatedShare.inFinanceAt,
                },
              }
            : curr,
        );
      } else {
        const updatedRecap = await updateRecapInFinance(recap.id, true);
        setRecaps((curr) =>
          curr.map((r) => (r.id === updatedRecap.id ? updatedRecap : r)),
        );
        setActiveSelection((curr) =>
          curr && !curr.shareId && curr.recap.id === recap.id
            ? { ...curr, recap: updatedRecap }
            : curr,
        );
      }
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : 'Gagal menarik rekapitulasi ke Keuangan.',
      );
    } finally {
      setPushingToFinance(false);
    }
  };

  if (activeRecap && profile) {
    const rawSubmissions = activeRecap.summaryData.submissions ?? [];
    const submissions = isRecipient && activeShareRecord
      ? filterSubmissionsForPartnerShare(rawSubmissions, activeShareRecord)
      : rawSubmissions;

    const isQuotaRecap =
      !isRecipient && activeRecap.summaryData.recapBasis === 'quota';
    const summaryData = {
      ...activeRecap.summaryData,
      ...(isRecipient ? { recapBasis: 'responses' as const } : {}),
      totalSubmissions: submissions.length,
      submissions,
      submissionsByForm: (() => {
        const breakdown: Record<
          string,
          { formTitle: string; count: number; quota?: number | null }
        > = {};
        for (const fId of activeRecap.selectedFormIds) {
          const existingEntry = activeRecap.summaryData.submissionsByForm[fId];
          const formTitle = existingEntry?.formTitle || 'Formulir';
          breakdown[fId] = {
            formTitle,
            count: submissions.filter((s) => s.formId === fId).length,
            ...(isQuotaRecap && existingEntry?.quota !== undefined
              ? { quota: existingEntry.quota }
              : {}),
          };
        }
        return breakdown;
      })(),
    };
    const totalQuotaValue = isQuotaRecap
      ? (summaryData.totalQuota ??
        Object.values(summaryData.submissionsByForm).reduce(
          (sum, item) => sum + Math.max(0, Number(item.quota ?? item.count) || 0),
          0,
        ))
      : 0;

    const formsBreakdown = Object.values(summaryData.submissionsByForm ?? {}).filter(
      (item) => !isRecipient || item.count > 0,
    );
    const activeRecapShares = ownedShares.filter(
      (s) => s.recapId === activeRecap.id,
    );

    return (
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveSelection(null);
                setConfirmDeleteId(null);
              }}
              aria-label="Kembali ke daftar rekap"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {!isRecipient && editingTitle ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveTitle();
                  }}
                  className="flex items-center gap-2 min-w-0"
                >
                  <input
                    ref={titleInputRef}
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        handleCancelEditTitle();
                      }
                    }}
                    onBlur={() => void handleSaveTitle()}
                    maxLength={150}
                    disabled={savingTitle}
                    aria-label="Edit judul rekap"
                    className="text-xl font-bold text-slate-900 bg-white border border-brand-400 rounded-lg px-2.5 py-0.5 min-w-0 w-full sm:w-80 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                  {savingTitle && (
                    <Loader2 className="w-4 h-4 text-brand-600 animate-spin shrink-0" />
                  )}
                </form>
              ) : (
                <h1 className="text-xl font-bold text-slate-900 truncate">
                  {isRecipient ? (
                    activeRecap.title
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartEditTitle}
                      title="Klik untuk edit judul"
                      aria-label={`Edit judul rekap: ${activeRecap.title}`}
                      className="inline-flex items-center gap-1.5 max-w-full text-left cursor-pointer group hover:text-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
                    >
                      <span className="truncate">{activeRecap.title}</span>
                      <Pencil
                        className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 shrink-0 transition-colors"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </h1>
              )}
              <p className="text-xs text-slate-500">
                Dibuat pada {formatIndonesianDateTime(activeRecap.createdAt)}
                {isRecipient && activeShareRecord
                  ? ` · Dibagikan oleh ${activeShareRecord.ownerName}`
                  : ''}
                {activeRecap.summaryData.hasApprovement &&
                activeRecap.summaryData.approvalFilter &&
                activeRecap.summaryData.approvalFilter !== 'all'
                  ? ` · Filter: ${RECAP_APPROVAL_FILTER_LABELS[activeRecap.summaryData.approvalFilter]}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {Boolean(
              isRecipient
                ? (activeShareRecord?.inFinance ?? activeRecap.inFinance)
                : activeRecap.inFinance,
            ) ? (
              <Link
                to={isRecipient ? '/finance' : `/finance?recapId=${encodeURIComponent(activeRecap.id)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Di Keuangan</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={pushingToFinance}
                onClick={() =>
                  void handlePullActiveRecapToFinance(
                    activeRecap,
                    isRecipient ? activeShareRecord : undefined,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {pushingToFinance ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wallet className="w-4 h-4 text-brand-600" />
                )}
                <span>Tarik ke Keuangan</span>
              </button>
            )}

            {!isRecipient && (
              <>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Bagikan</span>
                </button>

                {confirmDeleteId === activeRecap.id ? (
                  <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                    <span className="text-xs text-red-700">Hapus?</span>
                    <button
                      type="button"
                      disabled={deletingId === activeRecap.id}
                      onClick={() => void handleDeleteRecap(activeRecap.id)}
                      className="px-2 py-0.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                    >
                      Ya
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-0.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeRecap.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus Rekap</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {pageError && (
          <div
            role="alert"
            className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
            <div className="p-3 bg-brand-50 text-brand-600 rounded-xl">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                Total Formulir Direkap
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {summaryData.totalForms}
              </p>
            </div>
          </div>
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
            <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                {isQuotaRecap ? 'Total Kuota Direkap' : 'Total Seluruh Jawaban'}
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {isQuotaRecap ? totalQuotaValue : summaryData.totalSubmissions}
              </p>
            </div>
          </div>
        </div>

        {/* Forms Included Breakdown */}
        {formsBreakdown.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-4">
            <h2 className="text-sm font-semibold text-slate-900 mb-2.5">
              Formulir yang Direkap
            </h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {formsBreakdown.map((item, idx) => (
                <li
                  key={`${item.formTitle}-${idx}`}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <span className="text-slate-700 truncate">{item.formTitle}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {isQuotaRecap
                      ? `${item.quota ?? item.count} kuota (${item.count} respons)`
                      : `${item.count} jawaban`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Pure Data Summary Section with Team Filter & Export */}
        <RecapSummarySection
          recap={{ ...activeRecap, summaryData }}
          shareRecord={activeShareRecord}
          isRecipient={isRecipient}
          formsBreakdown={formsBreakdown}
          pdfWatermark={entitlement.limits.pdfWatermark}
        />

        {shareModalOpen && !isRecipient && (
          <ShareRecapModal
            recap={activeRecap}
            ownerId={profile.uid}
            ownerName={profile.name}
            existingShares={activeRecapShares}
            onClose={() => setShareModalOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Rekapitulasi
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gabungkan dan ringkas data dari beberapa formulir atau sheet sistem.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleOpenCreateModal()}
          className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors shadow-sm cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Rekap</span>
        </button>
      </div>

      {pageError && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {/* Pending Confirmation Notifications from Partners */}
      {pendingIncomingShares.length > 0 && (
        <section
          aria-labelledby="pending-recap-shares-heading"
          className="bg-brand-50/70 border border-brand-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-brand-900">
            <Bell className="w-4 h-4 text-brand-600 shrink-0" />
            <h2
              id="pending-recap-shares-heading"
              className="text-sm font-semibold"
            >
              Konfirmasi Rekap Dibagikan ({pendingIncomingShares.length})
            </h2>
          </div>

          <div className="divide-y divide-brand-200/70 bg-white border border-brand-200 rounded-xl">
            {pendingIncomingShares.map((share) => (
              <div
                key={share.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {share.recapTitle}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Dari {share.ownerName} · {share.totalForms} Formulir ·{' '}
                    {share.totalSubmissions} Jawaban ·{' '}
                    {formatIndonesianDateTime(share.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={respondingShareId === share.id}
                    onClick={() => void handleRespondShare(share, 'declined')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    disabled={respondingShareId === share.id}
                    onClick={() => void handleRespondShare(share, 'accepted')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {respondingShareId === share.id && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Terima</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Owned Recaps Section */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Rekap Saya</h2>

          {!loadingRecaps && recapBatchFilterOptions.groups.length > 0 && (
            <select
              value={effectiveRecapBatchFilter}
              onChange={(e) => setRecapBatchFilter(e.target.value)}
              aria-label="Filter rekap berdasarkan grup sheet"
              className="w-full sm:w-auto sm:min-w-[200px] max-w-xs px-3 py-1.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 cursor-pointer"
            >
              <option value="__all__">Semua Grup Sheet</option>
              {recapBatchFilterOptions.groups.map((group) => (
                <option key={group.groupId} value={group.groupId}>
                  {group.title}
                </option>
              ))}
              {recapBatchFilterOptions.hasNonBatchRecap && (
                <option value="__no_batch__">Tanpa Grup Sheet</option>
              )}
            </select>
          )}
        </div>

        {loadingRecaps ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
          </div>
        ) : recaps.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-8 shadow-xs">
            <div className="w-12 h-12 bg-brand-50 text-brand-600 rounded-full flex items-center justify-center mx-auto mb-3">
              <Calculator className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              Belum ada rekapan
            </h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              Buat rekapitulasi baru untuk menggabungkan jawaban dari beberapa formulir pilihan Anda.
            </p>
            {import.meta.env.DEV && acceptedIncomingShares.length === 0 && (
              <div className="pt-4">
                <button
                  type="button"
                  disabled={seedingDummy}
                  onClick={async () => {
                    if (seedingDummy) return;
                    setPageError(null);
                    setSeedingDummy(true);
                    try {
                      await seedDummyRecapFinance();
                      await refreshEntitlement();
                    } catch (err) {
                      setPageError(
                        err instanceof Error
                          ? err.message
                          : 'Gagal mengisi data dummy.',
                      );
                    } finally {
                      setSeedingDummy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {seedingDummy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Isi Data Dummy</span>
                </button>
              </div>
            )}
          </div>
        ) : filteredRecaps.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center">
            <p className="text-sm text-slate-500">
              Tidak ada rekap yang sesuai dengan filter grup sheet ini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredRecaps.map((recap) => {
              const sharedCount = shareCountByRecapId.get(recap.id) ?? 0;
              return (
                <div
                  key={recap.id}
                  onClick={() => setActiveSelection({ recap })}
                  className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs hover:border-brand-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 text-base line-clamp-1">
                        {recap.title}
                      </h3>
                      {confirmDeleteId === recap.id ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 shrink-0"
                        >
                          <button
                            type="button"
                            disabled={deletingId === recap.id}
                            onClick={() => void handleDeleteRecap(recap.id)}
                            className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(recap.id);
                          }}
                          aria-label={`Hapus ${recap.title}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Dibuat {formatIndonesianDateTime(recap.createdAt)}
                      {sharedCount > 0
                        ? ` · Dibagikan ke ${sharedCount} partner`
                        : ''}
                    </p>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="font-sans">
                        {recap.summaryData?.totalForms ?? 0} Formulir
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        {recap.summaryData?.recapBasis === 'quota'
                          ? `${recap.summaryData?.totalQuota ?? 0} Kuota`
                          : `${recap.summaryData?.totalSubmissions ?? 0} Jawaban`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 font-semibold text-brand-600">
                      <span>Lihat Detail</span>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Shared With Me Section ("Rekap Dibagikan") */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Rekap Dibagikan
        </h2>

        {loadingIncoming ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
          </div>
        ) : acceptedIncomingShares.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center">
            <p className="text-sm text-slate-500">
              Belum ada rekap yang dibagikan kepada Anda.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {acceptedIncomingShares.map((share) => (
              <div
                key={share.id}
                onClick={() => void handleOpenSharedRecap(share)}
                className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs hover:border-brand-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-900 text-base line-clamp-1">
                    {share.recapTitle}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dari {share.ownerName} ·{' '}
                    {formatIndonesianDateTime(
                      share.recapCreatedAt ?? share.createdAt,
                    )}
                  </p>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <span>{share.totalForms} Formulir</span>
                    <span aria-hidden="true">·</span>
                    <span>{share.totalSubmissions} Jawaban</span>
                  </div>
                  <div className="flex items-center gap-1 font-semibold text-brand-600">
                    {openingShareId === share.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <span>Lihat Detail</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Recap Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setCreateModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-lg md:max-w-3xl lg:max-w-4xl w-full border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 shrink-0">
              <h2 className="text-lg font-bold text-slate-900">
                Buat Rekapitulasi Baru
              </h2>
            </div>

            <form
              onSubmit={handleCreateRecapSubmit}
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-12 md:divide-x md:divide-slate-100">
                {/* Left Column: Pengaturan Rekap */}
                <div className="md:col-span-5 p-6 space-y-5 md:overflow-y-auto">
                  <div>
                    <label
                      htmlFor="recap-title-input"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Judul Rekap
                    </label>
                    <input
                      id="recap-title-input"
                      type="text"
                      value={recapTitle}
                      onChange={(e) => setRecapTitle(e.target.value)}
                      maxLength={150}
                      className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                      placeholder="Contoh: Rekap Penjualan Sheet 1-3"
                      required
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-700 mb-1.5">
                      Basis Perhitungan
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Basis perhitungan rekap"
                      className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={recapBasis === 'responses'}
                        onClick={() => {
                          setRecapBasis('responses');
                          setErrorMsg(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          recapBasis === 'responses'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Jumlah Respons
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={recapBasis === 'quota'}
                        onClick={() => {
                          setRecapBasis('quota');
                          setErrorMsg(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          recapBasis === 'quota'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Kuota Ditentukan
                      </button>
                    </div>
                  </div>

                  {hasSelectedApprovementForm && (
                    <div>
                      <label
                        htmlFor="recap-approval-filter-select"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Filter Status Review &amp; Approval
                      </label>
                      <select
                        id="recap-approval-filter-select"
                        value={approvalFilter}
                        onChange={(e) =>
                          setApprovalFilter(e.target.value as RecapApprovalFilter)
                        }
                        className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                      >
                        {(
                          Object.entries(RECAP_APPROVAL_FILTER_LABELS) as Array<
                            [RecapApprovalFilter, string]
                          >
                        ).map(([val, label]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {!loadingForms && userForms.length > 0 && (
                    <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeAlreadyRecapped}
                        onChange={(e) =>
                          handleIncludeAlreadyRecappedChange(e.target.checked)
                        }
                        className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                      />
                      <span>Sertakan formulir yang sudah pernah direkap</span>
                    </label>
                  )}

                  {errorMsg && (
                    <div className="p-3 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">
                      {errorMsg}
                    </div>
                  )}
                </div>

                {/* Right Column: Pilih Formulir */}
                <div className="md:col-span-7 p-6 pt-0 md:pt-6 flex flex-col min-h-[260px] md:min-h-0 md:overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        Pilih Formulir
                      </span>
                      <span className="text-slate-500 font-mono tabular-nums">
                        {selectedFormIds.length}/{maxFormsPerRecap}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {!loadingForms && createBatchGroups.groups.length > 0 && (
                        <select
                          value={createBatchFilter}
                          onChange={(e) => handleCreateBatchFilterChange(e.target.value)}
                          aria-label="Filter formulir berdasarkan grup sheet"
                          className="max-w-[180px] px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                        >
                          <option value="__all__">Semua Grup Sheet</option>
                          {createBatchGroups.groups.map((group) => (
                            <option key={group.groupId} value={group.groupId}>
                              {group.title} ({group.count})
                            </option>
                          ))}
                          {createBatchGroups.hasStandalone && (
                            <option value="__no_batch__">Tanpa Grup Sheet</option>
                          )}
                        </select>
                      )}

                      {!loadingForms && filteredCreateForms.length > 0 && (
                        <button
                          type="button"
                          onClick={handleToggleAllVisibleForms}
                          className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {filteredCreateForms.every((f) =>
                            selectedFormIds.includes(f.id),
                          )
                            ? 'Kosongkan'
                            : 'Pilih semua'}
                        </button>
                      )}
                    </div>
                  </div>

                  {loadingForms ? (
                    <div className="flex-1 flex items-center justify-center py-10">
                      <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
                    </div>
                  ) : userForms.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center border border-slate-200 rounded-xl p-6 text-center">
                      <p className="text-xs text-slate-500">
                        Belum ada formulir berstatus Published atau Closed untuk direkap.
                      </p>
                    </div>
                  ) : availableCreateForms.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center border border-slate-200 rounded-xl p-6 text-center">
                      <p className="text-xs text-slate-500">
                        Semua formulir Published dan Closed sudah pernah direkap. Centang opsi di samping untuk menyertakannya kembali.
                      </p>
                    </div>
                  ) : filteredCreateForms.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center border border-slate-200 rounded-xl p-6 text-center">
                      <p className="text-xs text-slate-500">
                        Tidak ada formulir pada filter grup sheet ini.
                      </p>
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 max-h-72 md:max-h-none overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                      {filteredCreateForms.map((form) => {
                        const isSelected = selectedFormIds.includes(form.id);
                        const hasQuota =
                          typeof form.responseLimit === 'number' &&
                          form.responseLimit >= 1;
                        return (
                          <div
                            key={form.id}
                            onClick={() => handleToggleForm(form.id)}
                            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-brand-50/70 text-brand-950'
                                : 'bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-brand-600 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-medium truncate">
                                  {form.title}
                                </p>
                                <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums">
                                  {form.status} · {form.responseCount}
                                  {hasQuota ? `/${form.responseLimit}` : ''} jawaban
                                  {form.batchNumber
                                    ? ` · Sheet ${form.batchNumber}`
                                    : ''}
                                </p>
                              </div>
                            </div>

                            {recapBasis === 'quota' && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0"
                              >
                                <input
                                  type="number"
                                  min={1}
                                  max={1000000}
                                  value={formQuotaInputs[form.id] ?? ''}
                                  onChange={(e) => {
                                    setErrorMsg(null);
                                    setFormQuotaInputs((prev) => ({
                                      ...prev,
                                      [form.id]: e.target.value,
                                    }));
                                  }}
                                  placeholder="Kuota"
                                  aria-label={`Kuota untuk ${form.title}`}
                                  className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating || selectedFormIds.length === 0}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Buat Rekap</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />
    </div>
  );
}
