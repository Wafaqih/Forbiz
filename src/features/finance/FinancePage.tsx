import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Wallet,
  XCircle,
} from 'lucide-react';
import { CustomWatermarkModal } from '@/src/components/CustomWatermarkEditor';
import { useMaintenance } from '@/src/components/MaintenanceGuard';
import { SuccessToast, type SuccessToastItem } from '@/src/components/SuccessToast';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import type { PaidPlanTier, PdfWatermarkConfig } from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';
import {
  INITIAL_RECAP_FILTER_STATE,
  RecapGroupFilterControls,
  useRecapFilterData,
  type RecapFilterState,
} from '@/src/components/RecapGroupFilterControls';
import {
  PAYMENT_STATUS_META,
  PaymentActionCell,
  formatRupiah,
} from '@/src/features/finance/financePaymentShared';
import {
  FinancePendapatanTab,
  type PaymentFieldErrors,
} from '@/src/features/finance/FinancePendapatanTab';
import { PullRecapsModal } from '@/src/features/finance/PullRecapsModal';
import {
  CreatePersonalPaymentModal,
  PersonalPaymentCard,
  PersonalPaymentDetailView,
  buildConnectedPayeeOptions,
} from '@/src/features/finance/PersonalPaymentSection';
import {
  subscribeUserPersonalPayments,
  updatePersonalPaymentCompletion,
} from '@/src/services/personalPaymentService';
import {
  buildMultiFormSummary,
  filterSubmissionsForPartnerShare,
  getFeesForGroupFromConfig,
  getLockedRowsForGroupFromConfig,
  getRecapById,
  pullRecapsIntoFinance,
  resolveOwnerTotalPayout,
  seedDummyRecapFinance,
  subscribeIncomingRecapShares,
  subscribeOwnedRecapShares,
  subscribeUserEarningsSummary,
  subscribeUserRecaps,
  updateRecapCompletion,
  updateRecapFeeConfig,
  updateRecapInFinance,
  updateRecapPaymentStatuses,
  updateRecapShareCompletion,
  updateRecapShareFeeConfig,
  updateRecapShareInFinance,
  updateRecapSharePaymentStatuses,
} from '@/src/services/recapService';
import {
  addMyPaymentMethod,
  deleteMyPaymentMethod,
  selectDisplayedPaymentMethod,
  subscribeJoinedTeamConnections,
  subscribeMyPaymentInfo,
  subscribeMyPaymentMethods,
  subscribeMyTeamConnections,
  updateMyPaymentMethod,
} from '@/src/services/teamService';
import {
  setDashboardEarningsWidgetEnabled,
  subscribeDashboardEarningsWidgetEnabled,
} from '@/src/utils/dashboardWidgets';
import type {
  EarningsLedgerItem,
  PersonalPaymentRecord,
  RecapApprovalFilter,
  RecapFeeConfig,
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
  RecapRecord,
  RecapShareRecord,
  RecapSubmissionItem,
} from '@/src/types/recap';
import type {
  PaymentInfo,
  PaymentMethod,
  TeamConnection,
  VisibilityScope,
} from '@/src/types/user';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';
import { exportRecapToPdf } from '@/src/utils/recapPdfExport';
import { exportRecapToSpreadsheet } from '@/src/utils/recapSpreadsheetExport';

type FinanceTab = 'pembayaran' | 'pendapatan';
type RecapCompletionFilter = 'all' | 'pending' | 'completed';

function formatPaymentStatusForExport(entry?: RecapPaymentStatusEntry): string {
  const status: RecapPaymentStatus = entry?.status ?? 'unpaid';
  const label = PAYMENT_STATUS_META[status].label;
  const note = entry?.note?.trim();
  return note ? `${label} (${note})` : label;
}

function getUserIdForLabel(
  submissions: RecapSubmissionItem[],
  groupBy: string,
  rowLabel: string,
): string | null {
  if (groupBy === '__userName__') {
    const sub = submissions.find((s) => (s.userName ?? '').trim() === rowLabel);
    return sub ? sub.userId : null;
  }
  if (groupBy === '__teamName__') {
    for (const sub of submissions) {
      for (const v of Object.values(sub.answers ?? {})) {
        if (
          v &&
          typeof v === 'object' &&
          'teamName' in v &&
          String((v as { teamName?: unknown }).teamName).trim() === rowLabel
        ) {
          const teamAns = v as { connectionId?: string; memberId?: string };
          if (teamAns.connectionId === 'other') return null;
          return teamAns.memberId || sub.userId;
        }
      }
    }
  }
  return null;
}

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

const ALL_SUMMARY_GROUP_OPTIONS = [
  ...SUMMARY_GROUP_OPTIONS,
  APPROVAL_GROUP_OPTION,
  STAGE_PROGRESS_GROUP_OPTION,
] as const;

const RECAP_APPROVAL_FILTER_LABELS: Record<RecapApprovalFilter, string> = {
  all: 'Semua Jawaban',
  approved: 'Disetujui Saja',
  not_rejected: 'Selain Ditolak',
  pending: 'Menunggu Review',
  revision: 'Perlu Revisi',
  rejected: 'Ditolak',
};

function buildInitialFeesByGroup(
  feeCfg: RecapFeeConfig | undefined,
  defaultGroupKey: string,
): Record<string, Record<string, number>> {
  if (!feeCfg) return {};
  if (feeCfg.feesByGroup && typeof feeCfg.feesByGroup === 'object') {
    const out: Record<string, Record<string, number>> = {};
    for (const [gKey, mapVal] of Object.entries(feeCfg.feesByGroup)) {
      if (!mapVal || typeof mapVal !== 'object') continue;
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(mapVal)) {
        const val = Math.max(0, Number(v) || 0);
        if (val > 0) clean[k] = val;
      }
      if (Object.keys(clean).length > 0) {
        out[gKey] = clean;
      }
    }
    return out;
  }
  const legacyGroup = ALL_SUMMARY_GROUP_OPTIONS.some((o) => o.value === feeCfg.groupBy)
    ? (feeCfg.groupBy as string)
    : defaultGroupKey;
  const legacyFees = getFeesForGroupFromConfig(feeCfg, legacyGroup, defaultGroupKey);
  const cleanLegacy: Record<string, number> = {};
  for (const [k, v] of Object.entries(legacyFees)) {
    const val = Math.max(0, Number(v) || 0);
    if (val > 0) cleanLegacy[k] = val;
  }
  return Object.keys(cleanLegacy).length > 0 ? { [legacyGroup]: cleanLegacy } : {};
}

function buildInitialLockedByGroup(
  feeCfg: RecapFeeConfig | undefined,
  initialFeesByGroup: Record<string, Record<string, number>>,
  defaultGroupKey: string,
): Record<string, string[]> {
  if (!feeCfg) return {};
  const out: Record<string, string[]> = {};
  const groupKeys = new Set([
    ...Object.keys(initialFeesByGroup),
    ...Object.keys(feeCfg.lockedRowsByGroup ?? {}),
  ]);
  for (const gKey of groupKeys) {
    const locked = getLockedRowsForGroupFromConfig(feeCfg, gKey, defaultGroupKey);
    if (locked.length > 0) {
      out[gKey] = locked;
    }
  }
  return out;
}



interface FinanceRecapPayoutPanelProps {
  recap: RecapRecord;
  shareRecord?: RecapShareRecord;
  ownedShares?: RecapShareRecord[];
  isRecipient: boolean;
  formsBreakdown: Array<{ formTitle: string; count: number; quota?: number | null }>;
  pdfWatermark: boolean;
  allowCustomPdfWatermark: boolean;
  customWatermarkConfig?: PdfWatermarkConfig | null;
  maintenanceLocked?: boolean;
  onUnsavedFeesChange?: (dirty: boolean) => void;
  onSuccessToast?: (message: string) => void;
  onRequestCleanPdfUpgrade?: () => void;
  onOpenCustomWatermarkModal?: () => void;
}

