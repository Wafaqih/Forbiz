import type { FormEvent, RefObject } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatCountdownMmSs } from '@/src/components/MaintenanceGuard';
import type { AdminStorageStatus } from '@/src/services/billingService';
import type { MaintenanceAction } from '@/src/services/maintenanceService';
import type { UserProfile } from '@/src/types/user';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/src/utils/validation';

export interface PasswordFieldErrors {
  currentPassword?: string;
  otp?: string;
  newPassword?: string;
  confirmPassword?: string;
}

interface AccountSecurityTabProps {
  profile: UserProfile;
  authBusy: boolean;
  securitySectionRef: RefObject<HTMLElement | null>;
  newPasswordInputRef: RefObject<HTMLInputElement | null>;
  linkingGoogle: boolean;
  securityFeedback: { type: 'error'; message: string } | null;
  onLinkGoogle: () => Promise<void>;
  editingPassword: boolean;
  savingPassword: boolean;
  passwordResetMode: boolean;
  passwordOtpSent: boolean;
  passwordOtpMaskedEmail: string;
  passwordOtpCooldown: number;
  sendingPasswordOtp: boolean;
  passwordOtpInput: string;
  currentPasswordInput: string;
  newPasswordInput: string;
  confirmPasswordInput: string;
  showAccountPasswords: boolean;
  passwordFieldErrors: PasswordFieldErrors;
  passwordFeedback: { type: 'error'; message: string } | null;
  onCurrentPasswordChange: (val: string) => void;
  onPasswordOtpChange: (val: string) => void;
  onNewPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onToggleShowPasswords: () => void;
  onTogglePasswordResetMode: (enabled: boolean) => void;
  onSendPasswordOtp: () => Promise<void>;
  onOpenEditPassword: () => void;
  onCancelEditPassword: () => void;
  onSavePassword: (e: FormEvent) => Promise<void>;
  isMaintenanceAdmin: boolean;
  maintenancePhase: 'normal' | 'countdown' | 'locked';
  maintenanceRemainingSeconds: number | null;
  maintenanceMessageInput: string;
  maintenanceBusy: boolean;
  maintenanceError: string | null;
  onMaintenanceMessageChange: (val: string) => void;
  onMaintenanceAction: (action: MaintenanceAction) => Promise<void>;
  isStorageAlertAdmin: boolean;
  storageStatus: AdminStorageStatus | null;
  storageLoading: boolean;
  storageError: string | null;
  onRecheckStorage: () => Promise<void>;
}

