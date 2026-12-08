import { Loader2, X } from 'lucide-react';
import type { SystemFormPreset } from '@/src/config/formPresets';
import type { QuestionType } from '@/src/types/form';
import { APPROVEMENT_ROLE_LABELS } from '@/src/utils/approvement';

interface PresetPreviewModalProps {
  preset: SystemFormPreset | null;
  busy: boolean;
  onClose: () => void;
  onUsePreset: (preset: SystemFormPreset) => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'Teks Singkat',
  long_text: 'Teks Panjang',
  number: 'Angka & Nominal',
  date: 'Tanggal',
  choice: 'Pilihan',
  dropdown: 'Dropdown',
  checkbox: 'Checkbox',
  choice_team: 'Pilih Tim',
  upload_file: 'Unggah File',
  metrics_row: 'Baris Metrik',
  consent: 'Konfirmasi',
  whatsapp: 'WhatsApp',
  social_media: 'Media Sosial',
  read_only_text: 'Teks Informasi',
  content_block: 'Blok Konten',
  image: 'Gambar',
  copy_snippet: 'Teks Salin Cepat',
  file_attachment: 'File Unduhan',
  video_embed: 'Video / Media',
  link_card: 'Kartu Tautan',
  section: 'Section',
  separator: 'Pemisah',
  page_break: 'Halaman Baru',
};

export function PresetPreviewModal({
  preset,
  busy,
  onClose,
  onUsePreset,
}: PresetPreviewModalProps) {
  if (!preset) return null;

  const approvementRolesText = preset.settings.approvementEnabled
    ? (preset.settings.approvementRoles ?? [])
        .map((role) => APPROVEMENT_ROLE_LABELS[role])
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div
        className="fixed inset-0"
        onClick={busy ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="preset-preview-title"
        className="relative z-10 bg-white rounded-2xl shadow-xl max-w-lg w-full border border-slate-200 flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="preset-preview-title"
              className="text-base font-bold text-slate-900"
            >
              {preset.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {preset.category} · {preset.questions.length} komponen
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Tutup pratinjau template"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4 overflow-y-auto space-y-4 text-sm">
          <p className="text-slate-600 text-xs leading-relaxed">
            {preset.description}
          </p>

          {(preset.settings.approvementEnabled ||
            preset.settings.submissionTargetEnabled) && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 space-y-1">
              {preset.settings.approvementEnabled && (
                <p>
                  <span className="font-medium text-slate-800">
                    Review &amp; Approval:
                  </span>{' '}
                  {approvementRolesText || 'Aktif'}
                </p>
              )}
              {preset.settings.submissionTargetEnabled && (
                <p>
                  <span className="font-medium text-slate-800">
                    Submission Target:
                  </span>{' '}
                  {preset.settings.submissionTargetDescription || 'Aktif'}
                </p>
              )}
            </div>
          )}

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
            {preset.questions.map((question, index) => (
              <div key={`${question.type}-${index}`} className="px-4 py-3 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {index + 1}. {question.title || QUESTION_TYPE_LABELS[question.type]}
                    {question.required && (
                      <span className="text-red-500 ml-0.5">*</span>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {QUESTION_TYPE_LABELS[question.type]}
                  </span>
                </div>

                {question.description && (
                  <p className="text-xs text-slate-500">{question.description}</p>
                )}

                {question.choiceSettings?.options &&
                  question.choiceSettings.options.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Opsi: {question.choiceSettings.options.join(', ')}
                      {question.choiceSettings.allowOther ? ', Lainnya' : ''}
                    </p>
                  )}

                {question.socialMediaSettings?.platforms &&
                  question.socialMediaSettings.platforms.length > 0 && (
                    <p className="text-[11px] text-slate-500">
                      Platform: {question.socialMediaSettings.platforms.join(', ')}
                    </p>
                  )}

                {question.readOnlyTextSettings?.text && (
                  <p className="text-[11px] text-slate-500 italic">
                    {question.readOnlyTextSettings.text}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onUsePreset(preset)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Pakai Template</span>
          </button>
        </div>
      </div>
    </div>
  );
}
