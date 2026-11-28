import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Loader2,
  MessageCircle,
  RotateCcw,
  ScrollText,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { subscribeFormPrivateFee } from '@/src/services/formBuilderService';
import {
  enableLiveSheetShare,
  subscribeLiveSheetSecret,
  type LiveSheetSecret,
} from '@/src/services/liveSheetShareService';
import type { FormSummary } from '@/src/types/form';
import {
  buildTelegramShareUrl,
  buildWhatsAppShareUrl,
  extractFormBriefData,
} from '@/src/utils/formBrief';

interface FormBriefModalProps {
  form: FormSummary | null;
  ownerId: string;
  onClose: () => void;
}

export function FormBriefModal({ form, ownerId, onClose }: FormBriefModalProps) {
  const [fee, setFee] = useState(0);
  const [feeLoaded, setFeeLoaded] = useState(false);
  const [shareSecret, setShareSecret] = useState<LiveSheetSecret | null>(null);
  const [secretLoaded, setSecretLoaded] = useState(false);

  const [briefText, setBriefText] = useState('');
  const [isEdited, setIsEdited] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activatingShare, setActivatingShare] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const formId = form?.id ?? null;
  const shareTargetId = form ? form.batchGroupId || form.id : null;

  useEffect(() => {
    if (!formId || !shareTargetId) return;

    setFee(0);
    setFeeLoaded(false);
    setShareSecret(null);
    setSecretLoaded(false);
    setIsEdited(false);
    setCopied(false);
    setActionError(null);

    const unsubFee = subscribeFormPrivateFee(
      formId,
      (nextFee) => {
        setFee(nextFee);
        setFeeLoaded(true);
      },
      () => {
        setFee(0);
        setFeeLoaded(true);
      },
    );

    const unsubSecret = subscribeLiveSheetSecret(shareTargetId, (nextSecret) => {
      setShareSecret(nextSecret);
      setSecretLoaded(true);
    });

    return () => {
      unsubFee();
      unsubSecret();
    };
  }, [formId, shareTargetId]);

  useEffect(() => {
    if (!form) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [form, onClose]);

  const briefData = useMemo(() => {
    if (!form) return null;
    return extractFormBriefData({ form, fee, shareSecret });
  }, [fee, form, shareSecret]);

  useEffect(() => {
    if (briefData && !isEdited) {
      setBriefText(briefData.formattedText);
    }
  }, [briefData, isEdited]);

  if (!form || !briefData) return null;

  const isLoading = !feeLoaded || !secretLoaded;
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyBrief = async () => {
    setActionError(null);
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError('Gagal menyalin teks brief ke clipboard.');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    setActionError(null);
    try {
      await navigator.share({
        title: briefData.fullTitle,
        text: briefText,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return;
      }
      setActionError('Gagal membuka dialog bagikan perangkat.');
    }
  };

  const handleActivatePublicLiveSheet = async () => {
    if (!shareTargetId || !ownerId || activatingShare) return;
    setActivatingShare(true);
    setActionError(null);
    try {
      await enableLiveSheetShare({
        formId: shareTargetId,
        ownerId,
        formTitle: form.title,
        existingSecret: shareSecret,
        accessMode: 'public',
        takeItemListId: form.takeItemListId ?? null,
        takeItemFormId: form.id,
      });
      setIsEdited(false);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal mengaktifkan tautan Live Sheet publik.',
      );
    } finally {
      setActivatingShare(false);
    }
  };

  const whatsappUrl = buildWhatsAppShareUrl(briefText);
  const telegramUrl = buildTelegramShareUrl(briefText, briefData.formFillUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-brief-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
              <ScrollText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="generate-brief-title"
                className="text-base font-bold text-slate-900"
              >
                Generate Brief
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {briefData.fullTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup brief"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
              <p className="text-sm text-slate-600">Menyusun brief formulir...</p>
            </div>
          ) : (
            <>
              {/* Extracted Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-medium text-slate-500">
                    Hari/Tanggal
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate" title={briefData.dayDate}>
                    {briefData.dayDate}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-medium text-slate-500">Kuota</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 font-mono tabular-nums truncate">
                    {briefData.quotaLabel}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-medium text-slate-500">Fee</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 font-mono tabular-nums truncate">
                    {briefData.feeLabel}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-medium text-slate-500">
                    Ambil Item
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                    {briefData.takeItemUrl ? 'Tersedia' : 'Tidak ada'}
                  </p>
                </div>
              </div>

              {form.status === 'Draft' && (
                <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Formulir masih berstatus <strong>Draft</strong>. Publikasikan terlebih dahulu agar responden dapat mengakses link pengisian formulir.
                </div>
              )}

              {!briefData.isLiveSheetShared && (
                <div className="px-3.5 py-2.5 rounded-lg bg-brand-50/70 border border-brand-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs text-slate-700">
                    Link Live Sheet saat ini masih tautan pemilik. Aktifkan link publik agar dapat dibuka bersama brief.
                  </p>
                  <button
                    type="button"
                    disabled={activatingShare}
                    onClick={() => void handleActivatePublicLiveSheet()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-white hover:bg-brand-50 border border-brand-200 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {activatingShare ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    Aktifkan Link Publik
                  </button>
                </div>
              )}

              {/* Generated Brief Text */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="generated-brief-textarea"
                    className="text-xs font-medium text-slate-700"
                  >
                    Hasil Brief (dapat disesuaikan sebelum dibagikan)
                  </label>
                  {isEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEdited(false);
                        setBriefText(briefData.formattedText);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                <textarea
                  id="generated-brief-textarea"
                  rows={12}
                  value={briefText}
                  onChange={(e) => {
                    setBriefText(e.target.value);
                    setIsEdited(true);
                  }}
                  className="w-full px-3.5 py-3 text-xs sm:text-sm leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 resize-y"
                />
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
                >
                  {actionError}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={isLoading || !briefText.trim()}
            onClick={() => void handleCopyBrief()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" />
                Brief Tersalin
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Salin Brief
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={isLoading ? undefined : whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={isLoading || !briefText.trim()}
              onClick={(e) => {
                if (isLoading || !briefText.trim()) e.preventDefault();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </a>

            <a
              href={isLoading ? undefined : telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={isLoading || !briefText.trim()}
              onClick={(e) => {
                if (isLoading || !briefText.trim()) e.preventDefault();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Telegram
            </a>

            {canNativeShare && (
              <button
                type="button"
                disabled={isLoading || !briefText.trim()}
                onClick={() => void handleNativeShare()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                Lainnya
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
