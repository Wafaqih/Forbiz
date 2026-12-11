import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Link2,
  Maximize2,
  MessageCircle,
  PlayCircle,
  Video,
  X,
} from 'lucide-react';
import type {
  CopySnippetSettings,
  FileAttachmentSettings,
  ImageContentSettings,
  LinkCardIconKind,
  LinkCardSettings,
  VideoEmbedSettings,
} from '@/src/types/form';
import {
  extractDisplayHostname,
  extractFileNameFromUrl,
  formatFileSizeLabel,
  isSafeHttpUrl,
  isValidContentAttachmentUrl,
  normalizeFileAttachmentItems,
  parseVideoEmbedUrl,
} from '@/src/utils/contentMedia';
import { isValidContentBlockImageUrl } from '@/src/utils/imageCompression';

/* -------------------------------------------------------------------------- */
/* 1. Image Content Display                                                   */
/* -------------------------------------------------------------------------- */

interface ImageContentDisplayProps {
  title?: string;
  settings?: ImageContentSettings;
  className?: string;
}

const IMAGE_SIZE_CLASSES: Record<ImageContentSettings['size'], string> = {
  sm: 'max-w-xs',
  md: 'max-w-xl',
  full: 'w-full',
};

const IMAGE_ALIGN_CLASSES: Record<ImageContentSettings['alignment'], string> = {
  left: 'justify-start text-left',
  center: 'justify-center text-center',
  right: 'justify-end text-right',
};

