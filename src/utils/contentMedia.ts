import type {
  FileAttachmentItem,
  FileAttachmentSettings,
} from '../types/form.ts';

export const CONTENT_ATTACHMENT_MAX_DATA_URL_LENGTH = 700_000;
export const CONTENT_ATTACHMENT_MAX_RAW_BYTES = 500 * 1024;
export const CONTENT_ATTACHMENT_MAX_FILES = 20;

export function isSafeHttpUrl(raw: unknown, maxLength = 2000): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLength || /[\u0000-\u001F\s]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidContentAttachmentUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (isSafeHttpUrl(trimmed)) return true;
  // Allow safe base64 data URLs for small uploaded files when external object storage is unavailable
  if (
    /^data:(application\/(pdf|vnd\.openxmlformats-officedocument\.[a-z0-9.-]+|vnd\.ms-excel|msword|zip)|text\/(plain|csv)|image\/(png|jpeg|jpg|webp|gif));base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed,
    )
  ) {
    return trimmed.length <= CONTENT_ATTACHMENT_MAX_DATA_URL_LENGTH;
  }
  return false;
}

export function extractDisplayHostname(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function extractFileNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const lastSegment = parsed.pathname.split('/').filter(Boolean).pop();
    if (!lastSegment) return '';
    return decodeURIComponent(lastSegment).slice(0, 180);
  } catch {
    return '';
  }
}

export function formatFileSizeLabel(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 100) / 100} MB`;
}

export function normalizeFileAttachmentItems(
  settings?: Partial<FileAttachmentSettings> | null,
): FileAttachmentItem[] {
  if (!settings) return [];

  if (Array.isArray(settings.files)) {
    return settings.files
      .filter(
        (item): item is FileAttachmentItem =>
          Boolean(
            item &&
              typeof item.fileUrl === 'string' &&
              item.fileUrl.trim().length > 0,
          ),
      )
      .slice(0, CONTENT_ATTACHMENT_MAX_FILES)
      .map((item, idx) => ({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `file_${idx}`,
        fileName: typeof item.fileName === 'string' ? item.fileName : '',
        fileUrl: item.fileUrl.trim(),
        ...(typeof item.fileSize === 'number' &&
        Number.isFinite(item.fileSize) &&
        item.fileSize > 0
          ? { fileSize: item.fileSize }
          : {}),
        ...(typeof item.contentType === 'string' && item.contentType.trim()
          ? { contentType: item.contentType.trim() }
          : {}),
      }));
  }

  const legacyUrl =
    typeof settings.fileUrl === 'string' ? settings.fileUrl.trim() : '';
  if (!legacyUrl) return [];

  return [
    {
      id: 'legacy_0',
      fileName:
        typeof settings.fileName === 'string' && settings.fileName.trim()
          ? settings.fileName.trim()
          : extractFileNameFromUrl(legacyUrl) || 'Lampiran File',
      fileUrl: legacyUrl,
      ...(typeof settings.fileSize === 'number' &&
      Number.isFinite(settings.fileSize) &&
      settings.fileSize > 0
        ? { fileSize: settings.fileSize }
        : {}),
      ...(typeof settings.contentType === 'string' &&
      settings.contentType.trim()
        ? { contentType: settings.contentType.trim() }
        : {}),
    },
  ];
}

export type ParsedVideoSource =
  | {
      kind: 'iframe';
      provider: 'YouTube' | 'Vimeo' | 'Google Drive' | 'TikTok';
      embedUrl: string;
      originalUrl: string;
    }
  | {
      kind: 'video';
      provider: 'Video Langsung';
      src: string;
      originalUrl: string;
    }
  | {
      kind: 'external';
      provider: string;
      originalUrl: string;
    };

export function parseVideoEmbedUrl(rawUrl: string): ParsedVideoSource | null {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!isSafeHttpUrl(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  // YouTube (watch, shorts, live, embed, youtu.be)
  if (host === 'youtu.be') {
    const id = path.split('/').filter(Boolean)[0] ?? '';
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return {
        kind: 'iframe',
        provider: 'YouTube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        originalUrl: trimmed,
      };
    }
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let id = '';
    if (path === '/watch') {
      id = parsed.searchParams.get('v') ?? '';
    } else if (
      path.startsWith('/shorts/') ||
      path.startsWith('/embed/') ||
      path.startsWith('/live/')
    ) {
      id = path.split('/').filter(Boolean)[1] ?? '';
    }
    if (/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return {
        kind: 'iframe',
        provider: 'YouTube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        originalUrl: trimmed,
      };
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = path.match(/\/(?:video\/)?(\d{5,15})/);
    if (match?.[1]) {
      return {
        kind: 'iframe',
        provider: 'Vimeo',
        embedUrl: `https://player.vimeo.com/video/${match[1]}`,
        originalUrl: trimmed,
      };
    }
  }

  // Google Drive file preview
  if (host === 'drive.google.com') {
    const fileMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
    const idParam = parsed.searchParams.get('id') ?? '';
    const driveId = fileMatch?.[1] ?? (/^[a-zA-Z0-9_-]{10,120}$/.test(idParam) ? idParam : '');
    if (driveId) {
      return {
        kind: 'iframe',
        provider: 'Google Drive',
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        originalUrl: trimmed,
      };
    }
  }

  // TikTok
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const match = path.match(/\/video\/(\d{6,30})/);
    if (match?.[1]) {
      return {
        kind: 'iframe',
        provider: 'TikTok',
        embedUrl: `https://www.tiktok.com/embed/v2/${match[1]}`,
        originalUrl: trimmed,
      };
    }
  }

  // Direct HTML5 video files
  if (/\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(trimmed)) {
    return {
      kind: 'video',
      provider: 'Video Langsung',
      src: trimmed,
      originalUrl: trimmed,
    };
  }

  return {
    kind: 'external',
    provider: host || 'Tautan Video',
    originalUrl: trimmed,
  };
}
