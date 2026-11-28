import { ExternalLink, X } from 'lucide-react';

interface SocialAccountConfirmModalProps {
  platform: string;
  username: string;
  accountUrl: string;
  onClose: () => void;
}

export function SocialAccountConfirmModal({
  platform,
  username,
  accountUrl,
  onClose,
}: SocialAccountConfirmModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="social-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3
              id="social-confirm-title"
              className="text-base font-semibold text-slate-900"
            >
              Konfirmasi Kunjungi Akun {platform}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Anda akan membuka tautan eksternal untuk akun @{username}.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
          <p className="text-xs font-medium text-slate-700">{platform} Account</p>
          <p className="text-sm font-semibold text-slate-900">@{username}</p>
          <p className="text-xs font-mono text-brand-600 truncate">{accountUrl}</p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Batal
          </button>
          <a
            href={accountUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
          >
            <span>Kunjungi Akun</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
