import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  type PdfWatermarkConfig,
  type PdfWatermarkStyle,
} from '@/src/config/plans';
import { updatePdfWatermarkConfig } from '@/src/services/billingService';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

const MAX_LOGO_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_LOGO_DIMENSION_PX = 320;
const MAX_DATA_URL_CHARS = 240_000;

async function processLogoFileToDataUrl(file: File): Promise<string> {
  if (!file || file.size <= 0) {
    throw new Error('File gambar tidak valid.');
  }
  if (file.size > MAX_LOGO_INPUT_BYTES) {
    throw new Error('Ukuran file logo maksimal 5 MB.');
  }
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
    throw new Error('Format logo harus PNG, JPG, atau WebP.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      img.src = objectUrl;
    });

    const srcW = img.naturalWidth || 1;
    const srcH = img.naturalHeight || 1;
    const scale = Math.min(1, MAX_LOGO_DIMENSION_PX / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      dataUrl = canvas.toDataURL('image/webp', 0.85);
    }
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      throw new Error('Resolusi logo terlalu kompleks. Gunakan gambar yang lebih sederhana.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface CustomWatermarkEditorProps {
  allowCustomPdfWatermark: boolean;
  config: PdfWatermarkConfig | null | undefined;
  onSaved: (nextEntitlement: Awaited<ReturnType<typeof updatePdfWatermarkConfig>>) => void;
  onRequestUpgrade?: () => void;
  onCancel?: () => void;
}

