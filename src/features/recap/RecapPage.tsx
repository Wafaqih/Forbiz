import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Calculator,
  Check,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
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
  XCircle,
} from 'lucide-react';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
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
  extractRecapTeams,
  filterSubmissionsByTeam,
  filterSubmissionsForPartnerShare,
  getFeesForGroupFromConfig,
  getLockedRowsForGroupFromConfig,
  getRecapById,
  getRecapIncludeAlreadyRecapped,
  getUserForms,
  resolveOwnerTotalPayout,
  respondToRecapShare,
  setRecapIncludeAlreadyRecapped,
  subscribeIncomingRecapShares,
  subscribeOwnedRecapShares,
  subscribeUserRecaps,
  updateRecapFeeConfig,
  updateRecapPaymentStatuses,
  updateRecapShareFeeConfig,
  updateRecapSharePaymentStatuses,
  updateRecapTitle,
} from '@/src/services/recapService';
import { getPaymentInfo } from '@/src/services/teamService';
import type { FormSummary } from '@/src/types/form';
import type {
  RecapApprovalFilter,
  RecapBasis,
  RecapFeeConfig,
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
  RecapRecord,
  RecapShareRecord,
  RecapSubmissionItem,
} from '@/src/types/recap';
import {
  maskAccountHolder,
  type PaymentInfo,
  type UserProfile,
} from '@/src/types/user';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { exportRecapToPdf } from '@/src/utils/recapPdfExport';
import { exportRecapToSpreadsheet } from '@/src/utils/recapSpreadsheetExport';

const PAYMENT_STATUS_META: Record<
  RecapPaymentStatus,
  {
    label: string;
    buttonClass: string;
  }
> = {
  unpaid: {
    label: 'Belum Dibayar',
    buttonClass: 'text-slate-500 hover:text-slate-700 hover:bg-slate-100',
  },
  paid: {
    label: 'Sudah Dibayar',
    buttonClass: 'text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50',
  },
  hold: {
    label: 'Ditahan',
    buttonClass: 'text-amber-600 hover:text-amber-800 hover:bg-amber-50',
  },
  issue: {
    label: 'Kendala Rekening',
    buttonClass: 'text-orange-600 hover:text-orange-800 hover:bg-orange-50',
  },
  cancelled: {
    label: 'Dibatalkan',
    buttonClass: 'text-red-500 hover:text-red-700 hover:bg-red-50',
  },
};

function renderPaymentStatusIcon(status: RecapPaymentStatus) {
  switch (status) {
    case 'paid':
      return <CheckCircle2 className="w-4 h-4" />;
    case 'hold':
      return <Clock className="w-4 h-4" />;
    case 'issue':
      return <AlertTriangle className="w-4 h-4" />;
    case 'cancelled':
      return <XCircle className="w-4 h-4" />;
    case 'unpaid':
    default:
      return <CreditCard className="w-4 h-4" />;
  }
}

function formatPaymentStatusForPdf(entry?: RecapPaymentStatusEntry): string {
  const status: RecapPaymentStatus = entry?.status ?? 'unpaid';
  const label = PAYMENT_STATUS_META[status].label;
  const note = entry?.note?.trim();
  return note ? `${label} (${note})` : label;
}

interface PaymentActionCellProps {
  userId: string | null;
  rowLabel: string;
  subtotal: number;
  statusEntry?: RecapPaymentStatusEntry;
  onUpdateStatus: (status: RecapPaymentStatus, note?: string) => void;
}

