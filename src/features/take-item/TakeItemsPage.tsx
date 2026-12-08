import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  Plus,
  QrCode,
  Table2,
  Trash2,
} from 'lucide-react';
import { QrCodeModal, type QrCodeModalTarget } from '@/src/components/QrCodeModal';
import {
  CreateTakeItemModal,
  type TakeItemListMode,
} from '@/src/features/take-item/CreateTakeItemModal';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  createTakeItemList,
  deleteTakeItemListWithItems,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import type { TakeItemList } from '@/src/types/form';
import type { UserProfile } from '@/src/types/user';
import { ApiError } from '@/src/utils/apiClient';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';

export function TakeItemsPage() {
  const { profile, entitlement, openAuthPrompt } = useAuth();
  const navigate = useNavigate();

  const [lists, setLists] = useState<TakeItemList[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<QrCodeModalTarget | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');
  const [modeModalOpen, setModeModalOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<TakeItemListMode>('exclusive');
  const [modeModalError, setModeModalError] = useState<string | null>(null);
  const [pendingCreator, setPendingCreator] = useState<UserProfile | null>(null);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setLists([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeUserTakeItemLists(profileUid, (nextLists) => {
      setLists(nextLists);
      setLoading(false);
    });
    return () => unsub();
  }, [profileUid]);

  const executeCreate = async (
    creator: UserProfile,
    mode: 'exclusive' | 'multi_claim',
  ) => {
    if (creating) return;
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && lists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setModeModalOpen(false);
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Tambah +3 Daftar Item lewat Ketengan atau aktifkan ${PLAN_DEFINITIONS[nextTier].name}.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setCreating(true);
    setErrorMessage(null);
    setModeModalError(null);
    try {
      const listId = await createTakeItemList(
        creator.uid,
        creator.name,
        undefined,
        mode,
      );
      setModeModalOpen(false);
      navigate(`/take-items/${listId}/edit`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
        setUpgradeInitialTier(nextTier);
        setUpgradeReason(
          error.message || 'Batas daftar item pada paket Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        setModeModalOpen(false);
      } else {
        setModeModalError(
          error instanceof Error
            ? error.message
            : 'Gagal membuat daftar item baru.',
        );
      }
      setCreating(false);
    }
  };

  const openModeModalForUser = (creator: UserProfile) => {
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && lists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Tambah +3 Daftar Item lewat Ketengan atau aktifkan ${PLAN_DEFINITIONS[nextTier].name}.`,
      );
      setUpgradeModalOpen(true);
      return;
    }
    setPendingCreator(creator);
    setSelectedMode('exclusive');
    setModeModalError(null);
    setModeModalOpen(true);
  };

  const handleCreate = () => {
    if (creating) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk membuat daftar item.',
        (freshProfile) => {
          openModeModalForUser(freshProfile);
        },
      );
      return;
    }
    openModeModalForUser(profile);
  };

  const handleDelete = async (listId: string) => {
    setDeletingId(listId);
    setErrorMessage(null);
    try {
      await deleteTakeItemListWithItems(listId);
      setConfirmDeleteId(null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Gagal menghapus daftar item.',
      );
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyLink = async (listId: string) => {
    const url = buildShareUrl(`/take/${listId}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(listId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <>
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      {/* Ambient soft-blue decorative curves behind content */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
      >
        <path
          fill="currentColor"
          d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
        />
      </svg>

      <div className="max-w-5xl mx-auto relative z-10 space-y-7 fb-panel-enter">
        {/* Hero Intro */}
        <header className="flex items-start justify-between gap-6">
          <div className="min-w-0 max-w-xl">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
                <Layers className="w-6 h-6" />
              </div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Item
              </h1>
            </div>
            <p className="mt-3 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Kelola daftar item yang dapat diambil secara mandiri dan dipantau live di Live Sheet.
            </p>
          </div>

          {/* Subtle geometric accent matching Finance hero proportion on wider screens */}
          <div
            aria-hidden="true"
            className="hidden sm:flex items-center justify-center relative w-28 h-24 shrink-0 pointer-events-none select-none"
          >
            <div className="absolute inset-0 rounded-full bg-brand-200/40 dark:bg-brand-500/15 blur-xl" />
            <div className="relative w-20 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 shadow-lg shadow-brand-600/25 -rotate-6 flex items-center justify-center border border-white/30">
              <div className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center text-white">
                <Layers className="w-5 h-5" />
              </div>
            </div>
          </div>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3.5 text-xs sm:text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {loading ? (
          <div className="space-y-5" aria-label="Memuat daftar item">
            <div className="h-40 rounded-[26px] bg-brand-100/70 border border-brand-200/60 animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="fb-finance-surface rounded-3xl border border-slate-200/80 p-5 space-y-4"
                >
                  <div className="space-y-2">
                    <div className="h-5 w-44 bg-slate-100 rounded-lg animate-pulse" />
                    <div className="h-3.5 w-32 bg-slate-100 rounded animate-pulse" />
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div className="h-8 w-20 bg-slate-100 rounded-full animate-pulse" />
                    <div className="h-8 w-24 bg-slate-100 rounded-full animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : lists.length === 0 ? (
          <div className="fb-finance-surface rounded-[28px] border border-slate-200/80 p-7 sm:p-11 text-center space-y-5">
            <div className="w-14 h-14 bg-brand-50 border border-brand-100 text-brand-600 rounded-2xl flex items-center justify-center mx-auto shadow-xs">
              <Layers className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Belum ada daftar item
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                Buat daftar item pertama Anda, lalu hubungkan ke formulir yang membutuhkan pengambilan item.
              </p>
            </div>
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreate()}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-6 py-2.5 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                {creating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>Buat Item</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Dominant Blue Gradient Highlight Card */}
            <section className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 320 220"
                className="pointer-events-none select-none absolute -right-4 -bottom-6 w-56 sm:w-72 h-auto text-white opacity-[0.09]"
              >
                <circle cx="210" cy="140" r="110" fill="currentColor" />
                <circle cx="135" cy="165" r="72" fill="currentColor" />
              </svg>

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
                <div className="min-w-0 space-y-3">
                  <div className="inline-flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                      <Layers className="w-5 h-5 text-white" />
                    </span>
                    <span className="text-sm font-semibold text-white/95">
                      Ringkasan Daftar Item
                    </span>
                  </div>

                  <div>
                    <p className="text-3xl sm:text-[40px] leading-tight font-bold font-display tracking-tight tabular-nums text-white">
                      {lists.length} Daftar Item
                    </p>
                    <p className="mt-1.5 text-xs sm:text-sm text-blue-50/90 leading-relaxed">
                      Siap dibagikan ke responden dan dipantau langsung di Live Sheet.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => void handleCreate()}
                    className="fb-highlight-pill-cta inline-flex items-center justify-center gap-1.5 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {creating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>Buat Item</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Take Item Lists Grid */}
            <section className="space-y-3.5">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                  Daftar Item Saya
                </h2>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  ({lists.length})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {lists.map((list) => {
                  const isConfirming = confirmDeleteId === list.id;
                  const isDeleting = deletingId === list.id;

                  return (
                    <div
                      key={list.id}
                      className="fb-finance-surface rounded-3xl border border-slate-200/80 hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none flex flex-col justify-between"
                    >
                      <Link
                        to={`/take-items/${list.id}/edit`}
                        className="block p-5 sm:p-6 pb-4 space-y-2 flex-1 group"
                      >
                        <h3 className="text-base font-semibold text-slate-900 group-hover:text-brand-700 transition-colors line-clamp-1">
                          {list.title}
                        </h3>
                        {list.description?.trim() && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {list.description.trim()}
                          </p>
                        )}
                        <p className="text-xs text-slate-500 font-mono tabular-nums pt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {list.listMode === 'multi_claim'
                              ? 'Multi-Klaim'
                              : 'Eksklusif'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Diubah{' '}
                            {formatIndonesianDate(list.updatedAt ?? list.createdAt)}
                          </span>
                        </p>
                      </Link>

                      <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                        {isConfirming ? (
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-red-700">
                              Hapus daftar ini?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => void handleDelete(list.id)}
                                className="min-h-9 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-full cursor-pointer transition-colors"
                              >
                                {isDeleting ? 'Menghapus...' : 'Hapus'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Link
                                to={`/take-items/${list.id}/edit`}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </Link>

                              <Link
                                to={`/take-items/${list.id}/sheet`}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors whitespace-nowrap"
                              >
                                <Table2 className="w-3.5 h-3.5" />
                                <span>Live Sheet</span>
                              </Link>

                              <button
                                type="button"
                                onClick={() => void handleCopyLink(list.id)}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {copiedId === list.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Tersalin</span>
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
                                onClick={() =>
                                  setQrTarget({
                                    url: buildShareUrl(`/take/${list.id}`),
                                    title: list.title,
                                    category: 'Daftar Item Forbuz',
                                    subtitle: list.description?.trim() || undefined,
                                  })
                                }
                                aria-label={`QR Code ${list.title}`}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>QR</span>
                              </button>

                              <Link
                                to={`/take/${list.id}`}
                                className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Buka</span>
                              </Link>
                            </div>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(list.id)}
                              aria-label={`Hapus ${list.title}`}
                              className="inline-flex items-center justify-center min-w-9 min-h-9 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        <CreateTakeItemModal
          open={modeModalOpen}
          selectedMode={selectedMode}
          creating={creating}
          errorMessage={modeModalError}
          onSelectMode={(mode) => {
            setSelectedMode(mode);
            if (modeModalError) setModeModalError(null);
          }}
          onClose={() => {
            if (!creating) {
              setModeModalError(null);
              setModeModalOpen(false);
            }
          }}
          onConfirm={() => {
            const creator = pendingCreator ?? profile;
            if (creator) {
              void executeCreate(creator, selectedMode);
            }
          }}
        />
      </div>
    </div>

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        initialTab="payg"
        initialPaygItem="extra_take_items_3"
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />

      <QrCodeModal target={qrTarget} onClose={() => setQrTarget(null)} />
    </>
  );
}
