import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  INITIAL_RECAP_FILTER_STATE,
  RecapGroupFilterControls,
  useRecapFilterData,
  type RecapFilterState,
} from '@/src/components/RecapGroupFilterControls';
import {
  buildMultiFormSummary,
  filterSubmissionsForPartnerShare,
  getFeesForGroupFromConfig,
  getLockedRowsForGroupFromConfig,
  getRecapById,
  resolveOwnerTotalPayout,
  seedDummyRecapFinance,
  subscribeIncomingRecapShares,
  subscribeOwnedRecapShares,
  subscribeUserEarningsSummary,
  subscribeUserRecaps,
  updateRecapFeeConfig,
  updateRecapPaymentStatuses,
  updateRecapShareFeeConfig,
  updateRecapSharePaymentStatuses,
} from '@/src/services/recapService';
import {
  addMyPaymentMethod,
  deleteMyPaymentMethod,
  getPaymentInfo,
  PAYMENT_HOLDER_MAX_LENGTH,
  PAYMENT_NUMBER_MAX_LENGTH,
  PAYMENT_PROVIDER_MAX_LENGTH,
  selectDisplayedPaymentMethod,
  subscribeMyPaymentInfo,
  subscribeMyPaymentMethods,
  updateMyPaymentMethod,
} from '@/src/services/teamService';
import type {
  EarningsLedgerItem,
  RecapApprovalFilter,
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
  type PaymentMethod,
  type VisibilityScope,
} from '@/src/types/user';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';
import { exportRecapToPdf } from '@/src/utils/recapPdfExport';
import { exportRecapToSpreadsheet } from '@/src/utils/recapSpreadsheetExport';

type FinanceTab = 'pembayaran' | 'pendapatan';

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

function formatPaymentStatusForExport(entry?: RecapPaymentStatusEntry): string {
  const status: RecapPaymentStatus = entry?.status ?? 'unpaid';
  const label = PAYMENT_STATUS_META[status].label;
  const note = entry?.note?.trim();
  return note ? `${label} (${note})` : label;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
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
        aria-label={`Pembayaran ${rowLabel}: ${meta.label}`}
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
                Informasi & Status Pembayaran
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
                      className="px-2 py-1 text-xs bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
                  Belum mengisi informasi rekening atau belum terhubung sebagai tim/partner langsung dengan Anda.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 text-slate-600 rounded-lg border border-slate-200 text-xs">
                Informasi rekening ditampilkan pada pengelompokan Pengguna atau Tim.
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
                aria-label="Catatan status pembayaran"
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

interface FinanceRecapPayoutPanelProps {
  recap: RecapRecord;
  shareRecord?: RecapShareRecord;
  ownedShares?: RecapShareRecord[];
  isRecipient: boolean;
  formsBreakdown: Array<{ formTitle: string; count: number; quota?: number | null }>;
  pdfWatermark: boolean;
}

function FinanceRecapPayoutPanel({
  recap,
  shareRecord,
  ownedShares = [],
  isRecipient,
  formsBreakdown,
  pdfWatermark,
}: FinanceRecapPayoutPanelProps) {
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
          : 'Gagal menyimpan status pembayaran.',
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
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-500">
          Belum ada data tugas pada rekap ini untuk dihitung pembayarannya.
        </p>
      </div>
    );
  }

  const isAnyExporting = exportingPdf || exportingXlsx || exportingCsv;
  const isBaseFeeInputDisabled = isRecipient || (!editingUnlocked && baseFeeLocked);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-slate-900 mr-1">
            Rincian Pembayaran
          </h2>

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

        <RecapGroupFilterControls
          activeGroupBy={activeGroupBy}
          hasApprovement={hasApprovement}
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

      <div className="p-4 bg-brand-50/50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2">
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
                    : 'Simpan Fee'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-h-[32rem] overflow-y-auto">
        {summary.rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Tidak ada data yang cocok dengan filter yang dipilih.
          </p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="bg-brand-50/40 border-b border-slate-200 text-xs">
                <th
                  colSpan={2}
                  className="py-2 px-4 text-right font-medium text-slate-600"
                >
                  <label htmlFor="finance-quick-fee-input">
                    {quickFeeScopeLabel}
                  </label>
                </th>
                <th className="py-2 px-4 text-right whitespace-nowrap w-36">
                  <input
                    id="finance-quick-fee-input"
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
                  Subtotal
                </th>
                <th className="py-3 px-4 text-center whitespace-nowrap w-28">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkNoteInput('');
                      setBulkOnlyUnpaid(false);
                      setBulkPaymentModalOpen(true);
                    }}
                    title="Atur status pembayaran sekaligus"
                    aria-label="Atur status pembayaran sekaligus"
                    className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-700 hover:text-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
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
              Nominal fee pembayaran belum diisi. Anda dapat mengekspor PDF tanpa penghitungan biaya atau mengisi nominal fee terlebih dahulu.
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
                Export Tanpa Fee
              </button>
              <button
                type="button"
                onClick={handleFillPaymentFirst}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
              >
                Isi Nominal Fee
              </button>
            </div>
          </div>
        </div>
      )}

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
    </section>
  );
}

