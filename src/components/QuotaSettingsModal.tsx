import { useEffect, useId, useRef } from 'react';
import { AlertCircle, Check, Loader2, Lock, Users, X } from 'lucide-react';

export interface QuotaSettingsModalProps {
  onClose: () => void;
  disabled?: boolean;
  disabledReason?: string;
  saveState?: 'idle' | 'saving' | 'saved';
  modeLabel?: string;
  responseCount?: number;
  responseLimitEnabled: boolean;
  responseLimitInput: string;
  allowUnlimitedResponses: boolean;
  maxAllowedResponses: number;
  onLimitModeChange: (enabled: boolean) => void;
  onLimitValueChange: (raw: string) => void;
  onLimitBlur: () => void;
  perUserResponseLimitEnabled: boolean;
  perUserResponseLimitInput: string;
  maxPerUserResponses: number;
  onPerUserLimitModeChange: (enabled: boolean) => void;
  onPerUserLimitValueChange: (raw: string) => void;
  onPerUserLimitBlur: () => void;
}

export function QuotaSettingsModal({
  onClose,
  disabled = false,
  disabledReason,
  saveState = 'idle',
  modeLabel,
  responseCount,
  responseLimitEnabled,
  responseLimitInput,
  allowUnlimitedResponses,
  maxAllowedResponses,
  onLimitModeChange,
  onLimitValueChange,
  onLimitBlur,
  perUserResponseLimitEnabled,
  perUserResponseLimitInput,
  maxPerUserResponses,
  onPerUserLimitModeChange,
  onPerUserLimitValueChange,
  onPerUserLimitBlur,
}: QuotaSettingsModalProps) {
  const titleId = useId();
  const descId = useId();
  const totalModeLabelId = useId();
  const totalInputId = useId();
  const perUserModeLabelId = useId();
  const perUserInputId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, []);

  const parsedTotalLimit = Number.parseInt(responseLimitInput, 10);
  const effectiveTotalLimit =
    responseLimitEnabled &&
    Number.isFinite(parsedTotalLimit) &&
    parsedTotalLimit >= 1
      ? Math.min(maxAllowedResponses, parsedTotalLimit)
      : null;

  const isTotalQuotaFull =
    typeof responseCount === 'number' &&
    effectiveTotalLimit !== null &&
    responseCount >= effectiveTotalLimit;

  const parsedPerUserLimit = Number.parseInt(perUserResponseLimitInput, 10);
  const displayPerUserLimit =
    Number.isFinite(parsedPerUserLimit) && parsedPerUserLimit >= 1
      ? Math.min(maxPerUserResponses, parsedPerUserLimit)
      : 1;

  const isTotalInputInvalid =
    responseLimitEnabled &&
    (responseLimitInput.trim() === '' ||
      !Number.isFinite(parsedTotalLimit) ||
      parsedTotalLimit < 1);

  const isPerUserInputInvalid =
    perUserResponseLimitEnabled &&
    (perUserResponseLimitInput.trim() === '' ||
      !Number.isFinite(parsedPerUserLimit) ||
      parsedPerUserLimit < 1);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-md bg-white border border-slate-200 rounded-t-[20px] sm:rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-h-[92dvh] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900"
              >
                Kuota Pengisian
              </h2>
              <p id={descId} className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {typeof responseCount === 'number' ? (
                  effectiveTotalLimit !== null ? (
                    <>
                      Terisi{' '}
                      <span className="font-mono tabular-nums font-medium text-slate-700">
                        {responseCount.toLocaleString('id-ID')}/
                        {effectiveTotalLimit.toLocaleString('id-ID')}
                      </span>{' '}
                      respons
                    </>
                  ) : (
                    <>
                      <span className="font-mono tabular-nums font-medium text-slate-700">
                        {responseCount.toLocaleString('id-ID')}
                      </span>{' '}
                      respons terisi · Kuota total tanpa batas
                    </>
                  )
                ) : (
                  'Atur batas kuota pengisian bawaan untuk template ini.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kuota pengisian"
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {disabled && disabledReason && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>{disabledReason}</span>
            </div>
          )}

          {/* Section 1: Kuota Total Formulir */}
          <div className="space-y-3">
            <div>
              <span
                id={totalModeLabelId}
                className="block text-sm font-semibold text-slate-900"
              >
                Kuota Total Formulir
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                Tentukan jumlah maksimal seluruh respons yang dapat diterima.
              </p>
            </div>

            {isTotalQuotaFull && typeof responseCount === 'number' && effectiveTotalLimit !== null && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Kuota total telah penuh (
                  <span className="font-mono tabular-nums">
                    {responseCount.toLocaleString('id-ID')}/
                    {effectiveTotalLimit.toLocaleString('id-ID')}
                  </span>
                  ).
                </span>
              </div>
            )}

            <div
              role="group"
              aria-labelledby={totalModeLabelId}
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
            >
              <button
                type="button"
                disabled={disabled}
                aria-pressed={!responseLimitEnabled}
                onClick={() => {
                  if (responseLimitEnabled || !allowUnlimitedResponses) {
                    onLimitModeChange(false);
                  }
                }}
                className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  !responseLimitEnabled
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {!allowUnlimitedResponses && (
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span>Tanpa batas</span>
              </button>

              <button
                type="button"
                disabled={disabled}
                aria-pressed={responseLimitEnabled}
                onClick={() => {
                  if (!responseLimitEnabled) {
                    onLimitModeChange(true);
                  }
                }}
                className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  responseLimitEnabled
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <span>Batasi jumlah</span>
              </button>
            </div>

            {!allowUnlimitedResponses && (
              <p className="text-xs text-slate-500 leading-relaxed">
                Mode tanpa batas (hingga 100.000 respons) tersedia pada paket Business. Pilih{' '}
                <span className="font-medium text-slate-700">Tanpa batas</span>{' '}
                untuk melihat pilihan paket.
              </p>
            )}

            {responseLimitEnabled && (
              <div>
                <label
                  htmlFor={totalInputId}
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Maksimal pengisian
                </label>
                <div className="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500 transition-shadow">
                  <input
                    id={totalInputId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={maxAllowedResponses}
                    disabled={disabled}
                    value={responseLimitInput}
                    placeholder="Contoh: 100"
                    onChange={(e) => onLimitValueChange(e.target.value)}
                    onBlur={onLimitBlur}
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  <span className="px-3.5 py-2.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 flex items-center select-none shrink-0">
                    respons
                  </span>
                </div>
                {isTotalInputInvalid ? (
                  <p className="mt-1.5 text-xs text-amber-700">
                    Masukkan angka minimal 1 respons.
                  </p>
                ) : maxAllowedResponses < 100000 ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Maksimal{' '}
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      {maxAllowedResponses.toLocaleString('id-ID')}
                    </span>{' '}
                    respons untuk paket saat ini.
                  </p>
                ) : null}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Section 2: Batas Pengisian per Responden */}
          <div className="space-y-3">
            <div>
              <span
                id={perUserModeLabelId}
                className="block text-sm font-semibold text-slate-900"
              >
                Batas Pengisian per Responden
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                Batasi jumlah pengiriman untuk setiap akun responden.
              </p>
            </div>

            <div
              role="group"
              aria-labelledby={perUserModeLabelId}
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
            >
              <button
                type="button"
                disabled={disabled}
                aria-pressed={!perUserResponseLimitEnabled}
                onClick={() => {
                  if (perUserResponseLimitEnabled) {
                    onPerUserLimitModeChange(false);
                  }
                }}
                className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  !perUserResponseLimitEnabled
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <span>Tanpa batas</span>
              </button>

              <button
                type="button"
                disabled={disabled}
                aria-pressed={perUserResponseLimitEnabled}
                onClick={() => {
                  if (!perUserResponseLimitEnabled) {
                    onPerUserLimitModeChange(true);
                  }
                }}
                className={`min-h-10 sm:min-h-9 px-3 py-2 text-xs sm:text-sm rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  perUserResponseLimitEnabled
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <span>Batasi per akun</span>
              </button>
            </div>

            {perUserResponseLimitEnabled && (
              <div>
                <label
                  htmlFor={perUserInputId}
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Maksimal pengiriman per akun
                </label>
                <div className="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-500 focus-within:border-brand-500 transition-shadow">
                  <input
                    id={perUserInputId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={maxPerUserResponses}
                    disabled={disabled}
                    value={perUserResponseLimitInput}
                    placeholder="Contoh: 5"
                    onChange={(e) => onPerUserLimitValueChange(e.target.value)}
                    onBlur={onPerUserLimitBlur}
                    className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  <span className="px-3.5 py-2.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 flex items-center select-none shrink-0">
                    kali
                  </span>
                </div>
                {isPerUserInputInvalid ? (
                  <p className="mt-1.5 text-xs text-amber-700">
                    Masukkan angka minimal 1 kali per akun.
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                    Setiap akun hanya dapat mengirim maksimal{' '}
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      {displayPerUserLimit.toLocaleString('id-ID')}
                    </span>{' '}
                    kali (tidak termasuk respons yang ditolak).
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
          <div className="flex items-center justify-center sm:justify-start min-h-5">
            {saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600 shrink-0" />
                <span>Menyimpan perubahan...</span>
              </span>
            ) : saveState === 'saved' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Perubahan tersimpan</span>
              </span>
            ) : modeLabel ? (
              <span className="text-xs text-slate-500">{modeLabel}</span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
