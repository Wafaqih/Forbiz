import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  List,
  Loader2,
  Pencil,
  Plus,
  Share2,
  Square,
  Table2,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { CustomWatermarkModal } from '@/src/components/CustomWatermarkEditor';
import { SuccessToast, type SuccessToastItem } from '@/src/components/SuccessToast';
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
  type PdfWatermarkConfig,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  RecapPivotView,
  type PivotExportSnapshot,
} from '@/src/features/recap/RecapPivotView';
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
import type {
  CustomConditionDefinition,
  CustomConditionTone,
  FormSummary,
} from '@/src/types/form';
import type {
  RecapApprovalFilter,
  RecapBasis,
  RecapConditionFilterMode,
  RecapRecord,
  RecapShareRecord,
} from '@/src/types/recap';
import type { UserProfile } from '@/src/types/user';
import {
  CUSTOM_CONDITION_UNASSIGNED_KEY,
  formatRecapConditionFilterSummary,
  getCustomConditionToneMeta,
} from '@/src/utils/customCondition';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { exportPivotToPdf, exportRecapToPdf } from '@/src/utils/recapPdfExport';
import {
  exportPivotToSpreadsheet,
  exportRecapToSpreadsheet,
} from '@/src/utils/recapSpreadsheetExport';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

const SUMMARY_GROUP_OPTIONS = [
  { value: '__formTitle__', label: 'Formulir' },
  { value: '__userName__', label: 'Pengguna' },
  { value: '__teamName__', label: 'Tim' },
] as const;

const APPROVAL_GROUP_OPTION = {
  value: '__approvalStatus__',
  label: 'Status Review & Approval',
} as const;

const STAGE_PROGRESS_GROUP_OPTION = {
  value: '__stageProgress__',
  label: 'Progres Halaman',
} as const;

const CUSTOM_CONDITION_GROUP_OPTION = {
  value: '__customCondition__',
  label: 'Kondisi Kustom',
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
  allowCustomPdfWatermark: boolean;
  customWatermarkConfig?: PdfWatermarkConfig | null;
  onRequestCleanPdfUpgrade?: () => void;
  onOpenCustomWatermarkModal?: () => void;
}

