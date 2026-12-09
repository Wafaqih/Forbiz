import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Info,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ContentBlockSettings,
  ContentBlockStep,
  ContentBlockVariant,
  FormQuestion,
} from '@/src/types/form';
import { RichTextEditor } from '@/src/components/RichTextEditor';
import {
  compressImageFileToDataUrl,
  isValidContentBlockImageUrl,
} from '@/src/utils/imageCompression';

interface ContentBlockEditorProps {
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

const VARIANT_OPTIONS: {
  value: ContentBlockVariant;
  label: string;
  accentBorder: string;
  pillClass: string;
  activePillClass: string;
  icon: typeof BookOpen;
}[] = [
  {
    value: 'default',
    label: 'Default',
    accentBorder: 'border-l-slate-400',
    pillClass: 'border-slate-200 text-slate-600 hover:bg-slate-50',
    activePillClass: 'border-slate-700 bg-slate-800 text-white',
    icon: BookOpen,
  },
  {
    value: 'info',
    label: 'Info',
    accentBorder: 'border-l-blue-500',
    pillClass: 'border-blue-200 text-blue-700 hover:bg-blue-50',
    activePillClass: 'border-blue-600 bg-blue-600 text-white',
    icon: Info,
  },
  {
    value: 'warning',
    label: 'Warning',
    accentBorder: 'border-l-amber-500',
    pillClass: 'border-amber-200 text-amber-700 hover:bg-amber-50',
    activePillClass: 'border-amber-600 bg-amber-600 text-white',
    icon: AlertTriangle,
  },
  {
    value: 'success',
    label: 'Success',
    accentBorder: 'border-l-emerald-500',
    pillClass: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50',
    activePillClass: 'border-emerald-600 bg-emerald-600 text-white',
    icon: CheckCircle2,
  },
];

function createNewStep(index: number): ContentBlockStep {
  return {
    id: `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: `Langkah ${index + 1}`,
    html: '',
    text: '',
  };
}

interface ImageInputSectionProps {
  imageUrl?: string;
  disabled: boolean;
  label: string;
  onChangeUrl: (nextUrl: string) => void;
}

function ImageInputSection({
  imageUrl,
  disabled,
  label,
  onChangeUrl,
}: ImageInputSectionProps) {
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      onChangeUrl(dataUrl);
      setUrlInputOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses gambar.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!isValidContentBlockImageUrl(trimmed)) {
      setErrorMsg('Masukkan URL gambar http/https yang valid.');
      return;
    }
    setErrorMsg(null);
    onChangeUrl(trimmed);
    setUrlDraft('');
    setUrlInputOpen(false);
  };

  if (imageUrl) {
    return (
      <div className="space-y-2">
        <div className="relative inline-block max-w-md rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
          <img
            src={imageUrl}
            alt={label}
            className="max-h-56 w-auto max-w-full object-contain block"
          />
          {!disabled && (
            <button
              type="button"
              onClick={() => onChangeUrl('')}
              title="Hapus gambar"
              aria-label="Hapus gambar"
              className="absolute top-2 right-2 p-1.5 bg-slate-900/75 hover:bg-red-600 text-white rounded-full transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (disabled) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full cursor-pointer transition-colors">
          <Upload className="w-3.5 h-3.5 text-slate-500" />
          <span>{uploading ? 'Memproses...' : label}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            disabled={uploading}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </label>

        <button
          type="button"
          onClick={() => {
            setUrlInputOpen((prev) => !prev);
            setErrorMsg(null);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
          <span>Pakai URL</span>
        </button>
      </div>

      {urlInputOpen && (
        <div className="flex flex-wrap items-center gap-1.5 max-w-md">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => {
              setUrlDraft(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyUrl();
              }
            }}
            placeholder="https://contoh.com/ilustrasi.png"
            aria-label="URL gambar"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600"
          />
          <button
            type="button"
            onClick={handleApplyUrl}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors cursor-pointer"
          >
            Pasang
          </button>
        </div>
      )}

      {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
    </div>
  );
}

export function ContentBlockEditor({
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
}: ContentBlockEditorProps) {
  const settings: ContentBlockSettings = question.contentBlockSettings ?? {
    title: question.title || '',
    html: '',
    text: '',
    variant: 'info',
    stepsEnabled: false,
    steps: [],
  };

  const updateSettings = (patch: Partial<ContentBlockSettings>) => {
    const nextSettings: ContentBlockSettings = {
      ...settings,
      ...patch,
    };
    onChange({
      ...question,
      title: (nextSettings.title ?? '').trim() || 'Content Block',
      required: false,
      contentBlockSettings: nextSettings,
    });
  };

  const steps = Array.isArray(settings.steps) ? settings.steps : [];

  const handleToggleSteps = (enabled: boolean) => {
    if (enabled && steps.length === 0) {
      updateSettings({
        stepsEnabled: true,
        steps: [createNewStep(0)],
      });
    } else {
      updateSettings({ stepsEnabled: enabled });
    }
  };

  const handleAddStep = () => {
    if (steps.length >= 15) return;
    updateSettings({
      stepsEnabled: true,
      steps: [...steps, createNewStep(steps.length)],
    });
  };

  const handleUpdateStep = (index: number, patch: Partial<ContentBlockStep>) => {
    const nextSteps = steps.map((step, i) =>
      i === index ? { ...step, ...patch } : step,
    );
    updateSettings({ steps: nextSteps });
  };

  const handleRemoveStep = (index: number) => {
    const nextSteps = steps.filter((_, i) => i !== index);
    updateSettings({
      steps: nextSteps,
      stepsEnabled: nextSteps.length > 0 ? settings.stepsEnabled : false,
    });
  };

  const handleMoveStep = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= steps.length) return;
    const nextSteps = [...steps];
    const [moved] = nextSteps.splice(index, 1);
    nextSteps.splice(target, 0, moved);
    updateSettings({ steps: nextSteps });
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
              className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={onMoveDown}
              title="Pindah ke bawah"
              aria-label="Pindah ke bawah"
              className="p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-4">
          {/* Header & 4 Variant Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Content Block · Read-only
            </span>

            <div className="flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="Variasi tampilan Content Block">
              {VARIANT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.variant === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateSettings({ variant: opt.value })}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-medium border rounded-full transition-colors cursor-pointer disabled:opacity-70 ${
                      active ? opt.activePillClass : `bg-white ${opt.pillClass}`
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title */}
          <div>
            <input
              type="text"
              disabled={disabled}
              maxLength={200}
              value={settings.title ?? ''}
              onChange={(e) => updateSettings({ title: e.target.value })}
              placeholder="Judul Content Block (contoh: Panduan Pengisian)"
              aria-label="Judul Content Block"
              className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
            />
          </div>

          {/* Rich Text Description */}
          <div>
            <RichTextEditor
              valueHtml={settings.html}
              valueText={settings.text}
              disabled={disabled}
              placeholder="Tuliskan deskripsi, panduan, atau tautan referensi..."
              ariaLabel="Deskripsi Content Block"
              onChange={({ html, text }) => updateSettings({ html, text })}
            />
          </div>

          {/* Optional Main Image / Illustration */}
          <ImageInputSection
            imageUrl={settings.imageUrl}
            disabled={disabled}
            label="Tambah Gambar / Ilustrasi"
            onChangeUrl={(nextUrl) => updateSettings({ imageUrl: nextUrl })}
          />

          {/* Step-by-Step Section */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={Boolean(settings.stepsEnabled)}
                  onChange={(e) => handleToggleSteps(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                <span>Gunakan Panduan Langkah-Langkah (Step-by-Step)</span>
              </label>
            </div>

            {settings.stepsEnabled && steps.length > 0 && (
              <div className="space-y-3">
                {steps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="p-4 bg-slate-50/90 border border-slate-200/80 rounded-2xl space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Langkah {idx + 1}
                      </span>

                      {!disabled && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveStep(idx, 'up')}
                            title="Pindah langkah ke atas"
                            aria-label="Pindah langkah ke atas"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === steps.length - 1}
                            onClick={() => handleMoveStep(idx, 'down')}
                            title="Pindah langkah ke bawah"
                            aria-label="Pindah langkah ke bawah"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg disabled:opacity-30 cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(idx)}
                            title="Hapus langkah"
                            aria-label="Hapus langkah"
                            className="p-1 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      disabled={disabled}
                      maxLength={200}
                      value={step.title}
                      onChange={(e) =>
                        handleUpdateStep(idx, { title: e.target.value })
                      }
                      placeholder={`Judul langkah ${idx + 1}`}
                      aria-label={`Judul langkah ${idx + 1}`}
                      className="w-full px-3 py-1.5 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
                    />

                    <RichTextEditor
                      valueHtml={step.html}
                      valueText={step.text}
                      disabled={disabled}
                      minHeightClass="min-h-[3.5rem]"
                      placeholder="Deskripsi langkah (mendukung tebal, miring, daftar, dan tautan)..."
                      ariaLabel={`Deskripsi langkah ${idx + 1}`}
                      onChange={({ html, text }) =>
                        handleUpdateStep(idx, { html, text })
                      }
                    />

                    <ImageInputSection
                      imageUrl={step.imageUrl}
                      disabled={disabled}
                      label="Gambar Langkah (Opsional)"
                      onChangeUrl={(nextUrl) =>
                        handleUpdateStep(idx, { imageUrl: nextUrl })
                      }
                    />
                  </div>
                ))}
              </div>
            )}

            {settings.stepsEnabled && !disabled && steps.length < 15 && (
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={handleAddStep}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Langkah</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      {!disabled && (
        <div className="mt-4 pt-3 border-t border-slate-100 sm:pl-7 flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onDuplicate}
            title="Gandakan Content Block"
            aria-label="Gandakan Content Block"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Hapus Content Block"
            aria-label="Hapus Content Block"
            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
