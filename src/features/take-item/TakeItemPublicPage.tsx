import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Layers,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  formatTakeDurationLabel,
  isTakeItemAvailableAt,
  isTakeItemTakenByUser,
  releaseTakeItem,
  subscribeTakeItemList,
  subscribeTakeItems,
  takeItemFromList,
} from '@/src/services/takeItemService';
import type { TakeItem, TakeItemList } from '@/src/types/form';
import type { UserProfile } from '@/src/types/user';

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TakeItemPublicPage() {
  const { listId } = useParams<{ listId: string }>();
  const [searchParams] = useSearchParams();
  const { profile, openAuthPrompt } = useAuth();

  const rawReturnTo = searchParams.get('returnTo') ?? '';
  const safeReturnTo =
    rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//')
      ? rawReturnTo
      : null;

  const [list, setList] = useState<TakeItemList | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [items, setItems] = useState<TakeItem[]>([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!listId) return;

    const unsubList = subscribeTakeItemList(
      listId,
      (next) => {
        setList(next);
        setListLoaded(true);
      },
      undefined,
      undefined,
      true,
    );

    const unsubItems = subscribeTakeItems(
      listId,
      (next) => {
        setItems(next);
        setItemsLoaded(true);
      },
      undefined,
      undefined,
      true,
    );

    return () => {
      unsubList();
      unsubItems();
    };
  }, [listId]);

  useEffect(() => {
    const hasTimedHold = items.some(
      (i) => i.status === 'reserved' && i.takenUntil !== null,
    );
    if (!hasTimedHold) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [items]);

  const executeTake = async (item: TakeItem, taker: UserProfile) => {
    if (!listId || busyItemId) return;
    setActionError(null);
    setBusyItemId(item.id);
    try {
      await takeItemFromList({
        listId,
        itemId: item.id,
        userId: taker.uid,
        userName: taker.name,
      });
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Item tidak dapat diambil. Silakan coba item lain.',
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleTake = async (item: TakeItem) => {
    if (!listId || busyItemId) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk mengambil item ini. Nama tampilan Anda akan dicatat sebagai pengambil.',
        (freshProfile) => {
          void executeTake(item, freshProfile);
        },
      );
      return;
    }
    await executeTake(item, profile);
  };

  const handleRelease = async (item: TakeItem) => {
    if (!listId || !profile || busyItemId) return;
    setActionError(null);
    setBusyItemId(item.id);
    try {
      await releaseTakeItem({
        listId,
        itemId: item.id,
        userId: profile.uid,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal melepas item.',
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCopyLabel = async (item: TakeItem) => {
    try {
      await navigator.clipboard.writeText(item.label);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const myTakenCount = profile
    ? items.filter((item) => isTakeItemTakenByUser(item, profile.uid, nowMs)).length
    : 0;
  const availableCount = items.filter((item) =>
    isTakeItemAvailableAt(item, nowMs),
  ).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-14 flex items-center justify-between">
        <Link
          to="/"
          className="flex items-center"
        >
          <img
            src="/assets/logo/Forbiz-logo-new.png"
            alt="Forbiz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        <div className="flex items-center gap-4">
          {safeReturnTo ? (
            <Link
              to={safeReturnTo}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Formulir
            </Link>
          ) : profile ? (
            <Link
              to="/"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              Ke Dashboard
            </Link>
          ) : (
            <button
              type="button"
              onClick={() =>
                openAuthPrompt('Masuk atau daftar untuk menggunakan akun Forbiz Anda.')
              }
              className="text-sm font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap"
            >
              Masuk
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 sm:py-10 space-y-5">
        {!listLoaded || !itemsLoaded ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat daftar item...</p>
          </div>
        ) : !list ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              Daftar item tidak ditemukan
            </p>
            <p className="mt-1 text-sm text-slate-600 mb-5">
              Tautan tidak valid atau daftar telah dihapus oleh pemiliknya.
            </p>
            <Link
              to={safeReturnTo ?? '/'}
              className="inline-block px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              {safeReturnTo ? 'Kembali ke Formulir' : 'Kembali ke Dashboard'}
            </Link>
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-brand-600">
                <Layers className="w-3.5 h-3.5" />
                <span>Item</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {list.title}
              </h1>
              {list.description && (
                <p className="text-sm text-slate-600 whitespace-pre-line">
                  <LinkifiedText text={list.description} />
                </p>
              )}

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Oleh <strong className="text-slate-800">{list.ownerName}</strong>
                  {' · '}
                  Durasi tahan:{' '}
                  {formatTakeDurationLabel(list.reservationDurationMinutes)}
                </span>
                <span className="font-mono tabular-nums">
                  {availableCount}/{items.length} tersedia
                  {myTakenCount > 0 ? ` · ${myTakenCount} Anda ambil` : ''}
                </span>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {items.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                Belum ada item pada daftar ini.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const isMine = profile
                    ? isTakeItemTakenByUser(item, profile.uid, nowMs)
                    : false;
                  const isAvailable = isTakeItemAvailableAt(item, nowMs);
                  const isClaimed = item.status === 'claimed';
                  const isBusy = busyItemId === item.id;
                  const remainingMs =
                    item.takenUntil !== null
                      ? Math.max(0, item.takenUntil.toMillis() - nowMs)
                      : null;

                  return (
                    <div
                      key={item.id}
                      className={`px-4 py-3 flex items-center justify-between gap-3 ${
                        isMine ? 'bg-brand-50/50' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 text-xs font-mono tabular-nums text-slate-400 shrink-0 text-right">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 break-words">
                            {item.label}
                          </p>
                          {isMine && (
                            <p className="text-xs text-brand-600 mt-0.5 flex items-center gap-1">
                              <span>Diambil oleh Anda</span>
                              {remainingMs !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <Clock className="w-3 h-3" />
                                  <span className="font-mono tabular-nums">
                                    {formatCountdown(remainingMs)}
                                  </span>
                                </>
                              )}
                            </p>
                          )}
                          {!isMine && !isAvailable && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              Diambil · {item.takenByName ?? 'Pengguna lain'}
                              {!isClaimed && remainingMs !== null && (
                                <span className="ml-1 font-mono tabular-nums">
                                  ({formatCountdown(remainingMs)})
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isMine ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopyLabel(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                            >
                              {copiedId === item.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  Tersalin
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  Salin
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRelease(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Lepas
                            </button>
                          </>
                        ) : isAvailable ? (
                          <button
                            type="button"
                            disabled={Boolean(busyItemId)}
                            onClick={() => void handleTake(item)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg cursor-pointer"
                          >
                            {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            Ambil
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Diambil</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
