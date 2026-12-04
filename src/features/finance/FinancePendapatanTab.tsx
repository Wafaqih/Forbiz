import { useEffect, useMemo, useState, type FormEvent, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Globe,
  LayoutDashboard,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { formatRupiah } from '@/src/features/finance/financePaymentShared';
import {
  PAYMENT_HOLDER_MAX_LENGTH,
  PAYMENT_NUMBER_MAX_LENGTH,
  PAYMENT_PROVIDER_MAX_LENGTH,
} from '@/src/services/teamService';
import type { EarningsLedgerItem } from '@/src/types/recap';
import type { PaymentMethod, VisibilityScope } from '@/src/types/user';
import { formatIndonesianDate } from '@/src/utils/date';

export interface PaymentFieldErrors {
  providerName?: string;
  accountNumber?: string;
  accountHolder?: string;
}

type EarningsRoleFilter = 'all' | 'owner' | 'partner' | 'personal';

interface FinancePendapatanTabProps {
  paymentVisibility: VisibilityScope;
  isAccountSecured: boolean;
  maintenanceLocked?: boolean;
  totalEarnings: number;
  earningsItems: EarningsLedgerItem[];
  earningsLoaded: boolean;
  earningsLoadError: string | null;
  onRetryEarnings: () => void;
  dashboardEarningsWidget: boolean;
  onToggleDashboardWidget: (nextEnabled: boolean) => void;
  onGoToPembayaran: () => void;
  paymentMethods: PaymentMethod[];
  paymentMethodsLoaded: boolean;
  paymentMethodsLoadError: string | null;
  onRetryPaymentMethods: () => void;
  activePaymentId: string | null;
  paymentFormMode: 'closed' | 'add' | 'edit';
  providerInputRef: RefObject<HTMLInputElement | null>;
  providerInput: string;
  numberInput: string;
  holderInput: string;
  paymentFieldErrors: PaymentFieldErrors;
  savingPayment: boolean;
  selectingPaymentId: string | null;
  savingVisibility: boolean;
  paymentError: string | null;
  copiedMethodId: string | null;
  confirmDeleteMethodId: string | null;
  onProviderInputChange: (val: string) => void;
  onNumberInputChange: (val: string) => void;
  onHolderInputChange: (val: string) => void;
  onOpenAddPaymentForm: () => void;
  onOpenEditPaymentForm: (method: PaymentMethod) => void;
  onClosePaymentForm: () => void;
  onSavePayment: (e: FormEvent) => Promise<void>;
  onSelectDisplayedPayment: (method: PaymentMethod) => Promise<void>;
  onCopyAccountNumber: (method: PaymentMethod) => Promise<void>;
  onSetConfirmDeleteMethodId: (id: string | null) => void;
  onDeletePaymentMethod: (method: PaymentMethod) => Promise<void>;
  onChangePaymentVisibility: (scope: VisibilityScope) => Promise<void>;
}

export function FinancePendapatanTab({
  paymentVisibility,
  isAccountSecured,
  maintenanceLocked = false,
  totalEarnings,
  earningsItems,
  earningsLoaded,
  earningsLoadError,
  onRetryEarnings,
  dashboardEarningsWidget,
  onToggleDashboardWidget,
  onGoToPembayaran,
  paymentMethods,
  paymentMethodsLoaded,
  paymentMethodsLoadError,
  onRetryPaymentMethods,
  activePaymentId,
  paymentFormMode,
  providerInputRef,
  providerInput,
  numberInput,
  holderInput,
  paymentFieldErrors,
  savingPayment,
  selectingPaymentId,
  savingVisibility,
  paymentError,
  copiedMethodId,
  confirmDeleteMethodId,
  onProviderInputChange,
  onNumberInputChange,
  onHolderInputChange,
  onOpenAddPaymentForm,
  onOpenEditPaymentForm,
  onClosePaymentForm,
  onSavePayment,
  onSelectDisplayedPayment,
  onCopyAccountNumber,
  onSetConfirmDeleteMethodId,
  onDeletePaymentMethod,
  onChangePaymentVisibility,
}: FinancePendapatanTabProps) {
  const [roleFilter, setRoleFilter] = useState<EarningsRoleFilter>('all');

  const distinctRoles = useMemo(() => {
    const roles = new Set<EarningsLedgerItem['role']>();
    for (const item of earningsItems) {
      roles.add(item.role);
    }
    return roles;
  }, [earningsItems]);

  useEffect(() => {
    if (roleFilter !== 'all' && !distinctRoles.has(roleFilter)) {
      setRoleFilter('all');
    }
  }, [distinctRoles, roleFilter]);

  const filteredEarningsItems = useMemo(() => {
    if (roleFilter === 'all') return earningsItems;
    return earningsItems.filter((item) => item.role === roleFilter);
  }, [earningsItems, roleFilter]);

  const availableRoleFilters: { id: EarningsRoleFilter; label: string }[] = useMemo(() => {
    const options: { id: EarningsRoleFilter; label: string }[] = [
      { id: 'all', label: 'Semua' },
    ];
    if (distinctRoles.has('owner')) {
      options.push({ id: 'owner', label: 'Pembuat Rekap' });
    }
    if (distinctRoles.has('partner')) {
      options.push({ id: 'partner', label: 'Partner' });
    }
    if (distinctRoles.has('personal')) {
      options.push({ id: 'personal', label: 'Langsung' });
    }
    return options;
  }, [distinctRoles]);

  return (
    <div
      id="finance-panel-pendapatan"
      role="tabpanel"
      aria-labelledby="finance-tab-pendapatan"
      className="space-y-6 fb-panel-enter"
    >
      {/* 1. Hero Highlight Card: Total Pendapatan Tercatat */}
      <section className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden">
        {/* Subtle decorative background rings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 220"
          fill="none"
          className="pointer-events-none absolute -right-8 -bottom-10 w-64 sm:w-80 h-auto opacity-[0.14]"
        >
          <circle cx="230" cy="145" r="104" stroke="white" strokeWidth="26" />
          <circle cx="145" cy="190" r="68" stroke="white" strokeWidth="18" />
        </svg>

        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="min-w-0 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl bg-white/18 border border-white/25 text-white flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-blue-50">
                Total Pendapatan Tercatat
              </span>
            </div>

            <p className="text-3xl sm:text-[42px] leading-tight font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums tracking-tight text-white">
              {formatRupiah(totalEarnings)}
            </p>

            <p className="text-xs sm:text-sm text-blue-50/90 max-w-xl leading-relaxed">
              Akumulasi pendapatan bersih yang tercatat dari rekapitulasi dan pembayaran langsung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {dashboardEarningsWidget ? (
              <Link
                to="/"
                className="fb-highlight-pill-cta inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] whitespace-nowrap"
              >
                <span>Lihat di Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={onGoToPembayaran}
                className="fb-highlight-pill-cta inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <span>Lihat Transaksi</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Widget Dashboard & Riwayat Pendapatan */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        {/* Soft-tinted Dashboard Banner Toggle Strip */}
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-4 rounded-2xl border transition-colors ${
            dashboardEarningsWidget
              ? 'bg-brand-50/60 border-brand-200'
              : 'bg-slate-50/80 border-slate-200/80'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
              <LayoutDashboard
                className={`w-4.5 h-4.5 ${
                  dashboardEarningsWidget ? 'text-brand-600' : 'text-slate-400'
                }`}
              />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs sm:text-sm font-semibold text-slate-900">
                  Widget Banner Dashboard
                </p>
                <span
                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                    dashboardEarningsWidget
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {dashboardEarningsWidget ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {dashboardEarningsWidget
                  ? 'Aktif tampil di beranda Dashboard Anda.'
                  : 'Tampilkan ringkasan pendapatan ini di beranda Dashboard.'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            {dashboardEarningsWidget && (
              <Link
                to="/"
                className="inline-flex items-center gap-1 min-h-10 sm:min-h-8 px-1 text-xs font-semibold text-brand-600 hover:text-brand-700 whitespace-nowrap"
              >
                <span>Buka Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={dashboardEarningsWidget}
              aria-label="Tampilkan widget banner ringkasan pendapatan di Dashboard"
              onClick={() => onToggleDashboardWidget(!dashboardEarningsWidget)}
              className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 -mr-1 rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 shrink-0"
            >
              <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 items-center rounded-full p-0.5 transition-colors ${
                  dashboardEarningsWidget ? 'bg-brand-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                    dashboardEarningsWidget ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        <div className="pt-1 border-t border-slate-100 space-y-4">
          {earningsLoadError ? (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{earningsLoadError}</span>
              </div>
              <button
                type="button"
                onClick={onRetryEarnings}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-full cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Coba Lagi
              </button>
            </div>
          ) : !earningsLoaded ? (
            <div className="space-y-3 pt-2">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="p-3.5 border border-slate-100 rounded-2xl flex items-center justify-between gap-4"
                >
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-48 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-36 bg-slate-100 rounded animate-pulse" />
                  </div>
                  <div className="h-4 w-24 bg-slate-100 rounded animate-pulse shrink-0" />
                </div>
              ))}
            </div>
          ) : earningsItems.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada pendapatan tercatat
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Simpan nominal fee di tab Transaksi atau terima pembayaran langsung untuk mulai mencatat pendapatan Anda.
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onGoToPembayaran}
                  className="inline-flex items-center justify-center gap-1.5 px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer"
                >
                  <span>Buka Transaksi</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 tabular-nums">
                  Riwayat Pendapatan ({filteredEarningsItems.length})
                </h2>

                {availableRoleFilters.length > 2 && (
                  <div
                    role="group"
                    aria-label="Filter sumber pendapatan"
                    className="inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-full self-start max-w-full overflow-x-auto"
                  >
                    {availableRoleFilters.map((opt) => {
                      const active = roleFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setRoleFilter(opt.id)}
                          className={`px-3.5 min-h-9 sm:min-h-8 text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <ul className="divide-y divide-slate-100">
                {filteredEarningsItems.map((item) => {
                  const roleText =
                    item.role === 'partner'
                      ? `Partner${item.ownerName ? ` · Dari ${item.ownerName}` : ''}`
                      : item.role === 'personal'
                        ? `Pembayaran Langsung${item.ownerName ? ` · Dari ${item.ownerName}` : ''}`
                        : 'Pembuat Rekap';
                  const amountTone =
                    item.amount > 0
                      ? 'text-emerald-700'
                      : item.amount < 0
                        ? 'text-red-600'
                        : 'text-slate-700';

                  return (
                    <li
                      key={item.id}
                      className="py-3.5 first:pt-1 last:pb-0 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 leading-snug line-clamp-2 sm:truncate">
                          {item.sourceTitle}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {roleText}
                          {item.isRecapDeleted ? ' · Rekap dihapus' : ''} ·{' '}
                          {formatIndonesianDate(item.updatedAt)}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${amountTone}`}
                      >
                        {formatRupiah(item.amount)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>

      {/* 3. Rekening Bank & E-Wallet */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900">
                Rekening Bank &amp; E-Wallet
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                Kelola rekening penarikan dan pilih satu rekening utama untuk pencairan fee.
              </p>
            </div>
          </div>

          {isAccountSecured &&
            paymentMethods.length > 0 &&
            paymentFormMode === 'closed' && (
              <button
                type="button"
                disabled={maintenanceLocked}
                onClick={onOpenAddPaymentForm}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Rekening
              </button>
            )}
        </div>

        {maintenanceLocked && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Mode pemeliharaan aktif. Pengelolaan rekening dinonaktifkan sementara.
            </span>
          </div>
        )}

        {/* Visibilitas Rekening */}
        <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-slate-900">
              Visibilitas Rekening Utama
            </p>
            <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
              {paymentVisibility === 'private'
                ? 'Privat — hanya Anda sendiri yang dapat melihat informasi rekening.'
                : paymentVisibility === 'public'
                  ? 'Publik — siapa pun yang membuka tautan profil dapat melihat rekening utama (nama disamarkan).'
                  : 'Tim Terhubung — hanya pengguna atau tim yang terhubung yang dapat melihat rekening utama.'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Visibilitas info rekening"
            className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 border border-slate-200/80 rounded-full shrink-0 w-full sm:w-auto"
          >
            <button
              type="button"
              disabled={savingVisibility || maintenanceLocked}
              aria-pressed={paymentVisibility === 'private'}
              onClick={() => void onChangePaymentVisibility('private')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                paymentVisibility === 'private'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Privat
            </button>
            <button
              type="button"
              disabled={savingVisibility || maintenanceLocked}
              aria-pressed={paymentVisibility === 'team'}
              onClick={() => void onChangePaymentVisibility('team')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                paymentVisibility === 'team'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Tim
            </button>
            <button
              type="button"
              disabled={savingVisibility || maintenanceLocked}
              aria-pressed={paymentVisibility === 'public'}
              onClick={() => void onChangePaymentVisibility('public')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                paymentVisibility === 'public'
                  ? 'bg-white text-brand-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Publik
            </button>
          </div>
        </div>

        {/* Error state loading methods */}
        {paymentMethodsLoadError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{paymentMethodsLoadError}</span>
            </div>
            <button
              type="button"
              onClick={onRetryPaymentMethods}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-full cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Coba Lagi
            </button>
          </div>
        )}

        {/* Payment Methods List */}
        {paymentMethods.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
            {paymentMethods.map((method) => {
              const isSelected = activePaymentId === method.id;
              const isSelecting = selectingPaymentId === method.id;
              const isConfirmingDelete = confirmDeleteMethodId === method.id;

              return (
                <div
                  key={method.id}
                  className={`transition-colors ${
                    isSelected ? 'bg-brand-50/40' : 'bg-white hover:bg-slate-50/60'
                  }`}
                >
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <label className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer min-h-11 sm:min-h-0">
                      <input
                        type="radio"
                        name="active-payment-method"
                        checked={isSelected}
                        disabled={Boolean(selectingPaymentId) || maintenanceLocked}
                        onChange={() => void onSelectDisplayedPayment(method)}
                        className="w-4 h-4 text-brand-600 focus:ring-brand-500 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">
                            {method.providerName}
                          </span>
                          <span className="text-sm font-mono tabular-nums text-slate-700">
                            {method.accountNumber}
                          </span>
                          {isSelected && (
                            <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-full">
                              Utama
                            </span>
                          )}
                          {isSelecting && (
                            <Loader2 className="w-3.5 h-3.5 text-brand-600 animate-spin" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 truncate">
                          a.n. {method.accountHolder}
                        </p>
                      </div>
                    </label>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onCopyAccountNumber(method)}
                        aria-label={`Salin nomor rekening ${method.providerName}`}
                        title="Salin nomor rekening"
                        className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                      >
                        {copiedMethodId === method.id ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>

                      {isAccountSecured && (
                        <button
                          type="button"
                          disabled={savingPayment || maintenanceLocked}
                          onClick={() => onOpenEditPaymentForm(method)}
                          aria-label={`Ubah ${method.providerName}`}
                          title="Ubah"
                          className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={savingPayment || maintenanceLocked}
                        onClick={() =>
                          onSetConfirmDeleteMethodId(
                            isConfirmingDelete ? null : method.id,
                          )
                        }
                        aria-label={`Hapus ${method.providerName}`}
                        title="Hapus"
                        className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="px-4 py-3 bg-red-50 border-t border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-red-700 leading-relaxed">
                        Hapus rekening <strong>{method.providerName}</strong> ({method.accountNumber})?
                        {isSelected && paymentMethods.length > 1
                          ? ' Rekening lain akan otomatis menjadi rekening utama.'
                          : ''}
                      </p>
                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={savingPayment}
                          onClick={() => onSetConfirmDeleteMethodId(null)}
                          className="px-4 min-h-10 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={savingPayment || maintenanceLocked}
                          onClick={() => void onDeletePaymentMethod(method)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 min-h-10 sm:min-h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                        >
                          {savingPayment && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!isAccountSecured ? (
          <div className="p-4 sm:p-5 bg-amber-50/80 border border-amber-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs sm:text-sm font-semibold text-amber-900">
                  Perlu Pengamanan Akun
                </p>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Buat password atau kaitkan akun Google terlebih dahulu di menu <strong>Akun</strong> sebelum menyimpan atau mengubah rekening penarikan.
                </p>
              </div>
            </div>
            <Link
              to="/account#keamanan"
              className="inline-flex items-center justify-center gap-1.5 px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <span>Amankan Akun</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : paymentFormMode !== 'closed' ? (
          <form
            noValidate
            onSubmit={(e) => void onSavePayment(e)}
            className="p-4 sm:p-5 bg-slate-50/80 border border-slate-200/80 rounded-2xl space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {paymentFormMode === 'edit' ? 'Ubah Rekening' : 'Tambah Rekening Baru'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pastikan nama bank/e-wallet, nomor rekening, dan nama pemilik sudah sesuai.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="finance-payment-provider"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Bank / E-Wallet
                </label>
                <input
                  ref={providerInputRef}
                  id="finance-payment-provider"
                  type="text"
                  required
                  maxLength={PAYMENT_PROVIDER_MAX_LENGTH}
                  aria-invalid={Boolean(paymentFieldErrors.providerName)}
                  aria-describedby={
                    paymentFieldErrors.providerName
                      ? 'finance-payment-provider-error'
                      : undefined
                  }
                  value={providerInput}
                  onChange={(e) => onProviderInputChange(e.target.value)}
                  placeholder="BCA, Mandiri, GoPay..."
                  className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                    paymentFieldErrors.providerName
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {paymentFieldErrors.providerName && (
                  <p
                    id="finance-payment-provider-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {paymentFieldErrors.providerName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="finance-payment-number"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nomor Rekening / Akun
                </label>
                <input
                  id="finance-payment-number"
                  type="text"
                  required
                  maxLength={PAYMENT_NUMBER_MAX_LENGTH}
                  aria-invalid={Boolean(paymentFieldErrors.accountNumber)}
                  aria-describedby={
                    paymentFieldErrors.accountNumber
                      ? 'finance-payment-number-error'
                      : undefined
                  }
                  value={numberInput}
                  onChange={(e) => onNumberInputChange(e.target.value)}
                  placeholder="1234567890"
                  className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                    paymentFieldErrors.accountNumber
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {paymentFieldErrors.accountNumber && (
                  <p
                    id="finance-payment-number-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {paymentFieldErrors.accountNumber}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="finance-payment-holder"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Atas Nama
                </label>
                <input
                  id="finance-payment-holder"
                  type="text"
                  required
                  maxLength={PAYMENT_HOLDER_MAX_LENGTH}
                  aria-invalid={Boolean(paymentFieldErrors.accountHolder)}
                  aria-describedby={
                    paymentFieldErrors.accountHolder
                      ? 'finance-payment-holder-error'
                      : undefined
                  }
                  value={holderInput}
                  onChange={(e) => onHolderInputChange(e.target.value)}
                  placeholder="Nama pemilik rekening"
                  className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                    paymentFieldErrors.accountHolder
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {paymentFieldErrors.accountHolder && (
                  <p
                    id="finance-payment-holder-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {paymentFieldErrors.accountHolder}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingPayment}
                onClick={onClosePaymentForm}
                className="px-4 min-h-11 sm:min-h-10 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPayment || maintenanceLocked}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                {savingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                {paymentFormMode === 'edit' ? 'Perbarui Rekening' : 'Simpan Rekening'}
              </button>
            </div>
          </form>
        ) : paymentMethods.length === 0 && !paymentMethodsLoadError ? (
          !paymentMethodsLoaded ? (
            <div className="space-y-2.5">
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-16 bg-slate-50 border border-slate-200 rounded-2xl animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="p-5 sm:p-6 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada rekening tersimpan
                </p>
                <p className="text-xs text-slate-500">
                  Tambahkan rekening bank atau e-wallet untuk menerima pencairan fee.
                </p>
              </div>
              <button
                type="button"
                disabled={maintenanceLocked}
                onClick={onOpenAddPaymentForm}
                className="inline-flex items-center justify-center gap-1.5 px-5 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Rekening
              </button>
            </div>
          )
        ) : null}

        {paymentError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{paymentError}</span>
          </div>
        )}
      </section>
    </div>
  );
}
