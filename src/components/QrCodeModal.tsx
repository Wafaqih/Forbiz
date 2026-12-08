import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileImage,
  Loader2,
  QrCode,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

export interface QrCodeModalTarget {
  url: string;
  title: string;
  category?: string;
  subtitle?: string;
  fileName?: string;
}

interface QrCodeModalProps {
  target: QrCodeModalTarget | null;
  onClose: () => void;
}

type QrColorPreset = 'ink' | 'brand';

const QR_COLOR_PRESETS: Record<
  QrColorPreset,
  { label: string; darkHex: string; dotClass: string }
> = {
  ink: {
    label: 'Hitam Klasik',
    darkHex: '#0f172a',
    dotClass: 'bg-slate-900',
  },
  brand: {
    label: 'Biru Forbuz',
    darkHex: '#0052d6',
    dotClass: 'bg-brand-700',
  },
};

function sanitizeFileSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'forbuz-qr';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        let clipped = word;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(`${clipped}…`);
        current = '';
      }
      if (lines.length === maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  return lines;
}

export function QrCodeModal({ target, onClose }: QrCodeModalProps) {
  const open = Boolean(target?.url);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(open, dialogRef, onClose);

  const [colorPreset, setColorPreset] = useState<QrColorPreset>('ink');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);

  useEffect(() => {
    if (!target?.url) {
      setQrDataUrl(null);
      setErrorMsg(null);
      return;
    }

    let active = true;
    setGenerating(true);
    setErrorMsg(null);
    setCopiedUrl(false);
    setCopiedImage(false);

    const darkHex = QR_COLOR_PRESETS[colorPreset].darkHex;

    void QRCode.toDataURL(target.url, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: darkHex,
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!active) return;
        setQrDataUrl(url);
      })
      .catch(() => {
        if (!active) return;
        setQrDataUrl(null);
        setErrorMsg('Gagal membuat QR Code untuk tautan ini.');
      })
      .finally(() => {
        if (active) setGenerating(false);
      });

    return () => {
      active = false;
    };
  }, [target?.url, colorPreset]);

  if (!open || !target) return null;

  const baseFileName = sanitizeFileSlug(target.fileName ?? target.title);
  const canCopyImageToClipboard =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write) &&
    typeof ClipboardItem !== 'undefined';

  const handleCopyUrl = async () => {
    setErrorMsg(null);
    try {
      await navigator.clipboard.writeText(target.url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setErrorMsg('Gagal menyalin tautan ke clipboard.');
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${baseFileName}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPosterCard = async () => {
    if (!target.url || downloadingCard) return;
    setDownloadingCard(true);
    setErrorMsg(null);
    try {
      const darkHex = QR_COLOR_PRESETS[colorPreset].darkHex;
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, target.url, {
        width: 520,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: darkHex,
          light: '#ffffff',
        },
      });

      const width = 900;
      const height = 1140;
      const cardCanvas = document.createElement('canvas');
      cardCanvas.width = width;
      cardCanvas.height = height;
      const ctx = cardCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas tidak tersedia di browser.');
      }

      // Soft neutral canvas background
      ctx.fillStyle = '#f3f7ff';
      ctx.fillRect(0, 0, width, height);

      // Outer white card
      const pad = 56;
      const cardX = pad;
      const cardY = pad;
      const cardW = width - pad * 2;
      const cardH = height - pad * 2;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();

      drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();

      // Top accent bar inside card
      ctx.save();
      drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
      ctx.clip();
      ctx.fillStyle = colorPreset === 'brand' ? '#0063ff' : '#0f172a';
      ctx.fillRect(cardX, cardY, cardW, 12);
      ctx.restore();

      const centerX = width / 2;
      let cursorY = cardY + 76;

      // Category kicker
      const categoryLabel = (target.category || 'Forbuz').trim();
      ctx.font = '600 22px "Plus Jakarta Sans", "DM Sans", sans-serif';
      ctx.fillStyle = '#0063ff';
      ctx.textAlign = 'center';
      ctx.fillText(categoryLabel, centerX, cursorY);
      cursorY += 48;

      // Main Title
      ctx.font = '700 38px "Plus Jakarta Sans", "DM Sans", sans-serif';
      ctx.fillStyle = '#0f172a';
      const titleLines = wrapCanvasText(ctx, target.title, cardW - 112, 2);
      for (const line of titleLines) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += 48;
      }

      if (target.subtitle?.trim()) {
        cursorY += 4;
        ctx.font = '400 22px "DM Sans", sans-serif';
        ctx.fillStyle = '#64748b';
        const subLines = wrapCanvasText(ctx, target.subtitle.trim(), cardW - 128, 2);
        for (const line of subLines) {
          ctx.fillText(line, centerX, cursorY);
          cursorY += 32;
        }
      }

      // QR frame
      const qrBoxSize = 540;
      const qrBoxX = centerX - qrBoxSize / 2;
      const qrBoxY = Math.max(cursorY + 24, 330);

      drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#e2e8f0';
      ctx.stroke();

      ctx.drawImage(qrCanvas, qrBoxX + 10, qrBoxY + 10, qrBoxSize - 20, qrBoxSize - 20);

      // Instruction text below QR
      const footerTopY = qrBoxY + qrBoxSize + 52;
      ctx.font = '600 24px "Plus Jakarta Sans", "DM Sans", sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText('Arahkan kamera untuk memindai QR Code', centerX, footerTopY);

      // URL preview
      ctx.font = '500 18px "JetBrains Mono", monospace';
      ctx.fillStyle = '#64748b';
      const urlLines = wrapCanvasText(ctx, target.url, cardW - 120, 1);
      if (urlLines[0]) {
        ctx.fillText(urlLines[0], centerX, footerTopY + 38);
      }

      // Quiet footer mark
      ctx.font = '600 18px "Plus Jakarta Sans", "DM Sans", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Forbuz · Work Smarter, Manage Better', centerX, cardY + cardH - 36);

      const dataUrl = cardCanvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${baseFileName}-kartu-qr.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setErrorMsg('Gagal membuat gambar kartu QR siap cetak.');
    } finally {
      setDownloadingCard(false);
    }
  };

  const handleCopyQrImage = async () => {
    if (!qrDataUrl || !canCopyImageToClipboard) return;
    setErrorMsg(null);
    try {
      const response = await fetch(qrDataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImage(true);
      window.setTimeout(() => setCopiedImage(false), 2000);
    } catch {
      setErrorMsg('Browser membatasi salin gambar ke clipboard. Gunakan Unduh PNG.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/45 fb-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md bg-white border border-slate-200 rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.16)] overflow-hidden fb-modal-panel focus:outline-none"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="qr-modal-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                QR Code Tautan
              </h2>
              {target.category && (
                <p className="text-xs text-slate-500 truncate">{target.category}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog QR Code"
            className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Target summary + QR Preview */}
          <div className="text-center space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                {target.title}
              </p>
              {target.subtitle && (
                <p className="text-xs text-slate-500 line-clamp-1">{target.subtitle}</p>
              )}
            </div>

            {/* Always crisp white quiet-zone box so QR scans cleanly in light & dark mode */}
            <div className="inline-flex items-center justify-center p-4 bg-white border border-slate-200 rounded-2xl shadow-2xs">
              {generating ? (
                <div className="w-52 h-52 flex flex-col items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
                  <span className="text-xs">Membuat QR Code...</span>
                </div>
              ) : qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code untuk ${target.title}`}
                  className="w-52 h-52 block select-none"
                />
              ) : (
                <div className="w-52 h-52 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <QrCode className="w-8 h-8" />
                  <span className="text-xs">QR Code tidak tersedia</span>
                </div>
              )}
            </div>

            {/* Color preset segmented control */}
            <div className="flex items-center justify-center">
              <div
                role="group"
                aria-label="Warna QR Code"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl"
              >
                {(Object.keys(QR_COLOR_PRESETS) as QrColorPreset[]).map((key) => {
                  const preset = QR_COLOR_PRESETS[key];
                  const isActive = colorPreset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setColorPreset(key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2.5 h-2.5 rounded-full ${preset.dotClass}`}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* URL Copy Bar */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={target.url}
              aria-label="Tautan QR Code"
              className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-xl"
            />
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin</span>
                </>
              )}
            </button>
          </div>

          {/* Download & Copy Actions */}
          <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              disabled={!qrDataUrl || generating}
              onClick={handleDownloadQrPng}
              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Unduh PNG</span>
            </button>

            <button
              type="button"
              disabled={!qrDataUrl || generating || downloadingCard}
              onClick={() => void handleDownloadPosterCard()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              {downloadingCard ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileImage className="w-4 h-4" />
              )}
              <span>Kartu Siap Cetak</span>
            </button>

            {canCopyImageToClipboard && (
              <button
                type="button"
                disabled={!qrDataUrl || generating}
                onClick={() => void handleCopyQrImage()}
                title="Salin gambar QR Code"
                aria-label="Salin gambar QR Code"
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedImage ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span className="sm:hidden">Salin Gambar QR</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
