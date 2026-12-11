import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  LayoutList,
  Trash2,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import type { FormQuestion, SectionSettings } from '@/src/types/form';

interface SectionEditorProps {
  question: FormQuestion;
  disabled: boolean;
  isActive?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (updated: FormQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

const DEFAULT_SECTION_SETTINGS: SectionSettings = {
  collapsible: false,
  defaultOpen: true,
  showDivider: true,
};

export function SectionEditor({
  question,
  disabled,
  isActive = false,
  canMoveUp,
  canMoveDown,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: SectionEditorProps) {
  const settings: SectionSettings = {
    ...DEFAULT_SECTION_SETTINGS,
    ...(question.sectionSettings ?? {}),
  };

  const updateSettings = (patch: Partial<SectionSettings>) => {
    const nextSettings: SectionSettings = {
      ...settings,
      ...patch,
    };
    onChange({
      ...question,
      required: false,
      sectionSettings: nextSettings,
    });
  };

  return (
    <div
      className={`fb-finance-surface border rounded-3xl p-5 sm:p-6 transition-all ${
        isActive
          ? 'border-brand-500 dark:border-brand-400 ring-2 ring-brand-500/15 dark:ring-brand-400/20'
          : 'border-slate-200/80'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {!disabled && (
          <div className="flex flex-col items-center shrink-0 pt-1">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={onMoveUp}
              title="Pindah ke atas"
              aria-label="Pindah ke atas"
              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={onMoveDown}
              title="Pindah ke bawah"
              aria-label="Pindah ke bawah"
              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <LayoutList className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Section
              </span>
              <span aria-hidden="true">·</span>
              <span>Layout</span>
              {settings.collapsible && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-brand-600 dark:text-brand-400">
                    Accordion ({settings.defaultOpen ? 'Terbuka' : 'Tertutup'})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Bagian
              </label>
              <input
                type="text"
                disabled={disabled}
                maxLength={150}
                value={question.title}
                onChange={(e) =>
                  onChange({
                    ...question,
                    required: false,
                    title: e.target.value,
                  })
                }
                placeholder="Contoh: Bagian 1 — Data Pelaksana"
                className="w-full text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-slate-200 dark:border-slate-700 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deskripsi Bagian (opsional)
              </label>
              <textarea
                rows={2}
                disabled={disabled}
                maxLength={500}
                value={question.description}
                onChange={(e) =>
                  onChange({
                    ...question,
                    required: false,
                    description: e.target.value,
                  })
                }
                placeholder="Penjelasan singkat tentang isi atau petunjuk pada bagian ini"
                className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={settings.collapsible}
                  onChange={(e) =>
                    updateSettings({
                      collapsible: e.target.checked,
                      defaultOpen: e.target.checked ? settings.defaultOpen : true,
                    })
                  }
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                <span>Mode Accordion (dapat dibuka-tutup oleh responden)</span>
              </label>

              {settings.collapsible && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    Status awal:
                  </span>
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => updateSettings({ defaultOpen: true })}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                        settings.defaultOpen
                          ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Terbuka
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => updateSettings({ defaultOpen: false })}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                        !settings.defaultOpen
                          ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Tertutup
                    </button>
                  </div>
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                disabled={disabled}
                checked={settings.showDivider !== false}
                onChange={(e) => updateSettings({ showDivider: e.target.checked })}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
              />
              <span>Tampilkan garis pemisah di atas bagian</span>
            </label>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Semua komponen di bawah Section ini hingga Section berikutnya otomatis menjadi isi bagian ini.
            </p>
          </div>
        </div>
      </div>

      {!disabled && (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 sm:pl-7 flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onDuplicate}
            title="Gandakan Section"
            aria-label="Gandakan Section"
            className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Hapus Section"
            aria-label="Hapus Section"
            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Section Group Display (Standard & Accordion)                               */
/* -------------------------------------------------------------------------- */

interface SectionGroupDisplayProps {
  title: string;
  description?: string;
  settings?: SectionSettings;
  itemCount: number;
  requiredCount?: number;
  hasError?: boolean;
  errorTriggerCount?: number;
  children: ReactNode;
}

export function SectionGroupDisplay({
  title,
  description,
  settings,
  itemCount,
  requiredCount = 0,
  hasError = false,
  errorTriggerCount = 0,
  children,
}: SectionGroupDisplayProps) {
  const collapsible = Boolean(settings?.collapsible);
  const defaultOpen = collapsible
    ? settings?.defaultOpen === undefined
      ? true
      : Boolean(settings.defaultOpen)
    : true;
  const showDivider = settings?.showDivider === undefined ? true : Boolean(settings.showDivider);

  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const reactId = useId();
  const headerId = `section-hdr-${reactId}`;
  const panelId = `section-panel-${reactId}`;

  useEffect(() => {
    setIsOpen(defaultOpen);
  }, [defaultOpen, collapsible]);

  useEffect(() => {
    if (hasError && errorTriggerCount > 0) {
      setIsOpen(true);
    }
  }, [hasError, errorTriggerCount]);

  const cleanTitle = title.trim() || 'Bagian Formulir';
  const cleanDesc = (description ?? '').trim();

  const metadataParts: string[] = [];
  if (itemCount > 0) {
    metadataParts.push(`${itemCount} item`);
  }
  if (requiredCount > 0) {
    metadataParts.push(`${requiredCount} wajib`);
  }

  return (
    <section aria-labelledby={headerId} className="pt-2 w-full min-w-0">
      {showDivider && (
        <div className="pb-4">
          <hr className="border-t border-slate-200 dark:border-slate-800" />
        </div>
      )}

      {collapsible ? (
        <button
          id={headerId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((prev) => !prev)}
          className={`w-full min-w-0 text-left bg-white dark:bg-slate-900 border rounded-xl px-5 py-4 min-h-[52px] flex items-start justify-between gap-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            hasError && !isOpen
              ? 'border-red-300 dark:border-red-700 hover:border-red-400'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words [overflow-wrap:anywhere]">
              {cleanTitle}
            </h2>
            {cleanDesc && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
                {cleanDesc}
              </p>
            )}
            {(metadataParts.length > 0 || (hasError && !isOpen)) && (
              <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {metadataParts.map((part, idx) => (
                  <span key={part} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{part}</span>
                  </span>
                ))}
                {hasError && !isOpen && (
                  <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                    {metadataParts.length > 0 && <span aria-hidden="true">·</span>}
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Perlu dilengkapi</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
            <span className="hidden sm:inline">{isOpen ? 'Tutup' : 'Buka'}</span>
            <ChevronDown
              className={`w-5 h-5 transition-transform duration-150 ${
                isOpen
                  ? 'rotate-180 text-brand-600 dark:text-brand-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
          </span>
        </button>
      ) : (
        <div
          id={headerId}
          className="w-full min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4"
        >
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words [overflow-wrap:anywhere]">
            {cleanTitle}
          </h2>
          {cleanDesc && (
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
              <LinkifiedText text={cleanDesc} />
            </p>
          )}
        </div>
      )}

      <div
        id={panelId}
        role={collapsible ? 'region' : undefined}
        aria-labelledby={collapsible ? headerId : undefined}
        hidden={collapsible && !isOpen}
        className={collapsible && !isOpen ? 'hidden' : 'mt-4 space-y-4 w-full min-w-0'}
      >
        {itemCount > 0 ? (
          children
        ) : (
          <div className="bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4 py-4 text-xs text-slate-500 dark:text-slate-400 text-center">
            Belum ada komponen di dalam bagian ini.
          </div>
        )}
      </div>
    </section>
  );
}
