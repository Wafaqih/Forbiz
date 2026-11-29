import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  Copy,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import {
  disableLiveSheetShare,
  enableLiveSheetShare,
  regenerateLiveSheetShare,
  type LiveSheetAccessMode,
  type LiveSheetSecret,
} from '@/src/services/liveSheetShareService';
import { buildShareUrl } from '@/src/utils/shareUrl';

interface ShareLiveSheetModalProps {
  open: boolean;
  formId: string;
  activeFormId?: string;
  ownerId: string;
  formTitle: string;
  takeItemListId?: string | null;
  secret: LiveSheetSecret | null;
  allowLiveSheetShare?: boolean;
  onRequestUpgrade?: () => void;
  onClose: () => void;
}

export function ShareLiveSheetModal({
  open,
  formId,
  activeFormId,
  ownerId,
  formTitle,
  takeItemListId,
  secret,
  allowLiveSheetShare = true,
  onRequestUpgrade,
  onClose,
}: ShareLiveSheetModalProps) {
  const [busyTarget, setBusyTarget] = useState<LiveSheetAccessMode | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<LiveSheetAccessMode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setCopiedTarget(null);
    }
  }, [open]);

  if (!open) return null;

  const isPublicActive = Boolean(secret?.active && secret.activeShareToken);
  const publicUrl = isPublicActive
    ? buildShareUrl(`/share/${secret?.activeShareToken}`)
    : '';

  const isClientActive = Boolean(secret?.clientActive && secret.clientShareToken);
  const clientUrl = isClientActive
    ? buildShareUrl(`/share/${secret?.clientShareToken}`)
    : '';

  const isPartnerActive = Boolean(secret?.partnerActive && secret.partnerShareToken);
  const partnerUrl = isPartnerActive
    ? buildShareUrl(`/share/${secret?.partnerShareToken}`)
    : '';

  const markCopied = (target: LiveSheetAccessMode) => {
    setCopiedTarget(target);
    window.setTimeout(() => {
      setCopiedTarget((prev) => (prev === target ? null : prev));
    }, 2000);
  };

  const handleEnable = async (target: LiveSheetAccessMode) => {
    setErrorMsg(null);
    setBusyTarget(target);
    try {
      const token = await enableLiveSheetShare({
        formId,
        ownerId,
        formTitle,
        existingSecret: secret,
        target,
        takeItemListId,
        takeItemFormId: activeFormId ?? formId,
      });
      const url = buildShareUrl(`/share/${token}`);
      try {
        await navigator.clipboard.writeText(url);
        markCopied(target);
      } catch {
        // Abaikan jika browser membatasi akses clipboard otomatis
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengaktifkan tautan Live Sheet.',
      );
    } finally {
      setBusyTarget(null);
    }
  };

  const handleDisable = async (target: LiveSheetAccessMode) => {
    if (!secret) return;
    setErrorMsg(null);
    setBusyTarget(target);
    try {
      await disableLiveSheetShare({ formId, existingSecret: secret, target });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menonaktifkan tautan Live Sheet.',
      );
    } finally {
      setBusyTarget(null);
    }
  };

  const handleRegenerate = async (target: LiveSheetAccessMode) => {
    setErrorMsg(null);
    setBusyTarget(target);
    try {
      await regenerateLiveSheetShare({
        formId,
        ownerId,
        formTitle,
        target,
        takeItemListId,
        takeItemFormId: activeFormId ?? formId,
      });
      setCopiedTarget((prev) => (prev === target ? null : prev));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat ulang tautan Live Sheet.',
      );
    } finally {
      setBusyTarget(null);
    }
  };

  const handleCopy = async (target: LiveSheetAccessMode, url: string) => {
    if (!url) return;
    setErrorMsg(null);
    try {
      await navigator.clipboard.writeText(url);
      markCopied(target);
    } catch {
      setErrorMsg('Gagal menyalin tautan ke clipboard.');
    }
  };

  const renderLinkSection = (params: {
    target: LiveSheetAccessMode;
    title: string;
    description: string;
    icon: typeof Globe;
    isActive: boolean;
    url: string;
    inputLabel: string;
  }) => {
    const Icon = params.icon;
    const isBusy = busyTarget === params.target;
    const anyBusy = busyTarget !== null;
    const isCopied = copiedTarget === params.target;

    return (
      <div className="space-y-2.5">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Icon className="w-4 h-4 text-brand-600 shrink-0" />
            <span>{params.title}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{params.description}</p>
        </div>

        {!params.isActive ? (
          <button
            type="button"
            disabled={anyBusy}
            onClick={() => void handleEnable(params.target)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-brand-700 bg-brand-50/70 hover:bg-brand-100/70 border border-brand-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            Aktifkan & Salin Tautan
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={params.url}
                aria-label={params.inputLabel}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => void handleCopy(params.target, params.url)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void handleRegenerate(params.target)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                Buat Ulang
              </button>

              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void handleDisable(params.target)}
                className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer disabled:opacity-50"
              >
                Nonaktifkan
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-sheet-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2
            id="share-sheet-title"
            className="text-base font-semibold text-slate-900"
          >
            Bagikan Live Sheet
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog bagikan"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!allowLiveSheetShare && !isPublicActive && !isClientActive && !isPartnerActive ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <p className="text-xs text-slate-600">
                Bagikan Live Sheet ke penonton eksternal tersedia mulai PIC Pass.
              </p>
              {onRequestUpgrade && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestUpgrade();
                  }}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
                >
                  Aktifkan PIC Pass
                </button>
              )}
            </div>
          ) : (
            <>
              {renderLinkSection({
                target: 'public',
                title: 'Publik',
                description: 'Hanya baca, buka tautan tanpa login.',
                icon: Globe,
                isActive: isPublicActive,
                url: publicUrl,
                inputLabel: 'Tautan Live Sheet Publik',
              })}

              <div className="pt-5 border-t border-slate-100">
                {renderLinkSection({
                  target: 'partner',
                  title: 'Partner',
                  description: 'Perlu masuk, kolom tim tampil, tersedia export & review.',
                  icon: UserCheck,
                  isActive: isPartnerActive,
                  url: partnerUrl,
                  inputLabel: 'Tautan Live Sheet Partner',
                })}
              </div>

              <div className="pt-5 border-t border-slate-100">
                {renderLinkSection({
                  target: 'client',
                  title: 'Klien',
                  description: 'Tanpa login & kolom pilih tim, tersedia export & review.',
                  icon: Briefcase,
                  isActive: isClientActive,
                  url: clientUrl,
                  inputLabel: 'Tautan Live Sheet Klien',
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