export function ImageContentDisplay({
  title,
  settings,
  className = '',
}: ImageContentDisplayProps) {
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!zoomOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setZoomOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomOpen]);

  const imageUrl = settings?.imageUrl?.trim() ?? '';
  if (!imageUrl || !isValidContentBlockImageUrl(imageUrl)) {
    return null;
  }

  const sizeClass = IMAGE_SIZE_CLASSES[settings?.size ?? 'md'] ?? 'max-w-xl';
  const alignClass =
    IMAGE_ALIGN_CLASSES[settings?.alignment ?? 'center'] ??
    'justify-center text-center';
  const caption = settings?.caption?.trim() ?? '';
  const alt = settings?.altText?.trim() || caption || title?.trim() || 'Gambar formulir';
  const allowZoom = settings?.allowZoom !== false;

  return (
    <>
      <figure className={`w-full min-w-0 max-w-full overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 ${className}`}>
        <div className={`flex min-w-0 ${alignClass}`}>
          <div className={`relative group ${sizeClass} w-full min-w-0`}>
            {allowZoom ? (
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label={`Perbesar gambar${caption ? `: ${caption}` : ''}`}
                className="relative block w-full rounded-lg overflow-hidden border border-slate-200/80 bg-slate-50 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <img
                  src={imageUrl}
                  alt={alt}
                  loading="lazy"
                  className="w-full max-h-[460px] object-contain mx-auto block"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-medium opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Perbesar</span>
                </span>
              </button>
            ) : (
              <div className="rounded-lg overflow-hidden border border-slate-200/80 bg-slate-50">
                <img
                  src={imageUrl}
                  alt={alt}
                  loading="lazy"
                  className="w-full max-h-[460px] object-contain mx-auto block"
                />
              </div>
            )}
          </div>
        </div>
        {caption && (
          <figcaption
            className={`mt-2.5 text-xs sm:text-sm text-slate-600 break-words [overflow-wrap:anywhere] ${
              settings?.alignment === 'right'
                ? 'text-right'
                : settings?.alignment === 'left'
                  ? 'text-left'
                  : 'text-center'
            }`}
          >
            {caption}
          </figcaption>
        )}
      </figure>

      {zoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Tutup pratinjau gambar"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="max-w-5xl max-h-[88vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={imageUrl}
              alt={alt}
              className="max-w-full max-h-[80vh] rounded-xl object-contain bg-slate-900/40 shadow-2xl"
            />
            {caption && (
              <p className="text-sm text-white/90 text-center max-w-2xl px-4">
                {caption}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Copy Snippet Display                                                    */
/* -------------------------------------------------------------------------- */

interface CopySnippetDisplayProps {
  title?: string;
  settings?: CopySnippetSettings;
  className?: string;
}

export function CopySnippetDisplay({
  title,
  settings,
  className = '',
}: CopySnippetDisplayProps) {
  const [copied, setCopied] = useState(false);

  const content = settings?.content ?? '';
  if (!content.trim() && !settings?.title?.trim()) {
    return null;
  }

  const displayTitle = (settings?.title ?? title ?? '').trim();
  const buttonLabel = settings?.buttonLabel?.trim() || 'Salin Teks';
  const helperText = settings?.helperText?.trim() ?? '';

  const handleCopy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
      } finally {
        document.body.removeChild(textarea);
      }
    }
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`w-full min-w-0 max-w-full overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <Copy className="w-4 h-4" />
          </div>
          <h3 className="min-w-0 flex-1 text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere] line-clamp-2">
            {displayTitle || 'Teks untuk Disalin'}
          </h3>
        </div>

        <button
          type="button"
          disabled={!content}
          onClick={() => void handleCopy()}
          aria-live="polite"
          className={`w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-50 shrink-0 ${
            copied
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-brand-600 hover:bg-brand-700 border-brand-600 text-white'
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 shrink-0" />
              <span>Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>{buttonLabel}</span>
            </>
          )}
        </button>
      </div>

      {content && (
        <div
          className={`min-w-0 rounded-lg border border-slate-200/80 bg-slate-50 px-3.5 py-3 text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] select-all leading-relaxed ${
            settings?.monospace ? 'font-mono text-xs sm:text-sm' : 'text-sm'
          }`}
        >
          {content}
        </div>
      )}

      {helperText && (
        <p className="text-xs text-slate-500 leading-relaxed break-words [overflow-wrap:anywhere]">{helperText}</p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. File Attachment Display                                                 */
/* -------------------------------------------------------------------------- */

interface FileAttachmentDisplayProps {
  title?: string;
  settings?: FileAttachmentSettings;
  className?: string;
}

function getAttachmentIcon(fileName: string, contentType?: string) {
  const lowerName = fileName.toLowerCase();
  const lowerMime = (contentType ?? '').toLowerCase();
  if (lowerMime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lowerName)) {
    return ImageIcon;
  }
  if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime === 'text/csv' ||
    /\.(xlsx?|csv|ods)$/.test(lowerName)
  ) {
    return FileSpreadsheet;
  }
  if (
    lowerMime === 'application/pdf' ||
    lowerMime.includes('word') ||
    lowerMime.includes('document') ||
    /\.(pdf|docx?|txt|rtf)$/.test(lowerName)
  ) {
    return FileText;
  }
  return File;
}

export function FileAttachmentDisplay({
  title,
  settings,
  className = '',
}: FileAttachmentDisplayProps) {
  const files = normalizeFileAttachmentItems(settings).filter((item) =>
    isValidContentAttachmentUrl(item.fileUrl),
  );
  if (files.length === 0) {
    return null;
  }

  const displayTitle = (settings?.title ?? title ?? '').trim();
  const description = settings?.description?.trim() ?? '';
  const buttonLabel = settings?.buttonLabel?.trim() || 'Unduh File';

  return (
    <div
      className={`w-full min-w-0 max-w-full overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 ${className}`}
    >
      {(displayTitle || description || files.length > 1) && (
        <div className="space-y-1 min-w-0">
          {(displayTitle || files.length > 1) && (
            <div className="flex items-start justify-between gap-2 min-w-0">
              {displayTitle ? (
                <h3 className="min-w-0 flex-1 text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                  {displayTitle}
                </h3>
              ) : (
                <span className="flex-1" />
              )}
              {files.length > 1 && (
                <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                  {files.length} file
                </span>
              )}
            </div>
          )}
          {description && (
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words [overflow-wrap:anywhere]">
              {description}
            </p>
          )}
        </div>
      )}

      <ul className="w-full min-w-0 space-y-2.5">
        {files.map((item, index) => {
          const fileUrl = item.fileUrl.trim();
          const fileName =
            item.fileName?.trim() ||
            extractFileNameFromUrl(fileUrl) ||
            `Lampiran File ${index + 1}`;
          const sizeLabel = formatFileSizeLabel(item.fileSize);
          const isDataUrl = fileUrl.startsWith('data:');
          const FileIcon = getAttachmentIcon(fileName, item.contentType);

          return (
            <li
              key={item.id ?? `${fileUrl}_${index}`}
              className="w-full min-w-0 max-w-full overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 sm:p-3.5 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <div className="w-full sm:w-auto flex items-start sm:items-center gap-3 min-w-0 sm:flex-1">
                <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                  <FileIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 leading-snug break-words [overflow-wrap:anywhere] line-clamp-2">
                    {fileName}
                  </p>
                  <p className="text-xs text-slate-500 break-all line-clamp-1">
                    {sizeLabel || extractDisplayHostname(fileUrl) || 'Siap diunduh'}
                  </p>
                </div>
              </div>

              <a
                href={fileUrl}
                download={isDataUrl ? fileName : undefined}
                target={isDataUrl ? undefined : '_blank'}
                rel={isDataUrl ? undefined : 'noopener noreferrer'}
                className="w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors sm:whitespace-nowrap shrink-0 text-center"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="break-words [overflow-wrap:anywhere]">{buttonLabel}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Video Embed Display                                                     */
/* -------------------------------------------------------------------------- */

interface VideoEmbedDisplayProps {
  title?: string;
  settings?: VideoEmbedSettings;
  className?: string;
}

export function VideoEmbedDisplay({
  title,
  settings,
  className = '',
}: VideoEmbedDisplayProps) {
  const videoUrl = settings?.videoUrl?.trim() ?? '';
  const parsed = parseVideoEmbedUrl(videoUrl);
  if (!parsed) return null;

  const displayTitle = (settings?.title ?? title ?? '').trim();
  const caption = settings?.caption?.trim() ?? '';
  const aspectRatio = settings?.aspectRatio ?? '16:9';

  const ratioClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-w-[340px] mx-auto'
      : aspectRatio === '4:3'
        ? 'aspect-[4/3] w-full'
        : 'aspect-video w-full';

  return (
    <div className={`w-full min-w-0 max-w-full overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <h3 className="min-w-0 flex-1 text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere] line-clamp-2">
            {displayTitle || 'Video Panduan'}
          </h3>
        </div>

        <a
          href={parsed.originalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap shrink-0"
        >
          <span>Buka di {parsed.provider}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {parsed.kind === 'iframe' ? (
        <div className={`${ratioClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-950`}>
          <iframe
            src={parsed.embedUrl}
            title={displayTitle || 'Video panduan'}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      ) : parsed.kind === 'video' ? (
        <div className={`${ratioClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-950`}>
          <video
            src={parsed.src}
            controls
            preload="metadata"
            className="w-full h-full object-contain"
          />
        </div>
      ) : (
        <div className="w-full min-w-0 max-w-full overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 sm:p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="w-full sm:w-auto flex items-center gap-3 min-w-0 sm:flex-1">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
              <PlayCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold text-slate-900 break-words [overflow-wrap:anywhere] line-clamp-2">
                {displayTitle || 'Tonton Video Panduan'}
              </p>
              <p className="text-xs text-slate-500 break-all line-clamp-1">{parsed.provider}</p>
            </div>
          </div>
          <a
            href={parsed.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors sm:whitespace-nowrap shrink-0 text-center"
          >
            <PlayCircle className="w-4 h-4 shrink-0" />
            <span>Tonton Video</span>
          </a>
        </div>
      )}

      {caption && (
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words [overflow-wrap:anywhere]">{caption}</p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Link Card Display                                                       */
/* -------------------------------------------------------------------------- */

interface LinkCardDisplayProps {
  title?: string;
  settings?: LinkCardSettings;
  className?: string;
}

const LINK_ICON_MAP: Record<LinkCardIconKind, typeof Link2> = {
  link: Link2,
  whatsapp: MessageCircle,
  drive: FolderOpen,
  document: FileText,
  video: PlayCircle,
  globe: Globe,
};

export function LinkCardDisplay({
  title,
  settings,
  className = '',
}: LinkCardDisplayProps) {
  const url = settings?.url?.trim() ?? '';
  if (!url || !isSafeHttpUrl(url)) {
    return null;
  }

  const displayTitle = (settings?.title ?? title ?? '').trim() || 'Tautan Referensi';
  const description = settings?.description?.trim() ?? '';
  const buttonLabel = settings?.buttonLabel?.trim() || 'Buka Tautan';
  const hostname = extractDisplayHostname(url);
  const Icon = LINK_ICON_MAP[settings?.iconKind ?? 'link'] ?? Link2;

  return (
    <div
      className={`w-full min-w-0 max-w-full overflow-hidden bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 ${className}`}
    >
      <div className="w-full sm:w-auto flex items-start gap-3 min-w-0 sm:flex-1">
        <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0 mt-0.5">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
            {displayTitle}
          </h3>
          {description && (
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed break-words [overflow-wrap:anywhere]">
              {description}
            </p>
          )}
          {hostname && (
            <p className="text-xs text-slate-400 break-all line-clamp-1">{hostname}</p>
          )}
        </div>
      </div>

      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full sm:w-auto max-w-full inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors sm:whitespace-nowrap shrink-0 text-center"
      >
        <span className="break-words [overflow-wrap:anywhere]">{buttonLabel}</span>
        <ExternalLink className="w-4 h-4 shrink-0" />
      </a>
    </div>
  );
}