function PaymentActionCell({
  userId,
  rowLabel,
  subtotal,
  statusEntry,
  onUpdateStatus,
}: PaymentActionCellProps) {
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [noteInput, setNoteInput] = useState('');

  const currentStatus: RecapPaymentStatus = statusEntry?.status ?? 'unpaid';
  const meta = PAYMENT_STATUS_META[currentStatus];

  const handleOpenModal = async () => {
    setNoteInput(statusEntry?.note ?? '');
    if (!userId || paymentInfo !== undefined) {
      setShowModal(true);
      return;
    }
    setLoading(true);
    try {
      const info = await getPaymentInfo(userId);
      setPaymentInfo(info);
    } catch {
      setPaymentInfo(null);
    } finally {
      setLoading(false);
      setShowModal(true);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyError(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
      window.setTimeout(() => setCopyError(false), 2500);
    }
  };

  const handleSelectStatus = (nextStatus: RecapPaymentStatus) => {
    onUpdateStatus(nextStatus, noteInput.trim());
    setShowModal(false);
  };

  const buttonTitle = statusEntry?.note
    ? `${meta.label} (${statusEntry.note})`
    : meta.label;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleOpenModal();
        }}
        title={buttonTitle}
        aria-label={`Payment ${rowLabel}: ${meta.label}`}
        className={`inline-flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${meta.buttonClass}`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          renderPaymentStatusIcon(currentStatus)
        )}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 text-left">
          <div
            className="fixed inset-0"
            onClick={() => setShowModal(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Informasi & Status Payment
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                <span className="font-medium text-slate-700">{rowLabel}</span>
                {subtotal > 0 && (
                  <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                    {' '}· {formatRupiah(subtotal)}
                  </span>
                )}
              </p>
            </div>

            {paymentInfo ? (
              <div className="space-y-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Bank / E-Wallet</span>
                  <span className="font-semibold text-slate-900">
                    {paymentInfo.providerName}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Nomor Rekening / Akun</span>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="font-mono font-medium text-slate-900">
                      {paymentInfo.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(paymentInfo.accountNumber)}
                      className="px-2 py-1 text-xs bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>
                        {copyError ? 'Gagal' : copied ? 'Disalin' : 'Salin'}
                      </span>
                    </button>
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Atas Nama (a.n.)</span>
                  <span className="font-medium text-slate-900">
                    {maskAccountHolder(paymentInfo.accountHolder)}
                  </span>
                </div>
              </div>
            ) : userId ? (
              <div className="flex items-start gap-2.5 p-3 bg-amber-50 text-amber-800 rounded-lg border border-amber-200 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  Belum mengisi informasi payment atau belum terhubung sebagai tim/partner langsung dengan Anda.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 text-slate-600 rounded-lg border border-slate-200 text-xs">
                Informasi rekening ditampilkan pada pengelompokan Nama Pengguna atau Tim.
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Status saat ini:</span>
                <span className="font-semibold text-slate-800">{meta.label}</span>
              </div>

              <input
                type="text"
                maxLength={120}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Catatan singkat (opsional)"
                aria-label="Catatan status payment"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
              />

              <button
                type="button"
                onClick={() => handleSelectStatus('paid')}
                className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Tandai Sudah Dibayar</span>
              </button>

              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Kondisi Lain
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectStatus('hold')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                      currentStatus === 'hold'
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Ditahan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStatus('issue')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                      currentStatus === 'issue'
                        ? 'bg-orange-50 border-orange-300 text-orange-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    <span>Kendala Rekening</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStatus('cancelled')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                      currentStatus === 'cancelled'
                        ? 'bg-red-50 border-red-300 text-red-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    <span>Dibatalkan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStatus('unpaid')}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer ${
                      currentStatus === 'unpaid'
                        ? 'bg-slate-100 border-slate-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Belum Dibayar</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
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

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

const SUMMARY_GROUP_OPTIONS = [
  { value: '__formTitle__', label: 'Formulir' },
  { value: '__userName__', label: 'Pengguna' },
  { value: '__teamName__', label: 'Tim' },
] as const;

const APPROVAL_GROUP_OPTION = {
  value: '__approvalStatus__',
  label: 'Status Approvement',
} as const;

const ALL_SUMMARY_GROUP_OPTIONS = [
  ...SUMMARY_GROUP_OPTIONS,
  APPROVAL_GROUP_OPTION,
] as const;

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
  ownedShares?: RecapShareRecord[];
  isRecipient: boolean;
  formsBreakdown: Array<{ formTitle: string; count: number; quota?: number | null }>;
  pdfWatermark: boolean;
}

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

function RecapSummarySection({
  recap,
  shareRecord,
  ownedShares = [],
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
  const [teamFilter, setTeamFilter] = useState<string>('__all__');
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
  const submitSuccessTimerRef = useRef<number | null>(null);
  const lastContextKeyRef = useRef<string>('');
  const lastServerFeeJsonRef = useRef<string>('');
  const lastServerStatusJsonRef = useRef<string>('');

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
      setTeamFilter('__all__');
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
        // Keep Partner's own member fee edits while syncing updated Fee dari Owner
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
    return () => {
      if (submitSuccessTimerRef.current !== null) {
        window.clearTimeout(submitSuccessTimerRef.current);
      }
    };
  }, []);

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
          : 'Gagal menyimpan nominal fee rekap.',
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
    } catch (error) {
      setPaymentStatuses(previousStatuses);
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan status payment.',
      );
    }
  };

  const handleBulkUpdatePaymentStatus = async (
    status: RecapPaymentStatus,
    note?: string,
    onlyUnpaid = false,
  ) => {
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
    } catch (error) {
      setPaymentStatuses(previousStatuses);
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status payment sekaligus.',
      );
    }
  };

  const activeGroupBy = useMemo(() => {
    const exists = options.some((opt) => opt.value === groupBy);
    return exists ? groupBy : defaultGroupBy;
  }, [defaultGroupBy, groupBy, options]);

  const activeLabel = useMemo(
    () => options.find((opt) => opt.value === activeGroupBy)?.label ?? 'Pengguna',
    [activeGroupBy, options],
  );

  const canSubmitFees = options.some((opt) => opt.value === activeGroupBy);

  const teamInfo = useMemo(() => extractRecapTeams(submissions), [submissions]);

  const effectiveTeamFilter = useMemo(() => {
    if (activeGroupBy !== '__userName__') return '__all__';
    if (teamFilter === '__all__') return '__all__';
    if (teamFilter === '__no_team__' && teamInfo.hasNoTeam) return '__no_team__';
    const match = teamInfo.teams.find(
      (t) => t.toLowerCase() === teamFilter.toLowerCase(),
    );
    return match ?? '__all__';
  }, [activeGroupBy, teamFilter, teamInfo]);

  const filteredSubmissions = useMemo(() => {
    if (activeGroupBy !== '__userName__' || effectiveTeamFilter === '__all__') {
      return submissions;
    }
    return filterSubmissionsByTeam(submissions, effectiveTeamFilter);
  }, [activeGroupBy, effectiveTeamFilter, submissions]);

  const summary = useMemo(
    () =>
      buildMultiFormSummary(filteredSubmissions, activeGroupBy, {
        recapBasis: isQuotaMode ? 'quota' : 'responses',
        submissionsByForm: recap.summaryData.submissionsByForm,
        totalQuota: recap.summaryData.totalQuota,
        includeRemainingQuota: effectiveTeamFilter === '__all__',
      }),
    [
      activeGroupBy,
      effectiveTeamFilter,
      filteredSubmissions,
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

  const currentGroupFees = useMemo(
    () => feesByGroup[activeGroupBy] ?? {},
    [activeGroupBy, feesByGroup],
  );

  const lockedSetForActiveGroup = useMemo(
    () => new Set(lockedRowsByGroup[activeGroupBy] ?? []),
    [activeGroupBy, lockedRowsByGroup],
  );

  const quickScopeKey =
    activeGroupBy === '__userName__'
      ? `${activeGroupBy}::${effectiveTeamFilter}`
      : activeGroupBy;

  const quickFeeScopeLabel = useMemo(() => {
    if (activeGroupBy === '__userName__') {
      if (effectiveTeamFilter === '__no_team__') {
        return 'Input Cepat (Tanpa Tim):';
      }
      if (effectiveTeamFilter !== '__all__') {
        return `Input Cepat (Anggota Tim: ${effectiveTeamFilter}):`;
      }
      return 'Input Cepat (Semua Pengguna):';
    }
    return `Input Cepat (${activeLabel}):`;
  }, [activeGroupBy, activeLabel, effectiveTeamFilter]);

  const hasEditableVisibleRows = useMemo(
    () =>
      summary.rows.some(
        (r) => editingUnlocked || !lockedSetForActiveGroup.has(r.key),
      ),
    [editingUnlocked, lockedSetForActiveGroup, summary.rows],
  );

  const quickFeeStr = quickFeeByScope[quickScopeKey] ?? '';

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
    if (isRecipient) {
      return {
        grossIncoming: summary.totalMatches * effectiveBaseFee,
        totalPayout: grandTotalPayment,
      };
    }
    if (effectiveTeamFilter !== '__all__') {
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
    effectiveTeamFilter,
    feesByGroup,
    grandTotalPayment,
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

  const hasAnyFeeFilled = useMemo(() => {
    return summary.rows.some((row) => (currentGroupFees[row.key] ?? 0) > 0);
  }, [currentGroupFees, summary.rows]);

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);

  const teamFilterLabel =
    activeGroupBy === '__userName__' && effectiveTeamFilter !== '__all__'
      ? effectiveTeamFilter === '__no_team__'
        ? 'Tanpa Tim'
        : effectiveTeamFilter
      : undefined;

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
          count: row.count,
          unitFee,
          subtotal: row.count * unitFee,
          paymentStatusText: formatPaymentStatusForPdf(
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
      });
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor PDF rekap.',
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
        count: row.count,
        unitFee,
        subtotal: row.count * unitFee,
        paymentStatusText: formatPaymentStatusForPdf(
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
      exportRecapToSpreadsheet(getSpreadsheetInput(hasAnyFeeFilled), 'csv');
    } catch (error) {
      setSummaryError(
        error instanceof Error ? error.message : 'Gagal mengekspor CSV rekap.',
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const printReportRef = useRef<HTMLDivElement | null>(null);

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
    return null;
  }

  const isAnyExporting = exportingPdf || exportingXlsx || exportingCsv;
  const isBaseFeeInputDisabled = isRecipient || (!editingUnlocked && baseFeeLocked);

  return (
    <section ref={sectionRef} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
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
                    onClick={handleExportPdfClick}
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

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {activeGroupBy === '__userName__' && (
            <select
              value={effectiveTeamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              aria-label="Filter berdasarkan tim"
              className="w-full sm:w-auto sm:min-w-[180px] max-w-xs px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
            >
              <option value="__all__">Semua Tim</option>
              {teamInfo.teams.map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
              {teamInfo.hasNoTeam && (
                <option value="__no_team__">Tanpa Tim</option>
              )}
            </select>
          )}

          <select
            value={activeGroupBy}
            onChange={(e) => {
              const next = e.target.value;
              setGroupBy(next);
              setEditingUnlocked(false);
              setSubmitSuccess(false);
              if (next !== '__userName__') {
                setTeamFilter('__all__');
              }
            }}
            aria-label="Ringkasan berdasarkan"
            className="w-full sm:w-auto sm:min-w-[200px] max-w-xs px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 cursor-pointer"
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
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

      <div className="p-4 bg-brand-50/50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2">
            <label
              htmlFor="recap-base-fee"
              className="font-semibold text-slate-700 whitespace-nowrap"
            >
              {isRecipient ? 'Fee dari Owner (Rp):' : 'Harga Klien (Rp):'}
            </label>
            <input
              id="recap-base-fee"
              ref={baseFeeInputRef}
              type="number"
              min={0}
              disabled={isBaseFeeInputDisabled}
              value={baseFeeStr}
              onChange={(e) => handleBaseFeeChange(e.target.value)}
              className={`px-3 py-1.5 border rounded-lg w-32 font-mono tabular-nums ${
                isBaseFeeInputDisabled
                  ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                  : 'bg-white border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500'
              }`}
              placeholder="0"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-200/80 text-slate-700">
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

          {canSubmitFees && (
            <div className="flex items-center gap-2">
              {!editingUnlocked && hasLockedValuesInView && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingUnlocked(true);
                    setSubmitSuccess(false);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Ubah</span>
                </button>
              )}

              <button
                type="button"
                disabled={submittingFees}
                onClick={() => void handleSubmitFeeConfig()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white transition-colors cursor-pointer whitespace-nowrap"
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
                      : 'Submit Payment'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="max-h-[32rem] overflow-y-auto">
        {summary.rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Tidak ada data yang cocok dengan filter tim ini.
          </p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="bg-brand-50/40 border-b border-slate-200 text-xs">
                <th
                  colSpan={2}
                  className="py-2 px-4 text-right font-medium text-slate-600"
                >
                  <label htmlFor="recap-quick-fee-input">
                    {quickFeeScopeLabel}
                  </label>
                </th>
                <th className="py-2 px-4 text-right whitespace-nowrap w-36">
                  <input
                    id="recap-quick-fee-input"
                    ref={quickFeeInputRef}
                    type="number"
                    min={0}
                    disabled={!hasEditableVisibleRows}
                    value={quickFeeStr}
                    onChange={(e) => handleQuickFeeChange(e.target.value)}
                    placeholder="0"
                    aria-label={quickFeeScopeLabel}
                    className={`w-32 px-2 py-1 text-right text-xs font-mono tabular-nums border rounded ${
                      !hasEditableVisibleRows
                        ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-white border-brand-300 text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-600'
                    }`}
                  />
                </th>
                <th colSpan={2} className="py-2 px-4" />
              </tr>
              <tr className="text-xs font-medium text-slate-600">
                <th className="py-3 px-4">{activeLabel}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap w-24">Total</th>
                <th className="py-3 px-4 text-right whitespace-nowrap w-36">
                  Fee Satuan (Rp)
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap w-36">
                  Subtotal Payment
                </th>
                <th className="py-3 px-4 text-center whitespace-nowrap w-28">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkNoteInput('');
                      setBulkOnlyUnpaid(false);
                      setBulkPaymentModalOpen(true);
                    }}
                    title="Atur status payment sekaligus"
                    aria-label="Atur status payment sekaligus"
                    className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-700 hover:text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
                  >
                    <span>Payment</span>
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
                  !editingUnlocked && lockedSetForActiveGroup.has(row.key);
                const inputVal =
                  draftFeeStrs[activeGroupBy]?.[row.key] !== undefined
                    ? draftFeeStrs[activeGroupBy][row.key]
                    : String(currentFee);
                return (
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
                    <td className="py-2 px-4 text-right">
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
                        className={`w-32 px-2 py-1 text-right text-xs font-mono tabular-nums border rounded ${
                          isRowLocked
                            ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:outline-none focus:bg-white focus:ring-1 focus:ring-brand-600'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatRupiah(subtotal)}
                    </td>
                    <td className="py-2 px-4 text-center">
                      <PaymentActionCell
                        userId={resolvedUserId}
                        rowLabel={row.label}
                        subtotal={subtotal}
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
            <tfoot className="bg-slate-50 border-t border-slate-200 text-sm">
              <tr>
                <td className="py-2.5 px-4 font-medium text-slate-700">
                  Total ({summary.rows.length} kelompok)
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {summary.totalMatches}
                </td>
                <td className="py-2.5 px-4 text-right text-xs text-slate-500 font-medium">
                  Grand Total:
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-800 text-base">
                  {formatRupiah(grandTotalPayment)}
                </td>
                <td className="py-2.5 px-4 text-center text-xs font-medium text-slate-600 whitespace-nowrap font-mono tabular-nums">
                  {paidCount}/{summary.rows.length}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {/* Confirmation modal when exporting PDF without filled fee */}
      {pdfConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setPdfConfirmOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              Nilai Fee Belum Diisi
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Nominal fee payment belum diisi. Anda dapat mengekspor PDF tanpa penghitungan payment atau mengisi nominal payment terlebih dahulu.
            </p>
            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPdfConfirmOpen(false);
                  void runPdfExport(false);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Export Tanpa Payment
              </button>
              <button
                type="button"
                onClick={handleFillPaymentFirst}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
              >
                Isi Nominal Payment
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Bulk payment status modal */}
      {bulkPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 text-left">
          <div
            className="fixed inset-0"
            onClick={() => setBulkPaymentModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Status Payment Sekaligus
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Terapkan ke{' '}
                <span className="font-semibold text-slate-700">
                  {bulkOnlyUnpaid ? unpaidVisibleCount : summary.rows.length}
                </span>{' '}
                baris ditampilkan
              </p>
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
              aria-label="Catatan status payment sekaligus"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
            />

            <button
              type="button"
              onClick={() =>
                handleBulkUpdatePaymentStatus('paid', bulkNoteInput, bulkOnlyUnpaid)
              }
              className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Tandai Sudah Dibayar</span>
            </button>

            <div>
              <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                Kondisi Lain
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus('hold', bulkNoteInput, bulkOnlyUnpaid)
                  }
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Ditahan</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleBulkUpdatePaymentStatus('issue', bulkNoteInput, bulkOnlyUnpaid)
                  }
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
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
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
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
                  className="px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors cursor-pointer"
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
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden PDF-identical report container for JPG export */}
      <div
        ref={printReportRef}
        aria-hidden="true"
        className="theme-light absolute -left-[9999px] top-0 w-[794px] bg-white p-10 font-sans text-slate-900"
        style={{ colorScheme: 'light' }}
      >
        <div className="flex items-center gap-3 mb-4">
          <span className="font-bold text-lg tracking-tight text-slate-900">Forbiz</span>
          <span className="text-xs font-bold text-violet-700 tracking-wider uppercase">· Laporan Rekapitulasi</span>
        </div>

        <h1 className="text-2xl font-bold text-slate-900 mb-1">{recap.title || 'Rekapitulasi'}</h1>
        <p className="text-xs text-slate-500 mb-4">
          Tanggal Rekap: {formatIndonesianDateTime(recap.createdAt)}
          {isRecipient && shareRecord?.ownerName && `   ·   Dibagikan oleh: ${shareRecord.ownerName}`}
        </p>

        <hr className="border-slate-200 mb-6" />

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="text-[10px] uppercase font-semibold text-slate-500 mb-1">Total Formulir Direkap</div>
            <div className="text-lg font-bold text-slate-900">{recap.summaryData.totalForms}</div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div className="text-[10px] uppercase font-semibold text-slate-500 mb-1">
              {isQuotaMode ? 'Total Kuota Direkap' : 'Total Seluruh Jawaban'}
            </div>
            <div className="text-lg font-bold text-slate-900">
              {isQuotaMode
                ? (recap.summaryData.totalQuota ?? recap.summaryData.totalSubmissions)
                : recap.summaryData.totalSubmissions}
            </div>
          </div>
        </div>

        <div className="mb-6">
          <h3 className="text-sm font-bold text-slate-900 mb-2">Formulir yang Direkap</h3>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-left">
                <th className="p-2.5 border border-slate-300 w-12 text-center">No</th>
                <th className="p-2.5 border border-slate-300">Judul Formulir</th>
                {isQuotaMode ? (
                  <>
                    <th className="p-2.5 border border-slate-300 w-24 text-right">Kuota</th>
                    <th className="p-2.5 border border-slate-300 w-24 text-right">Respons</th>
                  </>
                ) : (
                  <th className="p-2.5 border border-slate-300 w-32 text-right">Jumlah Jawaban</th>
                )}
              </tr>
            </thead>
            <tbody>
              {formsBreakdown.map((item, idx) => (
                <tr key={idx} className="text-slate-800">
                  <td className="p-2.5 border border-slate-300 text-center font-medium">{idx + 1}</td>
                  <td className="p-2.5 border border-slate-300 font-medium">{item.formTitle || 'Formulir'}</td>
                  {isQuotaMode ? (
                    <>
                      <td className="p-2.5 border border-slate-300 text-right font-mono font-medium">{item.quota ?? item.count}</td>
                      <td className="p-2.5 border border-slate-300 text-right font-mono font-medium">{item.count}</td>
                    </>
                  ) : (
                    <td className="p-2.5 border border-slate-300 text-right font-mono font-medium">{item.count}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mb-6">
          <h3 className="text-sm font-bold text-slate-900 mb-2">
            Detail Rekap · {activeLabel}
            {teamFilterLabel ? ` (Tim: ${teamFilterLabel})` : ''}
          </h3>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-left">
                <th className="p-2.5 border border-slate-300">{activeLabel}</th>
                <th className="p-2.5 border border-slate-300 w-24 text-right">Total</th>
                {hasAnyFeeFilled && (
                  <>
                    <th className="p-2.5 border border-slate-300 w-32 text-right">Fee Satuan</th>
                    <th className="p-2.5 border border-slate-300 w-36 text-right">Subtotal Payment</th>
                  </>
                )}
                {(hasAnyFeeFilled || hasAnyMarkedStatus) && (
                  <th className="p-2.5 border border-slate-300 w-36 text-center">Status Payment</th>
                )}
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((row) => {
                const unitFee = Math.max(0, Number(currentGroupFees[row.key]) || 0);
                const subtotal = row.count * unitFee;
                const statusText = formatPaymentStatusForPdf(
                  effectivePaymentStatuses[row.key],
                );
                return (
                  <tr key={row.key} className="text-slate-800">
                    <td className="p-2.5 border border-slate-300">{row.label}</td>
                    <td className="p-2.5 border border-slate-300 text-right font-mono font-medium">{row.count}</td>
                    {hasAnyFeeFilled && (
                      <>
                        <td className="p-2.5 border border-slate-300 text-right font-mono">{formatRupiah(unitFee)}</td>
                        <td className="p-2.5 border border-slate-300 text-right font-mono font-semibold text-emerald-800">{formatRupiah(subtotal)}</td>
                      </>
                    )}
                    {(hasAnyFeeFilled || hasAnyMarkedStatus) && (
                      <td className="p-2.5 border border-slate-300 text-center font-medium">{statusText}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-bold text-slate-900">
                <td className="p-2.5 border border-slate-300">Total ({summary.rows.length} kelompok)</td>
                <td className="p-2.5 border border-slate-300 text-right font-mono">{summary.totalMatches}</td>
                {hasAnyFeeFilled && (
                  <>
                    <td className="p-2.5 border border-slate-300 text-right">Grand Total</td>
                    <td className="p-2.5 border border-slate-300 text-right font-mono text-emerald-900">{formatRupiah(grandTotalPayment)}</td>
                  </>
                )}
                {(hasAnyFeeFilled || hasAnyMarkedStatus) && (
                  <td className="p-2.5 border border-slate-300 text-center font-mono text-slate-700">
                    {paidCount}/{summary.rows.length} Sudah Dibayar
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
          <span>Diekspor {new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())}</span>
          <span>Dibuat dengan Forbiz</span>
        </div>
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
        'Fitur Rekapitulasi & perhitungan payment tersedia mulai PIC Pass.',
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

          {!isRecipient && (
            <div className="flex items-center gap-2 shrink-0">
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
            </div>
          )}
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

        {/* Summary Section with Team Filter, Fee Calc & PDF Export */}
        <RecapSummarySection
          recap={{ ...activeRecap, summaryData }}
          shareRecord={activeShareRecord}
          ownedShares={activeRecapShares}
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
                        Filter Status Approvement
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
