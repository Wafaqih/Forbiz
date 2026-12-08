import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Layers,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  claimMultiTakeItem,
  isTakeItemAvailableAt,
  isTakeItemTakenByUser,
  releaseMultiTakeItem,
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
  const linkedFormId = safeReturnTo?.match(/^\/f\/([a-zA-Z0-9_-]+)/)?.[1] ?? null;

  const [list, setList] = useState<TakeItemList | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [items, setItems] = useState<TakeItem[]>([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [takeFeedback, setTakeFeedback] = useState<{
    message: string;
    formId?: string;
  } | null>(null);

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

  useEffect(() => {
    if (!takeFeedback) return;
    const delayMs = safeReturnTo || takeFeedback.formId ? 6000 : 3200;
    const timer = window.setTimeout(() => {
      setTakeFeedback(null);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [takeFeedback, safeReturnTo]);

  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(() => {
      setActionError(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [actionError]);

  const executeTake = async (item: TakeItem, taker: UserProfile) => {
    if (!listId || busyItemId) return;
    setActionError(null);
    setTakeFeedback(null);
    setBusyItemId(item.id);
    try {
      const updatedTargets = await takeItemFromList({
        listId,
        itemId: item.id,
        userId: taker.uid,
        userName: taker.name,
        formId: linkedFormId,
      });
      if (updatedTargets.length > 0) {
        const primary =
          (linkedFormId
            ? updatedTargets.find((t) => t.formId === linkedFormId)
            : undefined) ?? updatedTargets[0];
        const feedbackMessage =
          primary.action === 'created'
            ? `Item "${item.label}" berhasil diambil · Target pengisian "${primary.formTitle}" dibuat (${primary.targetQuantity}).`
            : primary.action === 'incremented'
              ? `Item "${item.label}" berhasil diambil · Target pengisian "${primary.formTitle}" bertambah menjadi ${primary.targetQuantity}.`
              : `Item "${item.label}" berhasil diambil · Target pengisian "${primary.formTitle}" disesuaikan menjadi ${primary.targetQuantity}.`;
        setTakeFeedback({
          message: feedbackMessage,
          formId: primary.formId,
        });
      }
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
    setTakeFeedback(null);
    setBusyItemId(item.id);
    try {
      const updatedTargets = await releaseTakeItem({
        listId,
        itemId: item.id,
        userId: profile.uid,
      });
      if (updatedTargets.length > 0) {
        const primary =
          (linkedFormId
            ? updatedTargets.find((t) => t.formId === linkedFormId)
            : undefined) ?? updatedTargets[0];
        setTakeFeedback({
          message:
            primary.action === 'cancelled'
              ? `Item "${item.label}" dilepas · Target pengisian "${primary.formTitle}" dibatalkan karena tidak ada item tersisa.`
              : `Item "${item.label}" dilepas · Target pengisian "${primary.formTitle}" disesuaikan menjadi ${primary.targetQuantity}.`,
          formId: primary.formId,
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal melepas item.',
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});

  const executeClaimMulti = async (
    item: TakeItem,
    qty: number,
    taker: UserProfile,
  ) => {
    if (!listId || busyItemId) return;
    setActionError(null);
    setBusyItemId(item.id);
    try {
      await claimMultiTakeItem({
        listId,
        itemId: item.id,
        userId: taker.uid,
        userName: taker.name,
        quantity: qty,
      });
      setItems((prev) =>
        prev.map((row) => {
          if (row.id !== item.id) return row;
          const others = (row.claims ?? []).filter(
            (c) => c.userId !== taker.uid,
          );
          const nextClaims =
            qty > 0
              ? [
                  ...others,
                  {
                    userId: taker.uid,
                    userName: taker.name,
                    quantity: qty,
                    claimedAt: new Date().toISOString(),
                  },
                ]
              : others;
          return { ...row, claims: nextClaims };
        }),
      );
      setDraftInputs((prev) => {
        if (!(item.id in prev)) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setTakeFeedback({
        message:
          qty === 0
            ? `Klaim "${item.label}" dilepas.`
            : `${qty} unit "${item.label}" tersimpan.`,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal menyimpan klaim item.',
      );
    } finally {
      setBusyItemId(null);
    }
  };

  const submitClaimMulti = async (item: TakeItem, qty: number) => {
    if (!listId || busyItemId) return;
    const normalizedQty = Math.max(0, Math.floor(qty));
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk mengklaim item ini.',
        (freshProfile) => {
          void executeClaimMulti(item, normalizedQty, freshProfile);
        },
      );
      return;
    }
    await executeClaimMulti(item, normalizedQty, profile);
  };

  const handleReleaseMulti = async (item: TakeItem) => {
    if (!listId || !profile || busyItemId) return;
    setActionError(null);
    setBusyItemId(item.id);
    try {
      await releaseMultiTakeItem({
        listId,
        itemId: item.id,
      });
      setItems((prev) =>
        prev.map((row) => {
          if (row.id !== item.id) return row;
          return {
            ...row,
            claims: (row.claims ?? []).filter((c) => c.userId !== profile.uid),
          };
        }),
      );
      setDraftInputs((prev) => {
        if (!(item.id in prev)) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setTakeFeedback({
        message: `Klaim "${item.label}" dilepas.`,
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

  const isMultiList = list?.listMode === 'multi_claim';
  const myTakenCount = profile
    ? items.filter((item) =>
        isMultiList
          ? (item.claims ?? []).some(
              (c) => c.userId === profile.uid && c.quantity > 0,
            )
          : isTakeItemTakenByUser(item, profile.uid, nowMs),
      ).length
    : 0;
  const availableCount = items.filter((item) => {
    if (isMultiList) {
      const totalClaimed = (item.claims ?? []).reduce(
        (sum, c) => sum + c.quantity,
        0,
      );
      return item.totalStock === null || totalClaimed < item.totalStock;
    }
    return isTakeItemAvailableAt(item, nowMs);
  }).length;

  return (
    <div className="min-h-screen fb-finance-canvas relative overflow-x-clip">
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

      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm border-b border-slate-200/80 px-4 sm:px-8 h-14 flex items-center justify-between">
        <Link
          to="/"
          className="flex items-center"
        >
          <img
            src="/assets/logo/Forbuz-logo-new.png"
            alt="Forbuz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        <div className="flex items-center gap-3">
          {safeReturnTo ? (
            <Link
              to={safeReturnTo}
              className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Formulir</span>
            </Link>
          ) : profile ? (
            <Link
              to="/"
              className="inline-flex items-center min-h-9 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100/80 hover:bg-slate-200/80 rounded-full transition-colors whitespace-nowrap"
            >
              Ke Dashboard
            </Link>
          ) : (
            <button
              type="button"
              onClick={() =>
                openAuthPrompt('Masuk atau daftar untuk menggunakan akun Forbuz Anda.')
              }
              className="inline-flex items-center min-h-9 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              Masuk
            </button>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto relative z-10 px-4 pt-8 pb-24 sm:pt-10 sm:pb-24 space-y-5 fb-panel-enter">
        {!listLoaded || !itemsLoaded ? (
          <div className="space-y-4" aria-label="Memuat daftar item">
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 space-y-3">
              <div className="h-7 w-56 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
            </div>
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 space-y-3">
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-2xl animate-pulse" />
            </div>
          </div>
        ) : !list ? (
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto">
              <Layers className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <p className="text-base font-semibold text-slate-900">
                Daftar item tidak ditemukan
              </p>
              <p className="text-sm text-slate-600">
                Tautan tidak valid atau daftar telah dihapus oleh pemiliknya.
              </p>
            </div>
            <div>
              <Link
                to={safeReturnTo ?? '/'}
                className="inline-flex items-center justify-center min-h-11 sm:min-h-9 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98]"
              >
                {safeReturnTo ? 'Kembali ke Formulir' : 'Kembali ke Dashboard'}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-3.5">
              <div className="flex items-start gap-3.5">
                <span className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Layers className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
                    {list.title}
                  </h1>
                  {list.description && (
                    <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                      <LinkifiedText text={list.description} />
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  {list.listMode === 'multi_claim' ? (
                    <Users className="w-3.5 h-3.5 text-brand-600" />
                  ) : (
                    <UserCheck className="w-3.5 h-3.5 text-brand-600" />
                  )}
                  <span>
                    {list.listMode === 'multi_claim' ? 'Multi-Klaim' : 'Eksklusif'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Oleh <strong className="text-slate-800">{list.ownerName}</strong>
                  </span>
                </span>
                <span className="font-mono tabular-nums">
                  {availableCount}/{items.length} tersedia
                  {myTakenCount > 0 ? ` · ${myTakenCount} Anda klaim` : ''}
                </span>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center text-sm text-slate-500">
                Belum ada item pada daftar ini.
              </div>
            ) : (
              <div className="fb-finance-surface border border-slate-200/80 rounded-3xl divide-y divide-slate-100 overflow-hidden">
                {items.map((item, idx) => {
                  const isMulti = list.listMode === 'multi_claim';
                  const myClaim = profile
                    ? (item.claims ?? []).find((c) => c.userId === profile.uid)
                    : null;
                  const serverQty = myClaim?.quantity ?? 0;
                  const totalClaimed = (item.claims ?? []).reduce(
                    (s, c) => s + c.quantity,
                    0,
                  );
                  const othersClaimed = (item.claims ?? [])
                    .filter((c) => c.userId !== profile?.uid)
                    .reduce((s, c) => s + c.quantity, 0);
                  const stockRemainingForMe =
                    item.totalStock !== null
                      ? Math.max(0, item.totalStock - othersClaimed)
                      : null;
                  const maxAllowed =
                    item.maxPerUser !== null && stockRemainingForMe !== null
                      ? Math.min(item.maxPerUser, stockRemainingForMe)
                      : item.maxPerUser !== null
                        ? item.maxPerUser
                        : stockRemainingForMe;

                  const rawDraft =
                    item.id in draftInputs
                      ? draftInputs[item.id]
                      : String(serverQty);
                  const parsedDraft =
                    rawDraft === ''
                      ? 0
                      : Math.max(0, Math.floor(Number(rawDraft) || 0));
                  const isDirty = parsedDraft !== serverQty;
                  const exceedsMax =
                    maxAllowed !== null && parsedDraft > maxAllowed;

                  const isMine = isMulti
                    ? serverQty > 0
                    : profile
                      ? isTakeItemTakenByUser(item, profile.uid, nowMs)
                      : false;
                  const isAvailable = isMulti
                    ? item.totalStock === null || totalClaimed < item.totalStock
                    : isTakeItemAvailableAt(item, nowMs);
                  const isClaimed = item.status === 'claimed';
                  const isBusy = busyItemId === item.id;
                  const remainingMs =
                    !isMulti && item.takenUntil !== null
                      ? Math.max(0, item.takenUntil.toMillis() - nowMs)
                      : null;

                  const setItemDraft = (nextVal: number) => {
                    const clamped =
                      maxAllowed !== null
                        ? Math.max(0, Math.min(maxAllowed, nextVal))
                        : Math.max(0, nextVal);
                    setDraftInputs((prev) => ({
                      ...prev,
                      [item.id]: String(clamped),
                    }));
                  };

                  return (
                    <div
                      key={item.id}
                      className={`px-4 sm:px-5 py-3.5 flex ${
                        isMulti
                          ? 'flex-col sm:flex-row sm:items-center'
                          : 'items-center'
                      } justify-between gap-3 transition-colors ${
                        isMine ? 'bg-brand-50/55' : 'hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <span className="w-7 text-xs font-mono tabular-nums text-slate-400 shrink-0 text-right pt-0.5 sm:pt-0">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 break-words">
                            {item.label}
                          </p>
                          {isMulti ? (
                            <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                Total:{' '}
                                <strong className="text-slate-800">
                                  {totalClaimed}
                                </strong>
                                {item.totalStock !== null
                                  ? ` / ${item.totalStock}`
                                  : ''}{' '}
                                unit
                              </span>
                              {item.maxPerUser !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Maks. {item.maxPerUser}/orang</span>
                                </>
                              )}
                              {serverQty > 0 ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-brand-700 font-semibold">
                                    Anda: {serverQty} unit
                                  </span>
                                </>
                              ) : maxAllowed === 0 ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-red-600 font-medium">
                                    Stok habis
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>0 = tidak klaim</span>
                                </>
                              )}
                            </div>
                          ) : isMine ? (
                            <p className="text-xs text-brand-600 font-medium mt-0.5 flex items-center gap-1">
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
                          ) : (
                            !isMine &&
                            !isAvailable && (
                              <p className="text-xs text-slate-500 mt-0.5">
                                Diambil · {item.takenByName ?? 'Pengguna lain'}
                                {!isClaimed && remainingMs !== null && (
                                  <span className="ml-1 font-mono tabular-nums">
                                    ({formatCountdown(remainingMs)})
                                  </span>
                                )}
                              </p>
                            )
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end pl-10 sm:pl-0">
                        {isMulti ? (
                          (() => {
                            const isReleaseAction =
                              serverQty > 0 &&
                              (parsedDraft === 0 || !isDirty);
                            const isActionEnabled =
                              !isBusy &&
                              !exceedsMax &&
                              (parsedDraft > 0 || serverQty > 0);

                            return (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-2">
                                  <div className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
                                    <button
                                      type="button"
                                      disabled={isBusy || parsedDraft <= 0}
                                      onClick={() =>
                                        setItemDraft(parsedDraft - 1)
                                      }
                                      aria-label={`Kurangi jumlah ${item.label}`}
                                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      disabled={
                                        isBusy ||
                                        (maxAllowed === 0 && serverQty === 0)
                                      }
                                      aria-label={`Jumlah klaim ${item.label}`}
                                      value={rawDraft}
                                      onChange={(e) => {
                                        const digitsOnly =
                                          e.target.value.replace(/[^0-9]/g, '');
                                        const clean =
                                          digitsOnly.length > 1
                                            ? digitsOnly.replace(/^0+/, '') ||
                                              '0'
                                            : digitsOnly;
                                        setDraftInputs((prev) => ({
                                          ...prev,
                                          [item.id]: clean,
                                        }));
                                      }}
                                      onBlur={() => {
                                        if (rawDraft === '') {
                                          setDraftInputs((prev) => ({
                                            ...prev,
                                            [item.id]: '0',
                                          }));
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (
                                          e.key === 'Enter' &&
                                          isDirty &&
                                          isActionEnabled
                                        ) {
                                          e.preventDefault();
                                          void submitClaimMulti(
                                            item,
                                            parsedDraft,
                                          );
                                        }
                                      }}
                                      className="w-12 text-center text-sm font-semibold font-mono tabular-nums text-slate-900 bg-transparent focus:outline-none disabled:opacity-50"
                                    />
                                    <button
                                      type="button"
                                      disabled={
                                        isBusy ||
                                        (maxAllowed !== null &&
                                          parsedDraft >= maxAllowed)
                                      }
                                      onClick={() =>
                                        setItemDraft(parsedDraft + 1)
                                      }
                                      aria-label={`Tambah jumlah ${item.label}`}
                                      className="w-8 h-8 rounded-full flex items-center justify-center text-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    disabled={!isActionEnabled}
                                    onClick={() => {
                                      if (isReleaseAction) {
                                        void handleReleaseMulti(item);
                                      } else {
                                        void submitClaimMulti(
                                          item,
                                          parsedDraft,
                                        );
                                      }
                                    }}
                                    className={`inline-flex items-center justify-center gap-1.5 w-24 min-h-9 px-3 py-1.5 text-xs font-semibold rounded-full transition-all whitespace-nowrap ${
                                      !isActionEnabled
                                        ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-70'
                                        : isReleaseAction
                                          ? 'text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 cursor-pointer active:scale-[0.98]'
                                          : 'text-white bg-brand-600 hover:bg-brand-700 shadow-xs cursor-pointer active:scale-[0.98]'
                                    }`}
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : isReleaseAction ? (
                                      <RotateCcw className="w-3 h-3" />
                                    ) : null}
                                    <span>
                                      {isReleaseAction ? 'Lepas' : 'Simpan'}
                                    </span>
                                  </button>
                                </div>
                                {exceedsMax && (
                                  <span className="text-[11px] font-medium text-red-600">
                                    Maksimal {maxAllowed} unit tersedia
                                  </span>
                                )}
                              </div>
                            );
                          })()
                        ) : isMine ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopyLabel(item)}
                              className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                            >
                              {copiedId === item.id ? (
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
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRelease(item)}
                              className="inline-flex items-center gap-1 min-h-9 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Lepas</span>
                            </button>
                          </>
                        ) : isAvailable ? (
                          <button
                            type="button"
                            disabled={Boolean(busyItemId)}
                            onClick={() => void handleTake(item)}
                            className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                          >
                            {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>Ambil</span>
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

      {(takeFeedback || actionError) && (
        <div className="fixed bottom-5 inset-x-4 z-40 flex flex-col items-center gap-2 pointer-events-none">
          {actionError && (
            <div
              role="alert"
              className="pointer-events-auto fb-panel-enter max-w-md w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-red-50/95 dark:bg-red-950/95 backdrop-blur-sm border border-red-200 dark:border-red-800 shadow-lg text-xs sm:text-sm text-red-700 dark:text-red-200"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Tutup pesan kesalahan"
                className="p-1 text-red-600 hover:text-red-900 rounded-full cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {takeFeedback && (
            <div
              role="status"
              className="pointer-events-auto fb-panel-enter max-w-md w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-50/95 dark:bg-emerald-950/95 backdrop-blur-sm border border-emerald-200 dark:border-emerald-800 shadow-lg text-xs sm:text-sm text-emerald-900 dark:text-emerald-100"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate">{takeFeedback.message}</p>
                  {(safeReturnTo || takeFeedback.formId) && (
                    <Link
                      to={safeReturnTo ?? `/f/${takeFeedback.formId}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                    >
                      Lanjut Isi Formulir &rarr;
                    </Link>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTakeFeedback(null)}
                aria-label="Tutup notifikasi"
                className="p-1 text-emerald-700 hover:text-emerald-900 rounded-full cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
