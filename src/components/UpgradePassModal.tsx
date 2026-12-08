import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BookOpen,
  Check,
  ClipboardList,
  Clock,
  Columns3,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  MessageCircle,
  Paperclip,
  QrCode,
  RefreshCw,
  SeparatorHorizontal,
  Share2,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import {
  computeCreditUsageIdr,
  computeReferralDiscountIdr,
  formatIdrCurrency,
  getNextUpgradeTier,
  getPlanDurationBaselinePrice,
  getPlanDurationPrice,
  isValidPassDurationDays,
  isValidPaygItemId,
  MIN_QRIS_PAYABLE_IDR,
  PASS_DURATION_OPTIONS,
  PASS_DURATION_PRICES_IDR,
  PAYG_ITEM_LIST,
  PAYG_ITEMS,
  PLAN_DEFINITIONS,
  PLAN_TIER_RANK,
  type PaidPlanTier,
  type PassDurationDays,
  type PaygItemDefinition,
  type PaygItemId,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  checkTransactionStatus,
  createPaygQrisCheckout,
  createQrisCheckout,
  validateReferralCode,
  type BillingTransaction,
} from '@/src/services/billingService';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

interface UpgradePassModalProps {
  open: boolean;
  reason?: string | null;
  initialTier?: PaidPlanTier;
  initialTab?: 'pass' | 'payg';
  initialPaygItem?: PaygItemId;
  initialTransaction?: BillingTransaction | null;
  onClose: () => void;
}

const PAID_PLANS: PaidPlanTier[] = ['pic', 'creator', 'agency'];

const PAYG_ITEM_ICONS: Record<PaygItemId, typeof FileText> = {
  extra_forms_5: FileText,
  extra_recaps_3: ClipboardList,
  extra_take_items_3: Layers,
  extra_members_25: Users,
  extra_partners_3: UserPlus,
  feature_multipage_30d: SeparatorHorizontal,
  feature_vault_30d: ShieldCheck,
  clean_pdf_30d: FileCheck2,
  custom_pdf_logo_30d: ImagePlus,
  comp_metrics_row_30d: Columns3,
  comp_whatsapp_30d: MessageCircle,
  comp_social_media_30d: Share2,
  comp_content_block_30d: BookOpen,
  comp_copy_snippet_30d: Copy,
  comp_file_attachment_30d: Paperclip,
  comp_video_embed_30d: Video,
};

function toPaidPlanTier(raw: string | undefined, fallback: PaidPlanTier): PaidPlanTier {
  if (raw === 'pic' || raw === 'creator' || raw === 'agency') return raw;
  return fallback;
}

function formatRemainingCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}j ${pad(minutes)}m ${pad(seconds)}d`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function UpgradePassModal({
  open,
  reason,
  initialTier,
  initialTab = 'pass',
  initialPaygItem,
  initialTransaction = null,
  onClose,
}: UpgradePassModalProps) {
  const {
    profile,
    entitlement,
    authBusy,
    applyEntitlementUpdate,
    refreshEntitlement,
    linkGoogleAccount,
  } = useAuth();
  const navigate = useNavigate();
  const isAccountSecured = Boolean(profile?.hasPassword || profile?.hasGoogleLinked);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(open, dialogRef, onClose);

  const [step, setStep] = useState<'select' | 'qris' | 'paid'>('select');
  const [checkoutTab, setCheckoutTab] = useState<'pass' | 'payg'>(initialTab);
  const [selectedTier, setSelectedTier] = useState<PaidPlanTier>(
    initialTier ?? getNextUpgradeTier(entitlement.effectiveTier),
  );
  const [selectedPaygItem, setSelectedPaygItem] = useState<PaygItemId | null>(
    initialPaygItem ?? null,
  );
  const [selectedDuration, setSelectedDuration] = useState<PassDurationDays>(30);
  const [referralInput, setReferralInput] = useState('');
  const [appliedReferralCode, setAppliedReferralCode] = useState<string | null>(null);
  const [referralStatusMsg, setReferralStatusMsg] = useState<string | null>(null);
  const [referralErrorMsg, setReferralErrorMsg] = useState<string | null>(null);
  const [validatingReferral, setValidatingReferral] = useState(false);
  const [useCredit, setUseCredit] = useState(false);
  const [creatingTx, setCreatingTx] = useState(false);
  const [checkingTx, setCheckingTx] = useState(false);
  const [transaction, setTransaction] = useState<BillingTransaction | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    setNowMs(now);
    const defaultTier = initialTier ?? getNextUpgradeTier(entitlement.effectiveTier);
    const canResumeInitial =
      initialTransaction &&
      initialTransaction.status === 'pending' &&
      (Boolean(initialTransaction.qrString) || Boolean(initialTransaction.payUrl)) &&
      (!initialTransaction.expiresAtMs || initialTransaction.expiresAtMs > now);

    if (canResumeInitial) {
      setStep('qris');
      if (
        initialTransaction.itemKind === 'payg' &&
        isValidPaygItemId(initialTransaction.paygItemId)
      ) {
        setCheckoutTab('payg');
        setSelectedPaygItem(initialTransaction.paygItemId);
      } else {
        setCheckoutTab('pass');
        setSelectedTier(toPaidPlanTier(initialTransaction.planTier, defaultTier));
        setSelectedDuration(
          isValidPassDurationDays(initialTransaction.durationDays)
            ? initialTransaction.durationDays
            : 30,
        );
      }
      setTransaction(initialTransaction);
    } else {
      setStep('select');
      setCheckoutTab(initialTab);
      setSelectedTier(defaultTier);
      setSelectedPaygItem(initialPaygItem ?? null);
      setSelectedDuration(30);
      setTransaction(null);
    }
    setReferralInput('');
    setAppliedReferralCode(null);
    setReferralStatusMsg(null);
    setReferralErrorMsg(null);
    setValidatingReferral(false);
    setUseCredit(false);
    setQrDataUrl(null);
    setErrorMsg(null);
    setCreatingTx(false);
    setCheckingTx(false);
  }, [
    entitlement.effectiveTier,
    initialPaygItem,
    initialTab,
    initialTier,
    initialTransaction,
    open,
  ]);

  useEffect(() => {
    let active = true;
    const rawQr = transaction?.qrString?.trim() || '';
    if (!rawQr) {
      setQrDataUrl(null);
      return;
    }

    if (/^https:\/\//i.test(rawQr)) {
      setQrDataUrl(rawQr);
      return;
    }

    void QRCode.toDataURL(rawQr, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [transaction?.qrString]);

  const pollStatus = useCallback(
    async (silent = false) => {
      if (!transaction) return;
      if (!silent) setCheckingTx(true);
      try {
        const res = await checkTransactionStatus(transaction.referenceId);
        setTransaction(res.transaction);
        applyEntitlementUpdate(res.entitlement);
        if (res.transaction.status === 'paid') {
          setStep('paid');
        } else if (
          res.transaction.status === 'expired' ||
          res.transaction.status === 'failed'
        ) {
          setErrorMsg('Transaksi QRIS telah kedaluwarsa atau gagal. Silakan buat ulang.');
        }
      } catch (error) {
        if (!silent) {
          setErrorMsg(
            error instanceof Error
              ? error.message
              : 'Gagal memeriksa status pembayaran.',
          );
        }
      } finally {
        if (!silent) setCheckingTx(false);
      }
    },
    [applyEntitlementUpdate, transaction],
  );

  const isQrisExpiredLocally = Boolean(
    transaction &&
      transaction.status === 'pending' &&
      transaction.expiresAtMs &&
      nowMs >= transaction.expiresAtMs,
  );

  useEffect(() => {
    if (!open || step !== 'qris' || !transaction || transaction.status !== 'pending') {
      return;
    }

    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(tick);
  }, [open, step, transaction]);

  useEffect(() => {
    if (
      !open ||
      step !== 'qris' ||
      !transaction ||
      transaction.status !== 'pending' ||
      isQrisExpiredLocally
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      void pollStatus(true);
    }, 4500);

    return () => window.clearInterval(timer);
  }, [isQrisExpiredLocally, open, pollStatus, step, transaction]);

  if (!open) return null;

  const isFirstTimeBuyer = Boolean(entitlement.isFirstTimeBuyer);
  const canUseReferralDiscount = Boolean(entitlement.canUseReferralDiscount);
  const availableCreditIdr = Math.max(0, entitlement.availableCreditIdr ?? 0);
  const reservedCreditIdr = Math.max(0, entitlement.reservedCreditIdr ?? 0);

  const computeFinalPricing = (
    baseAmount: number,
    kind: 'pass' | 'payg' = 'pass',
  ) => {
    const referralDiscount =
      kind === 'pass' && appliedReferralCode
        ? computeReferralDiscountIdr(baseAmount)
        : 0;
    const afterReferral = Math.max(0, baseAmount - referralDiscount);
    const creditUsed = useCredit
      ? computeCreditUsageIdr(afterReferral, availableCreditIdr)
      : 0;
    const finalAmount = Math.max(0, afterReferral - creditUsed);
    return { referralDiscount, creditUsed, finalAmount };
  };

  const activePendingTx =
    entitlement.transactions.find((tx) => {
      if (tx.status !== 'pending') return false;
      if (!tx.qrString && !tx.payUrl) return false;
      if (tx.expiresAtMs && tx.expiresAtMs <= nowMs) return false;
      if (tx.itemKind === 'payg') return true;
      return (
        !entitlement.isActivePass ||
        PLAN_TIER_RANK[toPaidPlanTier(tx.planTier, 'pic')] >=
          PLAN_TIER_RANK[entitlement.effectiveTier]
      );
    }) ?? null;

  const handleResumePending = (pendingTx: BillingTransaction) => {
    setErrorMsg(null);
    if (pendingTx.itemKind === 'payg' && isValidPaygItemId(pendingTx.paygItemId)) {
      setCheckoutTab('payg');
      setSelectedPaygItem(pendingTx.paygItemId);
    } else {
      setCheckoutTab('pass');
      setSelectedTier(toPaidPlanTier(pendingTx.planTier, selectedTier));
      if (isValidPassDurationDays(pendingTx.durationDays)) {
        setSelectedDuration(pendingTx.durationDays);
      }
    }
    setTransaction(pendingTx);
    setStep('qris');
  };

  const handleLinkGoogleFromModal = async () => {
    setErrorMsg(null);
    try {
      await linkGoogleAccount();
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal mengaitkan akun Google.',
      );
    }
  };

  const handleValidateReferral = async () => {
    const clean = referralInput.trim().toUpperCase();
    if (!clean || validatingReferral) return;
    setReferralErrorMsg(null);
    setReferralStatusMsg(null);
    setValidatingReferral(true);
    try {
      const res = await validateReferralCode(clean);
      if (res.valid && res.code) {
        setAppliedReferralCode(res.code);
        setReferralInput(res.code);
        setReferralStatusMsg(
          `Kode ${res.code} aktif — diskon ${res.discountPercent}% diterapkan.`,
        );
      } else {
        setAppliedReferralCode(null);
        setReferralErrorMsg(res.reason || 'Kode referral tidak dapat digunakan.');
      }
    } catch (error) {
      setAppliedReferralCode(null);
      setReferralErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal memeriksa kode referral.',
      );
    } finally {
      setValidatingReferral(false);
    }
  };

  const handleStartCheckout = async (
    tier: PaidPlanTier,
    duration: PassDurationDays = selectedDuration,
  ) => {
    if (creatingTx || !isAccountSecured) return;
    setCheckoutTab('pass');
    setSelectedTier(tier);
    setErrorMsg(null);
    setCreatingTx(true);
    try {
      const tx = await createQrisCheckout(tier, profile?.name, duration, {
        referralCode: appliedReferralCode ?? undefined,
        useCredit,
      });
      setTransaction(tx);
      if (tx.status === 'paid') {
        await refreshEntitlement();
        setStep('paid');
      } else {
        setStep('qris');
        void refreshEntitlement();
      }
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal memulai pembayaran QRIS.',
      );
    } finally {
      setCreatingTx(false);
    }
  };

  const handleStartPaygCheckout = async (paygItemId: PaygItemId) => {
    if (creatingTx || !isAccountSecured) return;
    setCheckoutTab('payg');
    setSelectedPaygItem(paygItemId);
    setErrorMsg(null);
    setCreatingTx(true);
    try {
      const tx = await createPaygQrisCheckout(paygItemId, profile?.name, {
        useCredit,
      });
      setTransaction(tx);
      if (tx.status === 'paid') {
        await refreshEntitlement();
        setStep('paid');
      } else {
        setStep('qris');
        void refreshEntitlement();
      }
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Gagal memulai pembayaran QRIS.',
      );
    } finally {
      setCreatingTx(false);
    }
  };

  const handleDonePaid = async () => {
    await refreshEntitlement();
    onClose();
  };

  const activePaygTransactionDef =
    transaction?.itemKind === 'payg' && isValidPaygItemId(transaction.paygItemId)
      ? PAYG_ITEMS[transaction.paygItemId]
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pass-title"
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center p-0 sm:p-4 lg:p-6 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop overflow-hidden"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full fb-finance-canvas border-0 sm:border sm:border-slate-200/80 rounded-none sm:rounded-[28px] shadow-2xl overflow-hidden flex flex-col h-dvh sm:h-auto sm:max-h-[90dvh] sm:my-auto focus:outline-none fb-modal-panel ${
          step === 'select' && !entitlement.isPermanent
            ? 'sm:max-w-2xl lg:max-w-4xl xl:max-w-[1220px]'
            : 'sm:max-w-lg'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="upgrade-pass-title"
              className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate"
            >
              {step === 'qris'
                ? 'Pembayaran QRIS'
                : step === 'paid'
                  ? activePaygTransactionDef
                    ? 'Ketengan Aktif'
                    : 'Paket Aktif'
                  : checkoutTab === 'payg'
                    ? 'Ketengan'
                    : entitlement.isActivePass
                      ? 'Perpanjang atau Upgrade Paket'
                      : 'Aktifkan Paket'}
            </h2>
            {step === 'select' && (
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">
                {checkoutTab === 'payg'
                  ? 'Beli kuota atau fitur satuan sesuai kebutuhan, tanpa perlu berlangganan paket.'
                  : 'Sekali bayar tanpa auto-debit. Pilih durasi 30, 90, atau 180 hari.'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 flex-1 overflow-y-auto">
          {reason && step === 'select' && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-[13px] text-amber-900 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{reason}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs sm:text-[13px] text-red-700 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {entitlement.isPermanent ? (
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 text-center max-w-md mx-auto space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto">
                <TierBadgeIcon tier="agency" className="w-9 h-9" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold tracking-tight text-slate-900">
                  Business Aktif Permanen
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Akun Anda sudah memiliki akses penuh Business secara permanen tanpa perlu berlangganan.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          ) : step === 'select' && (
            <>
              {!isAccountSecured && (
                <div className="p-4 sm:p-5 rounded-3xl bg-amber-50 border border-amber-200 space-y-3">
                  <div className="flex items-start gap-3 text-sm text-amber-950">
                    <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                    <div>
                      <p className="font-semibold">Amankan akun sebelum berlangganan</p>
                      <p className="mt-0.5 text-xs sm:text-[13px] text-amber-800 leading-relaxed">
                        Buat password atau kaitkan akun Google terlebih dahulu agar paket Anda tetap aman saat berganti perangkat.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleLinkGoogleFromModal()}
                      className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-amber-300 rounded-full transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {authBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Kaitkan Akun Google
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/account#keamanan');
                      }}
                      className="inline-flex items-center justify-center min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold text-amber-900 hover:bg-amber-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Buat Password di Menu Akun
                    </button>
                  </div>
                </div>
              )}

              {activePendingTx && (
                <div className="p-4 rounded-3xl bg-brand-50/80 border border-brand-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-sm font-semibold text-slate-900">
                      {activePendingTx.itemKind === 'payg' &&
                      isValidPaygItemId(activePendingTx.paygItemId)
                        ? `Pembayaran QRIS ${PAYG_ITEMS[activePendingTx.paygItemId].name} menunggu penyelesaian`
                        : `Pembayaran QRIS ${PLAN_DEFINITIONS[toPaidPlanTier(activePendingTx.planTier, 'pic')].name} (${activePendingTx.durationDays} hari) menunggu penyelesaian`}
                    </p>
                    <p className="text-xs sm:text-[13px] text-slate-600 font-mono tabular-nums">
                      {formatIdrCurrency(activePendingTx.amount)}
                      {activePendingTx.expiresAtMs
                        ? ` · Sisa waktu ${formatRemainingCountdown(activePendingTx.expiresAtMs, nowMs)}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResumePending(activePendingTx)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Lanjutkan QRIS</span>
                  </button>
                </div>
              )}

              {/* Mode Switcher + Pass Duration */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Pilih tipe pembelian"
                  className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1 fb-finance-surface border border-slate-200/80 rounded-full gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={checkoutTab === 'pass'}
                    onClick={() => setCheckoutTab('pass')}
                    className={`min-h-10 px-4 sm:px-5 text-xs sm:text-sm rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap ${
                      checkoutTab === 'pass'
                        ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    Paket
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={checkoutTab === 'payg'}
                    onClick={() => setCheckoutTab('payg')}
                    className={`min-h-10 px-4 sm:px-5 text-xs sm:text-sm rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap ${
                      checkoutTab === 'payg'
                        ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    Ketengan
                  </button>
                </div>

                {checkoutTab === 'pass' && (
                  <div
                    role="group"
                    aria-label="Pilih durasi paket"
                    className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto p-1 fb-finance-surface border border-slate-200/80 rounded-full gap-1"
                  >
                    {PASS_DURATION_OPTIONS.map((opt) => {
                      const active = selectedDuration === opt.days;
                      return (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => setSelectedDuration(opt.days)}
                          className={`min-h-10 inline-flex items-center justify-center gap-1 px-2.5 sm:px-4 text-xs sm:text-[13px] rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 font-medium'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {opt.discountLabel && (
                            <>
                              <span className="hidden sm:inline text-emerald-700 font-medium">
                                · {opt.discountLabel}
                              </span>
                              <span className="sm:hidden text-emerald-700 font-semibold">
                                -{opt.days === 90 ? '15%' : '25%'}
                              </span>
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Referral & Credit Bar (referral applies only to Pass; credit applies to Pass & Ketengan) */}
              <div className="fb-finance-surface border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
                {checkoutTab === 'pass' && canUseReferralDiscount && (
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={referralInput}
                        onChange={(e) => {
                          setReferralInput(e.target.value.toUpperCase());
                          if (referralErrorMsg) setReferralErrorMsg(null);
                        }}
                        placeholder="Kode referral (diskon 10%)"
                        maxLength={24}
                        disabled={Boolean(appliedReferralCode) || validatingReferral}
                        className="flex-1 sm:flex-none sm:w-56 min-h-10 px-3.5 py-2 text-xs sm:text-[13px] font-mono uppercase text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-600 disabled:bg-slate-100"
                      />
                      {appliedReferralCode ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedReferralCode(null);
                            setReferralStatusMsg(null);
                            setReferralInput('');
                          }}
                          className="min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Ganti
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!referralInput.trim() || validatingReferral}
                          onClick={() => void handleValidateReferral()}
                          className="min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {validatingReferral ? 'Memeriksa...' : 'Terapkan'}
                        </button>
                      )}
                    </div>
                    {referralStatusMsg && (
                      <p className="text-xs font-medium text-emerald-700">
                        {referralStatusMsg}
                      </p>
                    )}
                    {referralErrorMsg && (
                      <p className="text-xs text-red-600">{referralErrorMsg}</p>
                    )}
                  </div>
                )}

                <div
                  className={`text-xs sm:text-[13px] text-slate-700 ${
                    checkoutTab === 'pass' && canUseReferralDiscount
                      ? 'space-y-1'
                      : 'w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2'
                  }`}
                >
                  {availableCreditIdr > 0 ? (
                    <>
                      <label className="inline-flex items-center gap-2.5 cursor-pointer font-medium min-h-9">
                        <input
                          type="checkbox"
                          checked={useCredit}
                          onChange={(e) => setUseCredit(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600 shrink-0"
                        />
                        <span>
                          Gunakan kredit saldo{' '}
                          <strong className="font-mono tabular-nums text-slate-900">
                            {formatIdrCurrency(availableCreditIdr)}
                          </strong>
                        </span>
                      </label>
                      <p
                        className={`text-xs text-slate-500 leading-snug ${
                          checkoutTab === 'pass' && canUseReferralDiscount ? 'pl-6.5' : ''
                        }`}
                      >
                        {useCredit && availableCreditIdr < MIN_QRIS_PAYABLE_IDR
                          ? 'Saldo di bawah Rp5.000 memotong tagihan di atas Rp5.000 (sisa bayar QRIS min. Rp5.000).'
                          : 'Bisa bayar penuh Rp0 jika saldo cukup, atau memotong tagihan (sisa QRIS min. Rp5.000).'}
                      </p>
                    </>
                  ) : reservedCreditIdr > 0 ? (
                    <>
                      <div className="inline-flex items-center gap-2 font-medium">
                        <Wallet className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>
                          Kredit saldo{' '}
                          <strong className="font-mono tabular-nums text-slate-900">
                            {formatIdrCurrency(0)}
                          </strong>
                        </span>
                      </div>
                      <p className="text-xs text-amber-700 leading-snug">
                        {formatIdrCurrency(reservedCreditIdr)} sedang tertahan di tagihan QRIS pending.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="inline-flex items-center gap-2 font-medium">
                        <Wallet className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>
                          Kredit saldo{' '}
                          <strong className="font-mono tabular-nums text-slate-900">
                            {formatIdrCurrency(0)}
                          </strong>
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-snug">
                        Kredit dari referral dapat dipakai memotong atau melunasi Paket &amp; Ketengan.
                      </p>
                    </>
                  )}
                </div>
              </div>

              {checkoutTab === 'pass' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
                  {(() => {
                    const starterDef = PLAN_DEFINITIONS.starter;
                    const isStarterCurrent = entitlement.effectiveTier === 'starter';
                    return (
                      <div
                        key="starter"
                        className={`rounded-3xl p-5 flex flex-col justify-between gap-5 relative overflow-hidden fb-tier-starter ${
                          isStarterCurrent ? 'ring-2 ring-slate-400/50' : ''
                        }`}
                      >
                        <div className="relative z-10 space-y-3.5">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 bg-slate-100 border border-slate-200/80">
                                  <TierBadgeIcon tier="starter" className="w-5 h-5 shrink-0" />
                                </div>
                                <h3 className="text-base sm:text-lg font-bold tracking-tight truncate text-slate-900">
                                  {starterDef.name}
                                </h3>
                              </div>
                              {isStarterCurrent && (
                                <span className="text-xs font-semibold shrink-0 text-slate-600">
                                  Aktif
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 leading-snug">
                              Untuk mulai dan uji coba
                            </p>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="text-2xl sm:text-[26px] font-bold font-mono tabular-nums tracking-tight text-slate-900">
                                Gratis
                              </span>
                              <span className="text-xs sm:text-[13px] text-slate-500">
                                / selamanya
                              </span>
                            </div>
                            <p className="text-xs sm:text-[13px] text-slate-500">
                              Reset 3 formulir setiap bulan
                            </p>
                          </div>

                          <ul className="grid grid-cols-1 gap-y-2 pt-3.5 border-t border-slate-200/80 text-[13px] leading-snug text-slate-600">
                            {starterDef.highlights.map((item) => (
                              <li key={item} className="flex items-start gap-2">
                                <Check className="w-4 h-4 shrink-0 mt-0.5 text-slate-500" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <button
                          type="button"
                          disabled
                          className="relative z-10 w-full inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold rounded-full bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400 cursor-default whitespace-nowrap"
                        >
                          <span>
                            {isStarterCurrent ? 'Paket Saat Ini' : 'Paket Dasar (Gratis)'}
                          </span>
                        </button>
                      </div>
                    );
                  })()}
                  {PAID_PLANS.map((tier) => {
                    const def = PLAN_DEFINITIONS[tier];
                    const basePrice = getPlanDurationPrice(
                      tier,
                      selectedDuration,
                      isFirstTimeBuyer,
                    );
                    const baselinePrice = getPlanDurationBaselinePrice(
                      tier,
                      selectedDuration,
                      isFirstTimeBuyer,
                    );
                    const { finalAmount, creditUsed } = computeFinalPricing(
                      basePrice,
                      'pass',
                    );
                    const isFullCredit = finalAmount === 0 && creditUsed > 0;
                    const strikePrice =
                      finalAmount < basePrice
                        ? Math.max(basePrice, baselinePrice ?? basePrice)
                        : baselinePrice;

                    const isCurrentActive =
                      entitlement.isActivePass && entitlement.effectiveTier === tier;
                    const isLowerThanActive =
                      entitlement.isActivePass &&
                      PLAN_TIER_RANK[entitlement.effectiveTier] > PLAN_TIER_RANK[tier];
                    const isUpgradeWithActivePass =
                      entitlement.isActivePass &&
                      !entitlement.isPermanent &&
                      PLAN_TIER_RANK[tier] > PLAN_TIER_RANK[entitlement.effectiveTier];
                    const isBusyThis = creatingTx && selectedTier === tier;
                    const isBusiness = tier === 'agency';
                    const isPro = tier === 'creator';

                    const tierAudienceLabel =
                      tier === 'pic'
                        ? 'Operasional & tim kecil'
                        : isPro
                          ? 'Proyek aktif & kolaborasi'
                          : 'Organisasi & skala penuh';

                    const cardSurfaceClass = isBusiness
                      ? 'fb-tier-business'
                      : isPro
                        ? 'fb-tier-pro'
                        : 'fb-tier-plus';

                    const activeRingClass = isCurrentActive
                      ? isBusiness
                        ? 'ring-2 ring-amber-400/65'
                        : isPro
                          ? 'ring-2 ring-brand-500/45'
                          : 'ring-2 ring-emerald-500/45'
                      : '';

                    return (
                      <div
                        key={tier}
                        className={`rounded-3xl p-5 flex flex-col justify-between gap-5 relative overflow-hidden ${cardSurfaceClass} ${activeRingClass}`}
                      >
                        {isPro && (
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 260 200"
                            className="pointer-events-none select-none absolute -right-4 -bottom-6 w-44 h-auto text-brand-500 opacity-[0.07]"
                          >
                            <circle cx="170" cy="130" r="90" fill="currentColor" />
                            <circle cx="105" cy="155" r="58" fill="currentColor" />
                          </svg>
                        )}
                        {isBusiness && (
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 260 200"
                            className="pointer-events-none select-none absolute -right-4 -bottom-6 w-48 h-auto text-amber-300 opacity-[0.07]"
                          >
                            <path
                              d="M145 30L225 62V122C225 170 190 204 145 220C100 204 65 170 65 122V62L145 30Z"
                              fill="currentColor"
                            />
                          </svg>
                        )}

                        <div className="relative z-10 space-y-3.5">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                                    isBusiness
                                      ? 'fb-tier-business-icon'
                                      : isPro
                                        ? 'bg-white border border-brand-200 shadow-xs'
                                        : 'bg-emerald-50 border border-emerald-200/80'
                                  }`}
                                >
                                  <TierBadgeIcon tier={tier} className="w-5 h-5 shrink-0" />
                                </div>
                                <h3
                                  className={`text-base sm:text-lg font-bold tracking-tight truncate ${
                                    isBusiness ? 'text-white' : 'text-slate-900'
                                  }`}
                                >
                                  {def.name}
                                </h3>
                              </div>
                              {isCurrentActive ? (
                                <span
                                  className={`text-xs font-semibold shrink-0 ${
                                    isBusiness
                                      ? 'text-amber-300'
                                      : isPro
                                        ? 'text-brand-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  Aktif
                                </span>
                              ) : isBusiness ? (
                                <span className="text-xs font-semibold shrink-0 text-amber-300">
                                  Terlengkap
                                </span>
                              ) : isPro ? (
                                <span className="text-xs font-semibold shrink-0 text-brand-700">
                                  Populer
                                </span>
                              ) : null}
                            </div>
                            <p
                              className={`text-xs leading-snug ${
                                isBusiness
                                  ? 'text-amber-200/90'
                                  : isPro
                                    ? 'text-brand-700/90 font-medium'
                                    : 'text-slate-500'
                              }`}
                            >
                              {tierAudienceLabel}
                            </p>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span
                                className={`text-2xl sm:text-[26px] font-bold font-mono tabular-nums tracking-tight ${
                                  isBusiness ? 'text-white' : 'text-slate-900'
                                }`}
                              >
                                {formatIdrCurrency(finalAmount)}
                              </span>
                              {strikePrice && strikePrice > finalAmount && (
                                <span
                                  className={`text-xs sm:text-[13px] font-mono tabular-nums line-through ${
                                    isBusiness ? 'text-white/55' : 'text-slate-400'
                                  }`}
                                >
                                  {formatIdrCurrency(strikePrice)}
                                </span>
                              )}
                              <span
                                className={`text-xs sm:text-[13px] ${
                                  isBusiness ? 'text-white/75' : 'text-slate-500'
                                }`}
                              >
                                / {selectedDuration} hari
                              </span>
                            </div>
                            {isFullCredit ? (
                              <p
                                className={`text-xs sm:text-[13px] font-medium ${
                                  isBusiness
                                    ? 'text-amber-300'
                                    : isPro
                                      ? 'text-brand-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                Lunas dengan saldo kredit · Rp0 QRIS
                              </p>
                            ) : isFirstTimeBuyer && selectedDuration === 30 ? (
                              <p
                                className={`text-xs sm:text-[13px] font-medium ${
                                  isBusiness
                                    ? 'text-amber-300'
                                    : isPro
                                      ? 'text-brand-700'
                                      : 'text-emerald-700'
                                }`}
                              >
                                Promo Pengguna Baru · Normal{' '}
                                {formatIdrCurrency(PASS_DURATION_PRICES_IDR[tier][30])}/bln
                              </p>
                            ) : (
                              <p
                                className={`text-xs sm:text-[13px] ${
                                  isBusiness ? 'text-white/70' : 'text-slate-500'
                                }`}
                              >
                                Sekali bayar · tanpa auto-debit
                              </p>
                            )}
                          </div>

                          {isUpgradeWithActivePass && (
                            <p
                              className={`text-xs sm:text-[13px] leading-snug ${
                                isBusiness ? 'text-amber-200' : 'text-brand-700'
                              }`}
                            >
                              Sisa masa {PLAN_DEFINITIONS[entitlement.effectiveTier].name} otomatis dikonversi.
                            </p>
                          )}

                          <ul
                            className={`grid grid-cols-1 gap-y-2 pt-3.5 border-t text-[13px] leading-snug ${
                              isBusiness
                                ? 'border-white/15 text-white/90'
                                : isPro
                                  ? 'border-brand-200/80 text-slate-700'
                                  : 'border-slate-200/70 text-slate-600'
                            }`}
                          >
                            {def.highlights.map((item) => (
                              <li key={item} className="flex items-start gap-2">
                                <Check
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    isBusiness
                                      ? 'text-amber-400'
                                      : isPro
                                        ? 'text-brand-600'
                                        : 'text-emerald-600'
                                  }`}
                                />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <button
                          type="button"
                          disabled={creatingTx || !isAccountSecured || isLowerThanActive}
                          onClick={() => void handleStartCheckout(tier, selectedDuration)}
                          className={`relative z-10 w-full inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
                            isBusiness
                              ? 'fb-tier-business-cta'
                              : isPro
                                ? 'bg-brand-600 hover:bg-brand-700 text-white shadow-sm disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400'
                                : 'fb-tier-plus-cta'
                          }`}
                        >
                          {isBusyThis ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isFullCredit && !isLowerThanActive ? (
                            <Wallet className="w-4 h-4" />
                          ) : (
                            <QrCode className="w-4 h-4" />
                          )}
                          <span>
                            {isLowerThanActive
                              ? 'Tercakup di Paket Aktif'
                              : isFullCredit
                                ? 'Aktifkan dengan Kredit'
                                : isCurrentActive
                                  ? 'Perpanjang QRIS'
                                  : 'Bayar QRIS'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-6">
                  {(
                    [
                      {
                        key: 'quota',
                        title: 'Kuota & Kapasitas Tim',
                        subtitle: 'Berlaku permanen di akun',
                        items: PAYG_ITEM_LIST.filter((i) => i.category === 'quota'),
                      },
                      {
                        key: 'feature',
                        title: 'Fitur & Komponen Premium',
                        subtitle: 'Aktif 30 hari tanpa auto-debit',
                        items: PAYG_ITEM_LIST.filter((i) => i.category === 'feature'),
                      },
                    ] as Array<{
                      key: string;
                      title: string;
                      subtitle: string;
                      items: PaygItemDefinition[];
                    }>
                  ).map((group) => (
                    <div key={group.key} className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1 border-b border-slate-200/70">
                        <h3 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900">
                          {group.title}
                        </h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {group.subtitle} · {group.items.length} item
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                        {group.items.map((item) => {
                          const ItemIcon = PAYG_ITEM_ICONS[item.id];
                          const { finalAmount, creditUsed } = computeFinalPricing(
                            item.priceIdr,
                            'payg',
                          );
                          const isFullCredit = finalAmount === 0 && creditUsed > 0;
                          const tierLimits = PLAN_DEFINITIONS[entitlement.effectiveTier].limits;
                          const componentAddonsMap =
                            entitlement.addons?.componentAddonsExpiresAt ?? {};
                          const coveredByPass =
                            (item.id === 'extra_forms_5' && tierLimits.maxFormsTotal === null) ||
                            (item.id === 'extra_recaps_3' && tierLimits.maxRecaps === null) ||
                            (item.id === 'extra_take_items_3' &&
                              tierLimits.maxTakeItemLists === null) ||
                            (item.id === 'extra_members_25' && tierLimits.maxMembers === null) ||
                            (item.id === 'extra_partners_3' && tierLimits.maxPartners === null) ||
                            (item.id === 'feature_vault_30d' && tierLimits.allowSensitiveVault) ||
                            (item.id === 'feature_multipage_30d' &&
                              tierLimits.maxPageBreaksPerForm === null) ||
                            (item.id === 'clean_pdf_30d' && !tierLimits.pdfWatermark) ||
                            (item.id === 'custom_pdf_logo_30d' &&
                              tierLimits.allowCustomPdfWatermark) ||
                            Boolean(
                              item.componentType &&
                                item.id !== 'feature_multipage_30d' &&
                                tierLimits.unlockedPremiumComponents.includes(item.componentType),
                            );

                          const rawExpiryMs =
                            item.id === 'feature_vault_30d'
                              ? entitlement.addons?.vaultAddonExpiresAtMs
                              : item.id === 'feature_multipage_30d'
                                ? entitlement.addons?.multipageAddonExpiresAtMs
                                : item.id === 'clean_pdf_30d'
                                  ? entitlement.addons?.cleanPdfAddonExpiresAtMs
                                  : item.id === 'custom_pdf_logo_30d'
                                    ? entitlement.addons?.customPdfLogoAddonExpiresAtMs
                                    : item.componentType
                                      ? componentAddonsMap[item.componentType]
                                      : null;
                          const activeKetenganExpiryMs =
                            typeof rawExpiryMs === 'number' && rawExpiryMs > nowMs
                              ? rawExpiryMs
                              : null;

                          const isHighlighted = selectedPaygItem === item.id;
                          const isBusyThis = creatingTx && selectedPaygItem === item.id;
                          const isActiveAddon = Boolean(activeKetenganExpiryMs && !coveredByPass);

                          return (
                            <div
                              key={item.id}
                              className={`fb-finance-surface rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors duration-150 ${
                                isHighlighted
                                  ? 'border-brand-500 ring-2 ring-brand-500/20 bg-brand-50/25'
                                  : isActiveAddon
                                    ? 'border-emerald-200/90'
                                    : coveredByPass
                                      ? 'border-slate-200/70 opacity-85'
                                      : 'border-slate-200/80 hover:border-brand-300'
                              }`}
                            >
                              <div className="space-y-3">
                                <div className="flex items-start gap-3">
                                  <div
                                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                                      isActiveAddon
                                        ? 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
                                        : coveredByPass
                                          ? 'bg-slate-100 border-slate-200/80 text-slate-500'
                                          : 'bg-brand-50 border-brand-100 text-brand-600'
                                    }`}
                                  >
                                    <ItemIcon className="w-5 h-5" />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <h4 className="text-[15px] font-semibold tracking-tight text-slate-900 leading-snug">
                                      {item.name}
                                    </h4>
                                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                      <span>{item.durationDays ? `${item.durationDays} hari` : 'Permanen'}</span>
                                      {isActiveAddon && activeKetenganExpiryMs && (
                                        <span className="font-medium text-emerald-700">
                                          {' '}
                                          · Aktif s.d.{' '}
                                          {new Intl.DateTimeFormat('id-ID', {
                                            day: 'numeric',
                                            month: 'short',
                                          }).format(new Date(activeKetenganExpiryMs))}
                                        </span>
                                      )}
                                      {coveredByPass && (
                                        <span className="text-slate-500"> · Termasuk paket</span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-baseline gap-2 flex-wrap pt-0.5">
                                  <span className="text-xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
                                    {formatIdrCurrency(finalAmount)}
                                  </span>
                                  {finalAmount < item.priceIdr && (
                                    <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                                      {formatIdrCurrency(item.priceIdr)}
                                    </span>
                                  )}
                                </div>

                                <p className="text-[13px] text-slate-600 leading-relaxed">
                                  {item.description}
                                </p>
                              </div>

                              <button
                                type="button"
                                disabled={creatingTx || !isAccountSecured || coveredByPass}
                                onClick={() => void handleStartPaygCheckout(item.id)}
                                className={`w-full inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 text-xs sm:text-[13px] font-semibold rounded-full transition-colors cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 disabled:cursor-not-allowed whitespace-nowrap ${
                                  coveredByPass
                                    ? ''
                                    : 'bg-brand-600 hover:bg-brand-700 text-white shadow-xs'
                                }`}
                              >
                                {isBusyThis ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : coveredByPass ? (
                                  <Check className="w-4 h-4" />
                                ) : isFullCredit ? (
                                  <Wallet className="w-4 h-4" />
                                ) : isActiveAddon ? (
                                  <RefreshCw className="w-4 h-4" />
                                ) : (
                                  <QrCode className="w-4 h-4" />
                                )}
                                <span>
                                  {coveredByPass
                                    ? 'Tercakup di Paket Aktif'
                                    : isFullCredit
                                      ? isActiveAddon
                                        ? 'Perpanjang pakai Kredit'
                                        : 'Beli dengan Kredit'
                                      : isActiveAddon
                                        ? 'Perpanjang +30 Hari'
                                        : 'Bayar QRIS'}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'qris' && transaction && (
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5 text-center max-w-md mx-auto">
              <div>
                <p className="inline-flex items-center justify-center gap-2 text-sm sm:text-base font-semibold text-slate-900">
                  {activePaygTransactionDef ? (
                    (() => {
                      const ActivePaygIcon = PAYG_ITEM_ICONS[activePaygTransactionDef.id];
                      return <ActivePaygIcon className="w-5 h-5 text-brand-600 shrink-0" />;
                    })()
                  ) : (
                    <TierBadgeIcon tier={selectedTier} className="w-5 h-5 shrink-0" />
                  )}
                  <span>
                    {activePaygTransactionDef
                      ? `${activePaygTransactionDef.name}${activePaygTransactionDef.durationDays ? ` · ${activePaygTransactionDef.durationDays} Hari` : ' · Permanen'}`
                      : `${PLAN_DEFINITIONS[selectedTier].name} · ${transaction.durationDays || selectedDuration} Hari`}
                  </span>
                </p>
                <p className="mt-1.5 text-2xl sm:text-[28px] font-bold font-mono tabular-nums tracking-tight text-slate-900">
                  {Number.isFinite(transaction.amount)
                    ? formatIdrCurrency(transaction.amount)
                    : formatIdrCurrency(
                        getPlanDurationPrice(selectedTier, selectedDuration, isFirstTimeBuyer),
                      )}
                </p>
                {((transaction.referralDiscountIdr ?? 0) > 0 ||
                  (transaction.creditUsedIdr ?? 0) > 0) && (
                  <p className="mt-1 text-xs sm:text-[13px] text-emerald-700 font-medium">
                    Hemat{' '}
                    {formatIdrCurrency(
                      (transaction.referralDiscountIdr ?? 0) +
                        (transaction.creditUsedIdr ?? 0),
                    )}{' '}
                    dari {formatIdrCurrency(transaction.baseAmount ?? transaction.amount)}
                  </p>
                )}
                <div className="mt-2 flex items-center justify-center gap-2 text-xs sm:text-[13px] text-slate-500 flex-wrap">
                  {transaction.referenceId && (
                    <span className="font-mono">{transaction.referenceId}</span>
                  )}
                  {transaction.expiresAtMs && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                          isQrisExpiredLocally
                            ? 'text-red-600 font-semibold'
                            : 'text-slate-600'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {isQrisExpiredLocally
                          ? 'Kedaluwarsa'
                          : `Batas ${formatRemainingCountdown(transaction.expiresAtMs, nowMs)}`}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {isQrisExpiredLocally ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-[13px] text-amber-900 space-y-1.5 leading-relaxed">
                  <p className="font-semibold">Waktu pembayaran QRIS telah habis.</p>
                  <p>Buat kode QRIS baru untuk melanjutkan pembayaran.</p>
                </div>
              ) : qrDataUrl ? (
                <div className="inline-flex flex-col items-center p-4 sm:p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
                  <img
                    src={qrDataUrl}
                    alt="Kode QRIS Pembayaran"
                    className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                  />
                  <span className="mt-2.5 text-xs sm:text-[13px] text-slate-500">
                    Pindai dengan QRIS e-wallet atau mobile banking
                  </span>
                </div>
              ) : transaction.payUrl ? (
                <a
                  href={transaction.payUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs"
                >
                  <span>Buka Halaman Pembayaran QRIS</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <p className="text-xs sm:text-[13px] text-red-600">
                  Kode QRIS tidak tersedia untuk transaksi ini. Silakan pilih ulang.
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1">
                {isQrisExpiredLocally ? (
                  <button
                    type="button"
                    disabled={creatingTx}
                    onClick={() => {
                      if (activePaygTransactionDef) {
                        void handleStartPaygCheckout(activePaygTransactionDef.id);
                      } else {
                        void handleStartCheckout(
                          selectedTier,
                          isValidPassDurationDays(transaction.durationDays)
                            ? transaction.durationDays
                            : selectedDuration,
                        );
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {creatingTx ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>Buat QRIS Baru</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkingTx}
                    onClick={() => void pollStatus(false)}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {checkingTx ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>Saya Sudah Bayar · Cek Status</span>
                  </button>
                )}

                {!isQrisExpiredLocally && transaction.payUrl && qrDataUrl && (
                  <a
                    href={transaction.payUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-medium text-brand-600 hover:text-brand-700 py-2"
                  >
                    <span>Atau buka halaman Paymenku</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setStep('select');
                    setTransaction(null);
                    setErrorMsg(null);
                  }}
                  className="text-xs sm:text-[13px] font-medium text-slate-500 hover:text-slate-800 py-2 cursor-pointer"
                >
                  Pilih paket atau item lain
                </button>
              </div>
            </div>
          )}

          {step === 'paid' && (
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 text-center max-w-md mx-auto space-y-4">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto ${
                  activePaygTransactionDef
                    ? 'bg-brand-50 border-brand-200 text-brand-600'
                    : entitlement.effectiveTier === 'agency'
                      ? 'bg-slate-900 border-slate-800'
                      : entitlement.effectiveTier === 'pic'
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-brand-50 border-brand-200'
                }`}
              >
                {activePaygTransactionDef ? (
                  (() => {
                    const ActivePaygIcon = PAYG_ITEM_ICONS[activePaygTransactionDef.id];
                    return <ActivePaygIcon className="w-7 h-7" />;
                  })()
                ) : (
                  <TierBadgeIcon tier={entitlement.effectiveTier} className="w-9 h-9" />
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold tracking-tight text-slate-900">
                  {transaction?.amount === 0 && (transaction?.creditUsedIdr ?? 0) > 0
                    ? 'Aktivasi dengan Kredit Berhasil'
                    : 'Pembayaran Berhasil'}
                </h3>
                {activePaygTransactionDef ? (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    <strong>{activePaygTransactionDef.name}</strong> telah aktif di akun Anda.
                  </p>
                ) : (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    <strong>{PLAN_DEFINITIONS[entitlement.effectiveTier].name}</strong>{' '}
                    aktif hingga{' '}
                    {entitlement.planExpiresAtMs
                      ? new Intl.DateTimeFormat('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        }).format(new Date(entitlement.planExpiresAtMs))
                      : '30 hari ke depan'}
                    .
                  </p>
                )}
                {transaction?.amount === 0 && (transaction?.creditUsedIdr ?? 0) > 0 && (
                  <p className="text-xs text-emerald-700 font-medium">
                    Dibayar penuh menggunakan saldo kredit ({formatIdrCurrency(transaction.creditUsedIdr ?? 0)}).
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleDonePaid()}
                className="w-full min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                Selesai
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
