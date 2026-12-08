import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileImage,
  FileText,
  Loader2,
  Lock,
  Plus,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PaymentProofPreviewModal } from '@/src/features/finance/PaymentProofPreviewModal';
import {
  PAYMENT_PROOF_ACCEPT_ATTR,
  deletePaymentProof,
  fetchPaymentProofFileBlob,
  formatProofFileSize,
  formatProofScopeBadge,
  updatePaymentProof,
  uploadPaymentProof,
  validateProofFileClient,
} from '@/src/services/paymentProofService';
import type {
  PaymentProofRecord,
  PaymentProofSourceType,
} from '@/src/types/recap';
import { ApiError } from '@/src/utils/apiClient';
import { formatIndonesianDateTime } from '@/src/utils/date';

interface PaymentProofsGeneralSectionProps {
  sourceType: PaymentProofSourceType;
  sourceId: string;
  proofs: PaymentProofRecord[];
  ownerSharedProofs?: PaymentProofRecord[];
  loading?: boolean;
  loadError?: string | null;
  allowUpload: boolean;
  maxGeneralProofs: number | null;
  maxUploadSizeMB: number;
  maintenanceLocked?: boolean;
  onRetryLoad?: () => void;
  onProofsChanged: () => void;
  onRequestUpgrade?: () => void;
  onSuccessToast?: (message: string) => void;
}

