import { useState, type ReactNode } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Paperclip,
  PlayCircle,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  CopySnippetSettings,
  FileAttachmentItem,
  FileAttachmentSettings,
  FormQuestion,
  ImageAlignment,
  ImageContentSettings,
  ImageDisplaySize,
  LinkCardIconKind,
  LinkCardSettings,
  VideoAspectRatio,
  VideoEmbedSettings,
} from '@/src/types/form';
import { uploadContentAttachmentFile } from '@/src/services/formBuilderService';
import {
  CONTENT_ATTACHMENT_MAX_FILES,
  extractDisplayHostname,
  extractFileNameFromUrl,
  formatFileSizeLabel,
  isSafeHttpUrl,
  isValidContentAttachmentUrl,
  normalizeFileAttachmentItems,
  parseVideoEmbedUrl,
} from '@/src/utils/contentMedia';
import {
  compressImageFileToDataUrl,
  isValidContentBlockImageUrl,
} from '@/src/utils/imageCompression';

export interface ContentComponentEditorProps {
  question: FormQuestion;
  formId?: string;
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

interface EditorCardShellProps {
  badgeLabel: string;
  duplicateLabel: string;
  deleteLabel: string;
  disabled: boolean;
  isActive?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  headerRight?: ReactNode;
  children: ReactNode;
}

function ContentEditorCardShell({
  badgeLabel,
  duplicateLabel,
  deleteLabel,
  disabled,
  isActive = false,
  canMoveUp,
  canMoveDown,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
  headerRight,
  children,
}: EditorCardShellProps) {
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {badgeLabel} · Read-only
            </span>
            {headerRight}
          </div>

          {children}
        </div>
      </div>

      {!disabled && (
        <div className="mt-4 pt-3 border-t border-slate-100 sm:pl-7 flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={onDuplicate}
            title={duplicateLabel}
            aria-label={duplicateLabel}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title={deleteLabel}
            aria-label={deleteLabel}
            className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Image Content Editor                                                    */
/* -------------------------------------------------------------------------- */

const IMAGE_SIZE_OPTIONS: { value: ImageDisplaySize; label: string }[] = [
  { value: 'sm', label: 'Kecil' },
  { value: 'md', label: 'Sedang' },
  { value: 'full', label: 'Penuh' },
];

const IMAGE_ALIGN_OPTIONS: {
  value: ImageAlignment;
  label: string;
  icon: typeof AlignLeft;
}[] = [
  { value: 'left', label: 'Kiri', icon: AlignLeft },
  { value: 'center', label: 'Tengah', icon: AlignCenter },
  { value: 'right', label: 'Kanan', icon: AlignRight },
];

export function ImageContentEditor({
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
}: ContentComponentEditorProps) {
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settings: ImageContentSettings = question.imageSettings ?? {
    imageUrl: '',
    caption: '',
    altText: '',
    size: 'md',
    alignment: 'center',
    allowZoom: true,
  };

  const updateSettings = (patch: Partial<ImageContentSettings>) => {
    const next: ImageContentSettings = { ...settings, ...patch };
    onChange({
      ...question,
      title: (next.caption ?? '').trim() || 'Gambar',
      required: false,
      imageSettings: next,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateSettings({ imageUrl: dataUrl });
      setUrlInputOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses gambar.');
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
    updateSettings({ imageUrl: trimmed });
    setUrlDraft('');
    setUrlInputOpen(false);
  };

  return (
    <ContentEditorCardShell
      badgeLabel="Gambar"
      duplicateLabel="Gandakan Gambar"
      deleteLabel="Hapus Gambar"
      disabled={disabled}
      isActive={isActive}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
    >
      {settings.imageUrl ? (
        <div className="space-y-3">
          <div className="relative inline-block max-w-md rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
            <img
              src={settings.imageUrl}
              alt={settings.altText || settings.caption || 'Pratinjau gambar'}
              className="max-h-64 w-auto max-w-full object-contain block"
            />
            {!disabled && (
              <button
                type="button"
                onClick={() => updateSettings({ imageUrl: '' })}
                title="Ganti atau hapus gambar"
                aria-label="Hapus gambar"
                className="absolute top-2 right-2 p-1.5 bg-slate-900/75 hover:bg-red-600 text-white rounded-full transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : !disabled ? (
        <div className="p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Memproses...' : 'Unggah Gambar'}</span>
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
              <span>Tempel URL Gambar</span>
            </button>
          </div>

          {urlInputOpen && (
            <div className="flex flex-wrap items-center gap-2 max-w-lg">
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
                placeholder="https://contoh.com/referensi.png"
                aria-label="URL gambar"
                className="flex-1 min-w-[200px] px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors cursor-pointer"
              >
                Pasang
              </button>
            </div>
          )}

          {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
          <p className="text-xs text-slate-500">
            Format PNG, JPG, WebP, atau GIF (maks. 10 MB, otomatis dikompresi).
          </p>
        </div>
      ) : (
        <p className="text-xs text-slate-500 italic">Belum ada gambar dipasang.</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Caption (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={300}
            value={settings.caption ?? ''}
            onChange={(e) => updateSettings({ caption: e.target.value })}
            placeholder="Contoh: Format foto yang disarankan"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Teks Alternatif / Alt Text (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={200}
            value={settings.altText ?? ''}
            onChange={(e) => updateSettings({ altText: e.target.value })}
            placeholder="Deskripsi singkat gambar untuk aksesibilitas"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            {IMAGE_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => updateSettings({ size: opt.value })}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                  settings.size === opt.value
                    ? 'bg-white text-brand-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            {IMAGE_ALIGN_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  title={`Rata ${opt.label}`}
                  aria-label={`Rata ${opt.label}`}
                  onClick={() => updateSettings({ alignment: opt.value })}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
                    settings.alignment === opt.value
                      ? 'bg-white text-brand-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={disabled}
            checked={settings.allowZoom !== false}
            onChange={(e) => updateSettings({ allowZoom: e.target.checked })}
            className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
          />
          <span>Perbesar saat diklik</span>
        </label>
      </div>
    </ContentEditorCardShell>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Copy Snippet Editor                                                     */
/* -------------------------------------------------------------------------- */

export function CopySnippetEditor({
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
}: ContentComponentEditorProps) {
  const settings: CopySnippetSettings = question.copySnippetSettings ?? {
    title: question.title || 'Teks untuk Disalin',
    content: '',
    buttonLabel: 'Salin Teks',
    helperText: '',
    monospace: false,
  };

  const updateSettings = (patch: Partial<CopySnippetSettings>) => {
    const next: CopySnippetSettings = { ...settings, ...patch };
    onChange({
      ...question,
      title: (next.title ?? '').trim() || 'Teks Salin Cepat',
      required: false,
      copySnippetSettings: next,
    });
  };

  return (
    <ContentEditorCardShell
      badgeLabel="Teks Salin Cepat"
      duplicateLabel="Gandakan Teks Salin Cepat"
      deleteLabel="Hapus Teks Salin Cepat"
      disabled={disabled}
      isActive={isActive}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
    >
      <input
        type="text"
        disabled={disabled}
        maxLength={150}
        value={settings.title ?? ''}
        onChange={(e) => updateSettings({ title: e.target.value })}
        placeholder="Judul blok (contoh: Caption & Hashtag Kampanye)"
        aria-label="Judul blok salin cepat"
        className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
      />

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Isi Teks yang Dapat Disalin Responden
        </label>
        <textarea
          disabled={disabled}
          rows={4}
          maxLength={5000}
          value={settings.content}
          onChange={(e) => updateSettings({ content: e.target.value })}
          placeholder="Tempel caption, hashtag, kode promo, nomor rekening, atau format penamaan file di sini..."
          className={`w-full px-3 py-2.5 text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-70 ${
            settings.monospace ? 'font-mono text-xs sm:text-sm' : 'text-sm'
          }`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Label Tombol Salin (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={40}
            value={settings.buttonLabel ?? ''}
            onChange={(e) => updateSettings({ buttonLabel: e.target.value })}
            placeholder="Salin Teks"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Catatan Pendukung (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={300}
            value={settings.helperText ?? ''}
            onChange={(e) => updateSettings({ helperText: e.target.value })}
            placeholder="Contoh: Gunakan caption ini saat mengunggah konten"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          disabled={disabled}
          checked={Boolean(settings.monospace)}
          onChange={(e) => updateSettings({ monospace: e.target.checked })}
          className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
        />
        <span>Gunakan font monospace (cocok untuk kode atau format teknis)</span>
      </label>
    </ContentEditorCardShell>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. File Attachment Editor                                                  */
/* -------------------------------------------------------------------------- */

const createAttachmentItemId = () =>
  `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function FileAttachmentEditor({
  question,
  formId = '',
  disabled,
  isActive = false,
  canMoveUp,
  canMoveDown,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: ContentComponentEditorProps) {
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settings: FileAttachmentSettings = question.fileAttachmentSettings ?? {
    title: question.title || 'Materi / Template Unduhan',
    description: '',
    fileName: '',
    fileUrl: '',
    files: [],
    buttonLabel: 'Unduh File',
  };

  const files = normalizeFileAttachmentItems(settings);
  const uploading = uploadProgress !== null;
  const remainingSlots = Math.max(0, CONTENT_ATTACHMENT_MAX_FILES - files.length);

  const emitSettings = (next: FileAttachmentSettings) => {
    const firstFileName = next.files?.[0]?.fileName?.trim() || next.fileName.trim();
    onChange({
      ...question,
      title: (next.title ?? '').trim() || firstFileName || 'File Unduhan',
      required: false,
      fileAttachmentSettings: next,
    });
  };

  const updateSettings = (patch: Partial<FileAttachmentSettings>) => {
    const next: FileAttachmentSettings = {
      ...settings,
      files,
      ...patch,
    };
    emitSettings(next);
  };

  const commitFiles = (
    nextFiles: FileAttachmentItem[],
    patch?: Partial<FileAttachmentSettings>,
  ) => {
    const primary = nextFiles[0];
    const next: FileAttachmentSettings = {
      ...settings,
      ...patch,
      files: nextFiles,
      fileName: primary?.fileName ?? '',
      fileUrl: primary?.fileUrl ?? '',
      fileSize: primary?.fileSize,
      contentType: primary?.contentType,
    };
    emitSettings(next);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    if (remainingSlots <= 0) {
      setErrorMsg(`Maksimal ${CONTENT_ATTACHMENT_MAX_FILES} file dalam satu blok.`);
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    const truncatedByLimit = selectedFiles.length > remainingSlots;
    setErrorMsg(null);

    const uploadedItems: FileAttachmentItem[] = [];
    const failedNames: string[] = [];
    let lastError = '';

    for (let i = 0; i < filesToUpload.length; i += 1) {
      const file = filesToUpload[i];
      setUploadProgress({ current: i + 1, total: filesToUpload.length });
      try {
        const uploaded = await uploadContentAttachmentFile(formId, question.id, file);
        uploadedItems.push({
          id: createAttachmentItemId(),
          fileName: uploaded.fileName,
          fileUrl: uploaded.fileUrl,
          fileSize: uploaded.fileSize,
          contentType: uploaded.contentType,
        });
      } catch (err) {
        failedNames.push(file.name);
        lastError = err instanceof Error ? err.message : 'Gagal mengunggah file.';
      }
    }

    setUploadProgress(null);

    if (uploadedItems.length > 0) {
      commitFiles([...files, ...uploadedItems]);
      setUrlInputOpen(false);
    }

    if (failedNames.length > 0) {
      setErrorMsg(
        failedNames.length === 1
          ? `${failedNames[0]}: ${lastError}`
          : `${failedNames.length} file gagal diunggah (${lastError}).`,
      );
    } else if (truncatedByLimit) {
      setErrorMsg(
        `Maksimal ${CONTENT_ATTACHMENT_MAX_FILES} file per blok. Sebagian file tidak ditambahkan.`,
      );
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!isValidContentAttachmentUrl(trimmed)) {
      setErrorMsg('Masukkan tautan file http/https yang valid.');
      return;
    }
    if (remainingSlots <= 0) {
      setErrorMsg(`Maksimal ${CONTENT_ATTACHMENT_MAX_FILES} file dalam satu blok.`);
      return;
    }
    setErrorMsg(null);
    const derivedName =
      extractFileNameFromUrl(trimmed) || `Lampiran File ${files.length + 1}`;
    const nextFiles: FileAttachmentItem[] = [
      ...files,
      {
        id: createAttachmentItemId(),
        fileName: derivedName,
        fileUrl: trimmed,
      },
    ];
    commitFiles(nextFiles);
    setUrlDraft('');
    setUrlInputOpen(false);
  };

  const handleRenameFile = (index: number, nextName: string) => {
    const nextFiles = files.map((item, idx) =>
      idx === index ? { ...item, fileName: nextName } : item,
    );
    commitFiles(nextFiles);
  };

  const handleMoveFile = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= files.length) return;
    const nextFiles = [...files];
    const [moved] = nextFiles.splice(index, 1);
    nextFiles.splice(targetIndex, 0, moved);
    commitFiles(nextFiles);
  };

  const handleRemoveFile = (index: number) => {
    const nextFiles = files.filter((_, idx) => idx !== index);
    commitFiles(nextFiles);
    setErrorMsg(null);
  };

  return (
    <ContentEditorCardShell
      badgeLabel="File Unduhan"
      duplicateLabel="Gandakan File Unduhan"
      deleteLabel="Hapus File Unduhan"
      disabled={disabled}
      isActive={isActive}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      headerRight={
        files.length > 0 ? (
          <span className="text-xs text-slate-500 tabular-nums">
            {files.length} file
          </span>
        ) : undefined
      }
    >
      <input
        type="text"
        disabled={disabled}
        maxLength={150}
        value={settings.title ?? ''}
        onChange={(e) => updateSettings({ title: e.target.value })}
        placeholder="Judul blok (contoh: Unduh Brief & Template Laporan)"
        aria-label="Judul blok file unduhan"
        className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
      />

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Keterangan Singkat (opsional)
        </label>
        <input
          type="text"
          disabled={disabled}
          maxLength={300}
          value={settings.description ?? ''}
          onChange={(e) => updateSettings({ description: e.target.value })}
          placeholder="Contoh: Pelajari brief ini sebelum mengunggah hasil konten"
          className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
      </div>

      {files.length > 0 ? (
        <div className="space-y-2.5">
          {files.map((item, index) => (
            <div
              key={item.id ?? `${item.fileUrl}_${index}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                  <Paperclip className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <input
                    type="text"
                    disabled={disabled}
                    maxLength={180}
                    value={item.fileName}
                    onChange={(e) => handleRenameFile(index, e.target.value)}
                    placeholder={`Nama file ${index + 1}`}
                    aria-label={`Nama file ${index + 1}`}
                    className="w-full px-2.5 py-1 text-xs sm:text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-brand-600 disabled:opacity-75 disabled:bg-transparent disabled:border-transparent disabled:px-0"
                  />
                  <p className="text-xs text-slate-500 truncate">
                    {formatFileSizeLabel(item.fileSize) ||
                      extractDisplayHostname(item.fileUrl) ||
                      'Siap diunduh'}
                  </p>
                </div>
              </div>

              {!disabled && (
                <div className="flex items-center justify-end gap-1 shrink-0">
                  {files.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveFile(index, 'up')}
                        title="Pindah file ke atas"
                        aria-label={`Pindah ${item.fileName || `file ${index + 1}`} ke atas`}
                        className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === files.length - 1}
                        onClick={() => handleMoveFile(index, 'down')}
                        title="Pindah file ke bawah"
                        aria-label={`Pindah ${item.fileName || `file ${index + 1}`} ke bawah`}
                        className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(index)}
                    title="Hapus file"
                    aria-label={`Hapus ${item.fileName || `file ${index + 1}`}`}
                    className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        disabled && (
          <p className="text-xs text-slate-500 italic">Belum ada file terpasang.</p>
        )
      )}

      {!disabled && remainingSlots > 0 && (
        <div className="p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploading
                  ? uploadProgress.total > 1
                    ? `Mengunggah ${uploadProgress.current}/${uploadProgress.total}...`
                    : 'Mengunggah...'
                  : files.length > 0
                    ? 'Tambah File'
                    : 'Unggah File'}
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,.png,.jpg,.jpeg,.webp"
                disabled={uploading}
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setUrlInputOpen((prev) => !prev);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Tempel Tautan File (Drive / URL)</span>
            </button>
          </div>

          {urlInputOpen && (
            <div className="flex flex-wrap items-center gap-2 max-w-lg">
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
                placeholder="https://drive.google.com/file/d/..."
                aria-label="URL file unduhan"
                className="flex-1 min-w-[220px] px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600"
              />
              <button
                type="button"
                onClick={handleApplyUrl}
                className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors cursor-pointer"
              >
                Tambah
              </button>
            </div>
          )}

          {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}
          <p className="text-xs text-slate-500">
            Bisa memilih beberapa file sekaligus (maks. {CONTENT_ATTACHMENT_MAX_FILES} file). Mendukung PDF, Dokumen, Excel/CSV, ZIP, Gambar, atau tautan Google Drive/URL.
          </p>
        </div>
      )}

      {!disabled && remainingSlots <= 0 && (
        <p className="text-xs text-slate-500">
          Batas maksimal {CONTENT_ATTACHMENT_MAX_FILES} file pada blok ini telah tercapai. Hapus salah satu file jika ingin mengganti.
        </p>
      )}

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Label Tombol Unduh (opsional)
        </label>
        <input
          type="text"
          disabled={disabled}
          maxLength={40}
          value={settings.buttonLabel ?? ''}
          onChange={(e) => updateSettings({ buttonLabel: e.target.value })}
          placeholder="Unduh File"
          className="w-full sm:max-w-xs px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
      </div>
    </ContentEditorCardShell>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Video Embed Editor                                                      */
/* -------------------------------------------------------------------------- */

const VIDEO_RATIO_OPTIONS: { value: VideoAspectRatio; label: string }[] = [
  { value: '16:9', label: '16:9 Lanskap' },
  { value: '9:16', label: '9:16 Vertikal' },
  { value: '4:3', label: '4:3 Klasik' },
];

export function VideoEmbedEditor({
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
}: ContentComponentEditorProps) {
  const settings: VideoEmbedSettings = question.videoEmbedSettings ?? {
    title: question.title || 'Video Panduan',
    caption: '',
    videoUrl: '',
    aspectRatio: '16:9',
  };

  const updateSettings = (patch: Partial<VideoEmbedSettings>) => {
    const next: VideoEmbedSettings = { ...settings, ...patch };
    onChange({
      ...question,
      title: (next.title ?? '').trim() || 'Video Panduan',
      required: false,
      videoEmbedSettings: next,
    });
  };

  const parsed = parseVideoEmbedUrl(settings.videoUrl);
  const showInvalidUrl =
    Boolean(settings.videoUrl.trim()) && !isSafeHttpUrl(settings.videoUrl.trim());

  return (
    <ContentEditorCardShell
      badgeLabel="Video / Media"
      duplicateLabel="Gandakan Video"
      deleteLabel="Hapus Video"
      disabled={disabled}
      isActive={isActive}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      headerRight={
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
          {VIDEO_RATIO_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              onClick={() => updateSettings({ aspectRatio: opt.value })}
              className={`px-2 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                settings.aspectRatio === opt.value
                  ? 'bg-white text-brand-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      }
    >
      <input
        type="text"
        disabled={disabled}
        maxLength={150}
        value={settings.title ?? ''}
        onChange={(e) => updateSettings({ title: e.target.value })}
        placeholder="Judul video (contoh: Tutorial Cara Pengambilan Video)"
        aria-label="Judul video"
        className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
      />

      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="block text-xs font-medium text-slate-700">
            Tautan Video (YouTube, Shorts, TikTok, Vimeo, Google Drive, atau .mp4)
          </label>
          {parsed && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full">
              <Video className="w-3 h-3" />
              {parsed.provider}
            </span>
          )}
        </div>
        <input
          type="url"
          disabled={disabled}
          maxLength={2000}
          value={settings.videoUrl}
          onChange={(e) => updateSettings({ videoUrl: e.target.value })}
          placeholder="https://www.youtube.com/watch?v=... atau https://drive.google.com/file/d/.../view"
          className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
        {showInvalidUrl && (
          <p className="mt-1 text-xs text-red-600">
            Masukkan URL http/https yang valid agar video dapat ditampilkan.
          </p>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Keterangan Tambahan (opsional)
        </label>
        <input
          type="text"
          disabled={disabled}
          maxLength={300}
          value={settings.caption ?? ''}
          onChange={(e) => updateSettings({ caption: e.target.value })}
          placeholder="Contoh: Tonton video singkat ini sebelum mulai mengisi laporan"
          className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
      </div>
    </ContentEditorCardShell>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Link Card Editor                                                        */
/* -------------------------------------------------------------------------- */

const LINK_ICON_OPTIONS: {
  value: LinkCardIconKind;
  label: string;
  icon: typeof Link2;
}[] = [
  { value: 'link', label: 'Tautan', icon: Link2 },
  { value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { value: 'drive', label: 'Drive', icon: FolderOpen },
  { value: 'document', label: 'Dokumen', icon: FileText },
  { value: 'video', label: 'Video', icon: PlayCircle },
  { value: 'globe', label: 'Web', icon: Globe },
];

export function LinkCardEditor({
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
}: ContentComponentEditorProps) {
  const settings: LinkCardSettings = question.linkCardSettings ?? {
    title: question.title || 'Tautan Referensi',
    description: '',
    url: '',
    buttonLabel: 'Buka Tautan',
    iconKind: 'link',
  };

  const updateSettings = (patch: Partial<LinkCardSettings>) => {
    const next: LinkCardSettings = { ...settings, ...patch };
    onChange({
      ...question,
      title: next.title.trim() || 'Kartu Tautan',
      required: false,
      linkCardSettings: next,
    });
  };

  const showInvalidUrl =
    Boolean(settings.url.trim()) && !isSafeHttpUrl(settings.url.trim());

  return (
    <ContentEditorCardShell
      badgeLabel="Kartu Tautan"
      duplicateLabel="Gandakan Kartu Tautan"
      deleteLabel="Hapus Kartu Tautan"
      disabled={disabled}
      isActive={isActive}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
    >
      <input
        type="text"
        disabled={disabled}
        maxLength={150}
        value={settings.title}
        onChange={(e) => updateSettings({ title: e.target.value })}
        placeholder="Judul tautan (contoh: Grup Koordinasi WhatsApp Tim)"
        aria-label="Judul kartu tautan"
        className="w-full text-base sm:text-lg font-semibold text-slate-900 bg-transparent border-b border-slate-200 pb-1.5 focus:outline-none focus:border-brand-600 disabled:opacity-70"
      />

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          URL Tujuan
        </label>
        <input
          type="url"
          disabled={disabled}
          maxLength={2000}
          value={settings.url}
          onChange={(e) => updateSettings({ url: e.target.value })}
          placeholder="https://chat.whatsapp.com/... atau https://drive.google.com/..."
          className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
        />
        {showInvalidUrl && (
          <p className="mt-1 text-xs text-red-600">
            Masukkan URL http/https yang valid.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Deskripsi Singkat (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={300}
            value={settings.description ?? ''}
            onChange={(e) => updateSettings({ description: e.target.value })}
            placeholder="Contoh: Gabung grup untuk update jadwal dan revisi"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Label Tombol (opsional)
          </label>
          <input
            type="text"
            disabled={disabled}
            maxLength={40}
            value={settings.buttonLabel ?? ''}
            onChange={(e) => updateSettings({ buttonLabel: e.target.value })}
            placeholder="Buka Tautan"
            className="w-full px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
      </div>

      <div>
        <span className="block text-xs font-medium text-slate-700 mb-1.5">
          Ikon Kartu
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {LINK_ICON_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = (settings.iconKind ?? 'link') === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => updateSettings({ iconKind: opt.value })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-brand-600 border-brand-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </ContentEditorCardShell>
  );
}
