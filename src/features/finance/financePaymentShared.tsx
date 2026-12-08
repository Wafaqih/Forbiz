import { useId, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileImage,
  FileText,
  Loader2,
  Lock,
  Paperclip,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PaymentProofPreviewModal } from '@/src/features/finance/PaymentProofPreviewModal';
import {
  PAYMENT_PROOF_ACCEPT_ATTR,
  deletePaymentProof,
  fetchPaymentProofFileBlob,
  formatProofFileSize,
  updatePaymentProof,
  uploadPaymentProof,
  validateProofFileClient,
} from '@/src/services/paymentProofService';
import { getPaymentInfo } from '@/src/services/teamService';
import type {
  PaymentProofRecord,
  PaymentProofSourceType,
  RecapPaymentStatus,
  RecapPaymentStatusEntry,
} from '@/src/types/recap';
import { maskAccountHolder, type PaymentInfo } from '@/src/types/user';
import { ApiError } from '@/src/utils/apiClient';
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

export interface PaymentProofRowContext {
  sourceType: PaymentProofSourceType;
  sourceId: string;
  rowKey: string;
  groupBy?: string;
  rowLabel: string;
  targetUid?: string | null;
  proofs: PaymentProofRecord[];
  allowUpload: boolean;
  maxRowProofs: number | null;
  maxUploadSizeMB: number;
  maintenanceLocked?: boolean;
  onProofsChanged: () => void;
  onRequestUpgrade?: () => void;
  onSuccessToast?: (message: string) => void;
}

export interface PaymentActionCellProps {
  userId: string | null;
  rowLabel: string;
  subtotal: number;
  statusEntry?: RecapPaymentStatusEntry;
  emptyInfoHint?: string;
  disabled?: boolean;
  onUpdateStatus: (status: RecapPaymentStatus, note?: string) => void;
  proofContext?: PaymentProofRowContext;
}