export function FinancePage() {
  const { profile, entitlement, refreshEntitlement, updateVisibilitySettings } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const requestedRecapId = searchParams.get('recapId');
  const activeTab: FinanceTab =
    tabParam === 'pendapatan' ? 'pendapatan' : 'pembayaran';

  const [recaps, setRecaps] = useState<RecapRecord[]>([]);
  const [ownedShares, setOwnedShares] = useState<RecapShareRecord[]>([]);
  const [incomingShares, setIncomingShares] = useState<RecapShareRecord[]>([]);
  const [loadingRecaps, setLoadingRecaps] = useState(true);
  const [loadingIncoming, setLoadingIncoming] = useState(true);
  const [activeSelection, setActiveSelection] = useState<{
    recap: RecapRecord;
    shareId?: string;
  } | null>(null);
  const [openingShareId, setOpeningShareId] = useState<string | null>(null);
  const [seedingDummy, setSeedingDummy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Earnings State
  const [totalEarnings, setTotalEarnings] = useState<number>(0);
  const [earningsItems, setEarningsItems] = useState<EarningsLedgerItem[]>([]);
  const [earningsLoaded, setEarningsLoaded] = useState(false);

  // Payment Methods State
  const [myPayment, setMyPayment] = useState<PaymentInfo | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false);
  const [paymentFormMode, setPaymentFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [providerInput, setProviderInput] = useState('');
  const [numberInput, setNumberInput] = useState('');
  const [holderInput, setHolderInput] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [selectingPaymentId, setSelectingPaymentId] = useState<string | null>(null);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [paymentFeedback, setPaymentFeedback] = useState<{
    type: 'error' | 'success';
    message: string;
  } | null>(null);
  const legacyMigratedRef = useRef(false);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setRecaps([]);
      setOwnedShares([]);
      setIncomingShares([]);
      setTotalEarnings(0);
      setEarningsItems([]);
      setMyPayment(null);
      setPaymentMethods([]);
      setPaymentMethodsLoaded(false);
      setEarningsLoaded(false);
      setLoadingRecaps(false);
      setLoadingIncoming(false);
      return;
    }

    setLoadingRecaps(true);
    setLoadingIncoming(true);

    const unsubRecaps = subscribeUserRecaps(profileUid, (data) => {
      setRecaps(data);
      setLoadingRecaps(false);
    });
    const unsubOwnedShares = subscribeOwnedRecapShares(profileUid, setOwnedShares);
    const unsubIncomingShares = subscribeIncomingRecapShares(profileUid, (shares) => {
      setIncomingShares(shares);
      setLoadingIncoming(false);
    });
    const unsubEarnings = subscribeUserEarningsSummary(profileUid, (summary) => {
      setTotalEarnings(summary.totalEarnings);
      setEarningsItems(summary.items);
      setEarningsLoaded(true);
    });
    const unsubPayment = subscribeMyPaymentInfo(profileUid, (info) => {
      setMyPayment(info);
    });
    const unsubMethods = subscribeMyPaymentMethods(profileUid, (methods) => {
      setPaymentMethods(methods);
      setPaymentMethodsLoaded(true);
    });

    return () => {
      unsubRecaps();
      unsubOwnedShares();
      unsubIncomingShares();
      unsubEarnings();
      unsubPayment();
      unsubMethods();
    };
  }, [profileUid]);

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

  const handleSwitchTab = (nextTab: FinanceTab) => {
    setActiveSelection(null);
    setPageError(null);
    setSearchParams(nextTab === 'pendapatan' ? { tab: 'pendapatan' } : {}, {
      replace: true,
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
      setActiveSelection({ recap: recapData, shareId: share.id });
    } catch {
      setPageError('Gagal membuka pembayaran untuk rekap ini.');
    } finally {
      setOpeningShareId(null);
    }
  };

  const openAddPaymentForm = () => {
    setPaymentFeedback(null);
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
    setPaymentFormMode('add');
  };

  const openEditPaymentForm = (method: PaymentMethod) => {
    setPaymentFeedback(null);
    setEditingPaymentId(method.id);
    setProviderInput(method.providerName);
    setNumberInput(method.accountNumber);
    setHolderInput(method.accountHolder);
    setPaymentFormMode('edit');
  };

  const closePaymentForm = () => {
    setPaymentFormMode('closed');
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
  };

  const activePaymentId = myPayment?.activeMethodId ?? paymentMethods[0]?.id ?? null;

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setPaymentFeedback(null);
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
        setPaymentFeedback({
          type: 'success',
          message: 'Informasi rekening diperbarui.',
        });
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
        setPaymentFeedback({
          type: 'success',
          message: 'Rekening penarikan ditambahkan.',
        });
      }
      closePaymentForm();
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan informasi rekening.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleSelectDisplayedPayment = async (method: PaymentMethod) => {
    if (!profile || selectingPaymentId || activePaymentId === method.id) return;
    setPaymentFeedback(null);
    setSelectingPaymentId(method.id);
    try {
      await selectDisplayedPaymentMethod(profile.uid, method);
      setPaymentFeedback({
        type: 'success',
        message: 'Rekening utama diperbarui.',
      });
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memilih rekening utama.',
      });
    } finally {
      setSelectingPaymentId(null);
    }
  };

  const handleDeletePaymentMethod = async (method: PaymentMethod) => {
    if (!profile) return;
    setPaymentFeedback(null);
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
      if (editingPaymentId === method.id) {
        closePaymentForm();
      }
      setPaymentFeedback({
        type: 'success',
        message: 'Rekening dihapus.',
      });
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menghapus rekening.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleChangePaymentVisibility = async (scope: VisibilityScope) => {
    if (!profile || savingVisibility || (profile.paymentVisibility ?? 'team') === scope) {
      return;
    }
    setPaymentFeedback(null);
    setSavingVisibility(true);
    try {
      await updateVisibilitySettings({ paymentVisibility: scope });
      const scopeLabel =
        scope === 'private' ? 'Privat' : scope === 'public' ? 'Publik' : 'Tim Terhubung';
      setPaymentFeedback({
        type: 'success',
        message: `Visibilitas rekening diubah menjadi ${scopeLabel}.`,
      });
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui visibilitas rekening.',
      });
    } finally {
      setSavingVisibility(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk atau daftar akun Forbuz untuk mengelola pembayaran tugas, pendapatan, dan rekening penarikan." />
      </div>
    );
  }

  const isAccountSecured = Boolean(profile.hasPassword || profile.hasGoogleLinked);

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

    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setActiveSelection(null)}
            aria-label="Kembali ke daftar pembayaran"
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 truncate">
              {activeRecap.title}
            </h1>
            <p className="text-xs text-slate-500">
              {formatIndonesianDateTime(activeRecap.createdAt)}
              {isRecipient && activeShareRecord
                ? ` · Dari ${activeShareRecord.ownerName}`
                : ''}
              {activeRecap.summaryData.hasApprovement &&
              activeRecap.summaryData.approvalFilter &&
              activeRecap.summaryData.approvalFilter !== 'all'
                ? ` · Filter: ${RECAP_APPROVAL_FILTER_LABELS[activeRecap.summaryData.approvalFilter]}`
                : ''}
            </p>
          </div>
        </div>

        <FinanceRecapPayoutPanel
          recap={{ ...activeRecap, summaryData }}
          shareRecord={activeShareRecord}
          ownedShares={activeRecapShares}
          isRecipient={isRecipient}
          formsBreakdown={formsBreakdown}
          pdfWatermark={entitlement.limits.pdfWatermark}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Keuangan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola pembayaran tugas tim, ringkasan pendapatan, dan rekening penarikan Anda.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Menu Keuangan"
          className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pembayaran'}
            onClick={() => handleSwitchTab('pembayaran')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'pembayaran'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pembayaran Tugas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pendapatan'}
            onClick={() => handleSwitchTab('pendapatan')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'pendapatan'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pendapatan Saya
          </button>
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

      {activeTab === 'pembayaran' ? (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Pembayaran Rekap Saya
            </h2>

            {loadingRecaps ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
              </div>
            ) : recaps.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-xs space-y-3">
                <div className="w-11 h-11 bg-brand-50 text-brand-600 rounded-full flex items-center justify-center mx-auto">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-slate-900">
                    Belum ada rekap untuk dibayar
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    Buat rekapitulasi terlebih dahulu di menu Rekapitulasi untuk menghitung fee dan mencatat pembayaran tugas.
                  </p>
                </div>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    to="/recap"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors"
                  >
                    <span>Buka Rekapitulasi</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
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
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {seedingDummy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Isi Data Dummy</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {recaps.map((recap) => {
                  const sharedCount = shareCountByRecapId.get(recap.id) ?? 0;
                  const isQuota = recap.summaryData?.recapBasis === 'quota';
                  const defaultGroup = isQuota ? '__formTitle__' : '__userName__';
                  const initialFees = buildInitialFeesByGroup(
                    recap.feeConfig,
                    defaultGroup,
                  );
                  const payout = resolveOwnerTotalPayout(recap, initialFees);
                  return (
                    <button
                      key={recap.id}
                      type="button"
                      onClick={() => setActiveSelection({ recap })}
                      className="text-left bg-white p-5 rounded-xl border border-slate-200 shadow-xs hover:border-brand-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <h3 className="font-semibold text-slate-900 text-base line-clamp-1">
                          {recap.title}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {formatIndonesianDateTime(recap.createdAt)}
                          {sharedCount > 0 ? ` · ${sharedCount} partner` : ''}
                        </p>
                      </div>

                      <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-600">
                        <div className="flex items-center gap-2 font-mono tabular-nums truncate">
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
                        <div className="flex items-center gap-1 font-semibold text-brand-600 shrink-0">
                          <span>Atur Fee</span>
                          <ChevronRight className="w-4 h-4" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {acceptedIncomingShares.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-semibold text-slate-900">
                Pembayaran Rekap Dibagikan
              </h2>

              {loadingIncoming ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {acceptedIncomingShares.map((share) => {
                    const baseFee = Math.max(0, Number(share.feeConfig?.baseFee) || 0);
                    return (
                      <button
                        key={share.id}
                        type="button"
                        onClick={() => void handleOpenSharedRecap(share)}
                        className="text-left bg-white p-5 rounded-xl border border-slate-200 shadow-xs hover:border-brand-300 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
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

                        <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-600">
                          <div className="flex items-center gap-2 truncate">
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
                          <div className="flex items-center gap-1 font-semibold text-brand-600 shrink-0">
                            {openingShareId === share.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <span>Atur Fee</span>
                                <ChevronRight className="w-4 h-4" />
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Ringkasan & Riwayat Pendapatan */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Wallet className="w-4 h-4 text-brand-600" />
                  <span>Total Pendapatan Tercatat</span>
                </div>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {formatRupiah(totalEarnings)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Akumulasi pendapatan bersih yang tercatat dari seluruh pembayaran rekapitulasi.
                </p>
              </div>
            </div>

            <div className="p-6">
              {!earningsLoaded ? (
                <div className="space-y-3">
                  <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
                  <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              ) : earningsItems.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  Belum ada pendapatan tercatat. Simpan nominal fee di tab Pembayaran Tugas untuk mulai mencatat.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {earningsItems.map((item) => {
                    const roleText =
                      item.role === 'partner'
                        ? `Partner${item.ownerName ? ` · Dari ${item.ownerName}` : ''}`
                        : 'Pembuat Rekap';
                    return (
                      <li
                        key={item.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {item.sourceTitle}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {roleText}
                            {item.isRecapDeleted ? ' · Rekap dihapus' : ''} ·{' '}
                            {formatIndonesianDate(item.updatedAt)}
                          </p>
                        </div>
                        <span
                          className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                            item.amount >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatRupiah(item.amount)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* 2. Rekening Bank & E-Wallet */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Rekening Bank &amp; E-Wallet
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {profile.paymentVisibility === 'private'
                      ? 'Pilih satu rekening utama. Saat ini informasi rekening Anda bersifat Privat.'
                      : profile.paymentVisibility === 'public'
                        ? 'Pilih satu rekening utama. Saat ini informasi rekening dapat dilihat secara Publik (nama pemilik disamarkan).'
                        : 'Pilih satu rekening utama yang ditampilkan kepada tim terhubung untuk pencairan fee.'}
                  </p>
                </div>
              </div>

              {isAccountSecured &&
                paymentMethods.length > 0 &&
                paymentFormMode === 'closed' && (
                  <button
                    type="button"
                    onClick={openAddPaymentForm}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Rekening
                  </button>
                )}
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  Siapa yang dapat melihat Rekening Anda?
                </p>
                <p className="text-xs text-slate-500">
                  {profile.paymentVisibility === 'private'
                    ? 'Privat — hanya Anda sendiri yang dapat melihatnya.'
                    : profile.paymentVisibility === 'public'
                      ? 'Publik — siapa pun yang membuka tautan profil Anda dapat melihat rekening utama.'
                      : 'Tim Terhubung — hanya pengguna atau tim yang terhubung yang dapat melihatnya.'}
                </p>
              </div>
              <div
                role="group"
                aria-label="Visibilitas info rekening"
                className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-xl shrink-0 self-start sm:self-center"
              >
                <button
                  type="button"
                  disabled={savingVisibility}
                  onClick={() => void handleChangePaymentVisibility('private')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    profile.paymentVisibility === 'private'
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Privat
                </button>
                <button
                  type="button"
                  disabled={savingVisibility}
                  onClick={() => void handleChangePaymentVisibility('team')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    (profile.paymentVisibility ?? 'team') === 'team'
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Tim
                </button>
                <button
                  type="button"
                  disabled={savingVisibility}
                  onClick={() => void handleChangePaymentVisibility('public')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    profile.paymentVisibility === 'public'
                      ? 'bg-brand-600 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Publik
                </button>
              </div>
            </div>

            {paymentMethods.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {paymentMethods.map((method) => {
                  const isSelected = activePaymentId === method.id;
                  const isSelecting = selectingPaymentId === method.id;

                  return (
                    <div
                      key={method.id}
                      className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                        isSelected ? 'bg-brand-50/40' : 'bg-white hover:bg-slate-50/60'
                      }`}
                    >
                      <label className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="radio"
                          name="active-payment-method"
                          checked={isSelected}
                          disabled={Boolean(selectingPaymentId)}
                          onChange={() => void handleSelectDisplayedPayment(method)}
                          className="text-brand-600 focus:ring-brand-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900">
                              {method.providerName}
                            </span>
                            <span className="text-sm font-mono tabular-nums text-slate-700">
                              {method.accountNumber}
                            </span>
                            {isSelected && (
                              <span className="text-xs font-semibold text-brand-700">
                                · Utama
                              </span>
                            )}
                            {isSelecting && (
                              <Loader2 className="w-3.5 h-3.5 text-brand-600 animate-spin" />
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">
                            a.n. {maskAccountHolder(method.accountHolder)}
                          </p>
                        </div>
                      </label>

                      <div className="flex items-center gap-1 shrink-0">
                        {isAccountSecured && (
                          <button
                            type="button"
                            disabled={savingPayment}
                            onClick={() => openEditPaymentForm(method)}
                            aria-label={`Ubah ${method.providerName}`}
                            title="Ubah"
                            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingPayment}
                          onClick={() => void handleDeletePaymentMethod(method)}
                          aria-label={`Hapus ${method.providerName}`}
                          title="Hapus"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!isAccountSecured ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buat password atau kaitkan akun Google terlebih dahulu di menu <strong>Akun</strong> sebelum menyimpan atau mengubah rekening penarikan.
                </p>
                <Link
                  to="/account#keamanan"
                  className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  Amankan Akun
                </Link>
              </div>
            ) : paymentFormMode !== 'closed' ? (
              <form
                onSubmit={handleSavePayment}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="finance-payment-provider"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Bank / E-Wallet
                    </label>
                    <input
                      id="finance-payment-provider"
                      type="text"
                      required
                      maxLength={PAYMENT_PROVIDER_MAX_LENGTH}
                      value={providerInput}
                      onChange={(e) => {
                        setProviderInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="BCA, Mandiri, GoPay..."
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="finance-payment-number"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Nomor Rekening / Akun
                    </label>
                    <input
                      id="finance-payment-number"
                      type="text"
                      required
                      maxLength={PAYMENT_NUMBER_MAX_LENGTH}
                      value={numberInput}
                      onChange={(e) => {
                        setNumberInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="1234567890"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="finance-payment-holder"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Atas Nama
                    </label>
                    <input
                      id="finance-payment-holder"
                      type="text"
                      required
                      maxLength={PAYMENT_HOLDER_MAX_LENGTH}
                      value={holderInput}
                      onChange={(e) => {
                        setHolderInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="Nama pemilik rekening"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                    {paymentFormMode === 'edit' ? 'Perbarui Rekening' : 'Simpan Rekening'}
                  </button>

                  <button
                    type="button"
                    disabled={savingPayment}
                    onClick={closePaymentForm}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            ) : paymentMethods.length === 0 ? (
              !paymentMethodsLoaded ? (
                <div className="h-16 bg-slate-50 border border-slate-200 rounded-xl animate-pulse" />
              ) : (
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      Belum ada rekening tersimpan
                    </p>
                    <p className="text-xs text-slate-500">
                      Tambahkan rekening bank atau e-wallet untuk menerima pencairan fee.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddPaymentForm}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Rekening
                  </button>
                </div>
              )
            ) : null}

            {paymentFeedback && (
              <div
                role="alert"
                className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-sm ${
                  paymentFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {paymentFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                )}
                <span>{paymentFeedback.message}</span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
