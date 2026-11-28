import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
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
  formatTakeDurationLabel,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import type { TakeItemList } from '@/src/types/form';
import type { UserProfile } from '@/src/types/user';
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');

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

  const executeCreate = async (creator: UserProfile) => {
    if (creating) return;
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && lists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Aktifkan ${PLAN_DEFINITIONS[nextTier].name} untuk membuat lebih banyak daftar.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setCreating(true);
    setErrorMessage(null);
    try {
      const listId = await createTakeItemList(creator.uid, creator.name);
      navigate(`/take-items/${listId}/edit`);
    } catch {
      setErrorMessage('Gagal membuat daftar item baru.');
      setCreating(false);
    }
  };

  const handleCreate = async () => {
    if (creating) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk membuat daftar item.',
        (freshProfile) => {
          void executeCreate(freshProfile);
        },
      );
      return;
    }
    await executeCreate(profile);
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Item
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola daftar item yang dapat diambil secara mandiri dan dipantau live di Live Sheet.
          </p>
        </div>

        <button
          type="button"
          disabled={creating}
          onClick={() => void handleCreate()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          {creating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Plus className="w-4 h-4" />
          )}
          Buat Item
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl"
        >
          {errorMessage}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center">
          <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
        </div>
      ) : lists.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center max-w-md mx-auto">
          <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-3">
            <Layers className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-900">
            Belum ada daftar item
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Buat daftar item pertama Anda, lalu hubungkan ke formulir yang membutuhkan pengambilan item.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {lists.map((list) => {
            const isConfirming = confirmDeleteId === list.id;
            const isDeleting = deletingId === list.id;

            return (
              <div
                key={list.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <Link
                    to={`/take-items/${list.id}/edit`}
                    className="text-sm font-semibold text-slate-900 hover:text-brand-600 transition-colors block truncate"
                  >
                    {list.title}
                  </Link>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      Durasi tahan: {formatTakeDurationLabel(list.reservationDurationMinutes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Diubah {formatIndonesianDate(list.updatedAt ?? list.createdAt)}
                    </span>
                  </div>
                </div>

                {isConfirming ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-600">Hapus daftar ini?</span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleDelete(list.id)}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      {isDeleting ? 'Menghapus...' : 'Hapus'}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Link
                      to={`/take-items/${list.id}/edit`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleCopyLink(list.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                    >
                      {copiedId === list.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Salin Tautan
                        </>
                      )}
                    </button>

                    <Link
                      to={`/take/${list.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka
                    </Link>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(list.id)}
                      aria-label={`Hapus ${list.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />
    </div>
  );
}
