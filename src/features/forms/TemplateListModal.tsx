import { useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  SYSTEM_FORM_PRESETS,
  type SystemFormPresetKey,
} from '@/src/config/formPresets';
import type { FormTemplateSummary } from '@/src/types/form';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

export type TemplateModalSection = 'system' | 'custom';

interface TemplateListModalProps {
  open: boolean;
  section: TemplateModalSection;
  onChangeSection: (section: TemplateModalSection) => void;
  templates: FormTemplateSummary[];
  busyTemplateId: string | null;
  actionError: string | null;
  onClose: () => void;
  onCreateTemplate: () => void;
  onPreviewSystemPreset: (presetKey: SystemFormPresetKey) => void;
  onPreviewCustomTemplate: (templateId: string) => void;
  onEditCustomTemplate: (templateId: string) => void;
  onDeleteCustomTemplate: (templateId: string) => Promise<void>;
}

export function TemplateListModal({
  open,
  section,
  onChangeSection,
  templates,
  busyTemplateId,
  actionError,
  onClose,
  onCreateTemplate,
  onPreviewSystemPreset,
  onPreviewCustomTemplate,
  onEditCustomTemplate,
  onDeleteCustomTemplate,
}: TemplateListModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalFocusTrap(open, dialogRef, () => {
    if (!busyTemplateId) onClose();
  });

  const filteredSystemPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SYSTEM_FORM_PRESETS;
    return SYSTEM_FORM_PRESETS.filter(
      (preset) =>
        preset.name.toLowerCase().includes(q) ||
        preset.description.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const filteredCustomTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...templates].sort(
      (a, b) =>
        (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0),
    );
    if (!q) return sorted;
    return sorted.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q),
    );
  }, [searchQuery, templates]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 fb-modal-backdrop">
      <div
        className="fixed inset-0"
        onClick={busyTemplateId ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-list-modal-title"
        className="relative z-10 bg-white rounded-2xl shadow-xl max-w-2xl w-full border border-slate-200 flex flex-col max-h-[85vh] fb-modal-panel"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="template-list-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900"
              >
                Template Formulir
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih template untuk melihat preview formulir sebelum digunakan.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCreateTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Template</span>
            </button>

            <button
              type="button"
              disabled={Boolean(busyTemplateId)}
              onClick={onClose}
              aria-label="Tutup daftar template"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Segmented Control (System vs Custom) + Search */}
        <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-slate-100 space-y-3">
          <div
            role="tablist"
            aria-label="Kategori template"
            className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'system'}
              onClick={() => {
                setConfirmDeleteId(null);
                onChangeSection('system');
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                section === 'system'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Template Sistem ({SYSTEM_FORM_PRESETS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'custom'}
              onClick={() => {
                setConfirmDeleteId(null);
                onChangeSection('custom');
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                section === 'custom'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Template Custom ({templates.length})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                section === 'system'
                  ? 'Cari template sistem...'
                  : 'Cari template custom...'
              }
              aria-label="Cari template"
              className="w-full pl-9 pr-3.5 py-2 text-xs sm:text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-500"
            />
          </div>

          {actionError && (
            <div
              role="alert"
              className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl"
            >
              {actionError}
            </div>
          )}
        </div>

        {/* Scrollable Template List */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-2.5">
          {section === 'system' ? (
            filteredSystemPresets.length === 0 ? (
              <div className="py-10 text-center text-xs sm:text-sm text-slate-500">
                Tidak ada template sistem dengan kata kunci &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              filteredSystemPresets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onPreviewSystemPreset(preset.key)}
                  className="w-full text-left p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 hover:border-brand-300 rounded-xl transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 group-hover:text-brand-700 transition-colors">
                      {preset.name}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {preset.description}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 shrink-0 transition-colors" />
                </button>
              ))
            )
          ) : templates.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3 border border-dashed border-slate-200 rounded-2xl">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada template custom
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Buat template baru dari awal atau simpan formulir yang sudah ada menjadi template.
              </p>
              <div>
                <button
                  type="button"
                  onClick={onCreateTemplate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Buat Template</span>
                </button>
              </div>
            </div>
          ) : filteredCustomTemplates.length === 0 ? (
            <div className="py-10 text-center text-xs sm:text-sm text-slate-500">
              Tidak ada template custom dengan kata kunci &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            filteredCustomTemplates.map((tpl) => {
              const isConfirming = confirmDeleteId === tpl.id;
              const isBusy = busyTemplateId === tpl.id;

              return (
                <div
                  key={tpl.id}
                  className="p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 hover:border-brand-300 rounded-xl transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    disabled={Boolean(busyTemplateId)}
                    onClick={() => onPreviewCustomTemplate(tpl.id)}
                    className="min-w-0 flex-1 text-left space-y-1 cursor-pointer group"
                  >
                    <h3 className="text-sm font-semibold text-slate-900 group-hover:text-brand-700 transition-colors truncate">
                      {tpl.name}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {tpl.description?.trim() || 'Belum ada deskripsi singkat.'}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200">
                        <span className="text-xs text-red-700 font-medium">
                          Hapus?
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void onDeleteCustomTemplate(tpl.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer disabled:opacity-50"
                        >
                          {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Ya</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(busyTemplateId)}
                          onClick={() => onEditCustomTemplate(tpl.id)}
                          title="Edit Template"
                          aria-label={`Edit template ${tpl.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyTemplateId)}
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          title="Hapus Template"
                          aria-label={`Hapus template ${tpl.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyTemplateId)}
                          onClick={() => onPreviewCustomTemplate(tpl.id)}
                          aria-label={`Lihat preview ${tpl.name}`}
                          className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
