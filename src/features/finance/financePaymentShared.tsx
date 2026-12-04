import { useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { getPaymentInfo } from '@/src/services/teamService';
import type {
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
} from '@/src/types/recap';
import { maskAccountHolder, type PaymentInfo } from '@/src/types/user';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

export const PAYMENT_STATUS_META: Record<
  RecapPaymentStatus,
  {
    label: string;
    buttonClass: string;
    textClass: string;
  }
> = {
  unpaid: {
    label: 'Belum Dibayar',
    buttonClass: 'text-slate-500 hover:text-slate-700 hover:bg-slate-100',
    textClass: 'text-slate-600',
  },
  paid: {
    label: 'Sudah Dibayar',
    buttonClass: 'text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50',
    textClass: 'text-emerald-700',
  },
  hold: {
    label: 'Ditahan',
    buttonClass: 'text-amber-600 hover:text-amber-800 hover:bg-amber-50',
    textClass: 'text-amber-700',
  },
  issue: {
    label: 'Kendala Rekening',
    buttonClass: 'text-orange-600 hover:text-orange-800 hover:bg-orange-50',
    textClass: 'text-orange-700',
  },
  cancelled: {
    label: 'Dibatalkan',
    buttonClass: 'text-red-500 hover:text-red-700 hover:bg-red-50',
    textClass: 'text-red-600',
  },
};

export function renderPaymentStatusIcon(status: RecapPaymentStatus) {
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

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export interface PaymentActionCellProps {
  userId: string | null;
  rowLabel: string;
  subtotal: number;
  statusEntry?: RecapPaymentStatusEntry;
  emptyInfoHint?: string;
  disabled?: boolean;
  onUpdateStatus: (status: RecapPaymentStatus, note?: string) => void;
}

export function PaymentActionCell({
  userId,
  rowLabel,
  subtotal,
  statusEntry,
  emptyInfoHint,
  disabled = false,
  onUpdateStatus,
}: PaymentActionCellProps) {
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalFocusTrap(showModal, modalRef, () => setShowModal(false));

  const currentStatus: RecapPaymentStatus = statusEntry?.status ?? 'unpaid';
  const meta = PAYMENT_STATUS_META[currentStatus];

  const loadPaymentInfo = async (forceRefresh = false) => {
    if (!userId) return;
    if (!forceRefresh && paymentInfo !== undefined && !fetchError) return;
    setLoading(true);
    setFetchError(null);
    try {
      const info = await getPaymentInfo(userId);
      setPaymentInfo(info);
    } catch {
      setFetchError('Gagal memuat informasi rekening penerima.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = async () => {
    if (disabled) return;
    setNoteInput(statusEntry?.note ?? '');
    if (!userId || (paymentInfo !== undefined && !fetchError)) {
      setShowModal(true);
      return;
    }
    await loadPaymentInfo();
    setShowModal(true);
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
    if (disabled) return;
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
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          void handleOpenModal();
        }}
        title={buttonTitle}
        aria-label={`Pembayaran ${rowLabel}: ${meta.label}`}
        className={`inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 rounded-full transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${meta.buttonClass}`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          renderPaymentStatusIcon(currentStatus)
        )}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] text-left fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setShowModal(false)}
            aria-hidden="true"
          />
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="relative z-10 bg-white rounded-3xl shadow-xl max-w-sm w-full p-6 border border-slate-200/80 space-y-4 outline-none fb-modal-panel"
          >
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <CreditCard className="w-4.5 h-4.5" />
              </span>
              <div className="min-w-0">
                <h3
                  id={titleId}
                  className="text-base font-semibold text-slate-900"
                >
                  Informasi &amp; Status Pembayaran
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  <span className="font-medium text-slate-700">{rowLabel}</span>
                  {subtotal > 0 && (
                    <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                      {' '}
                      · {formatRupiah(subtotal)}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center gap-2.5 p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-brand-600 shrink-0" />
                <span>Memuat informasi rekening...</span>
              </div>
            ) : fetchError ? (
              <div
                role="alert"
                className="p-3.5 bg-red-50 text-red-700 rounded-2xl border border-red-200 text-xs space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{fetchError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPaymentInfo(true)}
                  className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-8 px-3.5 py-1.5 text-xs font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-50 rounded-full transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            ) : paymentInfo ? (
              <div className="space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">
                    Bank / E-Wallet
                  </span>
                  <span className="font-semibold text-slate-900">
                    {paymentInfo.providerName}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">
                    Nomor Rekening / Akun
                  </span>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="font-mono font-medium text-slate-900">
                      {paymentInfo.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(paymentInfo.accountNumber)}
                      className="min-h-9 sm:min-h-8 px-3 py-1 text-xs bg-white border border-slate-200 rounded-full hover:bg-slate-100 text-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
                  <span className="text-xs text-slate-500 block">
                    Atas Nama (a.n.)
                  </span>
                  <span className="font-medium text-slate-900">
                    {maskAccountHolder(paymentInfo.accountHolder)}
                  </span>
                </div>
              </div>
            ) : userId ? (
              <div className="flex items-start gap-2.5 p-3.5 bg-amber-50/80 text-amber-800 rounded-2xl border border-amber-200/80 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  Belum mengisi informasi rekening atau belum terhubung sebagai
                  tim/partner langsung dengan Anda.
                </p>
              </div>
            ) : (
              <div className="p-3.5 bg-slate-50 text-slate-600 rounded-2xl border border-slate-200/80 text-xs">
                {emptyInfoHint ??
                  'Informasi rekening ditampilkan pada pengelompokan Pengguna atau Tim.'}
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
                className="w-full min-h-10 px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-2xl text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
              />

              <button
                type="button"
                onClick={() => handleSelectStatus('paid')}
                className="w-full min-h-11 sm:min-h-10 py-2 px-4 text-xs font-semibold rounded-full bg-emerald-600 hover:bg-emerald-700 text-white transition-all active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer"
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
                    onClick={() => handleSelectStatus('hold')}
                    className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs font-medium rounded-2xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                    className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs font-medium rounded-2xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                    className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs font-medium rounded-2xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                    className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs font-medium rounded-2xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                className="min-h-11 sm:min-h-10 px-5 py-2 text-sm font-medium bg-white border border-slate-200 text-slate-700 rounded-full hover:bg-slate-50 transition-colors cursor-pointer"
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
