import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileImage,
  FileText,
  Lock,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import {
  fetchPaymentProofFileBlob,
  formatProofFileSize,
  formatProofScopeBadge,
} from '@/src/services/paymentProofService';
import type { PaymentProofRecord } from '@/src/types/recap';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

interface PaymentProofPreviewModalProps {
  proof: PaymentProofRecord | null;
  onClose: () => void;
}

export function PaymentProofPreviewModal({
  proof,
  onClose,
}: PaymentProofPreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [resolvedType, setResolvedType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const modalRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const activeUrlRef = useRef<string | null>(null);

  useModalFocusTrap(Boolean(proof), modalRef, onClose);

  useEffect(() => {
    if (!proof) {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
      setObjectUrl(null);
      setResolvedType('');
      setErrorMsg(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setObjectUrl(null);

    void fetchPaymentProofFileBlob(proof.id)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        activeUrlRef.current = res.objectUrl;
        setObjectUrl(res.objectUrl);
        setResolvedType(res.contentType || proof.contentType);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Gagal memuat file bukti pembayaran.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, [proof, reloadTick]);

  if (!proof) return null;

  const isPdf = (resolvedType || proof.contentType) === 'application/pdf';
  const scopeLabel = formatProofScopeBadge(proof);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[2px] fb-modal-backdrop">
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
        className="relative z-10 bg-white rounded-3xl shadow-2xl max-w-3xl w-full border border-slate-200/80 overflow-hidden flex flex-col max-h-[90vh] outline-none fb-modal-panel"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              {isPdf ? (
                <FileText className="w-5 h-5" />
              ) : (
                <FileImage className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <h3
                id={titleId}
                className="text-sm sm:text-base font-semibold text-slate-900 truncate"
              >
                {proof.fileName}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 text-slate-700 font-medium">
                  {scopeLabel}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                    proof.sharedWithRecipient
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                >
                  {proof.sharedWithRecipient ? (
                    <Share2 className="w-3 h-3" />
                  ) : (
                    <Lock className="w-3 h-3" />
                  )}
                  <span>
                    {proof.sharedWithRecipient ? 'Dibagikan' : 'Privat'}
                  </span>
                </span>
                <span className="tabular-nums">
                  {formatProofFileSize(proof.fileSize)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatIndonesianDateTime(proof.createdAt)}</span>
              </div>
              {proof.caption && (
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {proof.caption}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau bukti"
            className="inline-flex items-center justify-center min-w-10 min-h-10 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 bg-slate-50/70 flex-1 overflow-auto flex items-center justify-center min-h-[260px]">
          {loading ? (
            <div className="w-full max-w-md space-y-3 py-10 text-center">
              <div className="h-52 w-full rounded-2xl bg-slate-200/70 animate-pulse" />
              <p className="text-xs text-slate-500">
                Mendekripsi dan memuat bukti pembayaran...
              </p>
            </div>
          ) : errorMsg ? (
            <div
              role="alert"
              className="max-w-md w-full p-5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-3 text-center"
            >
              <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-5 h-5" />
              </div>
              <p>{errorMsg}</p>
              <button
                type="button"
                onClick={() => setReloadTick((t) => t + 1)}
                className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-full cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang</span>
              </button>
            </div>
          ) : objectUrl ? (
            isPdf ? (
              <iframe
                src={objectUrl}
                title={proof.fileName}
                className="w-full h-[65vh] rounded-2xl border border-slate-200 bg-white"
              />
            ) : (
              <img
                src={objectUrl}
                alt={proof.caption || proof.fileName}
                className="max-w-full max-h-[68vh] object-contain rounded-2xl border border-slate-200 bg-white shadow-xs"
              />
            )
          ) : null}
        </div>

        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-white flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {proof.ownerName ? `Diunggah oleh ${proof.ownerName}` : 'Bukti pembayaran terenkripsi'}
          </span>
          <div className="flex items-center gap-2">
            {objectUrl && (
              <a
                href={objectUrl}
                download={proof.fileName}
                className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh File</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 sm:min-h-9 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
