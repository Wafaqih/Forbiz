import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Loader2,
  QrCode,
  Receipt,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import {
  formatIdrCurrency,
  isPremiumComponentType,
  isValidPaygItemId,
  PAYG_ITEMS,
  PLAN_DEFINITIONS,
  PREMIUM_COMPONENT_LABELS,
  type PlanTier,
} from '@/src/config/plans';
import type {
  BillingTransaction,
  UserEntitlement,
} from '@/src/services/billingService';

interface AccountBillingTabProps {
  entitlement: UserEntitlement;
  onResumeTransaction: (tx: BillingTransaction) => void;
  onRefreshEntitlement: () => Promise<UserEntitlement | null>;
}

function getPlanName(rawTier: string): string {
  if (rawTier === 'pic' || rawTier === 'creator' || rawTier === 'agency' || rawTier === 'starter') {
    return PLAN_DEFINITIONS[rawTier as PlanTier].name;
  }
  return rawTier;
}

function getTransactionTitle(tx: BillingTransaction): string {
  if (tx.itemKind === 'payg' && isValidPaygItemId(tx.paygItemId)) {
    return PAYG_ITEMS[tx.paygItemId].name;
  }
  return `${getPlanName(tx.planTier)} · ${tx.durationDays} hari`;
}

function formatDateTimeShort(ms: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function getStatusMeta(status: string, expiresAtMs: number | null, nowMs: number): {
  label: string;
  badgeClass: string;
  icon: 'paid' | 'pending' | 'expired' | 'failed';
  isResumablePending: boolean;
} {
  if (status === 'paid') {
    return {
      label: 'Lunas',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: 'paid',
      isResumablePending: false,
    };
  }
  if (status === 'pending') {
    if (expiresAtMs !== null && expiresAtMs <= nowMs) {
      return {
        label: 'Kedaluwarsa',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        icon: 'expired',
        isResumablePending: false,
      };
    }
    return {
      label: 'Menunggu Bayar',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: 'pending',
      isResumablePending: true,
    };
  }
  if (status === 'expired') {
    return {
      label: 'Kedaluwarsa',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      icon: 'expired',
      isResumablePending: false,
    };
  }
  return {
    label: 'Gagal',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    icon: 'failed',
    isResumablePending: false,
  };
}

function renderStatusIcon(icon: 'paid' | 'pending' | 'expired' | 'failed') {
  switch (icon) {
    case 'paid':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'pending':
    case 'expired':
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
    case 'failed':
      return <XCircle className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function AccountBillingTab({
  entitlement,
  onResumeTransaction,
  onRefreshEntitlement,
}: AccountBillingTabProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const nowMs = Date.now();
  const planDef = PLAN_DEFINITIONS[entitlement.effectiveTier];
  const limits = entitlement.limits;
  const addons = entitlement.addons;
  const availableCreditIdr = entitlement.availableCreditIdr ?? 0;
  const reservedCreditIdr = entitlement.reservedCreditIdr ?? 0;

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshEntitlement();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyReferralCode = async () => {
    if (!entitlement.referralCode) return;
    try {
      await navigator.clipboard.writeText(entitlement.referralCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const isStarterMonthlyForms = entitlement.effectiveTier === 'starter';
  const usedFormsCount = isStarterMonthlyForms
    ? (entitlement.formsCreatedThisMonth ?? 0)
    : entitlement.formsCreatedTotal;

  const capacityItems: Array<{ label: string; value: string }> = [
    {
      label: isStarterMonthlyForms ? 'Formulir Bulan Ini' : 'Formulir Dibuat',
      value:
        limits.maxFormsTotal === null
          ? `${entitlement.formsCreatedTotal} (Unlimited)`
          : isStarterMonthlyForms
            ? `${usedFormsCount} / ${limits.maxFormsTotal} (reset tiap bulan)`
            : `${usedFormsCount} / ${limits.maxFormsTotal}`,
    },
    {
      label: 'Respons per Formulir',
      value: `Maks. ${limits.maxResponsesPerForm.toLocaleString('id-ID')}`,
    },
    {
      label: 'Daftar Item',
      value:
        limits.maxTakeItemLists === null
          ? `Unlimited (${limits.maxItemsPerTakeList.toLocaleString('id-ID')} item/daftar)`
          : `${limits.maxTakeItemLists} daftar (${limits.maxItemsPerTakeList} item)`,
    },
    {
      label: 'Sheet Batch / Grup',
      value:
        limits.maxBatchesPerGroup > 0
          ? `Maks. ${limits.maxBatchesPerGroup} sheet`
          : 'Tidak tersedia',
    },
    {
      label: 'Ukuran Upload File',
      value: `Maks. ${limits.maxUploadSizeMB} MB`,
    },
    {
      label: 'Tim & Partner',
      value:
        limits.maxMembers === null
          ? 'Unlimited Anggota & Partner'
          : `${limits.maxMembers} Anggota · ${
              limits.maxPartners === 0 ? 'Tanpa Partner' : `${limits.maxPartners} Partner`
            }`,
    },
    {
      label: 'Rekapitulasi',
      value:
        limits.maxRecaps === 0
          ? limits.allowCustomPdfWatermark
            ? 'Custom Logo PDF'
            : !limits.pdfWatermark
              ? 'PDF Tanpa Watermark'
              : 'Tidak tersedia'
          : `${
              limits.maxRecaps === null
                ? `Unlimited (${limits.maxFormsPerRecap} form/rekap)`
                : `${limits.maxRecaps} rekap (${limits.maxFormsPerRecap} form/rekap)`
            }${
              limits.allowCustomPdfWatermark
                ? ' · Custom Logo PDF'
                : !limits.pdfWatermark
                  ? ' · PDF Tanpa Watermark'
                  : ''
            }`,
    },
    {
      label: 'Brankas & Halaman Baru',
      value: `${limits.allowSensitiveVault ? 'Brankas Aktif' : 'Brankas Nonaktif'} · ${
        limits.maxPageBreaksPerForm === null
          ? 'Halaman Unlimited'
          : limits.maxPageBreaksPerForm === 0
            ? '1 hal/form'
            : `${limits.maxPageBreaksPerForm + 1} hal/form`
      }`,
    },
  ];

  const activeAddonNotes: string[] = [];
  if ((addons?.extraFormsQuota ?? 0) > 0) {
    activeAddonNotes.push(`+${addons?.extraFormsQuota} slot formulir permanen`);
  }
  if ((addons?.extraRecapsQuota ?? 0) > 0) {
    activeAddonNotes.push(`+${addons?.extraRecapsQuota} slot rekap permanen`);
  }
  if ((addons?.extraTakeItemListsQuota ?? 0) > 0) {
    activeAddonNotes.push(`+${addons?.extraTakeItemListsQuota} daftar item permanen`);
  }
  if ((addons?.extraMembersQuota ?? 0) > 0) {
    activeAddonNotes.push(`+${addons?.extraMembersQuota} slot anggota permanen`);
  }
  if ((addons?.extraPartnersQuota ?? 0) > 0) {
    activeAddonNotes.push(`+${addons?.extraPartnersQuota} slot partner permanen`);
  }
  if (addons?.vaultAddonExpiresAtMs && addons.vaultAddonExpiresAtMs > nowMs) {
    activeAddonNotes.push(
      `Brankas s.d. ${formatDateTimeShort(addons.vaultAddonExpiresAtMs)}`,
    );
  }
  if (addons?.multipageAddonExpiresAtMs && addons.multipageAddonExpiresAtMs > nowMs) {
    activeAddonNotes.push(
      `Halaman Baru s.d. ${formatDateTimeShort(addons.multipageAddonExpiresAtMs)}`,
    );
  }
  if (addons?.cleanPdfAddonExpiresAtMs && addons.cleanPdfAddonExpiresAtMs > nowMs) {
    activeAddonNotes.push(
      `PDF Tanpa Watermark s.d. ${formatDateTimeShort(addons.cleanPdfAddonExpiresAtMs)}`,
    );
  }
  if (addons?.customPdfLogoAddonExpiresAtMs && addons.customPdfLogoAddonExpiresAtMs > nowMs) {
    activeAddonNotes.push(
      `Custom Logo PDF s.d. ${formatDateTimeShort(addons.customPdfLogoAddonExpiresAtMs)}`,
    );
  }
  if (addons?.componentAddonsExpiresAt) {
    for (const [compKey, expMs] of Object.entries(addons.componentAddonsExpiresAt)) {
      if (
        compKey !== 'page_break' &&
        isPremiumComponentType(compKey) &&
        typeof expMs === 'number' &&
        expMs > nowMs
      ) {
        activeAddonNotes.push(
          `${PREMIUM_COMPONENT_LABELS[compKey]} s.d. ${formatDateTimeShort(expMs)}`,
        );
      }
    }
  }

  return (
    <div
      id="account-panel-tagihan"
      role="tabpanel"
      aria-labelledby="account-tab-tagihan"
      className="space-y-6 fb-panel-enter"
    >
      {/* Capacity Summary */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
        <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center shrink-0">
              <TierBadgeIcon tier={entitlement.effectiveTier} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Kapasitas Paket {planDef.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                {planDef.tagline}
              </p>
            </div>
          </div>

          {entitlement.isActivePass && !entitlement.isPermanent && entitlement.planExpiresAtMs && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full tabular-nums shrink-0 self-start sm:self-center">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Berlaku s.d. {formatDateTimeShort(entitlement.planExpiresAtMs)}</span>
            </span>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5">
            {capacityItems.map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="text-xs font-medium text-slate-500">{item.label}</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>

          {activeAddonNotes.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <p className="text-xs font-medium text-slate-500">Ketengan aktif</p>
              <div className="flex flex-wrap gap-2">
                {activeAddonNotes.map((note) => (
                  <span
                    key={note}
                    className="inline-flex items-center px-3 py-1 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full tabular-nums"
                  >
                    {note}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Referral & Credit Balance */}
      {!entitlement.isPermanent && (
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
          <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  Referral &amp; Kredit Saldo
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 leading-relaxed max-w-2xl">
                  Bagikan kode referral Anda ke siapa saja. Teman mendapat diskon 10% pada Paket pertama, dan Anda mendapat kredit 15% setelah pembayaran QRIS mereka lunas. Kredit dapat dipakai memotong atau membeli penuh Paket dan Ketengan.
                </p>
              </div>
            </div>

            {entitlement.referralCode ? (
              <div className="inline-flex items-center gap-2 bg-slate-50/70 border border-slate-200 rounded-full pl-4 pr-1.5 py-1.5 shrink-0 self-start lg:self-center">
                <span className="text-xs sm:text-sm font-bold font-mono tracking-wider text-slate-900 select-all">
                  {entitlement.referralCode}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyReferralCode()}
                  aria-label="Salin kode referral"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-9 sm:min-h-8 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Kode</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Memuat...' : 'Muat Kode'}</span>
              </button>
            )}
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div
                className={`p-4 rounded-2xl border space-y-1 ${
                  availableCreditIdr > 0
                    ? 'bg-brand-50/40 border-brand-200/80'
                    : 'bg-slate-50/70 border-slate-200/80'
                }`}
              >
                <dt className="text-xs font-medium text-slate-500">
                  Saldo Kredit Tersedia
                </dt>
                <dd>
                  <span
                    className={`text-lg sm:text-xl font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums tracking-tight ${
                      availableCreditIdr > 0 ? 'text-brand-700' : 'text-slate-900'
                    }`}
                  >
                    {formatIdrCurrency(availableCreditIdr)}
                  </span>
                  {reservedCreditIdr > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-xs text-amber-700 tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {formatIdrCurrency(reservedCreditIdr)} tertahan di tagihan pending
                      </span>
                    </span>
                  )}
                  {(entitlement.creditBalanceIdr ?? 0) > 0 && entitlement.creditExpiresAtMs && (
                    <span className="block text-xs text-slate-500 mt-1 tabular-nums">
                      Berlaku s.d.{' '}
                      {new Intl.DateTimeFormat('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }).format(new Date(entitlement.creditExpiresAtMs))}
                    </span>
                  )}
                </dd>
              </div>

              <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl space-y-1">
                <dt className="text-xs font-medium text-slate-500">
                  Referral Berhasil
                </dt>
                <dd className="text-lg sm:text-xl font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums text-slate-900">
                  {entitlement.referralStats?.invitedPaidCount ?? 0}
                  <span className="ml-1.5 text-xs font-medium font-sans text-slate-500">
                    transaksi lunas
                  </span>
                </dd>
              </div>

              <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl space-y-1">
                <dt className="text-xs font-medium text-slate-500">
                  Total Kredit Didapat
                </dt>
                <dd className="text-lg sm:text-xl font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums text-slate-900">
                  {formatIdrCurrency(entitlement.referralStats?.totalEarnedIdr ?? 0)}
                </dd>
              </div>
            </dl>

            {(entitlement.creditLedger?.length ?? 0) > 0 && (
              <div className="pt-5 border-t border-slate-100 space-y-3">
                <h3 className="text-xs font-semibold text-slate-500">
                  Riwayat Mutasi Kredit
                </h3>
                <ul className="divide-y divide-slate-100">
                  {entitlement.creditLedger!.slice(0, 8).map((entry) => {
                    const isPositive = entry.amountIdr > 0;
                    return (
                      <li
                        key={entry.id}
                        className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 text-xs sm:text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {entry.description ||
                              (entry.entryType === 'referral_reward'
                                ? 'Reward referral'
                                : entry.entryType === 'checkout_spend'
                                  ? 'Pemakaian kredit'
                                  : entry.entryType === 'expired'
                                    ? 'Kredit kedaluwarsa'
                                    : 'Penyesuaian kredit')}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                            {formatDateTimeShort(entry.createdAtMs)}
                            {entry.referenceId ? (
                              <>
                                {' · '}
                                <span className="font-mono">{entry.referenceId}</span>
                              </>
                            ) : null}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`text-sm font-['Inter',ui-sans-serif,system-ui,sans-serif] font-semibold tabular-nums ${
                              isPositive
                                ? 'text-emerald-700'
                                : entry.entryType === 'expired'
                                  ? 'text-slate-500'
                                  : 'text-slate-900'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatIdrCurrency(entry.amountIdr)}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                            Saldo {formatIdrCurrency(entry.balanceAfterIdr)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Transaction History */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden">
        <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Transaksi
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Catatan pembayaran QRIS untuk paket dan item Ketengan.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {refreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Perbarui</span>
          </button>
        </div>

        {entitlement.transactions.length === 0 ? (
          <div className="p-6 py-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Receipt className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-slate-700">
              Belum ada transaksi pembayaran
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              Riwayat transaksi QRIS Anda akan muncul di sini setelah memulai pembayaran Paket atau Ketengan.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                    <th className="py-3.5 pl-6 pr-4">Tanggal</th>
                    <th className="py-3.5 px-4">Item / Paket</th>
                    <th className="py-3.5 px-4">Referensi</th>
                    <th className="py-3.5 px-4 text-right">Nominal</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 pl-4 pr-6 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {entitlement.transactions.map((tx) => {
                    const meta = getStatusMeta(tx.status, tx.expiresAtMs, nowMs);
                    const canResume =
                      meta.isResumablePending &&
                      (Boolean(tx.qrString) || Boolean(tx.payUrl));
                    const statusLabel =
                      tx.channelCode === 'credit' && tx.status === 'paid'
                        ? 'Lunas (Kredit)'
                        : meta.label;
                    return (
                      <tr
                        key={tx.referenceId}
                        className="hover:bg-slate-50/60 transition-colors"
                      >
                        <td className="py-3.5 pl-6 pr-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTimeShort(tx.paidAtMs ?? tx.createdAtMs)}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {getTransactionTitle(tx)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                          {tx.referenceId}
                        </td>
                        <td className="py-3.5 px-4 text-right font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatIdrCurrency(tx.amount)}
                          {(tx.creditUsedIdr ?? 0) > 0 && (
                            <span className="block text-[11px] font-medium text-emerald-700">
                              Kredit {formatIdrCurrency(tx.creditUsedIdr ?? 0)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.badgeClass}`}
                          >
                            {renderStatusIcon(meta.icon)}
                            <span>{statusLabel}</span>
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                          {canResume ? (
                            <button
                              type="button"
                              onClick={() => onResumeTransaction(tx)}
                              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>Lanjutkan QRIS</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-100">
              {entitlement.transactions.map((tx) => {
                const meta = getStatusMeta(tx.status, tx.expiresAtMs, nowMs);
                const canResume =
                  meta.isResumablePending &&
                  (Boolean(tx.qrString) || Boolean(tx.payUrl));
                const statusLabel =
                  tx.channelCode === 'credit' && tx.status === 'paid'
                    ? 'Lunas (Kredit)'
                    : meta.label;
                return (
                  <div key={tx.referenceId} className="px-5 py-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {getTransactionTitle(tx)}
                        </p>
                        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                          {formatDateTimeShort(tx.paidAtMs ?? tx.createdAtMs)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums text-slate-900">
                          {formatIdrCurrency(tx.amount)}
                        </p>
                        {(tx.creditUsedIdr ?? 0) > 0 && (
                          <p className="text-[11px] font-medium tabular-nums text-emerald-700">
                            Kredit {formatIdrCurrency(tx.creditUsedIdr ?? 0)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.badgeClass}`}
                      >
                        {renderStatusIcon(meta.icon)}
                        <span>{statusLabel}</span>
                      </span>
                      <span className="text-xs font-mono text-slate-500 truncate max-w-full">
                        {tx.referenceId}
                      </span>
                    </div>

                    {canResume && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => onResumeTransaction(tx)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-4 min-h-11 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Lanjutkan QRIS</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
