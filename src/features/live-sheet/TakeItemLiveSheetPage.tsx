import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  QrCode,
  UserCheck,
  Users,
} from 'lucide-react';
import { QrCodeModal } from '@/src/components/QrCodeModal';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { TakeItemStatusView } from '@/src/features/live-sheet/TakeItemStatusView';
import { subscribeTakeItemList } from '@/src/services/takeItemService';
import type { TakeItemList } from '@/src/types/form';
import { buildShareUrl } from '@/src/utils/shareUrl';

export function TakeItemLiveSheetPage() {
  const { listId } = useParams<{ listId: string }>();
  const location = useLocation();
  const fromSheets = Boolean(
    (location.state as { fromSheets?: boolean } | null)?.fromSheets,
  );
  const { profile } = useAuth();

  const [list, setList] = useState<TakeItemList | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!listId || !profileUid) {
      setList(null);
      setListLoaded(false);
      return;
    }

    const unsub = subscribeTakeItemList(listId, (next) => {
      setList(next);
      setListLoaded(true);
    });

    return () => {
      unsub();
    };
  }, [listId, profileUid]);

  const handleCopyPublicLink = async () => {
    if (!list) return;
    try {
      await navigator.clipboard.writeText(buildShareUrl(`/take/${list.id}`));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8 fb-panel-enter">
        <AuthFormCard reason="Masuk ke Forbuz untuk mengakses Live Sheet Item." />
      </div>
    );
  }

  if (!listLoaded) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 fb-panel-enter">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat Live Sheet Item...</p>
      </div>
    );
  }

  if (!list || list.ownerId !== profile.uid) {
    return (
      <div className="fb-finance-surface border border-slate-200/80 rounded-2xl p-8 text-center max-w-md mx-auto space-y-4 fb-panel-enter">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto">
          <Layers className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="text-base font-semibold text-slate-900">
            Akses Live Sheet Ditolak
          </p>
          <p className="text-sm text-slate-600">
            Hanya pemilik daftar item yang dapat melihat ringkasan Live Sheet ini.
          </p>
        </div>
        <div>
          <Link
            to="/take-items"
            className="inline-flex items-center justify-center min-h-10 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors"
          >
            Kembali ke Daftar Item
          </Link>
        </div>
      </div>
    );
  }

  const isMulti = list.listMode === 'multi_claim';

  return (
    <div className="space-y-5 sm:space-y-6 fb-panel-enter">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="min-w-0">
          <Link
            to={fromSheets ? '/sheets' : '/take-items'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors mb-3"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {fromSheets ? 'Sheet' : 'Daftar Item'}
          </Link>

          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                {list.title}
              </h1>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                <span className="font-medium text-slate-600">Live Sheet Item</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  {isMulti ? (
                    <Users className="w-3.5 h-3.5 text-brand-600" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5 text-brand-600" />
                  )}
                  <span>{isMulti ? 'Mode Multi-Klaim / Stok' : 'Mode Eksklusif'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Link
            to={`/take-items/${list.id}/edit`}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl shadow-xs transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Item</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleCopyPublicLink()}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Tautan Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Tautan</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR Code</span>
          </button>

          <Link
            to={`/take/${list.id}`}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-all active:scale-[0.98] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Halaman Item</span>
          </Link>
        </div>
      </header>

      <TakeItemStatusView listId={list.id} allowExport />

      <QrCodeModal
        target={
          qrModalOpen
            ? {
                url: buildShareUrl(`/take/${list.id}`),
                title: list.title,
                category: 'Daftar Item Forbuz',
                subtitle: list.description?.trim() || undefined,
              }
            : null
        }
        onClose={() => setQrModalOpen(false)}
      />
    </div>
  );
}