export function PaymentActionCell({
  userId,
  rowLabel,
  subtotal,
  statusEntry,
  emptyInfoHint,
  disabled = false,
  onUpdateStatus,
  proofContext,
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

  // Row-level proof states
  const [proofCaption, setProofCaption] = useState('');
  const [proofShared, setProofShared] = useState(true);
  const [proofUploading, setProofUploading] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const [togglingProofId, setTogglingProofId] = useState<string | null>(null);
  const [deletingProofId, setDeletingProofId] = useState<string | null>(null);
  const [confirmDeleteProofId, setConfirmDeleteProofId] = useState<string | null>(
    null,
  );
  const [downloadingProofId, setDownloadingProofId] = useState<string | null>(
    null,
  );
  const [previewProof, setPreviewProof] = useState<PaymentProofRecord | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalFocusTrap(showModal && !previewProof, modalRef, () =>
    setShowModal(false),
  );

  const currentStatus: RecapPaymentStatus = statusEntry?.status ?? 'unpaid';
  const meta = PAYMENT_STATUS_META[currentStatus];
  const rowProofs = proofContext?.proofs ?? [];
  const rowProofCount = rowProofs.length;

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
    setProofError(null);
    setConfirmDeleteProofId(null);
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

  const handleRowProofUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!proofContext || files.length === 0 || proofContext.maintenanceLocked) {
      return;
    }

    if (!proofContext.allowUpload) {
      setShowModal(false);
      proofContext.onRequestUpgrade?.();
      return;
    }

    setProofError(null);
    if (
      proofContext.maxRowProofs !== null &&
      rowProofs.length + files.length > proofContext.maxRowProofs
    ) {
      const remaining = Math.max(0, proofContext.maxRowProofs - rowProofs.length);
      setProofError(
        remaining === 0
          ? `Batas ${proofContext.maxRowProofs} bukti per individu/baris sudah tercapai.`
          : `Anda hanya dapat menambahkan ${remaining} bukti lagi pada baris ini.`,
      );
      return;
    }

    for (const file of files) {
      const err = validateProofFileClient(file, proofContext.maxUploadSizeMB);
      if (err) {
        setProofError(`${file.name}: ${err}`);
        return;
      }
    }

    setProofUploading(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        await uploadPaymentProof({
          file,
          sourceType: proofContext.sourceType,
          sourceId: proofContext.sourceId,
          scope: 'row',
          rowKey: proofContext.rowKey,
          groupBy: proofContext.groupBy,
          rowLabel: proofContext.rowLabel,
          targetUid: proofContext.targetUid,
          sharedWithRecipient: proofShared,
          caption: proofCaption.trim(),
        });
        uploaded += 1;
      }
      setProofCaption('');
      proofContext.onProofsChanged();
      proofContext.onSuccessToast?.(
        uploaded > 1
          ? `${uploaded} bukti pembayaran dilampirkan.`
          : 'Bukti pembayaran berhasil dilampirkan.',
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PAYMENT_PROOF_LOCKED') {
        setShowModal(false);
        proofContext.onRequestUpgrade?.();
        return;
      }
      setProofError(
        error instanceof Error
          ? error.message
          : 'Gagal mengunggah bukti pembayaran.',
      );
      if (uploaded > 0) {
        proofContext.onProofsChanged();
      }
    } finally {
      setProofUploading(false);
    }
  };

  const handleToggleRowProofShare = async (proof: PaymentProofRecord) => {
    if (!proofContext || togglingProofId || proofContext.maintenanceLocked) return;
    setProofError(null);
    setTogglingProofId(proof.id);
    try {
      await updatePaymentProof(proof.id, {
        sharedWithRecipient: !proof.sharedWithRecipient,
      });
      proofContext.onProofsChanged();
    } catch (error) {
      setProofError(
        error instanceof Error
          ? error.message
          : 'Gagal mengubah visibilitas bukti.',
      );
    } finally {
      setTogglingProofId(null);
    }
  };

  const handleDeleteRowProof = async (proofId: string) => {
    if (!proofContext || deletingProofId || proofContext.maintenanceLocked) return;
    setProofError(null);
    setDeletingProofId(proofId);
    try {
      await deletePaymentProof(proofId);
      setConfirmDeleteProofId(null);
      proofContext.onProofsChanged();
      proofContext.onSuccessToast?.('Bukti pembayaran dihapus.');
    } catch (error) {
      setProofError(
        error instanceof Error
          ? error.message
          : 'Gagal menghapus bukti pembayaran.',
      );
    } finally {
      setDeletingProofId(null);
    }
  };

  const handleDownloadRowProof = async (proof: PaymentProofRecord) => {
    if (downloadingProofId) return;
    setProofError(null);
    setDownloadingProofId(proof.id);
    try {
      const { objectUrl } = await fetchPaymentProofFileBlob(proof.id);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = proof.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (error) {
      setProofError(
        error instanceof Error ? error.message : 'Gagal mengunduh file bukti.',
      );
    } finally {
      setDownloadingProofId(null);
    }
  };

  const buttonTitleParts = [meta.label];
  if (statusEntry?.note) buttonTitleParts.push(`(${statusEntry.note})`);
  if (rowProofCount > 0) buttonTitleParts.push(`· ${rowProofCount} bukti`);
  const buttonTitle = buttonTitleParts.join(' ');

  const rowLimitReached =
    Boolean(proofContext) &&
    proofContext!.maxRowProofs !== null &&
    rowProofCount >= proofContext!.maxRowProofs;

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
        aria-label={`Pembayaran ${rowLabel}: ${meta.label}${rowProofCount > 0 ? `, ${rowProofCount} bukti` : ''}`}
        className={`inline-flex items-center justify-center gap-1 min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 ${
          rowProofCount > 0 ? 'px-2' : ''
        } rounded-full transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${meta.buttonClass}`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          renderPaymentStatusIcon(currentStatus)
        )}
        {rowProofCount > 0 && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-brand-50 text-brand-700 border border-brand-200 tabular-nums">
            <Paperclip className="w-2.5 h-2.5" />
            {rowProofCount}
          </span>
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
            className={`relative z-10 bg-white rounded-3xl shadow-xl ${
              proofContext ? 'max-w-md' : 'max-w-sm'
            } w-full max-h-[90vh] overflow-y-auto p-6 border border-slate-200/80 space-y-4 outline-none fb-modal-panel`}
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

            {proofContext && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-brand-600" />
                    <span className="text-xs font-semibold text-slate-900">
                      Bukti Pembayaran (Opsional)
                    </span>
                  </div>
                  {proofContext.allowUpload && (
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {proofContext.maxRowProofs === null
                        ? `${rowProofCount} file`
                        : `${rowProofCount}/${proofContext.maxRowProofs} file`}
                    </span>
                  )}
                </div>

                {!proofContext.allowUpload ? (
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Tersedia mulai paket Plus untuk melampirkan bukti per individu/baris.
                      </p>
                    </div>
                    {proofContext.onRequestUpgrade && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowModal(false);
                          proofContext.onRequestUpgrade?.();
                        }}
                        className="inline-flex items-center gap-1 min-h-8 px-3 py-1 text-[11px] font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Plus</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                    <input
                      type="text"
                      maxLength={200}
                      disabled={proofUploading || proofContext.maintenanceLocked || rowLimitReached}
                      value={proofCaption}
                      onChange={(e) => setProofCaption(e.target.value)}
                      placeholder="Keterangan bukti (opsional)"
                      aria-label="Keterangan bukti pembayaran"
                      className="w-full min-h-9 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={proofShared}
                          disabled={proofUploading || rowLimitReached}
                          onChange={(e) => setProofShared(e.target.checked)}
                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                        />
                        <span>Bagikan ke penerima</span>
                      </label>
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept={PAYMENT_PROOF_ACCEPT_ATTR}
                          className="hidden"
                          onChange={(e) => void handleRowProofUpload(e)}
                        />
                        <button
                          type="button"
                          disabled={
                            proofUploading ||
                            proofContext.maintenanceLocked ||
                            rowLimitReached
                          }
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 disabled:opacity-50 rounded-full cursor-pointer"
                        >
                          {proofUploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {proofUploading
                              ? 'Mengunggah...'
                              : rowLimitReached
                                ? 'Batas Tercapai'
                                : 'Lampirkan Bukti'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {proofError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-[11px] text-red-700"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{proofError}</span>
                  </div>
                )}

                {rowProofs.length > 0 && (
                  <ul className="space-y-2">
                    {rowProofs.map((proof) => {
                      const isPdf = proof.contentType === 'application/pdf';
                      const isConfirming = confirmDeleteProofId === proof.id;
                      return (
                        <li
                          key={proof.id}
                          className="p-2.5 rounded-2xl border border-slate-200 bg-white space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                                {isPdf ? (
                                  <FileText className="w-3.5 h-3.5" />
                                ) : (
                                  <FileImage className="w-3.5 h-3.5" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-slate-900 truncate">
                                  {proof.fileName}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                  {formatProofFileSize(proof.fileSize)}
                                  {proof.caption ? ` · ${proof.caption}` : ''}
                                </p>
                              </div>
                            </div>
                          </div>

                          {isConfirming ? (
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                              <span className="text-red-700 font-medium">
                                Hapus bukti?
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingProofId === proof.id}
                                  onClick={() => setConfirmDeleteProofId(null)}
                                  className="px-2.5 py-1 text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    deletingProofId === proof.id ||
                                    proofContext.maintenanceLocked
                                  }
                                  onClick={() =>
                                    void handleDeleteRowProof(proof.id)
                                  }
                                  className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-full cursor-pointer disabled:opacity-50"
                                >
                                  {deletingProofId === proof.id ? '...' : 'Hapus'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                              <button
                                type="button"
                                disabled={
                                  togglingProofId === proof.id ||
                                  proofContext.maintenanceLocked
                                }
                                onClick={() =>
                                  void handleToggleRowProofShare(proof)
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border cursor-pointer disabled:opacity-50 ${
                                  proof.sharedWithRecipient
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-slate-100 border-slate-200 text-slate-600'
                                }`}
                              >
                                {togglingProofId === proof.id ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                ) : proof.sharedWithRecipient ? (
                                  <Share2 className="w-2.5 h-2.5" />
                                ) : (
                                  <Lock className="w-2.5 h-2.5" />
                                )}
                                <span>
                                  {proof.sharedWithRecipient
                                    ? 'Dibagikan'
                                    : 'Privat'}
                                </span>
                              </button>

                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => setPreviewProof(proof)}
                                  aria-label={`Lihat ${proof.fileName}`}
                                  title="Lihat"
                                  className="inline-flex items-center justify-center min-w-8 min-h-8 text-slate-500 hover:text-brand-700 hover:bg-brand-50 rounded-full cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={downloadingProofId === proof.id}
                                  onClick={() =>
                                    void handleDownloadRowProof(proof)
                                  }
                                  aria-label={`Unduh ${proof.fileName}`}
                                  title="Unduh"
                                  className="inline-flex items-center justify-center min-w-8 min-h-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full cursor-pointer disabled:opacity-50"
                                >
                                  {downloadingProofId === proof.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={proofContext.maintenanceLocked}
                                  onClick={() =>
                                    setConfirmDeleteProofId(proof.id)
                                  }
                                  aria-label={`Hapus ${proof.fileName}`}
                                  title="Hapus"
                                  className="inline-flex items-center justify-center min-w-8 min-h-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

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

      <PaymentProofPreviewModal
        proof={previewProof}
        onClose={() => setPreviewProof(null)}
      />
    </>
  );
}