export function PaymentProofsGeneralSection({
  sourceType,
  sourceId,
  proofs,
  ownerSharedProofs = [],
  loading = false,
  loadError = null,
  allowUpload,
  maxGeneralProofs,
  maxUploadSizeMB,
  maintenanceLocked = false,
  onRetryLoad,
  onProofsChanged,
  onRequestUpgrade,
  onSuccessToast,
}: PaymentProofsGeneralSectionProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [captionInput, setCaptionInput] = useState('');
  const [shareOnUpload, setShareOnUpload] = useState(true);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewProof, setPreviewProof] = useState<PaymentProofRecord | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const generalProofs = proofs.filter((p) => p.scope === 'general');
  const limitReached =
    maxGeneralProofs !== null && generalProofs.length >= maxGeneralProofs;

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0 || maintenanceLocked) return;

    if (!allowUpload) {
      onRequestUpgrade?.();
      return;
    }

    setUploadError(null);

    if (
      maxGeneralProofs !== null &&
      generalProofs.length + files.length > maxGeneralProofs
    ) {
      const remaining = Math.max(0, maxGeneralProofs - generalProofs.length);
      setUploadError(
        remaining === 0
          ? `Batas bukti pembayaran umum (${maxGeneralProofs} file) sudah tercapai pada paket Anda.`
          : `Anda hanya dapat menambahkan ${remaining} bukti umum lagi pada paket Anda.`,
      );
      return;
    }

    for (const file of files) {
      const err = validateProofFileClient(file, maxUploadSizeMB);
      if (err) {
        setUploadError(`${file.name}: ${err}`);
        return;
      }
    }

    setUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of files) {
        await uploadPaymentProof({
          file,
          sourceType,
          sourceId,
          scope: 'general',
          sharedWithRecipient: shareOnUpload,
          caption: captionInput.trim(),
        });
        uploadedCount += 1;
      }
      setCaptionInput('');
      setShowUploadForm(false);
      onProofsChanged();
      onSuccessToast?.(
        uploadedCount > 1
          ? `${uploadedCount} bukti pembayaran berhasil diunggah.`
          : 'Bukti pembayaran berhasil diunggah.',
      );
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'PAYMENT_PROOF_LOCKED' ||
          error.code === 'PAYMENT_PROOF_QUOTA_REACHED')
      ) {
        setUploadError(error.message);
        if (error.code === 'PAYMENT_PROOF_LOCKED') {
          onRequestUpgrade?.();
        }
      } else {
        setUploadError(
          error instanceof Error
            ? error.message
            : 'Gagal mengunggah bukti pembayaran.',
        );
      }
      if (uploadedCount > 0) {
        onProofsChanged();
      }
    } finally {
      setUploading(false);
    }
  };

  const handleToggleShare = async (proof: PaymentProofRecord) => {
    if (togglingId || maintenanceLocked) return;
    setUploadError(null);
    setTogglingId(proof.id);
    try {
      await updatePaymentProof(proof.id, {
        sharedWithRecipient: !proof.sharedWithRecipient,
      });
      onProofsChanged();
      onSuccessToast?.(
        !proof.sharedWithRecipient
          ? 'Bukti kini dibagikan ke penerima.'
          : 'Bukti diubah menjadi privat.',
      );
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : 'Gagal mengubah status bagikan bukti.',
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (proofId: string) => {
    if (deletingId || maintenanceLocked) return;
    setUploadError(null);
    setDeletingId(proofId);
    try {
      await deletePaymentProof(proofId);
      setConfirmDeleteId(null);
      onProofsChanged();
      onSuccessToast?.('Bukti pembayaran dihapus.');
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : 'Gagal menghapus bukti pembayaran.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (proof: PaymentProofRecord) => {
    if (downloadingId) return;
    setUploadError(null);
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
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'Gagal mengunduh file bukti.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const quotaText =
    maxGeneralProofs === null
      ? `${generalProofs.length} file · Tanpa batas`
      : `${generalProofs.length} / ${maxGeneralProofs} file`;

  return (
    <>
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <FileImage className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-slate-900">
                  Bukti Pembayaran Umum
                </h2>
                {allowUpload && (
                  <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-slate-100 border border-slate-200 text-slate-700 tabular-nums">
                    {quotaText}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Lampirkan beberapa bukti transfer umum (JPG, PNG, WEBP, atau PDF) beserta opsi bagikan ke penerima.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            {!allowUpload ? (
              <button
                type="button"
                onClick={onRequestUpgrade}
                className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Upgrade ke Plus</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={maintenanceLocked || limitReached || uploading}
                onClick={() => {
                  setUploadError(null);
                  setShowUploadForm((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showUploadForm ? 'Tutup Form' : 'Unggah Bukti'}</span>
              </button>
            )}
          </div>
        </div>

        {!allowUpload && (
          <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600 leading-relaxed">
                Unggah bukti pembayaran terkunci pada paket Starter. Tingkatkan ke paket{' '}
                <strong className="text-slate-900">Plus</strong> atau lebih tinggi untuk melampirkan bukti transfer.
              </p>
            </div>
            {onRequestUpgrade && (
              <button
                type="button"
                onClick={onRequestUpgrade}
                className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-8 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-white border border-brand-200 hover:bg-brand-50 rounded-full cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Lihat Paket
              </button>
            )}
          </div>
        )}

        {allowUpload && showUploadForm && (
          <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`general-proof-caption-${sourceId}`}
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Keterangan (opsional)
                </label>
                <input
                  id={`general-proof-caption-${sourceId}`}
                  type="text"
                  maxLength={200}
                  disabled={uploading || maintenanceLocked}
                  value={captionInput}
                  onChange={(e) => setCaptionInput(e.target.value)}
                  placeholder="Contoh: Transfer batch 1 via BCA"
                  className="w-full min-h-10 px-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 min-h-10 px-3.5 py-2 rounded-2xl bg-white border border-slate-200 text-xs text-slate-700 cursor-pointer select-none w-full">
                  <input
                    type="checkbox"
                    checked={shareOnUpload}
                    disabled={uploading}
                    onChange={(e) => setShareOnUpload(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                  />
                  <span>Bagikan ke penerima (muncul di Detail &amp; Dashboard)</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                Format: JPG, PNG, WEBP, atau PDF · Maks {maxUploadSizeMB} MB per file.
              </p>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={PAYMENT_PROOF_ACCEPT_ATTR}
                  className="hidden"
                  onChange={(e) => void handleFilesSelected(e)}
                />
                <button
                  type="button"
                  disabled={uploading || maintenanceLocked || limitReached}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full cursor-pointer"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>{uploading ? 'Mengunggah...' : 'Pilih File Bukti'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}

        {loadError ? (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{loadError}</span>
            </div>
            {onRetryLoad && (
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-9 px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-full cursor-pointer self-start sm:self-center"
              >
                Coba Lagi
              </button>
            )}
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-20 rounded-2xl bg-slate-100/80 border border-slate-200/70 animate-pulse"
              />
            ))}
          </div>
        ) : generalProofs.length === 0 ? (
          allowUpload && (
            <p className="text-xs text-slate-500 py-1">
              Belum ada bukti pembayaran umum yang diunggah. Anda juga dapat menambahkan bukti khusus per baris/individu melalui ikon status pembayaran.
            </p>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {generalProofs.map((proof) => {
              const isPdf = proof.contentType === 'application/pdf';
              const isConfirming = confirmDeleteId === proof.id;

              return (
                <div
                  key={proof.id}
                  className="p-3.5 rounded-2xl border border-slate-200/80 bg-white flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                      {isPdf ? (
                        <FileText className="w-4 h-4" />
                      ) : (
                        <FileImage className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                        {proof.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {formatProofFileSize(proof.fileSize)} ·{' '}
                        {formatIndonesianDateTime(proof.createdAt)}
                      </p>
                      {proof.caption && (
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {proof.caption}
                        </p>
                      )}
                    </div>
                  </div>

                  {isConfirming ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <span className="text-red-700 font-medium">
                        Hapus bukti ini?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingId === proof.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-8 px-3 rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === proof.id || maintenanceLocked}
                          onClick={() => void handleDelete(proof.id)}
                          className="inline-flex items-center gap-1 min-h-8 px-3 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === proof.id && (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          )}
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        disabled={togglingId === proof.id || maintenanceLocked}
                        onClick={() => void handleToggleShare(proof)}
                        title={
                          proof.sharedWithRecipient
                            ? 'Klik untuk jadikan privat'
                            : 'Klik untuk bagikan ke penerima'
                        }
                        className={`inline-flex items-center gap-1 min-h-8 px-2.5 py-1 text-[11px] font-semibold rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                          proof.sharedWithRecipient
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/70'
                            : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        {togglingId === proof.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : proof.sharedWithRecipient ? (
                          <Share2 className="w-3 h-3" />
                        ) : (
                          <Lock className="w-3 h-3" />
                        )}
                        <span>
                          {proof.sharedWithRecipient ? 'Dibagikan' : 'Privat'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewProof(proof)}
                          aria-label={`Lihat pratinjau ${proof.fileName}`}
                          title="Pratinjau"
                          className="inline-flex items-center gap-1 min-h-9 sm:min-h-8 px-2.5 text-xs font-medium text-slate-700 hover:text-brand-700 hover:bg-brand-50 rounded-full transition-colors cursor-pointer"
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
                          className="inline-flex items-center justify-center min-w-9 min-h-9 sm:min-w-8 sm:min-h-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {downloadingId === proof.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={maintenanceLocked}
                          onClick={() => setConfirmDeleteId(proof.id)}
                          aria-label={`Hapus ${proof.fileName}`}
                          title="Hapus"
                          className="inline-flex items-center justify-center min-w-9 min-h-9 sm:min-w-8 sm:min-h-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {ownerSharedProofs.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center gap-2">
              <Share2 className="w-3.5 h-3.5 text-emerald-600" />
              <h3 className="text-xs font-semibold text-slate-800">
                Bukti Pembayaran Dibagikan oleh Pembuat Rekap ({ownerSharedProofs.length})
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {ownerSharedProofs.map((proof) => {
                const isPdf = proof.contentType === 'application/pdf';
                return (
                  <div
                    key={proof.id}
                    className="p-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-white border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                        {isPdf ? (
                          <FileText className="w-4 h-4" />
                        ) : (
                          <FileImage className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {proof.fileName}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                          {formatProofScopeBadge(proof)} · {formatProofFileSize(proof.fileSize)}
                        </p>
                        {proof.caption && (
                          <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                            {proof.caption}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewProof(proof)}
                        aria-label={`Lihat ${proof.fileName}`}
                        className="inline-flex items-center gap-1 min-h-9 sm:min-h-8 px-3 text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-full cursor-pointer"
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
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <PaymentProofPreviewModal
        proof={previewProof}
        onClose={() => setPreviewProof(null)}
      />
    </>
  );
}