export function AccountSecurityTab({
  profile,
  authBusy,
  securitySectionRef,
  newPasswordInputRef,
  linkingGoogle,
  securityFeedback,
  onLinkGoogle,
  editingPassword,
  savingPassword,
  passwordResetMode,
  passwordOtpSent,
  passwordOtpMaskedEmail,
  passwordOtpCooldown,
  sendingPasswordOtp,
  passwordOtpInput,
  currentPasswordInput,
  newPasswordInput,
  confirmPasswordInput,
  showAccountPasswords,
  passwordFieldErrors,
  passwordFeedback,
  onCurrentPasswordChange,
  onPasswordOtpChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onToggleShowPasswords,
  onTogglePasswordResetMode,
  onSendPasswordOtp,
  onOpenEditPassword,
  onCancelEditPassword,
  onSavePassword,
  isMaintenanceAdmin,
  maintenancePhase,
  maintenanceRemainingSeconds,
  maintenanceMessageInput,
  maintenanceBusy,
  maintenanceError,
  onMaintenanceMessageChange,
  onMaintenanceAction,
  isStorageAlertAdmin,
  storageStatus,
  storageLoading,
  storageError,
  onRecheckStorage,
}: AccountSecurityTabProps) {
  return (
    <div
      id="account-panel-keamanan"
      role="tabpanel"
      aria-labelledby="account-tab-keamanan"
      className="space-y-6 fb-panel-enter"
    >
      <section
        id="keamanan"
        ref={securitySectionRef}
        className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden scroll-mt-6"
      >
        <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Keamanan &amp; Akses Akun
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Gunakan password atau akun Google untuk masuk kembali dari perangkat lain.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {/* Google Linking */}
          <div className="p-5 sm:p-6 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    Akun Google
                  </p>
                  {profile.hasGoogleLinked && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <Check className="w-3.5 h-3.5" />
                      Terhubung
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {profile.hasGoogleLinked
                    ? profile.googleEmail || profile.email
                    : 'Belum dikaitkan. Kaitkan agar bisa masuk 1-klik dengan Google tanpa kehilangan data.'}
                </p>
                <p className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>
                    Akun Gmail dan email Anda tidak dapat dilihat oleh siapa pun.
                  </span>
                </p>
              </div>

              {!profile.hasGoogleLinked && (
                <button
                  type="button"
                  disabled={linkingGoogle || authBusy}
                  onClick={() => void onLinkGoogle()}
                  className="inline-flex items-center justify-center gap-2 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {linkingGoogle && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  Kaitkan Akun Google
                </button>
              )}
            </div>

            {securityFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{securityFeedback.message}</span>
              </div>
            )}
          </div>

          {/* Password Management */}
          <div className="p-5 sm:p-6 space-y-4">
            {!editingPassword ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                    <p className="text-sm font-semibold text-slate-900">
                      Password Akun
                    </p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {profile.hasPassword ? (
                      <>
                        <span className="font-mono tracking-wider text-slate-800">
                          ••••••••••••
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>Password aktif untuk login dari perangkat lain</span>
                      </>
                    ) : (
                      'Belum dibuat. Tambahkan password agar bisa masuk dari perangkat lain menggunakan @username.'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onOpenEditPassword}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  {profile.hasPassword ? (
                    <>
                      <Pencil className="w-3.5 h-3.5" />
                      Ubah Password
                    </>
                  ) : (
                    'Buat Password'
                  )}
                </button>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void onSavePassword(e)}
                className="p-4 sm:p-5 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-slate-500" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      {profile.hasPassword ? 'Ubah Password' : 'Buat Password Akun'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={onToggleShowPasswords}
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-full cursor-pointer"
                  >
                    {showAccountPasswords ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        Sembunyikan
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        Tampilkan
                      </>
                    )}
                  </button>
                </div>

                <div
                  className={`grid grid-cols-1 gap-4 ${
                    profile.hasPassword ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  {profile.hasPassword && !passwordResetMode && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="account-current-password"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Password Saat Ini
                        </label>
                        {profile.email && (
                          <button
                            type="button"
                            disabled={savingPassword}
                            onClick={() => onTogglePasswordResetMode(true)}
                            className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            Lupa password?
                          </button>
                        )}
                      </div>
                      <input
                        id="account-current-password"
                        type={showAccountPasswords ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        aria-invalid={Boolean(passwordFieldErrors.currentPassword)}
                        aria-describedby={
                          passwordFieldErrors.currentPassword
                            ? 'account-current-password-error'
                            : undefined
                        }
                        value={currentPasswordInput}
                        onChange={(e) => onCurrentPasswordChange(e.target.value)}
                        placeholder="Password saat ini"
                        className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                          passwordFieldErrors.currentPassword
                            ? 'border-red-300 focus:ring-red-500'
                            : 'border-slate-200 focus:ring-brand-500'
                        }`}
                      />
                      {passwordFieldErrors.currentPassword && (
                        <p
                          id="account-current-password-error"
                          className="mt-1 text-xs text-red-600"
                        >
                          {passwordFieldErrors.currentPassword}
                        </p>
                      )}
                    </div>
                  )}

                  {profile.hasPassword && passwordResetMode && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="account-reset-otp"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Kode OTP Email
                        </label>
                        <button
                          type="button"
                          disabled={savingPassword || sendingPasswordOtp}
                          onClick={() => onTogglePasswordResetMode(false)}
                          className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          Pakai password lama
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id="account-reset-otp"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          aria-invalid={Boolean(passwordFieldErrors.otp)}
                          aria-describedby={
                            passwordFieldErrors.otp ? 'account-reset-otp-error' : undefined
                          }
                          value={passwordOtpInput}
                          onChange={(e) =>
                            onPasswordOtpChange(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="6 digit OTP"
                          className={`min-w-0 flex-1 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                            passwordFieldErrors.otp
                              ? 'border-red-300 focus:ring-red-500'
                              : 'border-slate-200 focus:ring-brand-500'
                          }`}
                        />
                        <button
                          type="button"
                          disabled={
                            savingPassword || sendingPasswordOtp || passwordOtpCooldown > 0
                          }
                          onClick={() => void onSendPasswordOtp()}
                          className="shrink-0 min-h-10 px-3 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          {sendingPasswordOtp
                            ? 'Mengirim...'
                            : passwordOtpCooldown > 0
                              ? `${passwordOtpCooldown}d`
                              : passwordOtpSent
                                ? 'Kirim Ulang'
                                : 'Kirim OTP'}
                        </button>
                      </div>
                      {passwordOtpSent && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Kode dikirim ke {passwordOtpMaskedEmail || profile.email} (berlaku 10 menit).
                        </p>
                      )}
                      {passwordFieldErrors.otp && (
                        <p id="account-reset-otp-error" className="mt-1 text-xs text-red-600">
                          {passwordFieldErrors.otp}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="account-new-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Password Baru
                    </label>
                    <input
                      ref={newPasswordInputRef}
                      id="account-new-password"
                      type={showAccountPasswords ? 'text' : 'password'}
                      required
                      minLength={PASSWORD_MIN_LENGTH}
                      maxLength={PASSWORD_MAX_LENGTH}
                      autoComplete="new-password"
                      aria-invalid={Boolean(passwordFieldErrors.newPassword)}
                      aria-describedby={
                        passwordFieldErrors.newPassword
                          ? 'account-new-password-error'
                          : undefined
                      }
                      value={newPasswordInput}
                      onChange={(e) => onNewPasswordChange(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                        passwordFieldErrors.newPassword
                          ? 'border-red-300 focus:ring-red-500'
                          : 'border-slate-200 focus:ring-brand-500'
                      }`}
                    />
                    {passwordFieldErrors.newPassword && (
                      <p
                        id="account-new-password-error"
                        className="mt-1 text-xs text-red-600"
                      >
                        {passwordFieldErrors.newPassword}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="account-confirm-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Konfirmasi Password
                    </label>
                    <input
                      id="account-confirm-password"
                      type={showAccountPasswords ? 'text' : 'password'}
                      required
                      minLength={PASSWORD_MIN_LENGTH}
                      maxLength={PASSWORD_MAX_LENGTH}
                      autoComplete="new-password"
                      aria-invalid={Boolean(passwordFieldErrors.confirmPassword)}
                      aria-describedby={
                        passwordFieldErrors.confirmPassword
                          ? 'account-confirm-password-error'
                          : undefined
                      }
                      value={confirmPasswordInput}
                      onChange={(e) => onConfirmPasswordChange(e.target.value)}
                      placeholder="Ulangi password baru"
                      className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                        passwordFieldErrors.confirmPassword
                          ? 'border-red-300 focus:ring-red-500'
                          : 'border-slate-200 focus:ring-brand-500'
                      }`}
                    />
                    {passwordFieldErrors.confirmPassword && (
                      <p
                        id="account-confirm-password-error"
                        className="mt-1 text-xs text-red-600"
                      >
                        {passwordFieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingPassword}
                    onClick={onCancelEditPassword}
                    className="px-4 min-h-11 sm:min-h-10 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                  >
                    {savingPassword && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    {profile.hasPassword ? 'Simpan Password' : 'Buat Password'}
                  </button>
                </div>
              </form>
            )}

            {passwordFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{passwordFeedback.message}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Admin Maintenance Control */}
      {isMaintenanceAdmin && (
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Pemeliharaan Sistem
                </h2>
                <p className="text-xs text-slate-500">
                  {maintenancePhase === 'locked'
                    ? 'Sistem terkunci. Hanya akun admin ini yang dapat mengakses.'
                    : maintenancePhase === 'countdown' &&
                        maintenanceRemainingSeconds !== null
                      ? `Hitung mundur berjalan (${formatCountdownMmSs(maintenanceRemainingSeconds)}).`
                      : 'Status normal. Semua pengguna dapat beraktivitas.'}
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium shrink-0 self-start sm:self-center tabular-nums ${
                maintenancePhase === 'locked'
                  ? 'bg-red-50 text-red-700 border border-red-200'
                  : maintenancePhase === 'countdown'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              {maintenancePhase === 'locked' ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : maintenancePhase === 'countdown' ? (
                <Clock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              {maintenancePhase === 'locked'
                ? 'Terkunci'
                : maintenancePhase === 'countdown' &&
                    maintenanceRemainingSeconds !== null
                  ? `Countdown ${formatCountdownMmSs(maintenanceRemainingSeconds)}`
                  : 'Normal'}
            </span>
          </div>

          <div>
            <label
              htmlFor="maintenance-message-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Pesan Pemberitahuan (opsional)
            </label>
            <input
              id="maintenance-message-input"
              type="text"
              maxLength={280}
              value={maintenanceMessageInput}
              onChange={(e) => onMaintenanceMessageChange(e.target.value)}
              placeholder="Pembaruan sistem sedang dipersiapkan. Mohon selesaikan aktivitas Anda."
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {maintenancePhase === 'normal' && (
              <>
                <button
                  type="button"
                  disabled={maintenanceBusy}
                  onClick={() => void onMaintenanceAction('start_countdown')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                >
                  Mulai Countdown 15 Menit
                </button>
                <button
                  type="button"
                  disabled={maintenanceBusy}
                  onClick={() => void onMaintenanceAction('lock_now')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                >
                  Kunci Sekarang
                </button>
              </>
            )}

            {maintenancePhase === 'countdown' && (
              <>
                <button
                  type="button"
                  disabled={maintenanceBusy}
                  onClick={() => void onMaintenanceAction('disable')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                >
                  Batalkan
                </button>
                <button
                  type="button"
                  disabled={maintenanceBusy}
                  onClick={() => void onMaintenanceAction('lock_now')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
                >
                  Kunci Sekarang
                </button>
              </>
            )}

            {maintenancePhase === 'locked' && (
              <button
                type="button"
                disabled={maintenanceBusy}
                onClick={() => void onMaintenanceAction('disable')}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer"
              >
                Buka Kunci Sistem
              </button>
            )}
          </div>

          {maintenanceError && (
            <p role="alert" className="text-xs text-red-600">
              {maintenanceError}
            </p>
          )}
        </section>
      )}

      {/* Admin Storage Monitor */}
      {isStorageAlertAdmin && (
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Pemantauan Penyimpanan
                </h2>
                <p className="text-xs text-slate-500">
                  Notifikasi otomatis dikirim ke akun ini saat pemakaian mencapai 75%, 90%, atau 95%.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onRecheckStorage()}
              disabled={storageLoading}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-full transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${storageLoading ? 'animate-spin' : ''}`}
              />
              Periksa
            </button>
          </div>

          {storageError && (
            <p role="alert" className="text-xs text-red-600">
              {storageError}
            </p>
          )}

          {storageLoading && !storageStatus && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-4 border border-slate-200 rounded-2xl space-y-2.5"
                >
                  <div className="h-3.5 w-28 bg-slate-100 rounded animate-pulse" />
                  <div className="h-1.5 w-full bg-slate-100 rounded-full animate-pulse" />
                  <div className="h-3 w-36 bg-slate-100 rounded animate-pulse" />
                </div>
              ))}
            </div>
          )}

          {storageStatus &&
            (() => {
              const formatSize = (bytes: number) => {
                if (bytes <= 0) return '0 B';
                const units = ['B', 'KB', 'MB', 'GB', 'TB'];
                let val = bytes;
                let idx = 0;
                while (val >= 1024 && idx < units.length - 1) {
                  val /= 1024;
                  idx += 1;
                }
                return `${val >= 10 || idx === 0 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
              };

              const barClass = (pct: number | null) => {
                if (pct === null) return 'bg-slate-300';
                if (pct >= 90) return 'bg-red-600';
                if (pct >= 75) return 'bg-amber-500';
                return 'bg-brand-600';
              };

              const sqlPct = storageStatus.sql.usedPercent;
              const cldCredits = storageStatus.cloudinary.credits;
              const cldStorage = storageStatus.cloudinary.storage;

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 border border-slate-200 rounded-2xl space-y-2 bg-slate-50/50">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        Database SQL
                      </span>
                      <span className="font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold text-slate-900 tabular-nums">
                        {sqlPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barClass(sqlPct)}`}
                        style={{ width: `${Math.min(100, Math.max(2, sqlPct))}%` }}
                      />
                    </div>
                    <p className="text-xs font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                      {storageStatus.sql.error
                        ? storageStatus.sql.error
                        : `${formatSize(storageStatus.sql.usedBytes)} / ${formatSize(storageStatus.sql.limitBytes)}`}
                    </p>
                  </div>

                  <div className="p-4 border border-slate-200 rounded-2xl space-y-2 bg-slate-50/50">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        Cloudinary
                        {storageStatus.cloudinary.plan
                          ? ` (${storageStatus.cloudinary.plan})`
                          : ''}
                      </span>
                      <span className="font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold text-slate-900 tabular-nums">
                        {cldCredits?.usedPercent !== null &&
                        cldCredits?.usedPercent !== undefined
                          ? `${cldCredits.usedPercent}%`
                          : cldStorage?.usedPercent !== null &&
                              cldStorage?.usedPercent !== undefined
                            ? `${cldStorage.usedPercent}%`
                            : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barClass(
                          cldCredits?.usedPercent ?? cldStorage?.usedPercent ?? null,
                        )}`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              2,
                              cldCredits?.usedPercent ??
                                cldStorage?.usedPercent ??
                                0,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                      {storageStatus.cloudinary.error
                        ? storageStatus.cloudinary.error
                        : !storageStatus.cloudinary.configured
                          ? 'Belum dikonfigurasi'
                          : cldCredits && cldCredits.limit !== null
                            ? `Kredit ${cldCredits.usage}/${cldCredits.limit} · File ${formatSize(cldStorage?.usage ?? 0)}`
                            : `File ${formatSize(cldStorage?.usage ?? 0)}`}
                    </p>
                  </div>
                </div>
              );
            })()}
        </section>
      )}
    </div>
  );
}
