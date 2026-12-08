import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileImage,
  FileText,
  Loader2,
  RefreshCw,
  Wallet,
  X,
} from 'lucide-react';
import { formatRupiah } from '@/src/features/finance/financePaymentShared';
import { PaymentProofPreviewModal } from '@/src/features/finance/PaymentProofPreviewModal';
import {
  fetchPaymentProofFileBlob,
  formatProofFileSize,
  formatProofScopeBadge,
  listReceivedPaymentProofs,
} from '@/src/services/paymentProofService';
import type {
  EarningsLedgerItem,
  PaymentProofRecord,
  ReceivedPaymentProofItem,
} from '@/src/types/recap';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

interface EarningsDetailModalProps {
  item: EarningsLedgerItem | null;
  onClose: () => void;
}

export function EarningsDetailModal({
  item,
  onClose,
}: EarningsDetailModalProps) {
  const [proofs, setProofs] = useState<ReceivedPaymentProofItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewProof, setPreviewProof] = useState<PaymentProofRecord | null>(
    null,
  );

  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useModalFocusTrap(Boolean(item) && !previewProof, modalRef, onClose);

  useEffect(() => {
    if (!item) {
      setProofs([]);
      setErrorMsg(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    void listReceivedPaymentProofs({
      role: item.role,
      sourceId: item.sourceId,
      ledgerId: item.id,
    })
      .then((rows) => {
        if (!cancelled) setProofs(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Gagal memuat bukti pembayaran yang dibagikan.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, reloadTick]);

  const handleDownload = async (proof: ReceivedPaymentProofItem) => {
    if (downloadingId) return;
    setDownloadingId(proof.id);
    try {
      const { objectUrl } = await fetchPaymentProofFileBlob(proof.id);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = proof.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengunduh file bukti.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (!item) return null;

  const roleBadge =
    item.role === 'partner'
      ? 'Partner Rekap'
      : item.role === 'personal'
        ? 'Pembayaran Langsung'
        : 'Pembuat Rekap';

  const amountTone =
    item.amount > 0
      ? 'text-emerald-700'
      : item.amount < 0
        ? 'text-red-600'
        : 'text-slate-700';

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
        <div
          className="fixed inset-0"
          onClick={onClose}
          aria-hidden="true"
        />
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="relative z-10 bg-white rounded-3xl shadow-xl max-w-xl w-full border border-slate-200/80 overflow-hidden flex flex-col max-h-[88vh] outline-none fb-modal-panel"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3
                  id={titleId}
                  className="text-base font-semibold text-slate-900 leading-snug"
                >
                  {item.sourceTitle}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-brand-50 border border-brand-100 text-brand-700 font-medium">
                    {roleBadge}
                  </span>
                  {item.ownerName && <span>Dari {item.ownerName}</span>}
                  {item.isRecapDeleted && (
                    <span className="text-amber-700">· Sumber rekap dihapus</span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail pendapatan"
              className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1">
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Nominal Tercatat</p>
                <p className={`text-xl sm:text-2xl font-mono tabular-nums font-bold mt-0.5 ${amountTone}`}>
                  {formatRupiah(item.amount)}
                </p>
              </div>
              <div className="text-right text-xs text-slate-500">
                <p>Diperbarui</p>
                <p className="font-medium text-slate-700 mt-0.5">
                  {formatIndonesianDate(item.updatedAt)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-semibold text-slate-900">
                  Bukti Pembayaran Dibagikan ({proofs.length})
                </h4>
              </div>

              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-16 rounded-2xl bg-slate-100 border border-slate-200/70 animate-pulse"
                    />
                  ))}
                </div>
              ) : errorMsg ? (
                <div
                  role="alert"
                  className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReloadTick((t) => t + 1)}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-full cursor-pointer self-start sm:self-center"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              ) : proofs.length === 0 ? (
                <div className="p-5 rounded-2xl bg-slate-50/70 border border-slate-200/70 text-center space-y-1">
                  <p className="text-xs font-medium text-slate-700">
                    Belum ada bukti pembayaran yang dibagikan
                  </p>
                  <p className="text-xs text-slate-500">
                    Bukti transfer yang dibagikan oleh pengirim akan otomatis muncul di sini.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {proofs.map((proof) => {
                    const isPdf = proof.contentType === 'application/pdf';
                    return (
                      <li
                        key={proof.id}
                        className="p-3.5 rounded-2xl border border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                            {isPdf ? (
                              <FileText className="w-4 h-4" />
                            ) : (
                              <FileImage className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                              {proof.fileName}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {formatProofScopeBadge(proof)} ·{' '}
                              {formatProofFileSize(proof.fileSize)} ·{' '}
                              {formatIndonesianDateTime(proof.createdAt)}
                            </p>
                            {proof.caption && (
                              <p className="text-xs text-slate-600 mt-1">
                                {proof.caption}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => setPreviewProof(proof)}
                            className="inline-flex items-center gap-1.5 min-h-9 sm:min-h-8 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Lihat</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === proof.id}
                            onClick={() => void handleDownload(proof)}
                            aria-label={`Unduh ${proof.fileName}`}
                            title="Unduh"
                            className="inline-flex items-center justify-center min-w-9 min-h-9 sm:min-w-8 sm:min-h-8 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-full cursor-pointer disabled:opacity-50"
                          >
                            {downloadingId === proof.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 sm:min-h-9 px-5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>

      <PaymentProofPreviewModal
        proof={previewProof}
        onClose={() => setPreviewProof(null)}
      />
    </>
  );
}
