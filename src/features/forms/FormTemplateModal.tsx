import { useEffect, useState, type FormEvent } from 'react';
import { LayoutTemplate, Loader2, X } from 'lucide-react';
import {
  FORM_DESC_MAX_LENGTH,
  FORM_TITLE_MAX_LENGTH,
  saveFormAsTemplate,
  updateFormTemplate,
} from '@/src/services/formBuilderService';
import type { FormSummary, FormTemplateSummary } from '@/src/types/form';

export type FormTemplateModalState =
  | { mode: 'save'; form: FormSummary }
  | { mode: 'edit'; template: FormTemplateSummary }
  | null;

interface FormTemplateModalProps {
  target: FormTemplateModalState;
  ownerId: string;
  ownerName: string;
  onClose: () => void;
  onSaved: (template: FormTemplateSummary, mode: 'save' | 'edit') => void;
}

export function FormTemplateModal({
  target,
  ownerId,
  ownerName,
  onClose,
  onSaved,
}: FormTemplateModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setError(null);
    if (target.mode === 'save') {
      setName(target.form.title || 'Template Formulir');
      setDescription(target.form.description || '');
    } else {
      setName(target.template.name || 'Template Formulir');
      setDescription(target.template.description || '');
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving, target]);

  if (!target) return null;

  const isEdit = target.mode === 'edit';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !ownerId) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Nama template wajib diisi.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = isEdit
        ? await updateFormTemplate(target.template.id, ownerId, {
            name: trimmedName,
            description,
          })
        : await saveFormAsTemplate(target.form.id, ownerId, ownerName, {
            name: trimmedName,
            description,
          });
      onSaved(result, target.mode);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan template formulir.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="form-template-modal-title"
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-4 h-4" />
            </div>
            <h2
              id="form-template-modal-title"
              className="text-sm font-bold text-slate-900 truncate"
            >
              {isEdit ? 'Ubah Template' : 'Jadikan Template'}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {!isEdit && (
            <p className="text-xs text-slate-500">
              Menyimpan salinan struktur pertanyaan dan pengaturan formulir sebagai template siap pakai.
            </p>
          )}

          <div>
            <label
              htmlFor="template-name-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Nama Template
            </label>
            <input
              id="template-name-input"
              type="text"
              value={name}
              maxLength={FORM_TITLE_MAX_LENGTH}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Template Laporan Campaign"
              autoFocus
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label
              htmlFor="template-desc-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Deskripsi Formulir
            </label>
            <textarea
              id="template-desc-input"
              rows={3}
              value={description}
              maxLength={FORM_DESC_MAX_LENGTH}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Opsional — otomatis terisi ke formulir baru saat template digunakan"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isEdit ? 'Simpan Perubahan' : 'Simpan Template'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
