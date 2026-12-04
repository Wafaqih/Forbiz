import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import {
  formatIdrCurrency,
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  checkTransactionStatus,
  createQrisCheckout,
  type BillingTransaction,
} from '@/src/services/billingService';
import { useModalFocusTrap } from '@/src/utils/useModalFocusTrap';

interface UpgradePassModalProps {
  open: boolean;
  reason?: string | null;
  initialTier?: PaidPlanTier;
  onClose: () => void;
}

const PAID_PLANS: PaidPlanTier[] = ['pic', 'creator', 'agency'];

export function UpgradePassModal({
  open,
  reason,
  initialTier,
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
  const [selectedTier, setSelectedTier] = useState<PaidPlanTier>(
    initialTier ?? getNextUpgradeTier(entitlement.effectiveTier),
  );
  const [creatingTx, setCreatingTx] = useState(false);
  const [checkingTx, setCheckingTx] = useState(false);
  const [transaction, setTransaction] = useState<BillingTransaction | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('select');
    setSelectedTier(initialTier ?? getNextUpgradeTier(entitlement.effectiveTier));
    setTransaction(null);
    setQrDataUrl(null);
    setErrorMsg(null);
    setCreatingTx(false);
    setCheckingTx(false);
  }, [entitlement.effectiveTier, initialTier, open]);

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

  useEffect(() => {
    if (!open || step !== 'qris' || !transaction || transaction.status !== 'pending') {
      return;
    }

    const timer = window.setInterval(() => {
      void pollStatus(true);
    }, 4500);

    return () => window.clearInterval(timer);
  }, [open, pollStatus, step, transaction]);

  if (!open) return null;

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

  const handleStartCheckout = async (tier: PaidPlanTier) => {
    if (creatingTx || !isAccountSecured) return;
    setSelectedTier(tier);
    setErrorMsg(null);
    setCreatingTx(true);
    try {
      const tx = await createQrisCheckout(tier, profile?.name);
      setTransaction(tx);
      setStep('qris');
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pass-title"
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 overflow-y-auto"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full bg-white border-0 sm:border sm:border-slate-200 rounded-none sm:rounded-[20px] shadow-xl overflow-hidden flex flex-col h-full sm:h-auto sm:max-h-[88vh] sm:my-auto focus:outline-none ${
          step === 'select' && !entitlement.isPermanent ? 'sm:max-w-4xl' : 'sm:max-w-lg'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="upgrade-pass-title"
              className="text-base font-bold text-slate-900"
            >
              {step === 'qris'
                ? 'Pembayaran QRIS'
                : step === 'paid'
                  ? 'Pass Aktif'
                  : 'Aktifkan Pass 30 Hari'}
            </h2>
            {step === 'select' && (
              <p className="text-xs text-slate-500 mt-0.5">
                Sekali bayar untuk 30 hari, tanpa langganan otomatis.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto">
          {reason && step === 'select' && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{reason}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {entitlement.isPermanent ? (
            <div className="py-4 text-center max-w-sm mx-auto space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto">
                <TierBadgeIcon tier="agency" className="w-9 h-9" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Agensi Aktif Permanen
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Akun Anda sudah memiliki akses penuh Agensi secara permanen tanpa perlu berlangganan.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          ) : step === 'select' && (
            <>
              {!isAccountSecured && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                  <div className="flex items-start gap-2.5 text-sm text-amber-950">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <div>
                      <p className="font-semibold">Amankan akun sebelum berlangganan</p>
                      <p className="mt-0.5 text-xs text-amber-800">
                        Buat password atau kaitkan akun Google terlebih dahulu agar masa aktif Pass Anda tidak hilang saat berganti perangkat.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleLinkGoogleFromModal()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-amber-300 rounded-xl cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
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
                      className="px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 rounded-xl cursor-pointer"
                    >
                      Buat Password di Menu Akun
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {PAID_PLANS.map((tier) => {
                const def = PLAN_DEFINITIONS[tier];
                const isCurrentActive =
                  entitlement.isActivePass && entitlement.effectiveTier === tier;
                const isBusyThis = creatingTx && selectedTier === tier;

                return (
                  <div
                    key={tier}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      tier === 'creator'
                        ? 'border-brand-300 bg-brand-50/25'
                        : tier === 'pic'
                          ? 'border-emerald-300 bg-emerald-50/25'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TierBadgeIcon tier={tier} className="w-6 h-6 shrink-0" />
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {def.name}
                          </h3>
                        </div>
                        {isCurrentActive && (
                          <span
                            className={`text-xs font-medium shrink-0 ${
                              tier === 'pic' ? 'text-emerald-700' : 'text-brand-700'
                            }`}
                          >
                            Aktif
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                          {formatIdrCurrency(def.promoPriceIdr)}
                        </span>
                        {def.normalPriceIdr && (
                          <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                            {formatIdrCurrency(def.normalPriceIdr)}
                          </span>
                        )}
                        <span className="text-xs text-slate-500">/ 30 hari</span>
                      </div>

                      <ul className="space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                        {def.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                tier === 'pic' ? 'text-emerald-600' : 'text-brand-600'
                              }`}
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled={creatingTx || !isAccountSecured}
                      onClick={() => void handleStartCheckout(tier)}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        tier === 'creator'
                          ? 'bg-brand-600 hover:bg-brand-700 text-white'
                          : tier === 'pic'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {isBusyThis ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <QrCode className="w-4 h-4" />
                      )}
                      {isCurrentActive ? 'Perpanjang QRIS' : 'Bayar QRIS'}
                    </button>
                  </div>
                );
              })}
              </div>
            </>
          )}

          {step === 'qris' && transaction && (
            <div className="space-y-5 text-center max-w-sm mx-auto">
              <div>
                <p className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-slate-900">
                  <TierBadgeIcon tier={selectedTier} className="w-5 h-5 shrink-0" />
                  <span>{PLAN_DEFINITIONS[selectedTier].name} · 30 Hari</span>
                </p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {Number.isFinite(transaction.amount)
                    ? formatIdrCurrency(transaction.amount)
                    : formatIdrCurrency(PLAN_DEFINITIONS[selectedTier].promoPriceIdr)}
                </p>
                {transaction.referenceId && (
                  <p className="mt-1 text-xs font-mono text-slate-500">
                    Ref: {transaction.referenceId}
                  </p>
                )}
              </div>

              {qrDataUrl ? (
                <div className="inline-flex flex-col items-center p-4 bg-white border border-slate-200 rounded-2xl">
                  <img
                    src={qrDataUrl}
                    alt="Kode QRIS Pembayaran"
                    className="w-56 h-56 object-contain"
                  />
                  <span className="mt-2 text-xs text-slate-500">
                    Pindai dengan QRIS e-wallet atau mobile banking
                  </span>
                </div>
              ) : transaction.payUrl ? (
                <a
                  href={transaction.payUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl"
                >
                  <span>Buka Halaman Pembayaran QRIS</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <p className="text-xs text-red-600">
                  Kode QRIS tidak tersedia untuk transaksi ini. Silakan pilih paket ulang.
                </p>
              )}

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  disabled={checkingTx}
                  onClick={() => void pollStatus(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl cursor-pointer"
                >
                  {checkingTx ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  Saya Sudah Bayar · Cek Status
                </button>

                {transaction.payUrl && qrDataUrl && (
                  <a
                    href={transaction.payUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 py-1.5"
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
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 py-2 cursor-pointer"
                >
                  Pilih paket lain
                </button>
              </div>
            </div>
          )}

          {step === 'paid' && (
            <div className="py-4 text-center max-w-sm mx-auto space-y-4">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto ${
                  entitlement.effectiveTier === 'agency'
                    ? 'bg-slate-900 border-slate-800'
                    : entitlement.effectiveTier === 'pic'
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-brand-50 border-brand-200'
                }`}
              >
                <TierBadgeIcon tier={entitlement.effectiveTier} className="w-9 h-9" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Pembayaran Berhasil
                </h3>
                <p className="mt-1 text-sm text-slate-600">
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
              </div>
              <button
                type="button"
                onClick={() => void handleDonePaid()}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl cursor-pointer"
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
