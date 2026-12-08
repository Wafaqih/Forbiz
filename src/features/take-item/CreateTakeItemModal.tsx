import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  Layers,
  Loader2,
  Plus,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

export type TakeItemListMode = 'exclusive' | 'multi_claim';

export interface CreateTakeItemModalProps {
  open: boolean;
  selectedMode: TakeItemListMode;
  creating: boolean;
  errorMessage?: string | null;
  onSelectMode: (mode: TakeItemListMode) => void;
  onClose: () => void;
  onConfirm: () => void;
}

const MODE_OPTIONS: Array<{
  value: TakeItemListMode;
  title: string;
  subtitle: string;
  description: string;
  icon: typeof UserCheck;
}> = [
  {
    value: 'exclusive',
    title: 'Eksklusif',
    subtitle: '1 item untuk 1 pengguna',
    description:
      'Setiap baris item hanya dapat diambil oleh satu orang. Cocok untuk nomor meja, absen, atau kode unik.',
    icon: UserCheck,
  },
  {
    value: 'multi_claim',
    title: 'Multi-Klaim',
    subtitle: 'Stok & kuota per pengguna',
    description:
      'Satu item dapat diambil beberapa orang sekaligus dengan batas stok total dan kuota per pengguna.',
    icon: Users,
  },
];

export function CreateTakeItemModal({
  open,
  selectedMode,
  creating,
  errorMessage,
  onSelectMode,
  onClose,
  onConfirm,
}: CreateTakeItemModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Record<TakeItemListMode, HTMLButtonElement | null>>({
    exclusive: null,
    multi_claim: null,
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const creatingRef = useRef(creating);
  creatingRef.current = creating;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !creatingRef.current) {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const handleOptionKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    if (creating) return;
    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowUp'
    ) {
      event.preventDefault();
      const nextIndex = (currentIndex + 1) % MODE_OPTIONS.length;
      const nextMode = MODE_OPTIONS[nextIndex].value;
      onSelectMode(nextMode);
      optionRefs.current[nextMode]?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!creating) onClose();
        }}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-xl bg-white border border-slate-200 rounded-t-[20px] sm:rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-h-[92dvh] flex flex-col overflow-hidden focus:outline-none fb-modal-panel"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-snug"
              >
                Buat Daftar Item
              </h2>
              <p
                id={descId}
                className="mt-0.5 text-xs sm:text-[13px] text-slate-500 leading-relaxed"
              >
                Pilih cara peserta mengambil atau mengklaim item pada daftar ini.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            aria-label="Tutup dialog buat daftar item"
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 sm:py-5 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-[13px] text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
          )}

          <div
            role="radiogroup"
            aria-labelledby={titleId}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch"
          >
            {MODE_OPTIONS.map((option, index) => {
              const Icon = option.icon;
              const isSelected = selectedMode === option.value;

              return (
                <button
                  key={option.value}
                  ref={(el) => {
                    optionRefs.current[option.value] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  disabled={creating}
                  onClick={() => onSelectMode(option.value)}
                  onKeyDown={(e) => handleOptionKeyDown(e, index)}
                  className={`w-full h-full p-4 rounded-2xl border text-left transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 flex items-start gap-3.5 sm:flex-col sm:gap-3 ${
                    isSelected
                      ? 'bg-brand-50/70 border-brand-500 dark:border-brand-400 ring-2 ring-brand-500/15'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                      isSelected
                        ? 'bg-brand-600 border-brand-600 text-white'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 flex-1 w-full">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 leading-snug">
                          {option.title}
                        </span>
                        <span
                          className={`block text-xs font-medium mt-0.5 ${
                            isSelected ? 'text-brand-700' : 'text-slate-500'
                          }`}
                        >
                          {option.subtitle}
                        </span>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                          isSelected
                            ? 'bg-brand-600 border-brand-600 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                      {option.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            className="w-full sm:w-auto min-h-11 sm:min-h-10 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Batal
          </button>

          <button
            type="button"
            disabled={creating}
            onClick={onConfirm}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1"
          >
            {creating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Membuat...</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 shrink-0" />
                <span>Buat Daftar Item</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