function FinanceRecapPayoutPanel({
  recap,
  shareRecord,
  ownedShares = [],
  isRecipient,
  formsBreakdown,
  pdfWatermark,
  allowCustomPdfWatermark,
  customWatermarkConfig,
  maintenanceLocked = false,
  onUnsavedFeesChange,
  onSuccessToast,
  onRequestCleanPdfUpgrade,
  onOpenCustomWatermarkModal,
}: FinanceRecapPayoutPanelProps) {
  const submissions = recap.summaryData.submissions ?? [];
  const isQuotaMode = !isRecipient && recap.summaryData.recapBasis === 'quota';
  const defaultGroupBy = isQuotaMode ? '__formTitle__' : '__userName__';
  const hasApprovement = Boolean(recap.summaryData.hasApprovement);
  const hasStagedForms =
    Boolean(recap.summaryData.hasStagedForms) ||
    submissions.some((s) => Boolean(s.stageProgress && s.stageProgress.totalStages > 1));
  const options = useMemo(
    () => [
      ...SUMMARY_GROUP_OPTIONS,
      ...(hasApprovement ? [APPROVAL_GROUP_OPTION] : []),
      ...(hasStagedForms ? [STAGE_PROGRESS_GROUP_OPTION] : []),
    ],
    [hasApprovement, hasStagedForms],
  );
  const serverFeeConfig = isRecipient
    ? (shareRecord ? shareRecord.feeConfig : recap.feeConfig)
    : recap.feeConfig;
  const serverPaymentStatuses = isRecipient
    ? (shareRecord ? (shareRecord.paymentStatuses ?? {}) : (recap.paymentStatuses ?? {}))
    : (recap.paymentStatuses ?? {});

  const normalizeGroupBy = (val?: string) =>
    options.some((opt) => opt.value === val)
      ? (val as string)
      : defaultGroupBy;

  const initialFeesByGroup = buildInitialFeesByGroup(serverFeeConfig, defaultGroupBy);
  const initialLockedByGroup = buildInitialLockedByGroup(
    serverFeeConfig,
    initialFeesByGroup,
    defaultGroupBy,
  );

  const [groupBy, setGroupBy] = useState<string>(
    normalizeGroupBy(serverFeeConfig?.groupBy),
  );
  const [filterState, setFilterState] = useState<RecapFilterState>(
    INITIAL_RECAP_FILTER_STATE,
  );
  const [baseFeeStr, setBaseFeeStr] = useState<string>(
    String(serverFeeConfig?.baseFee ?? 0),
  );
  const [baseFeeLocked, setBaseFeeLocked] = useState<boolean>(
    isRecipient ||
      Boolean(
        serverFeeConfig?.baseFeeLocked ||
          (Number(serverFeeConfig?.baseFee) || 0) > 0,
      ),
  );
  const [feesByGroup, setFeesByGroup] =
    useState<Record<string, Record<string, number>>>(initialFeesByGroup);
  const [lockedRowsByGroup, setLockedRowsByGroup] =
    useState<Record<string, string[]>>(initialLockedByGroup);
  const [draftFeeStrs, setDraftFeeStrs] = useState<
    Record<string, Record<string, string>>
  >({});
  const [quickFeeByScope, setQuickFeeByScope] = useState<Record<string, string>>(
    {},
  );
  const [editingUnlocked, setEditingUnlocked] = useState<boolean>(false);
  const [paymentStatuses, setPaymentStatuses] = useState<
    Record<string, RecapPaymentStatusEntry>
  >(serverPaymentStatuses);
  const [hasUnsavedFees, setHasUnsavedFees] = useState(false);
  const [submittingFees, setSubmittingFees] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [pdfConfirmOpen, setPdfConfirmOpen] = useState(false);
  const [bulkPaymentModalOpen, setBulkPaymentModalOpen] = useState(false);
  const [bulkNoteInput, setBulkNoteInput] = useState('');
  const [bulkOnlyUnpaid, setBulkOnlyUnpaid] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const quickFeeInputRef = useRef<HTMLInputElement | null>(null);
  const firstRowFeeInputRef = useRef<HTMLInputElement | null>(null);
  const baseFeeInputRef = useRef<HTMLInputElement | null>(null);
  const pdfModalRef = useRef<HTMLDivElement>(null);
  const pdfTitleId = useId();
  const bulkModalRef = useRef<HTMLDivElement>(null);
  const bulkTitleId = useId();
  const submitSuccessTimerRef = useRef<number | null>(null);
  const lastContextKeyRef = useRef<string>('');
  const lastServerFeeJsonRef = useRef<string>('');
  const lastServerStatusJsonRef = useRef<string>('');

  useModalFocusTrap(pdfConfirmOpen, pdfModalRef, () => setPdfConfirmOpen(false));
  useModalFocusTrap(bulkPaymentModalOpen, bulkModalRef, () =>
    setBulkPaymentModalOpen(false),
  );

  const contextKey = `${recap.id}:${shareRecord?.id ?? 'owner'}`;

  useEffect(() => {
    const nextFeeJson = JSON.stringify(serverFeeConfig ?? null);
    const nextStatusJson = JSON.stringify(serverPaymentStatuses ?? {});

    if (lastContextKeyRef.current !== contextKey) {
      lastContextKeyRef.current = contextKey;
      lastServerFeeJsonRef.current = nextFeeJson;
      lastServerStatusJsonRef.current = nextStatusJson;
      const nextByGroup = buildInitialFeesByGroup(serverFeeConfig, defaultGroupBy);
      const nextLocked = buildInitialLockedByGroup(
        serverFeeConfig,
        nextByGroup,
        defaultGroupBy,
      );
      setBaseFeeStr(String(serverFeeConfig?.baseFee ?? 0));
      setBaseFeeLocked(
        isRecipient ||
          Boolean(
            serverFeeConfig?.baseFeeLocked ||
              (Number(serverFeeConfig?.baseFee) || 0) > 0,
          ),
      );
      setFeesByGroup(nextByGroup);
      setLockedRowsByGroup(nextLocked);
      setDraftFeeStrs({});
      setQuickFeeByScope({});
      setEditingUnlocked(false);
      setPaymentStatuses(serverPaymentStatuses);
      setFilterState(INITIAL_RECAP_FILTER_STATE);
      setGroupBy(normalizeGroupBy(serverFeeConfig?.groupBy));
      setHasUnsavedFees(false);
      setSubmitSuccess(false);
      setBulkPaymentModalOpen(false);
      setBulkNoteInput('');
      setBulkOnlyUnpaid(false);
      setSummaryError(null);
      return;
    }

    if (nextFeeJson !== lastServerFeeJsonRef.current) {
      lastServerFeeJsonRef.current = nextFeeJson;
      if (!hasUnsavedFees) {
        const nextByGroup = buildInitialFeesByGroup(serverFeeConfig, defaultGroupBy);
        const nextLocked = buildInitialLockedByGroup(
          serverFeeConfig,
          nextByGroup,
          defaultGroupBy,
        );
        setBaseFeeStr(String(serverFeeConfig?.baseFee ?? 0));
        setBaseFeeLocked(
          isRecipient ||
            Boolean(
              serverFeeConfig?.baseFeeLocked ||
                (Number(serverFeeConfig?.baseFee) || 0) > 0,
            ),
        );
        setFeesByGroup(nextByGroup);
        setLockedRowsByGroup(nextLocked);
        setDraftFeeStrs({});
      } else if (isRecipient) {
        setBaseFeeStr(String(serverFeeConfig?.baseFee ?? 0));
        setBaseFeeLocked(true);
      }
    }

    if (nextStatusJson !== lastServerStatusJsonRef.current) {
      lastServerStatusJsonRef.current = nextStatusJson;
      setPaymentStatuses(serverPaymentStatuses);
    }
  }, [
    contextKey,
    defaultGroupBy,
    hasUnsavedFees,
    isRecipient,
    serverFeeConfig,
    serverPaymentStatuses,
  ]);

  useEffect(() => {
    onUnsavedFeesChange?.(hasUnsavedFees);
  }, [hasUnsavedFees, onUnsavedFeesChange]);

  useEffect(() => {
    return () => {
      onUnsavedFeesChange?.(false);
    };
  }, [onUnsavedFeesChange]);

  useEffect(() => {
    return () => {
      if (submitSuccessTimerRef.current !== null) {
        window.clearTimeout(submitSuccessTimerRef.current);
      }
    };
  }, []);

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
    hasActiveFilter,
    filteredSubmissions,
    filterLabel: teamFilterLabel,
    filterScopeKey,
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

  const effectivePaymentStatuses = useMemo(() => {
    const merged: Record<string, RecapPaymentStatusEntry> = {
      ...paymentStatuses,
    };
    if (isRecipient || ownedShares.length === 0) {
      return merged;
    }

    const acceptedShares = ownedShares.filter(
      (s) => s.status === 'accepted' && s.paymentStatuses,
    );
    if (acceptedShares.length === 0) {
      return merged;
    }

    const applyIfNewer = (key: string, entry: RecapPaymentStatusEntry) => {
      const existing = merged[key];
      if (
        !existing ||
        (entry.updatedAtMs ?? 0) > (existing.updatedAtMs ?? 0)
      ) {
        merged[key] = entry;
      }
    };

    for (const share of acceptedShares) {
      const shareStatuses = share.paymentStatuses ?? {};
      const partnerSubs = filterSubmissionsForPartnerShare(submissions, share);
      const partnerUserKeys = new Set(
        partnerSubs.map(
          (s) => (s.userName ?? '').trim().toLowerCase() || '__empty__',
        ),
      );
      const partnerTeamKey = (share.partnerName ?? '').trim().toLowerCase();

      if (activeGroupBy === '__userName__') {
        for (const [key, entry] of Object.entries(shareStatuses)) {
          if (partnerUserKeys.size > 0 && !partnerUserKeys.has(key)) continue;
          applyIfNewer(key, entry);
        }
      } else if (activeGroupBy === '__teamName__') {
        if (partnerTeamKey && shareStatuses[partnerTeamKey]) {
          applyIfNewer(partnerTeamKey, shareStatuses[partnerTeamKey]);
        } else if (partnerTeamKey && partnerUserKeys.size > 0) {
          const memberEntries = Array.from(partnerUserKeys).map(
            (k) => shareStatuses[k],
          );
          const maxTs = Math.max(
            0,
            ...memberEntries.map((e) => e?.updatedAtMs ?? 0),
          );
          if (maxTs > 0) {
            const allPaid = memberEntries.every((e) => e?.status === 'paid');
            const anyIssue = memberEntries.some((e) => e?.status === 'issue');
            const anyHold = memberEntries.some((e) => e?.status === 'hold');
            const allCancelled = memberEntries.every(
              (e) => e?.status === 'cancelled',
            );
            const derivedStatus: RecapPaymentStatus | null = allPaid
              ? 'paid'
              : anyIssue
                ? 'issue'
                : anyHold
                  ? 'hold'
                  : allCancelled
                    ? 'cancelled'
                    : null;
            if (derivedStatus) {
              applyIfNewer(partnerTeamKey, {
                status: derivedStatus,
                updatedAtMs: maxTs,
              });
            }
          }
        }
      } else if (activeGroupBy === '__formTitle__') {
        for (const [key, entry] of Object.entries(shareStatuses)) {
          applyIfNewer(key, entry);
        }
      }
    }

    return merged;
  }, [activeGroupBy, isRecipient, ownedShares, paymentStatuses, submissions]);

  const currentGroupFees = useMemo(
    () => feesByGroup[activeGroupBy] ?? {},
    [activeGroupBy, feesByGroup],
  );

  const lockedSetForActiveGroup = useMemo(
    () => new Set(lockedRowsByGroup[activeGroupBy] ?? []),
    [activeGroupBy, lockedRowsByGroup],
  );

  const quickScopeKey = hasActiveFilter
    ? `${activeGroupBy}::${filterScopeKey}`
    : activeGroupBy;

  const quickFeeScopeLabel = useMemo(() => {
    if (hasActiveFilter && teamFilterLabel) {
      return `Input Cepat (${teamFilterLabel}):`;
    }
    if (activeGroupBy === '__userName__') {
      return 'Input Cepat (Semua Pengguna):';
    }
    if (activeGroupBy === '__stageProgress__') {
      return 'Input Cepat (Semua Progres Halaman):';
    }
    return `Input Cepat (${activeLabel}):`;
  }, [activeGroupBy, activeLabel, hasActiveFilter, teamFilterLabel]);

  const hasEditableVisibleRows = useMemo(
    () =>
      summary.rows.some(
        (r) => editingUnlocked || !lockedSetForActiveGroup.has(r.key),
      ),
    [editingUnlocked, lockedSetForActiveGroup, summary.rows],
  );

  const quickFeeStr = quickFeeByScope[quickScopeKey] ?? '';

  const handleSubmitFeeConfig = async () => {
    if (submittingFees) return;

    const nextBaseFee = isRecipient ? 0 : Math.max(0, Number(baseFeeStr) || 0);
    const fullGroupSummary = buildMultiFormSummary(submissions, activeGroupBy, {
      recapBasis: isQuotaMode ? 'quota' : 'responses',
      submissionsByForm: recap.summaryData.submissionsByForm,
      totalQuota: recap.summaryData.totalQuota,
      includeRemainingQuota: true,
    });
    const rowCounts: Record<string, number> = {};
    const rowUserIds: Record<string, string> = {};
    for (const r of fullGroupSummary.rows) {
      rowCounts[r.key] = r.count;
      const uid = getUserIdForLabel(submissions, activeGroupBy, r.label);
      if (uid) {
        rowUserIds[r.key] = uid;
      }
    }

    const visibleKeys = new Set(summary.rows.map((r) => r.key));
    const prevGroupFees = feesByGroup[activeGroupBy] ?? {};
    const nextActiveGroupFees: Record<string, number> = {};
    for (const [k, v] of Object.entries(prevGroupFees)) {
      if (!visibleKeys.has(k) && v > 0) {
        nextActiveGroupFees[k] = v;
      }
    }
    for (const row of summary.rows) {
      const feeVal = Math.max(0, Number(currentGroupFees[row.key]) || 0);
      if (feeVal > 0) {
        nextActiveGroupFees[row.key] = feeVal;
      }
    }

    const nextActiveLockedKeys = Object.keys(nextActiveGroupFees);
    const nextFeesByGroup: Record<string, Record<string, number>> = {
      ...feesByGroup,
    };
    if (nextActiveLockedKeys.length > 0) {
      nextFeesByGroup[activeGroupBy] = nextActiveGroupFees;
    } else {
      delete nextFeesByGroup[activeGroupBy];
    }

    const nextLockedRowsByGroup: Record<string, string[]> = {
      ...lockedRowsByGroup,
    };
    if (nextActiveLockedKeys.length > 0) {
      nextLockedRowsByGroup[activeGroupBy] = nextActiveLockedKeys;
    } else {
      delete nextLockedRowsByGroup[activeGroupBy];
    }

    const nextCountsByGroup: Record<string, Record<string, number>> = {
      ...(serverFeeConfig?.rowCountsByGroup ?? {}),
      [activeGroupBy]: rowCounts,
    };
    const nextUserIdsByGroup: Record<string, Record<string, string>> = {
      ...(serverFeeConfig?.rowUserIdsByGroup ?? {}),
      ...(Object.keys(rowUserIds).length > 0 ? { [activeGroupBy]: rowUserIds } : {}),
    };

    const payload: RecapFeeConfig = {
      ...(!isRecipient && nextBaseFee > 0
        ? { baseFee: nextBaseFee, baseFeeLocked: true }
        : {}),
      defaultFee: 0,
      rowFees: nextActiveGroupFees,
      groupBy: activeGroupBy,
      rowCounts,
      ...(Object.keys(rowUserIds).length > 0 ? { rowUserIds } : {}),
      feesByGroup: nextFeesByGroup,
      lockedRowsByGroup: nextLockedRowsByGroup,
      rowCountsByGroup: nextCountsByGroup,
      ...(Object.keys(nextUserIdsByGroup).length > 0
        ? { rowUserIdsByGroup: nextUserIdsByGroup }
        : {}),
      ...(isRecipient ? { partnerSubmitted: true } : {}),
    };

    setSummaryError(null);
    setSubmitSuccess(false);
    setSubmittingFees(true);
    try {
      if (isRecipient && shareRecord) {
        await updateRecapShareFeeConfig(shareRecord.id, payload);
      } else if (!isRecipient) {
        await updateRecapFeeConfig(recap.id, payload);
      }
      setFeesByGroup(nextFeesByGroup);
      setLockedRowsByGroup(nextLockedRowsByGroup);
      setDraftFeeStrs((prev) => {
        const next = { ...prev };
        delete next[activeGroupBy];
        return next;
      });
      setQuickFeeByScope((prev) => {
        const next = { ...prev };
        delete next[quickScopeKey];
        return next;
      });
      if (!isRecipient) {
        setBaseFeeLocked(nextBaseFee > 0);
      }
      setEditingUnlocked(false);
      setHasUnsavedFees(false);
      setSubmitSuccess(true);
      onSuccessToast?.('Nominal fee berhasil disimpan.');
      if (submitSuccessTimerRef.current !== null) {
        window.clearTimeout(submitSuccessTimerRef.current);
      }
      submitSuccessTimerRef.current = window.setTimeout(() => {
        setSubmitSuccess(false);
      }, 2500);
    } catch (error) {
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan nominal fee pembayaran.',
      );
    } finally {
      setSubmittingFees(false);
    }
  };

  const handleUpdatePaymentStatus = async (
    rowKey: string,
    status: RecapPaymentStatus,
    note?: string,
  ) => {
    if (maintenanceLocked) return;
    const cleanNote = (note ?? '').trim().slice(0, 120);
    const previousStatuses = paymentStatuses;
    const nextStatuses = { ...paymentStatuses };
    if (status === 'unpaid' && !cleanNote) {
      delete nextStatuses[rowKey];
    } else {
      nextStatuses[rowKey] = {
        status,
        ...(cleanNote ? { note: cleanNote } : {}),
        updatedAtMs: Date.now(),
      };
    }
    setSummaryError(null);
    setPaymentStatuses(nextStatuses);

    try {
      if (isRecipient && shareRecord) {
        await updateRecapSharePaymentStatuses(shareRecord.id, nextStatuses);
      } else if (!isRecipient) {
        await updateRecapPaymentStatuses(recap.id, nextStatuses);
      }
      onSuccessToast?.('Status pembayaran diperbarui.');
    } catch (error) {
      setPaymentStatuses(previousStatuses);
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan status pembayaran.',
      );
    }
  };

  const handleBulkUpdatePaymentStatus = async (
    status: RecapPaymentStatus,
    note?: string,
    onlyUnpaid = false,
  ) => {
    if (maintenanceLocked) return;
    const cleanNote = (note ?? '').trim().slice(0, 120);
    const previousStatuses = paymentStatuses;
    const nextStatuses = { ...paymentStatuses };
    const nowMs = Date.now();

    for (const row of summary.rows) {
      const existingEntry = effectivePaymentStatuses[row.key];
      const existingStatus: RecapPaymentStatus = existingEntry?.status ?? 'unpaid';
      if (
        onlyUnpaid &&
        (existingStatus !== 'unpaid' || Boolean(existingEntry?.note?.trim()))
      ) {
        continue;
      }
      if (status === 'unpaid' && !cleanNote) {
        delete nextStatuses[row.key];
      } else {
        nextStatuses[row.key] = {
          status,
          ...(cleanNote ? { note: cleanNote } : {}),
          updatedAtMs: nowMs,
        };
      }
    }

    setSummaryError(null);
    setPaymentStatuses(nextStatuses);
    setBulkPaymentModalOpen(false);
    try {
      if (isRecipient && shareRecord) {
        await updateRecapSharePaymentStatuses(shareRecord.id, nextStatuses);
      } else if (!isRecipient) {
        await updateRecapPaymentStatuses(recap.id, nextStatuses);
      }
      onSuccessToast?.('Status pembayaran diperbarui sekaligus.');
    } catch (error) {
      setPaymentStatuses(previousStatuses);
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status pembayaran sekaligus.',
      );
    }
  };

  const handleBaseFeeChange = (valStr: string) => {
    if (isRecipient) return;
    setBaseFeeStr(valStr);
    setHasUnsavedFees(true);
    setSubmitSuccess(false);
  };

  const handleRowFeeChange = (key: string, valStr: string) => {
    setDraftFeeStrs((prev) => ({
      ...prev,
      [activeGroupBy]: {
        ...(prev[activeGroupBy] ?? {}),
        [key]: valStr,
      },
    }));
    const fee = Math.max(0, Number(valStr) || 0);
    setFeesByGroup((prev) => ({
      ...prev,
      [activeGroupBy]: {
        ...(prev[activeGroupBy] ?? {}),
        [key]: fee,
      },
    }));
    setHasUnsavedFees(true);
    setSubmitSuccess(false);
  };

  const handleRowFeeBlur = (key: string) => {
    setDraftFeeStrs((prev) => {
      const groupDrafts = prev[activeGroupBy];
      if (!groupDrafts || groupDrafts[key] === undefined) return prev;
      const numeric = Math.max(0, Number(groupDrafts[key]) || 0);
      return {
        ...prev,
        [activeGroupBy]: {
          ...groupDrafts,
          [key]: String(numeric),
        },
      };
    });
  };

  const handleQuickFeeChange = (valStr: string) => {
    setQuickFeeByScope((prev) => ({ ...prev, [quickScopeKey]: valStr }));
    const nextFee = Math.max(0, Number(valStr) || 0);
    const editableKeys = summary.rows
      .filter((r) => editingUnlocked || !lockedSetForActiveGroup.has(r.key))
      .map((r) => r.key);
    if (editableKeys.length === 0) return;

    setFeesByGroup((prev) => {
      const nextGroup = { ...(prev[activeGroupBy] ?? {}) };
      for (const k of editableKeys) {
        nextGroup[k] = nextFee;
      }
      return { ...prev, [activeGroupBy]: nextGroup };
    });
    setDraftFeeStrs((prev) => {
      const nextGroupDrafts = { ...(prev[activeGroupBy] ?? {}) };
      for (const k of editableKeys) {
        nextGroupDrafts[k] = valStr === '' ? '0' : valStr;
      }
      return { ...prev, [activeGroupBy]: nextGroupDrafts };
    });
    setHasUnsavedFees(true);
    setSubmitSuccess(false);
  };

  const hasLockedValuesInView = useMemo(() => {
    if (!isRecipient && baseFeeLocked) return true;
    return summary.rows.some((r) => lockedSetForActiveGroup.has(r.key));
  }, [baseFeeLocked, isRecipient, lockedSetForActiveGroup, summary.rows]);

  const effectiveBaseFee = Math.max(0, Number(baseFeeStr) || 0);

  const grandTotalPayment = useMemo(() => {
    let total = 0;
    for (const row of summary.rows) {
      const fee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
      total += row.count * fee;
    }
    return total;
  }, [currentGroupFees, summary.rows]);

  const ownerRecapTotals = useMemo(() => {
    if (isRecipient || hasActiveFilter) {
      return {
        grossIncoming: summary.totalMatches * effectiveBaseFee,
        totalPayout: grandTotalPayment,
      };
    }
    const resolved = resolveOwnerTotalPayout(recap, feesByGroup);
    return {
      grossIncoming: resolved.totalMatches * effectiveBaseFee,
      totalPayout: resolved.totalPayout,
    };
  }, [
    effectiveBaseFee,
    feesByGroup,
    grandTotalPayment,
    hasActiveFilter,
    isRecipient,
    recap,
    summary.totalMatches,
  ]);

  const grossIncomingTotal = ownerRecapTotals.grossIncoming;
  const totalFeeKeluar = ownerRecapTotals.totalPayout;
  const netMarginTotal =
    effectiveBaseFee > 0 ? grossIncomingTotal - totalFeeKeluar : 0;

  const paidCount = useMemo(() => {
    let count = 0;
    for (const row of summary.rows) {
      if (effectivePaymentStatuses[row.key]?.status === 'paid') {
        count += 1;
      }
    }
    return count;
  }, [effectivePaymentStatuses, summary.rows]);

  const unpaidVisibleCount = useMemo(() => {
    let count = 0;
    for (const row of summary.rows) {
      const entry = effectivePaymentStatuses[row.key];
      if (!entry || (entry.status === 'unpaid' && !entry.note?.trim())) {
        count += 1;
      }
    }
    return count;
  }, [effectivePaymentStatuses, summary.rows]);

  const hasAnyMarkedStatus = useMemo(
    () =>
      summary.rows.some((row) => {
        const entry = effectivePaymentStatuses[row.key];
        return Boolean(entry && (entry.status !== 'unpaid' || entry.note?.trim()));
      }),
    [effectivePaymentStatuses, summary.rows],
  );

  const hasAnyFeeFilled = useMemo(
    () => summary.rows.some((row) => (currentGroupFees[row.key] ?? 0) > 0),
    [currentGroupFees, summary.rows],
  );

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);

  const runPdfExport = async (includePayment: boolean) => {
    if (exportingPdf) return;
    setSummaryError(null);
    setExportingPdf(true);
    try {
      const includePaymentStatus =
        includePayment || hasAnyFeeFilled || hasAnyMarkedStatus;

      const exportRows = summary.rows.map((row) => {
        const unitFee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
        return {
          label: row.label,
          supportingText: row.supportingText,
          count: row.count,
          unitFee,
          subtotal: row.count * unitFee,
          paymentStatusText: formatPaymentStatusForExport(
            effectivePaymentStatuses[row.key],
          ),
        };
      });

      await exportRecapToPdf({
        title: recap.title,
        createdAtText: formatIndonesianDateTime(recap.createdAt),
        ownerName: isRecipient ? shareRecord?.ownerName : undefined,
        recapBasis: isQuotaMode ? 'quota' : 'responses',
        totalForms: recap.summaryData.totalForms,
        totalSubmissions: recap.summaryData.totalSubmissions,
        totalQuota: recap.summaryData.totalQuota,
        formsBreakdown,
        groupByLabel: activeLabel,
        teamFilterLabel,
        rows: exportRows,
        totalMatches: summary.totalMatches,
        includePayment,
        includePaymentStatus,
        paymentSummaryText: includePaymentStatus
          ? `${paidCount}/${summary.rows.length} Sudah Dibayar`
          : undefined,
        grandTotalPayment,
        watermark: pdfWatermark,
        allowCustomWatermark: allowCustomPdfWatermark,
        customWatermark: customWatermarkConfig ?? null,
      });
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor PDF pembayaran.',
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportPdfClick = () => {
    setExportDropdownOpen(false);
    if (hasAnyFeeFilled) {
      void runPdfExport(true);
    } else {
      setPdfConfirmOpen(true);
    }
  };

  const getSpreadsheetInput = (includePayment: boolean) => {
    const exportRows = summary.rows.map((row) => {
      const unitFee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
      return {
        label: row.label,
        supportingText: row.supportingText,
        count: row.count,
        unitFee,
        subtotal: row.count * unitFee,
        paymentStatusText: formatPaymentStatusForExport(
          effectivePaymentStatuses[row.key],
        ),
      };
    });

    return {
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
      rows: exportRows,
      totalMatches: summary.totalMatches,
      includePayment: includePayment || hasAnyFeeFilled,
      grandTotalPayment,
    };
  };

  const handleExportXlsx = () => {
    setExportDropdownOpen(false);
    setSummaryError(null);
    setExportingXlsx(true);
    try {
      exportRecapToSpreadsheet(getSpreadsheetInput(hasAnyFeeFilled), 'xlsx');
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor Excel pembayaran.',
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
      exportRecapToSpreadsheet(getSpreadsheetInput(hasAnyFeeFilled), 'csv');
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor CSV pembayaran.',
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleFillPaymentFirst = () => {
    setPdfConfirmOpen(false);
    window.setTimeout(() => {
      if (quickFeeInputRef.current && !quickFeeInputRef.current.disabled) {
        quickFeeInputRef.current.focus();
      } else if (firstRowFeeInputRef.current && !firstRowFeeInputRef.current.disabled) {
        firstRowFeeInputRef.current.focus();
      } else {
        baseFeeInputRef.current?.focus();
      }
    }, 50);
  };

  if (submissions.length === 0 && (!isQuotaMode || summary.rows.length === 0)) {
    return (
      <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center">
        <p className="text-sm text-slate-500">
          Belum ada data tugas pada rekap ini untuk dihitung pembayarannya.
        </p>
      </div>
    );
  }

  const isAnyExporting = exportingPdf || exportingXlsx || exportingCsv;
  const isBaseFeeInputDisabled =
    maintenanceLocked || isRecipient || (!editingUnlocked && baseFeeLocked);

  return (
    <>
    <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </span>
            <h2 className="text-base font-semibold text-slate-900">
              Rincian Pembayaran
            </h2>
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
              <span>Export</span>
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
                    onClick={handleExportPdfClick}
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

        <RecapGroupFilterControls
          activeGroupBy={activeGroupBy}
          hasApprovement={hasApprovement}
          hasStagedForms={hasStagedForms}
          showTabLabels
          onChangeGroupBy={(next) => {
            setGroupBy(next);
            setEditingUnlocked(false);
            setSubmitSuccess(false);
          }}
          filterState={filterState}
          onChangeFilterState={setFilterState}
          teamOptions={teamOptions}
          userOptions={userOptions}
          formOptions={formOptions}
          stageTierOptions={stageTierOptions}
          hasActiveFilter={hasActiveFilter}
          filterLabel={teamFilterLabel}
        />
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

      <div className="p-4 sm:px-6 bg-brand-50/50 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="finance-base-fee"
              className="font-semibold text-slate-700 whitespace-nowrap"
            >
              {isRecipient ? 'Fee dari Owner (Rp):' : 'Harga Klien (Rp):'}
            </label>
            <input
              id="finance-base-fee"
              ref={baseFeeInputRef}
              type="number"
              min={0}
              disabled={isBaseFeeInputDisabled}
              value={baseFeeStr}
              onChange={(e) => handleBaseFeeChange(e.target.value)}
              className={`px-3 py-1.5 border rounded-xl w-32 font-mono tabular-nums transition-colors ${
                isBaseFeeInputDisabled
                  ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                  : 'bg-white border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500'
              }`}
              placeholder="0"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-slate-200/80 text-slate-700">
          {effectiveBaseFee > 0 && (
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="text-slate-500">
                  {isRecipient ? 'Total dari Owner: ' : 'Tagihan Klien: '}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatRupiah(grossIncomingTotal)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Fee Keluar: </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatRupiah(totalFeeKeluar)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">
                  {isRecipient ? 'Pendapatan Partner: ' : 'Pendapatan Owner: '}
                </span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    netMarginTotal >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {formatRupiah(netMarginTotal)}
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {hasUnsavedFees && (
              <span className="inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Belum disimpan
              </span>
            )}

            {!editingUnlocked && hasLockedValuesInView && (
              <button
                type="button"
                disabled={maintenanceLocked}
                onClick={() => {
                  setEditingUnlocked(true);
                  setSubmitSuccess(false);
                }}
                className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ubah</span>
              </button>
            )}

            <button
              type="button"
              disabled={submittingFees || maintenanceLocked}
              onClick={() => void handleSubmitFeeConfig()}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold rounded-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap disabled:cursor-not-allowed"
            >
              {submittingFees ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : submitSuccess ? (
                <Check className="w-3.5 h-3.5" />
              ) : null}
              <span>
                {submittingFees
                  ? 'Menyimpan...'
                  : submitSuccess
                    ? 'Tersimpan'
                    : 'Simpan Fee'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="md:max-h-[32rem] md:overflow-y-auto">
        {summary.rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500">
            Tidak ada data yang cocok dengan filter yang dipilih.
          </p>
        ) : (
          <>
            {/* Mobile Cards View (< md) */}
            <div className="md:hidden">
              <div className="p-4 bg-brand-50/40 border-b border-slate-200/80 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="finance-quick-fee-mobile"
                    className="font-medium text-slate-700"
                  >
                    {quickFeeScopeLabel}
                  </label>
                  <button
                    type="button"
                    disabled={maintenanceLocked}
                    onClick={() => {
                      setBulkNoteInput('');
                      setBulkOnlyUnpaid(false);
                      setBulkPaymentModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-brand-600" />
                    <span>Status Sekaligus</span>
                  </button>
                </div>
                <input
                  id="finance-quick-fee-mobile"
                  type="number"
                  min={0}
                  disabled={!hasEditableVisibleRows || maintenanceLocked}
                  value={quickFeeStr}
                  onChange={(e) => handleQuickFeeChange(e.target.value)}
                  placeholder="Isi fee seragam (Rp)"
                  className={`w-full min-h-11 px-3.5 py-2 text-xs font-mono tabular-nums border rounded-xl ${
                    !hasEditableVisibleRows || maintenanceLocked
                      ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-white border-brand-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600'
                  }`}
                />
              </div>

              <div className="divide-y divide-slate-100">
                {summary.rows.map((row) => {
                  const resolvedUserId = getUserIdForLabel(
                    filteredSubmissions,
                    activeGroupBy,
                    row.label,
                  );
                  const currentFee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
                  const subtotal = row.count * currentFee;
                  const isRowLocked =
                    maintenanceLocked ||
                    (!editingUnlocked && lockedSetForActiveGroup.has(row.key));
                  const inputVal =
                    draftFeeStrs[activeGroupBy]?.[row.key] !== undefined
                      ? draftFeeStrs[activeGroupBy][row.key]
                      : String(currentFee);
                  const statusEntry = effectivePaymentStatuses[row.key];
                  const statusMeta =
                    PAYMENT_STATUS_META[statusEntry?.status ?? 'unpaid'];

                  return (
                    <div key={row.key} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-semibold truncate ${
                              row.isEmpty ? 'text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {row.label}
                          </p>
                          {row.supportingText && (
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {row.supportingText}
                            </p>
                          )}
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {row.count} item ·{' '}
                            <span className={`font-semibold ${statusMeta.textClass}`}>
                              {statusMeta.label}
                            </span>
                          </p>
                          {statusEntry?.note && (
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {statusEntry.note}
                            </p>
                          )}
                        </div>
                        <PaymentActionCell
                          userId={resolvedUserId}
                          rowLabel={row.label}
                          subtotal={subtotal}
                          disabled={maintenanceLocked}
                          statusEntry={statusEntry}
                          onUpdateStatus={(status, note) =>
                            handleUpdatePaymentStatus(row.key, status, note)
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 max-w-[180px]">
                          <label
                            htmlFor={`mobile-row-fee-${row.key}`}
                            className="sr-only"
                          >
                            Fee satuan untuk {row.label}
                          </label>
                          <input
                            id={`mobile-row-fee-${row.key}`}
                            type="number"
                            min={0}
                            disabled={isRowLocked}
                            value={inputVal}
                            onChange={(e) =>
                              handleRowFeeChange(row.key, e.target.value)
                            }
                            onBlur={() => handleRowFeeBlur(row.key)}
                            className={`w-full min-h-11 px-3 py-2 text-xs font-mono tabular-nums border rounded-xl ${
                              isRowLocked
                                ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                                : 'bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600'
                            }`}
                          />
                        </div>
                        <div className="text-right shrink-0">
                          <span className="block text-xs text-slate-500">Subtotal</span>
                          <span className="font-mono tabular-nums font-bold text-sm text-emerald-700">
                            {formatRupiah(subtotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-800 tabular-nums">
                    {summary.rows.length} kelompok · {summary.totalMatches} total
                  </p>
                  <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                    {paidCount}/{summary.rows.length} sudah dibayar
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-slate-500">Grand Total</p>
                  <p className="font-mono tabular-nums font-bold text-base text-emerald-800">
                    {formatRupiah(grandTotalPayment)}
                  </p>
                </div>
              </div>
            </div>

            {/* Desktop Table View (>= md) */}
            <table className="hidden md:table w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                <tr className="bg-brand-50/40 border-b border-slate-200 text-xs">
                  <th
                    colSpan={2}
                    className="py-2.5 px-5 text-right font-medium text-slate-600"
                  >
                    <label htmlFor="finance-quick-fee-input">
                      {quickFeeScopeLabel}
                    </label>
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap w-36">
                    <input
                      id="finance-quick-fee-input"
                      ref={quickFeeInputRef}
                      type="number"
                      min={0}
                      disabled={!hasEditableVisibleRows || maintenanceLocked}
                      value={quickFeeStr}
                      onChange={(e) => handleQuickFeeChange(e.target.value)}
                      placeholder="0"
                      aria-label={quickFeeScopeLabel}
                      className={`w-32 px-2.5 py-1.5 text-right text-xs font-mono tabular-nums border rounded-xl ${
                        !hasEditableVisibleRows || maintenanceLocked
                          ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                          : 'bg-white border-brand-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600'
                      }`}
                    />
                  </th>
                  <th colSpan={2} className="py-2.5 px-4" />
                </tr>
                <tr className="text-xs font-medium text-slate-600">
                  <th className="py-3 px-5">{activeLabel}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-24">Total</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-36">
                    Fee Satuan (Rp)
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap w-36">
                    Subtotal
                  </th>
                  <th className="py-3 px-4 text-center whitespace-nowrap w-28">
                    <button
                      type="button"
                      disabled={maintenanceLocked}
                      onClick={() => {
                        setBulkNoteInput('');
                        setBulkOnlyUnpaid(false);
                        setBulkPaymentModalOpen(true);
                      }}
                      title="Atur status pembayaran sekaligus"
                      aria-label="Atur status pembayaran sekaligus"
                      className="inline-flex items-center justify-center gap-1 min-h-9 px-3 py-1 rounded-full text-xs font-medium text-slate-700 hover:text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>Status</span>
                      <CheckCheck className="w-3.5 h-3.5 text-brand-600" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {summary.rows.map((row, rowIdx) => {
                  const resolvedUserId = getUserIdForLabel(
                    filteredSubmissions,
                    activeGroupBy,
                    row.label,
                  );
                  const currentFee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
                  const subtotal = row.count * currentFee;
                  const isRowLocked =
                    maintenanceLocked ||
                    (!editingUnlocked && lockedSetForActiveGroup.has(row.key));
                  const inputVal =
                    draftFeeStrs[activeGroupBy]?.[row.key] !== undefined
                      ? draftFeeStrs[activeGroupBy][row.key]
                      : String(currentFee);
                  return (
                    <tr key={row.key} className="hover:bg-slate-50/70 transition-colors">
                      <td
                        className={`py-3 px-5 ${
                          row.isEmpty ? 'text-slate-400' : 'text-slate-800'
                        }`}
                      >
                        <span className="block">{row.label}</span>
                        {row.supportingText && (
                          <span className="block text-xs text-slate-500 mt-0.5">
                            {row.supportingText}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {row.count}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <input
                          ref={rowIdx === 0 ? firstRowFeeInputRef : undefined}
                          type="number"
                          min={0}
                          disabled={isRowLocked}
                          aria-label={`Fee satuan untuk ${row.label}`}
                          value={inputVal}
                          onChange={(e) =>
                            handleRowFeeChange(row.key, e.target.value)
                          }
                          onBlur={() => handleRowFeeBlur(row.key)}
                          className={`w-32 px-2.5 py-1.5 text-right text-xs font-mono tabular-nums border rounded-xl ${
                            isRowLocked
                              ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                              : 'bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600'
                          }`}
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatRupiah(subtotal)}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <PaymentActionCell
                          userId={resolvedUserId}
                          rowLabel={row.label}
                          subtotal={subtotal}
                          disabled={maintenanceLocked}
                          statusEntry={effectivePaymentStatuses[row.key]}
                          onUpdateStatus={(status, note) =>
                            handleUpdatePaymentStatus(row.key, status, note)
                          }
                        />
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
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {summary.totalMatches}
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-slate-500 font-medium">
                    Grand Total:
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-800 text-base">
                    {formatRupiah(grandTotalPayment)}
                  </td>
                  <td className="py-3 px-4 text-center text-xs font-medium text-slate-600 whitespace-nowrap font-mono tabular-nums">
                    {paidCount}/{summary.rows.length}
                  </td>
                </tr>
              </tfoot>
            </table>
          </>
        )}
      </div>
    </section>

      {pdfConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setPdfConfirmOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={pdfModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={pdfTitleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-3xl shadow-xl max-w-md w-full p-6 border border-slate-200 outline-none fb-modal-panel"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <FileDown className="w-5 h-5" />
              </div>
              <div>
                <h3 id={pdfTitleId} className="text-base font-bold text-slate-900">
                  Nilai Fee Belum Diisi
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  Nominal fee pembayaran belum diisi. Anda dapat mengekspor PDF tanpa penghitungan biaya atau mengisi nominal fee terlebih dahulu.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPdfConfirmOpen(false);
                  void runPdfExport(false);
                }}
                className="min-h-11 sm:min-h-9 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
              >
                Export Tanpa Fee
              </button>
              <button
                type="button"
                onClick={handleFillPaymentFirst}
                className="min-h-11 sm:min-h-9 px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-colors cursor-pointer"
              >
                Isi Nominal Fee
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] text-left fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setBulkPaymentModalOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={bulkModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={bulkTitleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-3xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4 outline-none fb-modal-panel"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <CheckCheck className="w-5 h-5" />
              </div>
              <div>
                <h3
                  id={bulkTitleId}
                  className="text-base font-semibold text-slate-900"
                >
                  Status Pembayaran Sekaligus
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terapkan ke{' '}
                  <span className="font-semibold text-slate-700">
                    {bulkOnlyUnpaid ? unpaidVisibleCount : summary.rows.length}
                  </span>{' '}
                  baris ditampilkan
                </p>
              </div>
            </div>

            {unpaidVisibleCount > 0 && unpaidVisibleCount < summary.rows.length && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bulkOnlyUnpaid}
                  onChange={(e) => setBulkOnlyUnpaid(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>Hanya yang belum dibayar ({unpaidVisibleCount})</span>
              </label>
            )}

            <input
              type="text"
              maxLength={120}
              value={bulkNoteInput}
              onChange={(e) => setBulkNoteInput(e.target.value)}
              placeholder="Catatan singkat (opsional)"
              aria-label="Catatan status pembayaran sekaligus"
              className="w-full min-h-10 px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
            />

            <button
              type="button"
              onClick={() =>
                handleBulkUpdatePaymentStatus('paid', bulkNoteInput, bulkOnlyUnpaid)
              }
              className="w-full min-h-11 sm:min-h-10 py-2 px-4 text-xs font-semibold rounded-full bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Tandai Sudah Dibayar</span>
            </button>

            <div>
              <p className="text-xs font-medium text-slate-500 mb-1.5">
                Kondisi Lain
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus('hold', bulkNoteInput, bulkOnlyUnpaid)
                  }
                  className="min-h-10 sm:min-h-9 px-2.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Ditahan</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus('issue', bulkNoteInput, bulkOnlyUnpaid)
                  }
                  className="min-h-10 sm:min-h-9 px-2.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  <span>Kendala Rekening</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus(
                      'cancelled',
                      bulkNoteInput,
                      bulkOnlyUnpaid,
                    )
                  }
                  className="min-h-10 sm:min-h-9 px-2.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  <span>Dibatalkan</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus(
                      'unpaid',
                      bulkNoteInput,
                      bulkOnlyUnpaid,
                    )
                  }
                  className="min-h-10 sm:min-h-9 px-2.5 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Belum Dibayar</span>
                </button>
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setBulkPaymentModalOpen(false)}
                className="min-h-11 sm:min-h-9 px-4 py-2 text-sm font-medium bg-white border border-slate-200 text-slate-700 rounded-full hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function FinancePage() {
  const {
    profile,
    entitlement,
    refreshEntitlement,
    applyEntitlementUpdate,
    updateVisibilitySettings,
  } = useAuth();
  const { effectivePhase } = useMaintenance();
  const isMaintenanceLocked = effectivePhase === 'locked';
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const requestedRecapId = searchParams.get('recapId');
  const activeTab: FinanceTab =
    tabParam === 'pendapatan' ? 'pendapatan' : 'pembayaran';

  const [recaps, setRecaps] = useState<RecapRecord[]>([]);
  const [ownedShares, setOwnedShares] = useState<RecapShareRecord[]>([]);
  const [incomingShares, setIncomingShares] = useState<RecapShareRecord[]>([]);
  const [personalPayments, setPersonalPayments] = useState<PersonalPaymentRecord[]>([]);
  const [ownedConnections, setOwnedConnections] = useState<TeamConnection[]>([]);
  const [joinedConnections, setJoinedConnections] = useState<TeamConnection[]>([]);
  const [loadingRecaps, setLoadingRecaps] = useState(true);
  const [loadingIncoming, setLoadingIncoming] = useState(true);
  const [loadingPersonal, setLoadingPersonal] = useState(true);
  const [transactionsLoadError, setTransactionsLoadError] = useState<string | null>(
    null,
  );
  const [transactionsRetryTick, setTransactionsRetryTick] = useState(0);
  const [activeSelection, setActiveSelection] = useState<{
    recap: RecapRecord;
    shareId?: string;
  } | null>(null);
  const [activePersonalPaymentId, setActivePersonalPaymentId] = useState<string | null>(
    null,
  );
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [openingShareId, setOpeningShareId] = useState<string | null>(null);
  const [completionFilter, setCompletionFilter] =
    useState<RecapCompletionFilter>('all');
  const [togglingCompletionKey, setTogglingCompletionKey] = useState<
    string | null
  >(null);
  const [removingFinanceKey, setRemovingFinanceKey] = useState<string | null>(
    null,
  );
  const [recapPanelHasUnsavedFees, setRecapPanelHasUnsavedFees] = useState(false);
  const [pendingUnsavedAction, setPendingUnsavedAction] = useState<
    (() => void) | null
  >(null);
  const [confirmRemoveFinanceTarget, setConfirmRemoveFinanceTarget] = useState<{
    recap: RecapRecord;
    share?: RecapShareRecord;
  } | null>(null);
  const [seedingDummy, setSeedingDummy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const removeFinanceModalRef = useRef<HTMLDivElement>(null);
  const removeFinanceTitleId = useId();
  const leaveUnsavedModalRef = useRef<HTMLDivElement>(null);
  const leaveUnsavedTitleId = useId();

  useModalFocusTrap(
    Boolean(confirmRemoveFinanceTarget),
    removeFinanceModalRef,
    () => {
      if (!removingFinanceKey) setConfirmRemoveFinanceTarget(null);
    },
  );
  useModalFocusTrap(Boolean(pendingUnsavedAction), leaveUnsavedModalRef, () =>
    setPendingUnsavedAction(null),
  );

  // Earnings State
  const [totalEarnings, setTotalEarnings] = useState<number>(0);
  const [earningsItems, setEarningsItems] = useState<EarningsLedgerItem[]>([]);
  const [earningsLoaded, setEarningsLoaded] = useState(false);
  const [earningsLoadError, setEarningsLoadError] = useState<string | null>(null);
  const [earningsRetryTick, setEarningsRetryTick] = useState(0);
  const [dashboardEarningsWidget, setDashboardEarningsWidget] = useState(false);

  // Payment Methods State
  const [myPayment, setMyPayment] = useState<PaymentInfo | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false);
  const [paymentMethodsLoadError, setPaymentMethodsLoadError] = useState<string | null>(null);
  const [paymentMethodsRetryTick, setPaymentMethodsRetryTick] = useState(0);
  const [paymentFormMode, setPaymentFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [providerInput, setProviderInput] = useState('');
  const [numberInput, setNumberInput] = useState('');
  const [holderInput, setHolderInput] = useState('');
  const [paymentFieldErrors, setPaymentFieldErrors] = useState<PaymentFieldErrors>({});
  const [savingPayment, setSavingPayment] = useState(false);
  const [selectingPaymentId, setSelectingPaymentId] = useState<string | null>(null);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [copiedMethodId, setCopiedMethodId] = useState<string | null>(null);
  const [confirmDeleteMethodId, setConfirmDeleteMethodId] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] = useState<PaidPlanTier>('creator');
  const [upgradeInitialTab, setUpgradeInitialTab] = useState<'pass' | 'payg'>('pass');
  const [upgradeInitialPaygItem, setUpgradeInitialPaygItem] = useState<
    import('@/src/config/plans').PaygItemId | undefined
  >(undefined);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<SuccessToastItem | null>(null);
  const toastIdRef = useRef(0);
  const providerInputRef = useRef<HTMLInputElement | null>(null);
  const legacyMigratedRef = useRef(false);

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

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setRecaps([]);
      setOwnedShares([]);
      setIncomingShares([]);
      setPersonalPayments([]);
      setOwnedConnections([]);
      setJoinedConnections([]);
      setDashboardEarningsWidget(false);
      setTransactionsLoadError(null);
      setLoadingRecaps(false);
      setLoadingIncoming(false);
      setLoadingPersonal(false);
      return;
    }

    setTransactionsLoadError(null);
    setLoadingRecaps(true);
    setLoadingIncoming(true);
    setLoadingPersonal(true);

    const handleSubscribeErr = () => {
      setTransactionsLoadError(
        'Gagal memuat daftar transaksi keuangan. Silakan coba lagi.',
      );
    };

    const unsubRecaps = subscribeUserRecaps(
      profileUid,
      (data) => {
        setRecaps(data);
        setLoadingRecaps(false);
      },
      () => {
        setLoadingRecaps(false);
        handleSubscribeErr();
      },
    );
    const unsubOwnedShares = subscribeOwnedRecapShares(profileUid, setOwnedShares);
    const unsubIncomingShares = subscribeIncomingRecapShares(
      profileUid,
      (shares) => {
        setIncomingShares(shares);
        setLoadingIncoming(false);
      },
      () => {
        setLoadingIncoming(false);
        handleSubscribeErr();
      },
    );
    const unsubPersonal = subscribeUserPersonalPayments(
      profileUid,
      (payments) => {
        setPersonalPayments(payments);
        setLoadingPersonal(false);
      },
      () => {
        setLoadingPersonal(false);
        handleSubscribeErr();
      },
    );
    const unsubOwnedConn = subscribeMyTeamConnections(profileUid, setOwnedConnections);
    const unsubJoinedConn = subscribeJoinedTeamConnections(
      profileUid,
      setJoinedConnections,
    );
    const unsubEarningsWidget = subscribeDashboardEarningsWidgetEnabled(
      profileUid,
      setDashboardEarningsWidget,
    );

    return () => {
      unsubRecaps();
      unsubOwnedShares();
      unsubIncomingShares();
      unsubPersonal();
      unsubOwnedConn();
      unsubJoinedConn();
      unsubEarningsWidget();
    };
  }, [profileUid, transactionsRetryTick]);

  useEffect(() => {
    if (!profileUid) {
      setTotalEarnings(0);
      setEarningsItems([]);
      setEarningsLoaded(false);
      setEarningsLoadError(null);
      return;
    }

    setEarningsLoadError(null);
    const unsubEarnings = subscribeUserEarningsSummary(
      profileUid,
      (summary) => {
        setTotalEarnings(summary.totalEarnings);
        setEarningsItems(summary.items);
        setEarningsLoaded(true);
        setEarningsLoadError(null);
      },
      (err) => {
        setEarningsLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat ringkasan dan riwayat pendapatan.',
        );
      },
    );

    return () => {
      unsubEarnings();
    };
  }, [earningsRetryTick, profileUid]);

  useEffect(() => {
    if (!profileUid) {
      setMyPayment(null);
      setPaymentMethods([]);
      setPaymentMethodsLoaded(false);
      setPaymentMethodsLoadError(null);
      return;
    }

    setPaymentMethodsLoadError(null);
    const unsubPayment = subscribeMyPaymentInfo(profileUid, (info) => {
      setMyPayment(info);
    });
    const unsubMethods = subscribeMyPaymentMethods(
      profileUid,
      (methods) => {
        setPaymentMethods(methods);
        setPaymentMethodsLoaded(true);
        setPaymentMethodsLoadError(null);
      },
      (err) => {
        setPaymentMethodsLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar rekening pembayaran.',
        );
      },
    );

    return () => {
      unsubPayment();
      unsubMethods();
    };
  }, [paymentMethodsRetryTick, profileUid]);

  useEffect(() => {
    if (!requestedRecapId || !profileUid) return;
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
  }, [loadingRecaps, profileUid, recaps, requestedRecapId, setSearchParams]);

  useEffect(() => {
    if (
      !profile ||
      !paymentMethodsLoaded ||
      legacyMigratedRef.current ||
      paymentMethods.length > 0 ||
      !myPayment ||
      myPayment.activeMethodId
    ) {
      return;
    }

    legacyMigratedRef.current = true;
    void addMyPaymentMethod(
      profile.uid,
      {
        providerName: myPayment.providerName,
        accountNumber: myPayment.accountNumber,
        accountHolder: myPayment.accountHolder,
      },
      true,
    ).catch((err) => {
      console.error('Legacy payment migration failed:', err);
      legacyMigratedRef.current = false;
    });
  }, [myPayment, paymentMethods.length, paymentMethodsLoaded, profile]);

  const acceptedIncomingShares = useMemo(
    () => incomingShares.filter((s) => s.status === 'accepted'),
    [incomingShares],
  );

  const pulledRecaps = useMemo(
    () => recaps.filter((r) => Boolean(r.inFinance)),
    [recaps],
  );
  const unpulledRecaps = useMemo(
    () => recaps.filter((r) => !r.inFinance),
    [recaps],
  );
  const pulledAcceptedShares = useMemo(
    () => acceptedIncomingShares.filter((s) => Boolean(s.inFinance)),
    [acceptedIncomingShares],
  );
  const unpulledAcceptedShares = useMemo(
    () => acceptedIncomingShares.filter((s) => !s.inFinance),
    [acceptedIncomingShares],
  );
  const totalUnpulledCount = unpulledRecaps.length + unpulledAcceptedShares.length;

  const connectedPayees = useMemo(
    () =>
      profileUid
        ? buildConnectedPayeeOptions(profileUid, ownedConnections, joinedConnections)
        : [],
    [joinedConnections, ownedConnections, profileUid],
  );

  const activePersonalPayment = useMemo(
    () =>
      activePersonalPaymentId
        ? (personalPayments.find((p) => p.id === activePersonalPaymentId) ?? null)
        : null,
    [activePersonalPaymentId, personalPayments],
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

  const guardUnsavedRecapFees = (action: () => void) => {
    if (activeSelection && recapPanelHasUnsavedFees) {
      setPendingUnsavedAction(() => action);
      return;
    }
    action();
  };

  const handleSwitchTab = (nextTab: FinanceTab) => {
    guardUnsavedRecapFees(() => {
      setRecapPanelHasUnsavedFees(false);
      setActiveSelection(null);
      setActivePersonalPaymentId(null);
      setPageError(null);
      setSearchParams(nextTab === 'pendapatan' ? { tab: 'pendapatan' } : {}, {
        replace: true,
      });
    });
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
      setActivePersonalPaymentId(null);
      setActiveSelection({ recap: recapData, shareId: share.id });
    } catch {
      setPageError('Gagal membuka pembayaran untuk rekap ini.');
    } finally {
      setOpeningShareId(null);
    }
  };

  const handlePullSelectedRecaps = async (
    recapIds: string[],
    shareIds: string[],
  ) => {
    if (isMaintenanceLocked) return;
    await pullRecapsIntoFinance({ recapIds, shareIds });
    const nowIso = new Date().toISOString();
    if (recapIds.length > 0) {
      const pulledSet = new Set(recapIds);
      setRecaps((curr) =>
        curr.map((item) =>
          pulledSet.has(item.id)
            ? { ...item, inFinance: true, inFinanceAt: nowIso }
            : item,
        ),
      );
    }
    if (shareIds.length > 0) {
      const pulledShareSet = new Set(shareIds);
      setIncomingShares((curr) =>
        curr.map((item) =>
          pulledShareSet.has(item.id)
            ? { ...item, inFinance: true, inFinanceAt: nowIso }
            : item,
        ),
      );
    }
    showSuccessToast('Rekap berhasil ditarik ke Keuangan.');
  };

  const handleRemoveRecapFromFinance = async (
    recap: RecapRecord,
    share?: RecapShareRecord,
  ) => {
    if (isMaintenanceLocked) return;
    const key = share ? `share:${share.id}` : `recap:${recap.id}`;
    if (removingFinanceKey) return;
    setPageError(null);
    setRemovingFinanceKey(key);
    try {
      if (share) {
        const updated = await updateRecapShareInFinance(share.id, false);
        setIncomingShares((curr) =>
          curr.map((item) => (item.id === updated.id ? updated : item)),
        );
      } else {
        const updated = await updateRecapInFinance(recap.id, false);
        setRecaps((curr) =>
          curr.map((item) => (item.id === updated.id ? updated : item)),
        );
      }
      setConfirmRemoveFinanceTarget(null);
      setRecapPanelHasUnsavedFees(false);
      setActiveSelection(null);
      showSuccessToast('Rekap dikeluarkan dari Keuangan.');
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : 'Gagal mengeluarkan rekap dari Keuangan.',
      );
    } finally {
      setRemovingFinanceKey(null);
    }
  };

  const handleToggleRecapCompletion = async (recap: RecapRecord) => {
    if (isMaintenanceLocked) return;
    const key = `recap:${recap.id}`;
    if (togglingCompletionKey) return;
    const nextCompleted = !recap.isCompleted;
    const prevRecaps = recaps;
    const prevSelection = activeSelection;
    const optimisticAt = nextCompleted ? new Date().toISOString() : null;

    setPageError(null);
    setTogglingCompletionKey(key);
    setRecaps((current) =>
      current.map((item) =>
        item.id === recap.id
          ? { ...item, isCompleted: nextCompleted, completedAt: optimisticAt }
          : item,
      ),
    );
    if (activeSelection && !activeSelection.shareId && activeSelection.recap.id === recap.id) {
      setActiveSelection({
        ...activeSelection,
        recap: {
          ...activeSelection.recap,
          isCompleted: nextCompleted,
          completedAt: optimisticAt,
        },
      });
    }

    try {
      const updated = await updateRecapCompletion(recap.id, nextCompleted);
      setRecaps((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setActiveSelection((current) => {
        if (!current || current.shareId || current.recap.id !== updated.id) {
          return current;
        }
        return { ...current, recap: updated };
      });
      showSuccessToast(
        nextCompleted
          ? 'Pembayaran rekap ditandai selesai.'
          : 'Status selesai rekap dibatalkan.',
      );
    } catch (error) {
      setRecaps(prevRecaps);
      setActiveSelection(prevSelection);
      setPageError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status selesai rekap.',
      );
    } finally {
      setTogglingCompletionKey(null);
    }
  };

  const handleToggleShareCompletion = async (share: RecapShareRecord) => {
    if (isMaintenanceLocked) return;
    const key = `share:${share.id}`;
    if (togglingCompletionKey) return;
    const nextCompleted = !share.isCompleted;
    const prevIncoming = incomingShares;
    const prevSelection = activeSelection;
    const optimisticAt = nextCompleted ? new Date().toISOString() : null;

    setPageError(null);
    setTogglingCompletionKey(key);
    setIncomingShares((current) =>
      current.map((item) =>
        item.id === share.id
          ? { ...item, isCompleted: nextCompleted, completedAt: optimisticAt }
          : item,
      ),
    );
    if (activeSelection?.shareId === share.id) {
      setActiveSelection({
        ...activeSelection,
        recap: {
          ...activeSelection.recap,
          isCompleted: nextCompleted,
          completedAt: optimisticAt,
        },
      });
    }

    try {
      const updated = await updateRecapShareCompletion(share.id, nextCompleted);
      setIncomingShares((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setActiveSelection((current) => {
        if (!current || current.shareId !== updated.id) return current;
        return {
          ...current,
          recap: {
            ...current.recap,
            isCompleted: updated.isCompleted,
            completedAt: updated.completedAt,
          },
        };
      });
      showSuccessToast(
        nextCompleted
          ? 'Pembayaran rekap ditandai selesai.'
          : 'Status selesai rekap dibatalkan.',
      );
    } catch (error) {
      setIncomingShares(prevIncoming);
      setActiveSelection(prevSelection);
      setPageError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status selesai rekap.',
      );
    } finally {
      setTogglingCompletionKey(null);
    }
  };

  const handleTogglePersonalCompletion = async (payment: PersonalPaymentRecord) => {
    if (isMaintenanceLocked) return;
    const key = `personal:${payment.id}`;
    if (togglingCompletionKey) return;
    const nextCompleted = !payment.isCompleted;
    const prevPayments = personalPayments;
    const optimisticAt = nextCompleted ? new Date().toISOString() : null;

    setPageError(null);
    setTogglingCompletionKey(key);
    setPersonalPayments((curr) =>
      curr.map((item) =>
        item.id === payment.id
          ? { ...item, isCompleted: nextCompleted, completedAt: optimisticAt }
          : item,
      ),
    );

    try {
      const updated = await updatePersonalPaymentCompletion(
        payment.id,
        nextCompleted,
      );
      setPersonalPayments((curr) =>
        curr.map((item) => (item.id === updated.id ? updated : item)),
      );
      showSuccessToast(
        nextCompleted
          ? 'Pembayaran langsung ditandai selesai.'
          : 'Status selesai pembayaran dibatalkan.',
      );
    } catch (error) {
      setPersonalPayments(prevPayments);
      setPageError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status selesai pembayaran personal.',
      );
    } finally {
      setTogglingCompletionKey(null);
    }
  };

  const totalCombinedItemsCount =
    personalPayments.length + pulledRecaps.length + pulledAcceptedShares.length;
  const completedCombinedCount = useMemo(
    () =>
      personalPayments.filter((p) => Boolean(p.isCompleted)).length +
      pulledRecaps.filter((r) => Boolean(r.isCompleted)).length +
      pulledAcceptedShares.filter((s) => Boolean(s.isCompleted)).length,
    [personalPayments, pulledAcceptedShares, pulledRecaps],
  );
  const pendingCombinedCount = totalCombinedItemsCount - completedCombinedCount;

  const filteredPersonalPayments = useMemo(() => {
    if (completionFilter === 'pending') {
      return personalPayments.filter((p) => !p.isCompleted);
    }
    if (completionFilter === 'completed') {
      return personalPayments.filter((p) => Boolean(p.isCompleted));
    }
    return personalPayments;
  }, [completionFilter, personalPayments]);

  const filteredRecaps = useMemo(() => {
    if (completionFilter === 'pending') {
      return pulledRecaps.filter((r) => !r.isCompleted);
    }
    if (completionFilter === 'completed') {
      return pulledRecaps.filter((r) => Boolean(r.isCompleted));
    }
    return pulledRecaps;
  }, [completionFilter, pulledRecaps]);

  const filteredAcceptedShares = useMemo(() => {
    if (completionFilter === 'pending') {
      return pulledAcceptedShares.filter((s) => !s.isCompleted);
    }
    if (completionFilter === 'completed') {
      return pulledAcceptedShares.filter((s) => Boolean(s.isCompleted));
    }
    return pulledAcceptedShares;
  }, [completionFilter, pulledAcceptedShares]);

  const openAddPaymentForm = () => {
    setPaymentError(null);
    setPaymentFieldErrors({});
    setConfirmDeleteMethodId(null);
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
    setPaymentFormMode('add');
    window.setTimeout(() => {
      providerInputRef.current?.focus();
    }, 40);
  };

  const openEditPaymentForm = (method: PaymentMethod) => {
    setPaymentError(null);
    setPaymentFieldErrors({});
    setConfirmDeleteMethodId(null);
    setEditingPaymentId(method.id);
    setProviderInput(method.providerName);
    setNumberInput(method.accountNumber);
    setHolderInput(method.accountHolder);
    setPaymentFormMode('edit');
    window.setTimeout(() => {
      providerInputRef.current?.focus();
    }, 40);
  };

  const closePaymentForm = () => {
    setPaymentFormMode('closed');
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
    setPaymentFieldErrors({});
  };

  const activePaymentId = myPayment?.activeMethodId ?? paymentMethods[0]?.id ?? null;

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setPaymentError(null);

    const nextErrors: PaymentFieldErrors = {};
    if (!providerInput.trim()) {
      nextErrors.providerName = 'Nama Bank atau E-Wallet wajib diisi.';
    }
    if (!numberInput.trim()) {
      nextErrors.accountNumber = 'Nomor rekening atau nomor E-Wallet wajib diisi.';
    }
    if (!holderInput.trim()) {
      nextErrors.accountHolder = 'Nama pemilik rekening wajib diisi.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setPaymentFieldErrors(nextErrors);
      return;
    }

    setPaymentFieldErrors({});
    setSavingPayment(true);
    try {
      if (paymentFormMode === 'edit' && editingPaymentId) {
        const isDisplayed =
          activePaymentId === editingPaymentId || paymentMethods.length === 1;
        await updateMyPaymentMethod(
          profile.uid,
          editingPaymentId,
          {
            providerName: providerInput,
            accountNumber: numberInput,
            accountHolder: holderInput,
          },
          isDisplayed,
        );
        showSuccessToast('Informasi rekening diperbarui.');
      } else {
        const shouldDisplay = paymentMethods.length === 0 || !myPayment;
        await addMyPaymentMethod(
          profile.uid,
          {
            providerName: providerInput,
            accountNumber: numberInput,
            accountHolder: holderInput,
          },
          shouldDisplay,
        );
        showSuccessToast('Rekening penarikan ditambahkan.');
      }
      closePaymentForm();
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan informasi rekening.',
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const handleSelectDisplayedPayment = async (method: PaymentMethod) => {
    if (!profile || selectingPaymentId || activePaymentId === method.id) return;
    setPaymentError(null);
    setSelectingPaymentId(method.id);
    try {
      await selectDisplayedPaymentMethod(profile.uid, method);
      showSuccessToast('Rekening utama diperbarui.');
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : 'Gagal memilih rekening utama.',
      );
    } finally {
      setSelectingPaymentId(null);
    }
  };

  const handleCopyAccountNumber = async (method: PaymentMethod) => {
    setPaymentError(null);
    try {
      await navigator.clipboard.writeText(method.accountNumber);
      setCopiedMethodId(method.id);
      window.setTimeout(() => setCopiedMethodId(null), 2000);
    } catch {
      setPaymentError('Gagal menyalin nomor rekening ke clipboard.');
    }
  };

  const handleDeletePaymentMethod = async (method: PaymentMethod) => {
    if (!profile) return;
    setPaymentError(null);
    setSavingPayment(true);
    try {
      const remaining = paymentMethods.filter((m) => m.id !== method.id);
      const wasDisplayed = activePaymentId === method.id;
      await deleteMyPaymentMethod(
        profile.uid,
        method.id,
        wasDisplayed,
        remaining[0] ?? null,
      );
      setConfirmDeleteMethodId(null);
      if (editingPaymentId === method.id) {
        closePaymentForm();
      }
      showSuccessToast('Rekening dihapus.');
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : 'Gagal menghapus rekening.',
      );
    } finally {
      setSavingPayment(false);
    }
  };

  const handleChangePaymentVisibility = async (scope: VisibilityScope) => {
    if (!profile || savingVisibility || (profile.paymentVisibility ?? 'team') === scope) {
      return;
    }
    setPaymentError(null);
    setSavingVisibility(true);
    try {
      await updateVisibilitySettings({ paymentVisibility: scope });
      const scopeLabel =
        scope === 'private' ? 'Privat' : scope === 'public' ? 'Publik' : 'Tim Terhubung';
      showSuccessToast(`Visibilitas rekening diubah menjadi ${scopeLabel}.`);
    } catch (error) {
      setPaymentError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui visibilitas rekening.',
      );
    } finally {
      setSavingVisibility(false);
    }
  };

  if (!profile) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="w-full max-w-md">
          <AuthFormCard reason="Masuk atau daftar akun Forbuz untuk mengelola transaksi tim, dompet pendapatan, dan rekening penarikan." />
        </div>
      </div>
    );
  }

  const isAccountSecured = Boolean(profile.hasPassword || profile.hasGoogleLinked);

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

  if (activeTab === 'pembayaran' && activePersonalPayment) {
    return (
      <>
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
        <div className="max-w-5xl mx-auto fb-panel-enter">
          {isMaintenanceLocked && (
            <div className="mb-5 flex items-center gap-2.5 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Mode pemeliharaan aktif. Pengubahan data keuangan dinonaktifkan sementara.
              </span>
            </div>
          )}
          <PersonalPaymentDetailView
            payment={activePersonalPayment}
            contacts={connectedPayees}
            isTogglingCompletion={
              togglingCompletionKey === `personal:${activePersonalPayment.id}`
            }
            maintenanceLocked={isMaintenanceLocked}
            onBack={() => setActivePersonalPaymentId(null)}
            onUpdated={(updated) => {
              setPersonalPayments((curr) =>
                curr.map((item) => (item.id === updated.id ? updated : item)),
              );
            }}
            onDeleted={(deletedId) => {
              setPersonalPayments((curr) =>
                curr.filter((item) => item.id !== deletedId),
              );
              setActivePersonalPaymentId(null);
            }}
            onToggleCompletion={(p) => void handleTogglePersonalCompletion(p)}
            onSuccessToast={showSuccessToast}
          />
        </div>
      </div>

      <SuccessToast
        toast={successToast}
        onDismiss={() => setSuccessToast(null)}
      />
      </>
    );
  }

  if (activeTab === 'pembayaran' && activeRecap) {
    const rawSubmissions = activeRecap.summaryData.submissions ?? [];
    const submissions =
      isRecipient && activeShareRecord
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
    const formsBreakdown = Object.values(summaryData.submissionsByForm ?? {}).filter(
      (item) => !isRecipient || item.count > 0,
    );
    const activeRecapShares = ownedShares.filter(
      (s) => s.recapId === activeRecap.id,
    );
    const isDetailCompleted = Boolean(
      isRecipient
        ? (activeShareRecord?.isCompleted ?? activeRecap.isCompleted)
        : activeRecap.isCompleted,
    );
    const detailCompletedAt = isRecipient
      ? (activeShareRecord?.completedAt ?? activeRecap.completedAt)
      : activeRecap.completedAt;
    const isDetailInFinance = Boolean(
      isRecipient
        ? (activeShareRecord?.inFinance ?? activeRecap.inFinance)
        : activeRecap.inFinance,
    );
    const detailToggleKey =
      isRecipient && activeShareRecord
        ? `share:${activeShareRecord.id}`
        : `recap:${activeRecap.id}`;
    const isTogglingDetail = togglingCompletionKey === detailToggleKey;
    const isRemovingFinance = removingFinanceKey === detailToggleKey;

    return (
      <>
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
        <div className="max-w-5xl mx-auto space-y-6 fb-panel-enter">
          {isMaintenanceLocked && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-800">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Mode pemeliharaan aktif. Pengubahan data keuangan dinonaktifkan sementara.
              </span>
            </div>
          )}

          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() =>
                  guardUnsavedRecapFees(() => {
                    setRecapPanelHasUnsavedFees(false);
                    setActiveSelection(null);
                  })
                }
                aria-label="Kembali ke daftar pembayaran"
                className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 text-slate-600 hover:text-slate-900 bg-slate-100/80 hover:bg-slate-200/80 rounded-full transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                    {activeRecap.title}
                  </h1>
                  {isDetailCompleted && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap">
                      <CheckCircle2 className="w-4 h-4" />
                      Selesai
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatIndonesianDateTime(activeRecap.createdAt)}
                  {isRecipient && activeShareRecord
                    ? ` · Dari ${activeShareRecord.ownerName}`
                    : ''}
                  {activeRecap.summaryData.hasApprovement &&
                  activeRecap.summaryData.approvalFilter &&
                  activeRecap.summaryData.approvalFilter !== 'all'
                    ? ` · Filter: ${RECAP_APPROVAL_FILTER_LABELS[activeRecap.summaryData.approvalFilter]}`
                    : ''}
                  {activeRecap.summaryData.hasStagedForms
                    ? ' · Multi-Halaman Submit'
                    : ''}
                  {isDetailCompleted && detailCompletedAt
                    ? ` · Ditandai selesai ${formatIndonesianDate(detailCompletedAt)}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {isDetailInFinance && (
                <button
                  type="button"
                  disabled={isRemovingFinance || isMaintenanceLocked}
                  onClick={() =>
                    guardUnsavedRecapFees(() =>
                      setConfirmRemoveFinanceTarget({
                        recap: activeRecap,
                        share: isRecipient ? activeShareRecord : undefined,
                      }),
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isRemovingFinance && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Keluarkan dari Keuangan</span>
                </button>
              )}

              <button
                type="button"
                disabled={isTogglingDetail || isMaintenanceLocked}
                onClick={() => {
                  if (isRecipient && activeShareRecord) {
                    void handleToggleShareCompletion(activeShareRecord);
                  } else if (!isRecipient) {
                    void handleToggleRecapCompletion(activeRecap);
                  }
                }}
                className={`inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold rounded-full border transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                  isDetailCompleted
                    ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-xs'
                }`}
              >
                {isTogglingDetail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isDetailCompleted ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isDetailCompleted ? 'Batalkan Selesai' : 'Tandai Selesai'}
                </span>
              </button>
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

          <FinanceRecapPayoutPanel
            recap={{ ...activeRecap, summaryData }}
            shareRecord={activeShareRecord}
            ownedShares={activeRecapShares}
            isRecipient={isRecipient}
            formsBreakdown={formsBreakdown}
            pdfWatermark={entitlement.limits.pdfWatermark}
            allowCustomPdfWatermark={entitlement.limits.allowCustomPdfWatermark}
            customWatermarkConfig={entitlement.pdfWatermarkConfig ?? null}
            maintenanceLocked={isMaintenanceLocked}
            onUnsavedFeesChange={setRecapPanelHasUnsavedFees}
            onSuccessToast={showSuccessToast}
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

      {confirmRemoveFinanceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => {
              if (!removingFinanceKey) setConfirmRemoveFinanceTarget(null);
            }}
            aria-hidden="true"
          />
          <div
            ref={removeFinanceModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={removeFinanceTitleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-3xl shadow-xl max-w-md w-full p-6 border border-slate-200 space-y-4 outline-none fb-modal-panel"
          >
            <div className="space-y-1.5">
              <h3
                id={removeFinanceTitleId}
                className="text-base font-bold text-slate-900"
              >
                Keluarkan dari Keuangan?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Rekap{' '}
                <strong className="text-slate-900">
                  {confirmRemoveFinanceTarget.recap.title}
                </strong>{' '}
                akan dikeluarkan dari daftar Keuangan. Data rekapitulasi tetap tersimpan di halaman Rekapitulasi dan dapat ditarik kembali kapan saja.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(removingFinanceKey)}
                onClick={() => setConfirmRemoveFinanceTarget(null)}
                className="min-h-11 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={Boolean(removingFinanceKey)}
                onClick={() =>
                  void handleRemoveRecapFromFinance(
                    confirmRemoveFinanceTarget.recap,
                    confirmRemoveFinanceTarget.share,
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-full transition-colors cursor-pointer"
              >
                {removingFinanceKey && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Keluarkan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingUnsavedAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setPendingUnsavedAction(null)}
            aria-hidden="true"
          />
          <div
            ref={leaveUnsavedModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={leaveUnsavedTitleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-3xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4 outline-none fb-modal-panel"
          >
            <div className="space-y-1.5">
              <h3
                id={leaveUnsavedTitleId}
                className="text-base font-bold text-slate-900"
              >
                Perubahan Fee Belum Disimpan
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Anda mengubah nominal fee namun belum menekan tombol Simpan Fee. Melanjutkan sekarang akan membuang perubahan yang belum disimpan.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingUnsavedAction(null)}
                className="min-h-11 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
              >
                Tetap di Halaman
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextAction = pendingUnsavedAction;
                  setPendingUnsavedAction(null);
                  setRecapPanelHasUnsavedFees(false);
                  nextAction();
                }}
                className="min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-full transition-colors cursor-pointer"
              >
                Buang &amp; Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {sharedBillingModals}
      </>
    );
  }

  const handleFinanceTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const order: FinanceTab[] = ['pembayaran', 'pendapatan'];
    const idx = order.indexOf(activeTab);
    if (idx === -1) return;
    let nextTab: FinanceTab | null = null;
    if (e.key === 'ArrowRight') nextTab = order[(idx + 1) % order.length];
    else if (e.key === 'ArrowLeft') nextTab = order[(idx - 1 + order.length) % order.length];
    else if (e.key === 'Home') nextTab = order[0];
    else if (e.key === 'End') nextTab = order[order.length - 1];
    if (nextTab) {
      e.preventDefault();
      handleSwitchTab(nextTab);
      document.getElementById(`finance-tab-${nextTab}`)?.focus();
    }
  };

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

      <div className="max-w-5xl mx-auto relative z-10 space-y-7">
        {/* Hero Intro */}
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0 max-w-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
                <Wallet className="w-6 h-6" />
              </div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Keuangan
              </h1>
            </div>
            <p className="mt-3 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Kelola transaksi tim, ringkasan dompet pendapatan, dan rekening penarikan Anda.
            </p>
          </div>

          {/* Subtle geometric accent matching hero proportion on wider screens */}
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center justify-center relative w-28 h-24 shrink-0 pointer-events-none select-none"
          >
            <div className="absolute inset-0 rounded-full bg-brand-200/40 dark:bg-brand-500/15 blur-xl" />
            <div className="relative w-20 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-lg shadow-brand-600/25 -rotate-6 flex items-center justify-center border border-white/30">
              <div className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center text-white">
                <Wallet className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {/* Unified Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label="Menu Keuangan"
          onKeyDown={handleFinanceTabKeyDown}
          className="grid grid-cols-2 w-full sm:max-w-[500px] p-1.5 fb-finance-surface border border-slate-200/80 rounded-full"
        >
          <button
            id="finance-tab-pembayaran"
            type="button"
            role="tab"
            tabIndex={activeTab === 'pembayaran' ? 0 : -1}
            aria-selected={activeTab === 'pembayaran'}
            aria-controls="finance-panel-pembayaran"
            onClick={() => handleSwitchTab('pembayaran')}
            className={`inline-flex items-center justify-center gap-2 px-4 min-h-11 text-xs sm:text-sm rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap ${
              activeTab === 'pembayaran'
                ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Transaksi</span>
          </button>
          <button
            id="finance-tab-pendapatan"
            type="button"
            role="tab"
            tabIndex={activeTab === 'pendapatan' ? 0 : -1}
            aria-selected={activeTab === 'pendapatan'}
            aria-controls="finance-panel-pendapatan"
            onClick={() => handleSwitchTab('pendapatan')}
            className={`inline-flex items-center justify-center gap-2 px-4 min-h-11 text-xs sm:text-sm rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap ${
              activeTab === 'pendapatan'
                ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900 font-medium'
            }`}
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>Dompet Saya</span>
          </button>
        </div>

        {isMaintenanceLocked && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Mode pemeliharaan aktif. Pengubahan data keuangan dinonaktifkan sementara.
            </span>
          </div>
        )}

        {pageError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pageError}</span>
          </div>
        )}

        {activeTab === 'pembayaran' ? (
          <div
            key="pembayaran"
            id="finance-panel-pembayaran"
            role="tabpanel"
            aria-labelledby="finance-tab-pembayaran"
            className="space-y-6 fb-panel-enter"
          >
            {/* Dominant Blue Gradient Highlight Card + Filter Bar when populated */}
            {!loadingRecaps &&
              !loadingIncoming &&
              !loadingPersonal &&
              !transactionsLoadError &&
              totalCombinedItemsCount > 0 && (
                <>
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
                            <CreditCard className="w-5 h-5 text-white" />
                          </span>
                          <span className="text-sm font-semibold text-white/95">
                            Ringkasan Transaksi
                          </span>
                        </div>

                        <div>
                          <p className="text-3xl sm:text-[40px] leading-tight font-bold font-display tracking-tight tabular-nums text-white">
                            {pendingCombinedCount > 0
                              ? `${pendingCombinedCount} Transaksi Aktif`
                              : `${completedCombinedCount} Transaksi Selesai`}
                          </p>
                          <p className="mt-1.5 text-xs sm:text-sm text-blue-50/90 leading-relaxed tabular-nums">
                            {totalCombinedItemsCount} total transaksi · {completedCombinedCount} selesai
                            {totalUnpulledCount > 0
                              ? ` · ${totalUnpulledCount} rekap siap ditarik`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          disabled={isMaintenanceLocked}
                          onClick={() => setPullModalOpen(true)}
                          className="fb-highlight-pill-ghost inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer tabular-nums whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <ArrowDownToLine className="w-4 h-4" />
                          <span>
                            Tarik dari Rekapitulasi
                            {totalUnpulledCount > 0 ? ` (${totalUnpulledCount})` : ''}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={isMaintenanceLocked}
                          onClick={() => setPersonalModalOpen(true)}
                          className="fb-highlight-pill-cta inline-flex items-center justify-center gap-1.5 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Buat Pembayaran</span>
                        </button>
                      </div>
                    </div>
                  </section>

                  <div className="flex items-center justify-between gap-3">
                    <div
                      role="group"
                      aria-label="Filter status keuangan"
                      className="inline-flex items-center p-1 fb-finance-surface border border-slate-200/80 rounded-full max-w-full overflow-x-auto"
                    >
                      <button
                        type="button"
                        onClick={() => setCompletionFilter('all')}
                        className={`min-h-10 sm:min-h-8 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          completionFilter === 'all'
                            ? 'bg-brand-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Semua ({totalCombinedItemsCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompletionFilter('pending')}
                        className={`min-h-10 sm:min-h-8 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          completionFilter === 'pending'
                            ? 'bg-brand-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Belum Selesai ({pendingCombinedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompletionFilter('completed')}
                        className={`min-h-10 sm:min-h-8 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          completionFilter === 'completed'
                            ? 'bg-brand-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Selesai ({completedCombinedCount})
                      </button>
                    </div>
                  </div>
                </>
              )}

            {loadingRecaps || loadingIncoming || loadingPersonal ? (
              <div className="space-y-5" aria-label="Memuat transaksi">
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
                        <div className="h-8 w-28 bg-slate-100 rounded-full animate-pulse" />
                        <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : transactionsLoadError ? (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-red-700"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-red-800">
                      Gagal Memuat Data Transaksi
                    </p>
                    <p>{transactionsLoadError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTransactionsRetryTick((t) => t + 1)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-red-700 bg-white hover:bg-red-100/70 border border-red-200 rounded-full transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            ) : totalCombinedItemsCount === 0 ? (
              <div className="fb-finance-surface rounded-[28px] border border-slate-200/80 p-7 sm:p-11 text-center space-y-5">
                <div className="w-14 h-14 bg-brand-50 border border-brand-100 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
                  <Wallet className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                    Belum ada pembayaran di Keuangan
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                    Tarik rekapitulasi yang memerlukan perhitungan fee, atau buat pembayaran langsung kepada anggota maupun partner Anda.
                  </p>
                </div>
                <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 max-w-md mx-auto sm:max-w-none">
                  <button
                    type="button"
                    disabled={isMaintenanceLocked}
                    onClick={() => setPullModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer tabular-nums whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5 text-brand-600" />
                    <span>
                      Tarik dari Rekapitulasi
                      {totalUnpulledCount > 0 ? ` (${totalUnpulledCount})` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isMaintenanceLocked}
                    onClick={() => setPersonalModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-5 py-2.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Buat Pembayaran</span>
                  </button>

                  {totalUnpulledCount === 0 && (
                    <Link
                      to="/recap"
                      className="inline-flex items-center justify-center gap-1 min-h-11 sm:min-h-10 px-4 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full transition-colors"
                    >
                      <span>Buka Rekapitulasi</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  )}

                  {import.meta.env.DEV &&
                    recaps.length === 0 &&
                    acceptedIncomingShares.length === 0 && (
                      <button
                        type="button"
                        disabled={seedingDummy || isMaintenanceLocked}
                        onClick={async () => {
                          if (seedingDummy || isMaintenanceLocked) return;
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
                        {seedingDummy && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Isi Data Dummy</span>
                      </button>
                    )}
                </div>
              </div>
            ) : filteredPersonalPayments.length === 0 &&
              filteredRecaps.length === 0 &&
              filteredAcceptedShares.length === 0 ? (
              <div className="fb-finance-surface rounded-3xl border border-slate-200/80 p-8 sm:p-10 text-center space-y-3.5">
                <div className="w-12 h-12 bg-emerald-50 border border-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">
                    {completionFilter === 'pending'
                      ? 'Semua pembayaran keuangan sudah ditandai selesai'
                      : 'Belum ada pembayaran yang ditandai selesai'}
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    {completionFilter === 'pending'
                      ? 'Seluruh pembayaran di daftar Keuangan Anda telah selesai diproses.'
                      : 'Gunakan aksi "Tandai Selesai" pada kartu atau halaman detail untuk menandai pembayaran yang sudah tuntas.'}
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setCompletionFilter('all')}
                    className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-full transition-colors cursor-pointer"
                  >
                    Tampilkan Semua
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                {filteredPersonalPayments.length > 0 && (
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Pembayaran Langsung
                      </h2>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {filteredPersonalPayments.length} transaksi
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredPersonalPayments.map((payment) => (
                        <PersonalPaymentCard
                          key={payment.id}
                          payment={payment}
                          disabled={isMaintenanceLocked}
                          isTogglingCompletion={
                            togglingCompletionKey === `personal:${payment.id}`
                          }
                          onOpen={(item) => setActivePersonalPaymentId(item.id)}
                          onToggleCompletion={(item) =>
                            void handleTogglePersonalCompletion(item)
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}

                {filteredRecaps.length > 0 && (
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Pembayaran Rekap Saya
                      </h2>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {filteredRecaps.length} rekap
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredRecaps.map((recap) => {
                        const sharedCount = shareCountByRecapId.get(recap.id) ?? 0;
                        const isQuota = recap.summaryData?.recapBasis === 'quota';
                        const defaultGroup = isQuota ? '__formTitle__' : '__userName__';
                        const initialFees = buildInitialFeesByGroup(
                          recap.feeConfig,
                          defaultGroup,
                        );
                        const payout = resolveOwnerTotalPayout(recap, initialFees);
                        const isCompleted = Boolean(recap.isCompleted);
                        const isToggling = togglingCompletionKey === `recap:${recap.id}`;

                        return (
                          <div
                            key={recap.id}
                            className={`rounded-3xl border transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between ${
                              isCompleted
                                ? 'bg-emerald-50/60 border-emerald-200/80 hover:border-emerald-300 shadow-xs'
                                : 'fb-finance-surface border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveSelection({ recap })}
                              className="w-full text-left p-5 sm:p-6 pb-4 cursor-pointer flex-1 flex flex-col justify-between gap-3.5"
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2.5">
                                  <h3
                                    className={`font-semibold text-base line-clamp-1 ${
                                      isCompleted ? 'text-slate-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {recap.title}
                                  </h3>
                                  {isCompleted && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap pt-0.5">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Selesai
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500">
                                  {formatIndonesianDateTime(recap.createdAt)}
                                  {sharedCount > 0 ? ` · ${sharedCount} partner` : ''}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 font-mono tabular-nums text-xs text-slate-600 truncate">
                                <span className="font-sans">
                                  {recap.summaryData?.totalForms ?? 0} Formulir
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-sans">
                                  {isQuota
                                    ? `${recap.summaryData?.totalQuota ?? 0} Kuota`
                                    : `${recap.summaryData?.totalSubmissions ?? 0} Jawaban`}
                                </span>
                                {payout.totalPayout > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-emerald-700">
                                      {formatRupiah(payout.totalPayout)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </button>

                            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                              <button
                                type="button"
                                disabled={isToggling || isMaintenanceLocked}
                                onClick={() => void handleToggleRecapCompletion(recap)}
                                className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3.5 py-1.5 rounded-full border font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isCompleted
                                    ? 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                                }`}
                              >
                                {isToggling ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isCompleted ? (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isCompleted ? 'Batalkan Selesai' : 'Tandai Selesai'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setActiveSelection({ recap })}
                                className="inline-flex items-center gap-1 min-h-11 sm:min-h-9 font-semibold text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap shrink-0 py-1.5"
                              >
                                <span>Atur Fee</span>
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {filteredAcceptedShares.length > 0 && (
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                        Pembayaran Rekap Dibagikan
                      </h2>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        {filteredAcceptedShares.length} rekap
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredAcceptedShares.map((share) => {
                        const baseFee = Math.max(
                          0,
                          Number(share.feeConfig?.baseFee) || 0,
                        );
                        const isCompleted = Boolean(share.isCompleted);
                        const isToggling = togglingCompletionKey === `share:${share.id}`;

                        return (
                          <div
                            key={share.id}
                            className={`rounded-3xl border transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between ${
                              isCompleted
                                ? 'bg-emerald-50/60 border-emerald-200/80 hover:border-emerald-300 shadow-xs'
                                : 'fb-finance-surface border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => void handleOpenSharedRecap(share)}
                              className="w-full text-left p-5 sm:p-6 pb-4 cursor-pointer flex-1 flex flex-col justify-between gap-3.5"
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2.5">
                                  <h3
                                    className={`font-semibold text-base line-clamp-1 ${
                                      isCompleted ? 'text-slate-700' : 'text-slate-900'
                                    }`}
                                  >
                                    {share.recapTitle}
                                  </h3>
                                  {isCompleted && (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0 whitespace-nowrap pt-0.5">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Selesai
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

                              <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
                                <span>{share.totalForms} Formulir</span>
                                <span aria-hidden="true">·</span>
                                <span>{share.totalSubmissions} Jawaban</span>
                                {baseFee > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                                      {formatRupiah(baseFee * share.totalSubmissions)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </button>

                            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                              <button
                                type="button"
                                disabled={isToggling || isMaintenanceLocked}
                                onClick={() => void handleToggleShareCompletion(share)}
                                className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-3.5 py-1.5 rounded-full border font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isCompleted
                                    ? 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                                }`}
                              >
                                {isToggling ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isCompleted ? (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isCompleted ? 'Batalkan Selesai' : 'Tandai Selesai'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleOpenSharedRecap(share)}
                                className="inline-flex items-center gap-1 min-h-11 sm:min-h-9 font-semibold text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap shrink-0 py-1.5"
                              >
                                {openingShareId === share.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <>
                                    <span>Atur Fee</span>
                                    <ChevronRight className="w-4 h-4" />
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        ) : (
          <FinancePendapatanTab
            paymentVisibility={profile.paymentVisibility ?? 'team'}
            isAccountSecured={isAccountSecured}
            maintenanceLocked={isMaintenanceLocked}
            totalEarnings={totalEarnings}
            earningsItems={earningsItems}
            earningsLoaded={earningsLoaded}
            earningsLoadError={earningsLoadError}
            onRetryEarnings={() => setEarningsRetryTick((t) => t + 1)}
            dashboardEarningsWidget={dashboardEarningsWidget}
            onToggleDashboardWidget={(nextEnabled) => {
              setDashboardEarningsWidgetEnabled(profileUid, nextEnabled);
              showSuccessToast(
                nextEnabled
                  ? 'Widget banner pendapatan diaktifkan di Dashboard.'
                  : 'Widget banner pendapatan disembunyikan dari Dashboard.',
              );
            }}
            onGoToPembayaran={() => handleSwitchTab('pembayaran')}
            paymentMethods={paymentMethods}
            paymentMethodsLoaded={paymentMethodsLoaded}
            paymentMethodsLoadError={paymentMethodsLoadError}
            onRetryPaymentMethods={() => setPaymentMethodsRetryTick((t) => t + 1)}
            activePaymentId={activePaymentId}
            paymentFormMode={paymentFormMode}
            providerInputRef={providerInputRef}
            providerInput={providerInput}
            numberInput={numberInput}
            holderInput={holderInput}
            paymentFieldErrors={paymentFieldErrors}
            savingPayment={savingPayment}
            selectingPaymentId={selectingPaymentId}
            savingVisibility={savingVisibility}
            paymentError={paymentError}
            copiedMethodId={copiedMethodId}
            confirmDeleteMethodId={confirmDeleteMethodId}
            onProviderInputChange={(val) => {
              setProviderInput(val);
              if (paymentFieldErrors.providerName) {
                setPaymentFieldErrors((prev) => ({ ...prev, providerName: undefined }));
              }
              if (paymentError) setPaymentError(null);
            }}
            onNumberInputChange={(val) => {
              setNumberInput(val);
              if (paymentFieldErrors.accountNumber) {
                setPaymentFieldErrors((prev) => ({ ...prev, accountNumber: undefined }));
              }
              if (paymentError) setPaymentError(null);
            }}
            onHolderInputChange={(val) => {
              setHolderInput(val);
              if (paymentFieldErrors.accountHolder) {
                setPaymentFieldErrors((prev) => ({ ...prev, accountHolder: undefined }));
              }
              if (paymentError) setPaymentError(null);
            }}
            onOpenAddPaymentForm={openAddPaymentForm}
            onOpenEditPaymentForm={openEditPaymentForm}
            onClosePaymentForm={closePaymentForm}
            onSavePayment={handleSavePayment}
            onSelectDisplayedPayment={handleSelectDisplayedPayment}
            onCopyAccountNumber={handleCopyAccountNumber}
            onSetConfirmDeleteMethodId={setConfirmDeleteMethodId}
            onDeletePaymentMethod={handleDeletePaymentMethod}
            onChangePaymentVisibility={handleChangePaymentVisibility}
          />
        )}
      </div>
    </div>

      {pullModalOpen && (
        <PullRecapsModal
          availableRecaps={unpulledRecaps}
          availableShares={unpulledAcceptedShares}
          onClose={() => setPullModalOpen(false)}
          onPullSelected={handlePullSelectedRecaps}
        />
      )}

      {personalModalOpen && (
        <CreatePersonalPaymentModal
          contacts={connectedPayees}
          onClose={() => setPersonalModalOpen(false)}
          onCreated={(created) => {
            setPersonalPayments((curr) => [created, ...curr]);
            setActivePersonalPaymentId(created.id);
            showSuccessToast('Pembayaran berhasil dibuat.');
          }}
        />
      )}

      {sharedBillingModals}
    </>
  );
}