function RecapSummarySection({
  recap,
  shareRecord,
  isRecipient,
  formsBreakdown,
  pdfWatermark,
  allowCustomPdfWatermark,
  customWatermarkConfig,
  onRequestCleanPdfUpgrade,
  onOpenCustomWatermarkModal,
}: RecapSummarySectionProps) {
  const submissions = recap.summaryData.submissions ?? [];
  const isQuotaMode = !isRecipient && recap.summaryData.recapBasis === 'quota';
  const defaultGroupBy = isQuotaMode ? '__formTitle__' : '__userName__';
  const hasApprovement = Boolean(recap.summaryData.hasApprovement);
  const hasStagedForms =
    Boolean(recap.summaryData.hasStagedForms) ||
    submissions.some((s) => Boolean(s.stageProgress && s.stageProgress.totalStages > 1));
  const hasCustomConditions =
    !isRecipient &&
    (Boolean(recap.summaryData.hasCustomConditions) ||
      submissions.some((s) => Boolean(s.customConditionId)));
  const options = useMemo(
    () => [
      ...SUMMARY_GROUP_OPTIONS,
      ...(hasApprovement ? [APPROVAL_GROUP_OPTION] : []),
      ...(hasStagedForms ? [STAGE_PROGRESS_GROUP_OPTION] : []),
      ...(hasCustomConditions ? [CUSTOM_CONDITION_GROUP_OPTION] : []),
    ],
    [hasApprovement, hasCustomConditions, hasStagedForms],
  );

  const conditionToneById = useMemo(() => {
    const map = new Map<string, CustomConditionTone>();
    if (!hasCustomConditions) return map;
    for (const s of submissions) {
      if (s.customConditionId && s.customConditionTone && !map.has(s.customConditionId)) {
        map.set(s.customConditionId, s.customConditionTone);
      }
    }
    return map;
  }, [hasCustomConditions, submissions]);

  const [viewMode, setViewMode] = useState<'summary' | 'pivot'>('summary');
  const [pivotExportSnapshot, setPivotExportSnapshot] =
    useState<PivotExportSnapshot | null>(null);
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
      setViewMode('summary');
      setPivotExportSnapshot(null);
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
    stageTierOptions,
    conditionOptions,
    hasActiveFilter,
    filteredSubmissions,
    filterLabel: teamFilterLabel,
  } = useRecapFilterData(
    submissions,
    recap.summaryData.submissionsByForm,
    activeGroupBy,
    filterState,
    { includeCustomConditions: hasCustomConditions },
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
      supportingText: row.supportingText,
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
      if (viewMode === 'pivot' && pivotExportSnapshot) {
        await exportPivotToPdf({
          title: recap.title,
          createdAtText: formatIndonesianDateTime(recap.createdAt),
          ownerName: isRecipient ? shareRecord?.ownerName : undefined,
          slicerSummary: pivotExportSnapshot.slicerSummary,
          matrix: pivotExportSnapshot.matrix,
          watermark: pdfWatermark,
          allowCustomWatermark: allowCustomPdfWatermark,
          customWatermark: customWatermarkConfig ?? null,
        });
      } else {
        await exportRecapToPdf({
          ...buildPureExportInput(),
          watermark: pdfWatermark,
          allowCustomWatermark: allowCustomPdfWatermark,
          customWatermark: customWatermarkConfig ?? null,
        });
      }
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
      if (viewMode === 'pivot' && pivotExportSnapshot) {
        exportPivotToSpreadsheet(
          {
            title: recap.title,
            createdAtText: formatIndonesianDateTime(recap.createdAt),
            ownerName: isRecipient ? shareRecord?.ownerName : undefined,
            slicerSummary: pivotExportSnapshot.slicerSummary,
            aggregation: pivotExportSnapshot.aggregation,
            matrix: pivotExportSnapshot.matrix,
          },
          'xlsx',
        );
      } else {
        exportRecapToSpreadsheet(buildPureExportInput(), 'xlsx');
      }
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
      if (viewMode === 'pivot' && pivotExportSnapshot) {
        exportPivotToSpreadsheet(
          {
            title: recap.title,
            createdAtText: formatIndonesianDateTime(recap.createdAt),
            ownerName: isRecipient ? shareRecord?.ownerName : undefined,
            slicerSummary: pivotExportSnapshot.slicerSummary,
            aggregation: pivotExportSnapshot.aggregation,
            matrix: pivotExportSnapshot.matrix,
          },
          'csv',
        );
      } else {
        exportRecapToSpreadsheet(buildPureExportInput(), 'csv');
      }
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
    <section className="fb-finance-surface border border-slate-200/80 rounded-3xl">
      <div className="p-5 sm:p-6 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              {viewMode === 'pivot' ? (
                <Table2 className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </span>
            <h2 className="text-base font-semibold text-slate-900">
              {viewMode === 'pivot' ? 'Tabel Pivot' : 'Ringkasan'}
            </h2>
          </div>

          {/* Mode Tampilan: Ringkasan vs Tabel Pivot */}
          <div
            role="tablist"
            aria-label="Mode tampilan rekapitulasi"
            className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'summary'}
              onClick={() => setViewMode('summary')}
              className={`inline-flex items-center gap-1.5 px-3 min-h-9 sm:min-h-8 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'summary'
                  ? 'bg-white text-brand-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span>Ringkasan</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'pivot'}
              onClick={() => setViewMode('pivot')}
              className={`inline-flex items-center gap-1.5 px-3 min-h-9 sm:min-h-8 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'pivot'
                  ? 'bg-white text-brand-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span>Tabel Pivot</span>
            </button>
          </div>

          <div className="relative">
            <button
              type="button"
              disabled={isAnyExporting}
              onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
              className="min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isAnyExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-brand-600" />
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
                <div className="absolute left-0 mt-1.5 w-48 bg-white rounded-2xl shadow-lg border border-slate-200 py-1.5 z-30 text-xs text-slate-700 fb-modal-panel">
                  <button
                    type="button"
                    onClick={() => void handleExportPdf()}
                    className="w-full text-left px-3.5 py-2.5 sm:py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileDown className="w-4 h-4 text-rose-600" />
                    <span>Export ke PDF (.pdf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    className="w-full text-left px-3.5 py-2.5 sm:py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>Export ke Excel (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full text-left px-3.5 py-2.5 sm:py-2 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer font-medium text-slate-800"
                  >
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>Export ke CSV (.csv)</span>
                  </button>
                  {allowCustomPdfWatermark && onOpenCustomWatermarkModal ? (
                    <button
                      type="button"
                      onClick={() => {
                        setExportDropdownOpen(false);
                        onOpenCustomWatermarkModal();
                      }}
                      className="w-full text-left px-3.5 py-2 border-t border-slate-100 mt-1 pt-2 hover:bg-brand-50/70 text-xs font-medium text-brand-700 cursor-pointer"
                    >
                      Atur Watermark &amp; Logo PDF
                    </button>
                  ) : (
                    pdfWatermark &&
                    onRequestCleanPdfUpgrade && (
                      <button
                        type="button"
                        onClick={() => {
                          setExportDropdownOpen(false);
                          onRequestCleanPdfUpgrade();
                        }}
                        className="w-full text-left px-3.5 py-2 border-t border-slate-100 mt-1 pt-2 hover:bg-brand-50/70 text-xs font-medium text-brand-700 cursor-pointer"
                      >
                        Custom Logo PDF (Pro / Ketengan)
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {viewMode === 'summary' && (
          <RecapGroupFilterControls
            activeGroupBy={activeGroupBy}
            hasApprovement={hasApprovement}
            hasStagedForms={hasStagedForms}
            hasCustomConditions={hasCustomConditions}
            showTabLabels
            onChangeGroupBy={(next) => setGroupBy(next)}
            filterState={filterState}
            onChangeFilterState={setFilterState}
            teamOptions={teamOptions}
            userOptions={userOptions}
            formOptions={formOptions}
            stageTierOptions={stageTierOptions}
            conditionOptions={conditionOptions}
            hasActiveFilter={hasActiveFilter}
            filterLabel={teamFilterLabel}
          />
        )}
      </div>

      {summaryError && (
        <div
          role="alert"
          className="mx-5 mt-4 flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{summaryError}</span>
        </div>
      )}

      {viewMode === 'pivot' ? (
        <RecapPivotView
          submissions={submissions}
          hasApprovement={hasApprovement}
          hasStagedForms={hasStagedForms}
          hasCustomConditions={hasCustomConditions}
          isRecipient={isRecipient}
          isQuotaMode={isQuotaMode}
          contextKey={contextKey}
          onExportSnapshotChange={setPivotExportSnapshot}
        />
      ) : (
        <div className="md:max-h-[32rem] md:overflow-y-auto rounded-b-3xl overflow-x-hidden">
          {summary.rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Tidak ada data yang cocok dengan filter yang dipilih.
            </p>
          ) : (
            <>
              {/* Mobile Cards View (< md) */}
              <div className="md:hidden">
                <div className="divide-y divide-slate-100">
                  {summary.rows.map((row) => {
                    const condTone =
                      activeGroupBy === '__customCondition__'
                        ? conditionToneById.get(row.key)
                        : undefined;
                    return (
                      <div
                        key={row.key}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-flex items-center gap-2 text-sm font-medium truncate max-w-full ${
                              row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                            }`}
                          >
                            {condTone && (
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  getCustomConditionToneMeta(condTone).dotClass
                                }`}
                              />
                            )}
                            <span className="truncate">{row.label}</span>
                          </span>
                          {row.supportingText && (
                            <span className="block text-xs text-slate-500 mt-0.5 truncate">
                              {row.supportingText}
                            </span>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-sm text-slate-900 shrink-0">
                          {row.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="p-4 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-slate-700 tabular-nums">
                    Total ({summary.rows.length} kelompok)
                  </span>
                  <span className="font-mono tabular-nums font-bold text-sm text-slate-900">
                    {summary.totalMatches}
                  </span>
                </div>
              </div>

              {/* Desktop Table View (>= md) */}
              <table className="hidden md:table w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                  <tr className="text-xs font-medium text-slate-600">
                    <th className="py-3 px-5">{activeLabel}</th>
                    <th className="py-3 px-5 text-right whitespace-nowrap w-32">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {summary.rows.map((row) => {
                    const condTone =
                      activeGroupBy === '__customCondition__'
                        ? conditionToneById.get(row.key)
                        : undefined;
                    return (
                      <tr
                        key={row.key}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td
                          className={`py-3 px-5 ${
                            row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            {condTone && (
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  getCustomConditionToneMeta(condTone).dotClass
                                }`}
                              />
                            )}
                            <span>{row.label}</span>
                          </span>
                          {row.supportingText && (
                            <span className="block text-xs text-slate-500 mt-0.5">
                              {row.supportingText}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-slate-900">
                          {row.count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50/80 border-t border-slate-200 text-sm">
                  <tr>
                    <td className="py-3 px-5 font-medium text-slate-700">
                      Total ({summary.rows.length} kelompok)
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {summary.totalMatches}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function RecapPage() {
  const {
    profile,
    entitlement,
    refreshEntitlement,
    applyEntitlementUpdate,
    openAuthPrompt,
  } = useAuth();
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
  const [upgradeInitialTab, setUpgradeInitialTab] =
    useState<'pass' | 'payg'>('pass');
  const [upgradeInitialPaygItem, setUpgradeInitialPaygItem] = useState<
    import('@/src/config/plans').PaygItemId | undefined
  >(undefined);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<SuccessToastItem | null>(null);
  const toastIdRef = useRef(0);
  const showSuccessToast = (message: string) => {
    toastIdRef.current += 1;
    setSuccessToast({ id: toastIdRef.current, message });
  };

  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => {
      setSuccessToast(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  const [recapTitle, setRecapTitle] = useState('');
  const [recapBasis, setRecapBasis] = useState<RecapBasis>('responses');
  const [approvalFilter, setApprovalFilter] = useState<RecapApprovalFilter>('all');
  const [conditionFilterMode, setConditionFilterMode] =
    useState<RecapConditionFilterMode>('all');
  const [selectedConditionIds, setSelectedConditionIds] = useState<string[]>([]);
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
  const createModalRef = useRef<HTMLDivElement>(null);
  const createModalTitleId = useId();

  useModalFocusTrap(createModalOpen, createModalRef, () => {
    if (!creating) setCreateModalOpen(false);
  });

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
      selectedFormIds.some((id) => {
        const form = userForms.find((f) => f.id === id);
        return Boolean(form?.approvementEnabled || form?.hasStageApprovement);
      }),
    [selectedFormIds, userForms],
  );

  const availableCreateConditions = useMemo<CustomConditionDefinition[]>(() => {
    const map = new Map<string, CustomConditionDefinition>();
    for (const id of selectedFormIds) {
      const form = userForms.find((f) => f.id === id);
      for (const cond of form?.customConditions ?? []) {
        if (!map.has(cond.id)) {
          map.set(cond.id, cond);
        }
      }
    }
    return Array.from(map.values());
  }, [selectedFormIds, userForms]);

  const effectiveSelectedConditionIds = useMemo(() => {
    const validSet = new Set(availableCreateConditions.map((c) => c.id));
    validSet.add(CUSTOM_CONDITION_UNASSIGNED_KEY);
    return selectedConditionIds.filter((id) => validSet.has(id));
  }, [availableCreateConditions, selectedConditionIds]);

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
      setUpgradeInitialTab('pass');
      setUpgradeInitialPaygItem(undefined);
      setUpgradeReason(
        'Fitur Rekapitulasi tersedia mulai paket Plus.',
      );
      setUpgradeModalOpen(true);
      return;
    }
    if (maxRecaps !== null && recaps.length >= maxRecaps) {
      const currentPlan = PLAN_DEFINITIONS[activeEntitlement.effectiveTier];
      const nextTier = getNextUpgradeTier(activeEntitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      setUpgradeInitialTier(nextTier);
      setUpgradeInitialTab('pass');
      setUpgradeInitialPaygItem(undefined);
      setUpgradeReason(
        `Batas maksimal ${maxRecaps} rekap pada ${currentPlan.name} telah tercapai. Aktifkan ${nextPlan.name} untuk kapasitas rekap lebih besar.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setRecapTitle('Rekapitulasi ' + new Date().toLocaleDateString('id-ID'));
    setRecapBasis('responses');
    setApprovalFilter('all');
    setConditionFilterMode('all');
    setSelectedConditionIds([]);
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

    if (
      availableCreateConditions.length > 0 &&
      conditionFilterMode !== 'all' &&
      effectiveSelectedConditionIds.length === 0
    ) {
      setErrorMsg(
        'Pilih minimal satu kondisi kustom untuk menerapkan filter rekapitulasi.',
      );
      return;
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
        ...(availableCreateConditions.length > 0 &&
        conditionFilterMode !== 'all' &&
        effectiveSelectedConditionIds.length > 0
          ? {
              conditionFilter: {
                mode: conditionFilterMode,
                conditionIds: effectiveSelectedConditionIds,
              },
            }
          : {}),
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

  const sharedBillingModals = (
    <>
      <CustomWatermarkModal
        open={watermarkModalOpen}
        allowCustomPdfWatermark={entitlement.limits.allowCustomPdfWatermark}
        config={entitlement.pdfWatermarkConfig}
        onSaved={(next) => {
          applyEntitlementUpdate(next);
          showSuccessToast('Pengaturan watermark PDF berhasil disimpan.');
        }}
        onRequestUpgrade={() => {
          setWatermarkModalOpen(false);
          setUpgradeInitialTier('creator');
          setUpgradeInitialTab('payg');
          setUpgradeInitialPaygItem('custom_pdf_logo_30d');
          setUpgradeReason(
            'Fitur Custom Logo & Watermark PDF tersedia mulai Pro, Business, atau Ketengan Custom Logo PDF.',
          );
          setUpgradeModalOpen(true);
        }}
        onClose={() => setWatermarkModalOpen(false)}
      />

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        initialTab={upgradeInitialTab}
        initialPaygItem={upgradeInitialPaygItem}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
          setUpgradeInitialTab('pass');
          setUpgradeInitialPaygItem(undefined);
        }}
      />

      <SuccessToast
        toast={successToast}
        onDismiss={() => setSuccessToast(null)}
      />
    </>
  );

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
      <>
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
        <div className="max-w-5xl mx-auto relative z-10 space-y-6 fb-panel-enter">
          {/* Header */}
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveSelection(null);
                  setConfirmDeleteId(null);
                }}
                aria-label="Kembali ke daftar rekap"
                className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 text-slate-600 hover:text-slate-900 bg-slate-100/80 hover:bg-slate-200/80 rounded-full transition-colors cursor-pointer shrink-0"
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
                      className="text-xl sm:text-2xl font-bold text-slate-900 bg-white border border-brand-400 rounded-xl px-3 py-1 min-w-0 w-full sm:w-80 focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                    {savingTitle && (
                      <Loader2 className="w-4 h-4 text-brand-600 animate-spin shrink-0" />
                    )}
                  </form>
                ) : (
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                    {isRecipient ? (
                      activeRecap.title
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartEditTitle}
                        title="Klik untuk edit judul"
                        aria-label={`Edit judul rekap: ${activeRecap.title}`}
                        className="inline-flex items-center gap-2 max-w-full text-left cursor-pointer group hover:text-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-lg"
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
                <p className="text-xs text-slate-500 mt-0.5">
                  Dibuat pada {formatIndonesianDateTime(activeRecap.createdAt)}
                  {isRecipient && activeShareRecord
                    ? ` · Dibagikan oleh ${activeShareRecord.ownerName}`
                    : ''}
                  {activeRecap.summaryData.hasApprovement &&
                  activeRecap.summaryData.approvalFilter &&
                  activeRecap.summaryData.approvalFilter !== 'all'
                    ? ` · Filter: ${RECAP_APPROVAL_FILTER_LABELS[activeRecap.summaryData.approvalFilter]}`
                    : ''}
                  {!isRecipient &&
                  activeRecap.summaryData.conditionFilter &&
                  (() => {
                    const labelMap = new Map<string, string>();
                    for (const fId of activeRecap.selectedFormIds) {
                      const form = ownerForms.find((f) => f.id === fId);
                      for (const cond of form?.customConditions ?? []) {
                        labelMap.set(cond.id, cond.label);
                      }
                    }
                    for (const s of activeRecap.summaryData.submissions ?? []) {
                      if (s.customConditionId && s.customConditionLabel) {
                        labelMap.set(s.customConditionId, s.customConditionLabel);
                      }
                    }
                    const condSummary = formatRecapConditionFilterSummary(
                      activeRecap.summaryData.conditionFilter,
                      labelMap,
                    );
                    return condSummary ? ` · ${condSummary}` : '';
                  })()}
                  {activeRecap.summaryData.hasStagedForms
                    ? ' · Multi-Halaman Submit'
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
              {Boolean(
                isRecipient
                  ? (activeShareRecord?.inFinance ?? activeRecap.inFinance)
                  : activeRecap.inFinance,
              ) ? (
                <Link
                  to={
                    isRecipient
                      ? '/finance'
                      : `/finance?recapId=${encodeURIComponent(activeRecap.id)}`
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 hover:bg-emerald-100 rounded-full transition-colors whitespace-nowrap"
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
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  {pushingToFinance ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wallet className="w-3.5 h-3.5 text-brand-600" />
                  )}
                  <span>Tarik ke Keuangan</span>
                </button>
              )}

              {!isRecipient && (
                <>
                  <button
                    type="button"
                    onClick={() => setShareModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Bagikan</span>
                  </button>

                  {confirmDeleteId === activeRecap.id ? (
                    <div className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 bg-red-50 border border-red-200 rounded-full px-3 py-1">
                      <span className="text-xs font-medium text-red-700">Hapus?</span>
                      <button
                        type="button"
                        disabled={deletingId === activeRecap.id}
                        onClick={() => void handleDeleteRecap(activeRecap.id)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full cursor-pointer disabled:opacity-50"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-full cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(activeRecap.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200/70 hover:bg-red-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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
              className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{pageError}</span>
            </div>
          )}

          {/* Summary Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="fb-finance-surface p-5 sm:p-6 rounded-3xl border border-slate-200/80 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Total Formulir Direkap
                </p>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {summaryData.totalForms}
                </p>
              </div>
            </div>
            <div className="fb-finance-surface p-5 sm:p-6 rounded-3xl border border-slate-200/80 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  {isQuotaRecap ? 'Total Kuota Direkap' : 'Total Seluruh Jawaban'}
                </p>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {isQuotaRecap ? totalQuotaValue : summaryData.totalSubmissions}
                </p>
              </div>
            </div>
          </div>

          {/* Forms Included Breakdown */}
          {formsBreakdown.length > 0 && (
            <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                  <Calculator className="w-4 h-4" />
                </span>
                <h2 className="text-base font-semibold text-slate-900">
                  Formulir yang Direkap
                </h2>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {formsBreakdown.map((item, idx) => (
                  <li
                    key={`${item.formTitle}-${idx}`}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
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
            allowCustomPdfWatermark={entitlement.limits.allowCustomPdfWatermark}
            customWatermarkConfig={entitlement.pdfWatermarkConfig ?? null}
            onOpenCustomWatermarkModal={() => setWatermarkModalOpen(true)}
            onRequestCleanPdfUpgrade={() => {
              setUpgradeInitialTier('creator');
              setUpgradeInitialTab('payg');
              setUpgradeInitialPaygItem('custom_pdf_logo_30d');
              setUpgradeReason(
                'Fitur Custom Logo & Watermark PDF tersedia mulai Pro, Business, atau Ketengan Custom Logo PDF.',
              );
              setUpgradeModalOpen(true);
            }}
          />
        </div>
      </div>

      {shareModalOpen && !isRecipient && (
        <ShareRecapModal
          recap={activeRecap}
          ownerId={profile.uid}
          ownerName={profile.name}
          existingShares={activeRecapShares}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {sharedBillingModals}
      </>
    );
  }

  const totalCombinedRecapCount = recaps.length + acceptedIncomingShares.length;
  const totalInFinanceCount =
    recaps.filter((r) => Boolean(r.inFinance)).length +
    acceptedIncomingShares.filter((s) => Boolean(s.inFinance)).length;

  return (
    <>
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
                <Calculator className="w-6 h-6" />
              </div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Rekapitulasi
              </h1>
            </div>
            <p className="mt-3 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Gabungkan dan ringkas data dari beberapa formulir atau sheet sistem.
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
                <Calculator className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {pageError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}

        {/* Dominant Blue Gradient Highlight Card when populated */}
        {!loadingRecaps && !loadingIncoming && totalCombinedRecapCount > 0 && (
          <section className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden">
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              className="pointer-events-none select-none absolute -right-4 -bottom-6 w-56 sm:w-72 h-auto text-white opacity-[0.09]"
            >
              <circle cx="210" cy="140" r="110" fill="currentColor" />
              <circle cx="135" cy="165" r="72" fill="currentColor" />
            </svg>

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="min-w-0 space-y-3">
                <div className="inline-flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                    <Calculator className="w-5 h-5 text-white" />
                  </span>
                  <span className="text-sm font-semibold text-white/95">
                    Ringkasan Rekapitulasi
                  </span>
                </div>

                <div>
                  <p className="text-3xl sm:text-[40px] leading-tight font-bold font-display tracking-tight tabular-nums text-white">
                    {totalCombinedRecapCount} Total Rekap
                  </p>
                  <p className="mt-1.5 text-xs sm:text-sm text-blue-50/90 leading-relaxed tabular-nums">
                    {recaps.length} rekap saya
                    {entitlement.limits.maxRecaps !== null && entitlement.limits.maxRecaps > 0
                      ? ` (kuota ${recaps.length}/${entitlement.limits.maxRecaps})`
                      : ''}
                    {' · '}
                    {acceptedIncomingShares.length} dibagikan ke Anda
                    {totalInFinanceCount > 0
                      ? ` · ${totalInFinanceCount} di Keuangan`
                      : ''}
                    {pendingIncomingShares.length > 0
                      ? ` · ${pendingIncomingShares.length} menunggu konfirmasi`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleOpenCreateModal()}
                  className="fb-highlight-pill-cta inline-flex items-center justify-center gap-1.5 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Rekap</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Pending Confirmation Notifications from Partners */}
        {pendingIncomingShares.length > 0 && (
          <section
            aria-labelledby="pending-recap-shares-heading"
            className="fb-finance-surface border border-brand-200/80 rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              <h2
                id="pending-recap-shares-heading"
                className="text-base font-semibold text-slate-900"
              >
                Konfirmasi Rekap Dibagikan ({pendingIncomingShares.length})
              </h2>
            </div>

            <div className="divide-y divide-slate-100 bg-slate-50/70 border border-slate-200/80 rounded-2xl overflow-hidden">
              {pendingIncomingShares.map((share) => (
                <div
                  key={share.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {share.recapTitle}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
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
                      className="min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={respondingShareId === share.id}
                      onClick={() => void handleRespondShare(share, 'accepted')}
                      className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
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
        <section className="space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                Rekap Saya
              </h2>
              {!loadingRecaps && filteredRecaps.length > 0 && (
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  ({filteredRecaps.length})
                </span>
              )}
            </div>

            {!loadingRecaps && recapBatchFilterOptions.groups.length > 0 && (
              <select
                value={effectiveRecapBatchFilter}
                onChange={(e) => setRecapBatchFilter(e.target.value)}
                aria-label="Filter rekap berdasarkan grup sheet"
                className="w-full sm:w-auto sm:min-w-[210px] max-w-xs min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-medium text-slate-800 fb-finance-surface border border-slate-200/80 rounded-full focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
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
            <div className="space-y-5" aria-label="Memuat rekapitulasi">
              <div className="h-44 rounded-[26px] bg-brand-100/70 border border-brand-200/60 animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="fb-finance-surface rounded-3xl border border-slate-200/80 p-5 space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="h-5 w-48 bg-slate-100 rounded-lg animate-pulse" />
                      <div className="h-3.5 w-36 bg-slate-100 rounded animate-pulse" />
                    </div>
                    <div className="h-3.5 w-52 bg-slate-100 rounded animate-pulse" />
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <div className="h-8 w-24 bg-slate-100 rounded-full animate-pulse" />
                      <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : recaps.length === 0 ? (
            <div className="fb-finance-surface rounded-[28px] border border-slate-200/80 p-7 sm:p-11 text-center space-y-5">
              <div className="w-14 h-14 bg-brand-50 border border-brand-100 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
                <Calculator className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                  Belum ada rekapan
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                  {entitlement.limits.maxRecaps === 0
                    ? 'Fitur Rekapitulasi tersedia mulai paket Plus untuk menggabungkan jawaban beberapa formulir menjadi satu ringkasan.'
                    : 'Buat rekapitulasi baru untuk menggabungkan jawaban dari beberapa formulir pilihan Anda.'}
                </p>
              </div>
              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 max-w-md mx-auto sm:max-w-none">
                <button
                  type="button"
                  onClick={() => void handleOpenCreateModal()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Rekap</span>
                </button>
                {import.meta.env.DEV && acceptedIncomingShares.length === 0 && (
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
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-60 rounded-full transition-colors cursor-pointer"
                  >
                    {seedingDummy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Isi Data Dummy</span>
                  </button>
                )}
              </div>
            </div>
          ) : filteredRecaps.length === 0 ? (
            <div className="fb-finance-surface rounded-3xl border border-slate-200/80 p-8 text-center">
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
                    className="fb-finance-surface rounded-3xl border border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSelection({ recap })}
                      className="w-full text-left p-5 sm:p-6 pb-4 cursor-pointer flex-1 flex flex-col justify-between gap-3.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2.5">
                          <h3 className="font-semibold text-base text-slate-900 line-clamp-1">
                            {recap.title}
                          </h3>
                          {recap.inFinance && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap pt-0.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Di Keuangan
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          Dibuat {formatIndonesianDateTime(recap.createdAt)}
                          {sharedCount > 0
                            ? ` · Dibagikan ke ${sharedCount} partner`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 font-mono tabular-nums text-xs text-slate-600 truncate">
                        <span className="font-sans">
                          {recap.summaryData?.totalForms ?? 0} Formulir
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans">
                          {recap.summaryData?.recapBasis === 'quota'
                            ? `${recap.summaryData?.totalQuota ?? 0} Kuota`
                            : `${recap.summaryData?.totalSubmissions ?? 0} Jawaban`}
                        </span>
                        {recap.summaryData?.conditionFilter &&
                          recap.summaryData.conditionFilter.mode !== 'all' &&
                          recap.summaryData.conditionFilter.conditionIds.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans text-brand-700 font-medium truncate">
                                Filter Kondisi
                              </span>
                            </>
                          )}
                      </div>
                    </button>

                    <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                      {confirmDeleteId === recap.id ? (
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={deletingId === recap.id}
                            onClick={() => void handleDeleteRecap(recap.id)}
                            className="min-h-9 px-3 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full cursor-pointer disabled:opacity-50"
                          >
                            {deletingId === recap.id ? 'Menghapus...' : 'Ya, Hapus'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-9 px-3 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-full cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(recap.id)}
                          aria-label={`Hapus ${recap.title}`}
                          className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3.5 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:text-red-600 hover:bg-red-50 hover:border-red-200 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setActiveSelection({ recap })}
                        className="inline-flex items-center gap-1 min-h-11 sm:min-h-9 font-semibold text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap shrink-0 py-1.5"
                      >
                        <span>Lihat Detail</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Shared With Me Section ("Rekap Dibagikan") */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
              Rekap Dibagikan
            </h2>
            {!loadingIncoming && acceptedIncomingShares.length > 0 && (
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {acceptedIncomingShares.length} rekap
              </span>
            )}
          </div>

          {loadingIncoming ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Memuat rekap dibagikan">
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="fb-finance-surface rounded-3xl border border-slate-200/80 p-5 space-y-4"
                >
                  <div className="space-y-2">
                    <div className="h-5 w-44 bg-slate-100 rounded-lg animate-pulse" />
                    <div className="h-3.5 w-32 bg-slate-100 rounded animate-pulse" />
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
                    <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : acceptedIncomingShares.length === 0 ? (
            <div className="fb-finance-surface rounded-3xl border border-slate-200/80 p-8 text-center">
              <p className="text-sm text-slate-500">
                Belum ada rekap yang dibagikan kepada Anda.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {acceptedIncomingShares.map((share) => (
                <button
                  key={share.id}
                  type="button"
                  onClick={() => void handleOpenSharedRecap(share)}
                  className="fb-finance-surface text-left rounded-3xl border border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none cursor-pointer flex flex-col justify-between"
                >
                  <div className="p-5 sm:p-6 pb-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <h3 className="font-semibold text-base text-slate-900 line-clamp-1">
                        {share.recapTitle}
                      </h3>
                      {share.inFinance && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap pt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Di Keuangan
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Dari {share.ownerName} ·{' '}
                      {formatIndonesianDateTime(
                        share.recapCreatedAt ?? share.createdAt,
                      )}
                    </p>
                  </div>

                  <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-600 w-full">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="font-sans">{share.totalForms} Formulir</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">{share.totalSubmissions} Jawaban</span>
                    </div>
                    <div className="inline-flex items-center gap-1 font-semibold text-brand-600 shrink-0">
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
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>

        {/* Create Recap Modal */}
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
            <div
              className="fixed inset-0"
              onClick={() => {
                if (!creating) setCreateModalOpen(false);
              }}
              aria-hidden="true"
            />
            <div
              ref={createModalRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={createModalTitleId}
              tabIndex={-1}
              className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-xl max-w-lg md:max-w-3xl lg:max-w-4xl w-full border border-slate-200/80 max-h-[90dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden outline-none fb-modal-panel"
            >
              <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                    <Calculator className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id={createModalTitleId}
                      className="text-lg font-bold text-slate-900"
                    >
                      Buat Rekapitulasi Baru
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pilih formulir dan tentukan basis perhitungan rekapitulasi.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateModalOpen(false)}
                  aria-label="Tutup modal buat rekap"
                  className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleCreateRecapSubmit}
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden grid grid-cols-1 md:grid-cols-12 md:divide-x md:divide-slate-100">
                  {/* Left Column: Pengaturan Rekap */}
                  <div className="md:col-span-5 p-5 sm:p-6 space-y-5 md:overflow-y-auto">
                    <div>
                      <label
                        htmlFor="recap-title-input"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Judul Rekap
                      </label>
                      <input
                        id="recap-title-input"
                        type="text"
                        value={recapTitle}
                        onChange={(e) => setRecapTitle(e.target.value)}
                        maxLength={150}
                        className="w-full min-h-10 px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
                        placeholder="Contoh: Rekap Penjualan Sheet 1-3"
                        required
                      />
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Basis Perhitungan
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Basis perhitungan rekap"
                        className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-full"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={recapBasis === 'responses'}
                          onClick={() => {
                            setRecapBasis('responses');
                            setErrorMsg(null);
                          }}
                          className={`min-h-9 px-3 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                            recapBasis === 'responses'
                              ? 'bg-white text-brand-700 shadow-xs'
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
                          className={`min-h-9 px-3 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                            recapBasis === 'quota'
                              ? 'bg-white text-brand-700 shadow-xs'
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
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Filter Status Review &amp; Approval
                        </label>
                        <select
                          id="recap-approval-filter-select"
                          value={approvalFilter}
                          onChange={(e) =>
                            setApprovalFilter(e.target.value as RecapApprovalFilter)
                          }
                          className="w-full min-h-10 px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 cursor-pointer"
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

                    {availableCreateConditions.length > 0 && (
                      <div className="space-y-2">
                        <label
                          htmlFor="recap-condition-filter-mode"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Filter Kondisi Kustom
                        </label>
                        <select
                          id="recap-condition-filter-mode"
                          value={conditionFilterMode}
                          onChange={(e) => {
                            setConditionFilterMode(
                              e.target.value as RecapConditionFilterMode,
                            );
                            setErrorMsg(null);
                          }}
                          className="w-full min-h-10 px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 cursor-pointer"
                        >
                          <option value="all">Semua Kondisi</option>
                          <option value="include">Hanya Kondisi Dipilih</option>
                          <option value="exclude">Kecualikan Kondisi</option>
                        </select>

                        {conditionFilterMode !== 'all' && (
                          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 space-y-1 max-h-44 overflow-y-auto">
                            {availableCreateConditions.map((cond) => {
                              const checked = effectiveSelectedConditionIds.includes(
                                cond.id,
                              );
                              const toneMeta = getCustomConditionToneMeta(cond.tone);
                              return (
                                <label
                                  key={cond.id}
                                  className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-white cursor-pointer text-xs text-slate-800 select-none"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setErrorMsg(null);
                                      setSelectedConditionIds((prev) =>
                                        prev.includes(cond.id)
                                          ? prev.filter((id) => id !== cond.id)
                                          : [...prev, cond.id],
                                      );
                                    }}
                                    className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 shrink-0 cursor-pointer"
                                  />
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${toneMeta.dotClass}`}
                                  />
                                  <span className="truncate font-medium">
                                    {cond.label}
                                  </span>
                                </label>
                              );
                            })}
                            <label className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-white cursor-pointer text-xs text-slate-600 select-none border-t border-slate-200/60 mt-1 pt-2">
                              <input
                                type="checkbox"
                                checked={effectiveSelectedConditionIds.includes(
                                  CUSTOM_CONDITION_UNASSIGNED_KEY,
                                )}
                                onChange={() => {
                                  setErrorMsg(null);
                                  setSelectedConditionIds((prev) =>
                                    prev.includes(CUSTOM_CONDITION_UNASSIGNED_KEY)
                                      ? prev.filter(
                                          (id) =>
                                            id !== CUSTOM_CONDITION_UNASSIGNED_KEY,
                                        )
                                      : [...prev, CUSTOM_CONDITION_UNASSIGNED_KEY],
                                  );
                                }}
                                className="w-3.5 h-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500 shrink-0 cursor-pointer"
                              />
                              <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />
                              <span className="truncate">
                                Tanpa Kondisi (Belum Ditandai)
                              </span>
                            </label>
                          </div>
                        )}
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
                      <div
                        role="alert"
                        className="flex items-start gap-2 p-3.5 bg-red-50 text-red-700 text-xs rounded-2xl border border-red-200"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Pilih Formulir */}
                  <div className="md:col-span-7 p-5 sm:p-6 pt-0 md:pt-6 flex flex-col min-h-[260px] md:min-h-0 md:overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3 shrink-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          Pilih Formulir
                        </span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          {selectedFormIds.length}/{maxFormsPerRecap}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {!loadingForms && createBatchGroups.groups.length > 0 && (
                          <select
                            value={createBatchFilter}
                            onChange={(e) =>
                              handleCreateBatchFilterChange(e.target.value)
                            }
                            aria-label="Filter formulir berdasarkan grup sheet"
                            className="max-w-[180px] min-h-9 px-3 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500 cursor-pointer"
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
                            className="min-h-9 px-3 py-1 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full cursor-pointer whitespace-nowrap shrink-0 transition-colors"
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
                      <div className="flex-1 flex items-center justify-center border border-slate-200/80 bg-slate-50/60 rounded-2xl p-6 text-center">
                        <p className="text-xs text-slate-500">
                          Belum ada formulir berstatus Published atau Closed untuk direkap.
                        </p>
                      </div>
                    ) : availableCreateForms.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center border border-slate-200/80 bg-slate-50/60 rounded-2xl p-6 text-center">
                        <p className="text-xs text-slate-500">
                          Semua formulir Published dan Closed sudah pernah direkap. Centang opsi di samping untuk menyertakannya kembali.
                        </p>
                      </div>
                    ) : filteredCreateForms.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center border border-slate-200/80 bg-slate-50/60 rounded-2xl p-6 text-center">
                        <p className="text-xs text-slate-500">
                          Tidak ada formulir pada filter grup sheet ini.
                        </p>
                      </div>
                    ) : (
                      <div className="flex-1 min-h-0 max-h-72 md:max-h-none overflow-y-auto border border-slate-200/80 rounded-2xl divide-y divide-slate-100">
                        {filteredCreateForms.map((form) => {
                          const isSelected = selectedFormIds.includes(form.id);
                          const hasQuota =
                            typeof form.responseLimit === 'number' &&
                            form.responseLimit >= 1;
                          return (
                            <div
                              key={form.id}
                              onClick={() => handleToggleForm(form.id)}
                              className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-brand-50/50 text-brand-950'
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
                                    {(form.stageCount ?? 0) > 1
                                      ? ` · ${form.stageCount} halaman submit`
                                      : ''}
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
                                    className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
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

                <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCreateModalOpen(false)}
                    className="min-h-11 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={creating || selectedFormIds.length === 0}
                    className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs disabled:opacity-50 cursor-pointer transition-all active:scale-[0.98] whitespace-nowrap"
                  >
                    {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Buat Rekap</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {sharedBillingModals}
    </>
  );
}