export function CustomWatermarkEditor({
  allowCustomPdfWatermark,
  config,
  onSaved,
  onRequestUpgrade,
  onCancel,
}: CustomWatermarkEditorProps) {
  const initial = config ?? DEFAULT_PDF_WATERMARK_CONFIG;
  const [enabled, setEnabled] = useState<boolean>(initial.enabled);
  const [text, setText] = useState<string>(initial.text);
  const [logoUrl, setLogoUrl] = useState<string>(initial.logoUrl);
  const [style, setStyle] = useState<PdfWatermarkStyle>(initial.style);
  const [processingLogo, setProcessingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const next = config ?? DEFAULT_PDF_WATERMARK_CONFIG;
    setEnabled(next.enabled);
    setText(next.text);
    setLogoUrl(next.logoUrl);
    setStyle(next.style);
    setErrorMsg(null);
  }, [config]);

  if (!allowCustomPdfWatermark) {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-brand-600 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              Tersedia di Pro, Business, atau Ketengan
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tambahkan logo dan teks watermark Anda sendiri pada setiap dokumen PDF rekap dan pembayaran.
            </p>
          </div>
        </div>
        {onRequestUpgrade && (
          <button
            type="button"
            onClick={onRequestUpgrade}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-10 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Aktifkan Fitur</span>
          </button>
        )}
      </div>
    );
  }

  const trimmedText = text.trim();
  const isUnchanged =
    enabled === initial.enabled &&
    trimmedText === initial.text.trim() &&
    logoUrl === initial.logoUrl &&
    style === initial.style;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setProcessingLogo(true);
    try {
      const processed = await processLogoFileToDataUrl(file);
      setLogoUrl(processed);
      setEnabled(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses file logo.',
      );
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleSave = async () => {
    if (saving || processingLogo) return;
    setErrorMsg(null);
    if (enabled && !trimmedText && !logoUrl) {
      setErrorMsg('Isi teks watermark atau unggah logo terlebih dahulu.');
      return;
    }
    setSaving(true);
    try {
      const updatedEntitlement = await updatePdfWatermarkConfig({
        enabled,
        text: trimmedText,
        logoUrl,
        style,
      });
      onSaved(updatedEntitlement);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pengaturan watermark PDF.',
      );
    } finally {
      setSaving(false);
    }
  };

  const showCustomInPreview = enabled && Boolean(trimmedText || logoUrl);

  return (
    <div className="space-y-5">
      {/* Enable Switch */}
      <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">
            Gunakan Custom Watermark &amp; Logo
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Otomatis diterapkan saat mengekspor PDF rekap maupun rincian pembayaran.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Aktifkan Custom Watermark PDF"
          onClick={() => setEnabled((prev) => !prev)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 ${
            enabled ? 'bg-brand-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Form + Live Preview */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <div className="md:col-span-7 space-y-4">
          {/* Custom Logo Upload */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              Logo Header PDF (Opsional)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <div className="flex items-center gap-3 flex-wrap">
              {logoUrl ? (
                <div className="h-12 px-3 rounded-xl border border-slate-200 bg-white flex items-center justify-center">
                  <img
                    src={logoUrl}
                    alt="Logo custom PDF"
                    className="max-h-8 max-w-[140px] object-contain"
                  />
                </div>
              ) : null}
              <button
                type="button"
                disabled={processingLogo || saving}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 min-h-10 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer disabled:opacity-50"
              >
                {processingLogo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 text-brand-600" />
                )}
                <span>{logoUrl ? 'Ganti Logo' : 'Unggah Logo'}</span>
              </button>
              {logoUrl && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setLogoUrl('')}
                  aria-label="Hapus logo custom"
                  className="inline-flex items-center gap-1.5 px-3 min-h-10 text-xs font-medium text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              PNG, JPG, atau WebP (maks. 5 MB). Menggantikan logo standar di bagian atas PDF.
            </p>
          </div>

          {/* Watermark Text */}
          <div>
            <label
              htmlFor="custom-pdf-watermark-text"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Teks Watermark (Opsional)
            </label>
            <input
              id="custom-pdf-watermark-text"
              type="text"
              maxLength={80}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (!enabled && e.target.value.trim()) {
                  setEnabled(true);
                }
              }}
              placeholder="Contoh: PT Kreatif Nusantara · Rahasia"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
            />
          </div>

          {/* Style Switch */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              Posisi Watermark
            </span>
            <div
              role="group"
              aria-label="Posisi watermark PDF"
              className="grid grid-cols-2 p-1 bg-slate-100 border border-slate-200 rounded-full"
            >
              <button
                type="button"
                aria-pressed={style === 'diagonal'}
                onClick={() => setStyle('diagonal')}
                className={`px-3 min-h-9 text-xs font-medium rounded-full transition-colors cursor-pointer ${
                  style === 'diagonal'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Diagonal + Footer
              </button>
              <button
                type="button"
                aria-pressed={style === 'footer'}
                onClick={() => setStyle('footer')}
                className={`px-3 min-h-9 text-xs font-medium rounded-full transition-colors cursor-pointer ${
                  style === 'footer'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Footer Saja
              </button>
            </div>
          </div>
        </div>

        {/* Miniature Live PDF Preview */}
        <div className="md:col-span-5">
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Pratinjau Halaman PDF
          </span>
          <div className="relative aspect-[210/250] w-full max-w-[240px] rounded-2xl border border-slate-200 bg-white shadow-xs p-4 flex flex-col justify-between overflow-hidden select-none">
            {/* Header Preview */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              {showCustomInPreview && logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Pratinjau logo"
                  className="h-4 max-w-[90px] object-contain"
                />
              ) : (
                <span className="text-[11px] font-bold tracking-tight text-brand-700">
                  FORBUZ
                </span>
              )}
              <span className="text-[10px] font-semibold text-brand-600">
                REKAP
              </span>
            </div>

            {/* Skeleton Content */}
            <div className="space-y-2 my-auto py-3">
              <div className="h-2.5 w-2/3 rounded bg-slate-200/80" />
              <div className="h-2 w-1/2 rounded bg-slate-100" />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <div className="h-6 rounded-lg bg-slate-50 border border-slate-100" />
                <div className="h-6 rounded-lg bg-slate-50 border border-slate-100" />
              </div>
              <div className="h-12 rounded-lg bg-slate-50 border border-slate-100" />
            </div>

            {/* Diagonal Overlay Preview */}
            {showCustomInPreview && style === 'diagonal' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                {trimmedText ? (
                  <span className="-rotate-[30deg] text-sm font-bold text-slate-600/20 text-center px-3 break-words">
                    {trimmedText}
                  </span>
                ) : logoUrl ? (
                  <img
                    src={logoUrl}
                    alt=""
                    className="w-20 h-20 object-contain opacity-15"
                  />
                ) : null}
              </div>
            )}

            {/* Footer Preview */}
            <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100 text-[9px] text-slate-400">
              <span>Tanggal</span>
              <span className="truncate max-w-[110px] font-medium text-slate-500">
                {showCustomInPreview ? trimmedText : ''}
              </span>
              <span>1/1</span>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-xs bg-red-50 border-red-200 text-red-700"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="px-4 min-h-10 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
        )}
        <button
          type="button"
          disabled={saving || processingLogo || isUnchanged}
          onClick={() => void handleSave()}
          className="inline-flex items-center justify-center gap-2 px-5 min-h-10 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
        >
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>Simpan Pengaturan</span>
        </button>
      </div>
    </div>
  );
}

interface CustomWatermarkModalProps {
  open: boolean;
  allowCustomPdfWatermark: boolean;
  config: PdfWatermarkConfig | null | undefined;
  onSaved: (nextEntitlement: Awaited<ReturnType<typeof updatePdfWatermarkConfig>>) => void;
  onRequestUpgrade?: () => void;
  onClose: () => void;
}

export function CustomWatermarkModal({
  open,
  allowCustomPdfWatermark,
  config,
  onSaved,
  onRequestUpgrade,
  onClose,
}: CustomWatermarkModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(open, dialogRef, onClose);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-watermark-modal-title"
        className="relative z-10 w-full max-w-2xl bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden fb-modal-panel max-h-[92vh] flex flex-col"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="custom-watermark-modal-title"
              className="text-base font-bold text-slate-900"
            >
              Custom Watermark &amp; Logo PDF
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur branding PDF untuk hasil ekspor rekap dan pembayaran.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex items-center justify-center min-w-10 min-h-10 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto">
          <CustomWatermarkEditor
            allowCustomPdfWatermark={allowCustomPdfWatermark}
            config={config}
            onSaved={(nextEnt) => {
              onSaved(nextEnt);
              onClose();
            }}
            onRequestUpgrade={onRequestUpgrade}
            onCancel={onClose}
          />
        </div>
      </div>
    </div>
  );
}
