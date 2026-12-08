import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  History,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { UploadedFileAnswer } from '@/src/types/form';
import {
  fetchDecryptedSensitiveFileBlob,
  getSensitiveVaultLogs,
  requestFormSensitiveVaultResetOtp,
  resetFormSensitiveVaultPassword,
  setFormSensitiveVaultPassword,
  unlockFormSensitiveVault,
  type SensitiveVaultLogItem,
  type VaultUnlockSession,
} from '@/src/services/sensitiveFileService';
import { fromMillis } from '@/src/types/timestamp';
import { ApiError } from '@/src/utils/apiClient';
import { formatIndonesianDateTime } from '@/src/utils/date';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRemainingCountdown(expiresAt: number | null, nowMs: number): string {
  if (!expiresAt) return '00:00';
  const diffSec = Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const LOG_ACTION_LABELS: Record<
  SensitiveVaultLogItem['action'],
  { label: string; badgeClass: string }
> = {
  view: {
    label: 'Lihat File',
    badgeClass: 'bg-brand-50 text-brand-700 border-brand-200',
  },
  download: {
    label: 'Unduh Salinan',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  unlock_failed: {
    label: 'Gagal Buka Brankas',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  password_set: {
    label: 'Password Diatur',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  password_reset: {
    label: 'Password Direset',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

// ============================================================================
// Form Vault Settings & Audit Log Modal
// ============================================================================

interface FormVaultSettingsModalProps {
  open: boolean;
  formId: string;
  formTitle: string;
  hasVaultPassword: boolean;
  ownerEmail: string;
  readOnly?: boolean;
  initialTab?: 'password' | 'reset' | 'logs';
  onClose: () => void;
  onUpdated?: () => void;
}

export function FormVaultSettingsModal({
  open,
  formId,
  formTitle,
  hasVaultPassword,
  ownerEmail,
  readOnly = false,
  initialTab = 'password',
  onClose,
  onUpdated,
}: FormVaultSettingsModalProps) {
  const titleId = useId();
  const descId = useId();
  const passwordFormId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [tab, setTab] = useState<'password' | 'logs'>(
    initialTab === 'logs' ? 'logs' : 'password',
  );
  const [forgotMode, setForgotMode] = useState(initialTab === 'reset');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [logs, setLogs] = useState<SensitiveVaultLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (!open) return;
    setTab(readOnly || initialTab === 'logs' ? 'logs' : 'password');
    setForgotMode(!readOnly && hasVaultPassword && initialTab === 'reset');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setOtpSent(false);
    setOtpMaskedEmail('');
    setShowPasswords(false);
    setError(null);
    setSuccessMsg(null);
  }, [hasVaultPassword, initialTab, open, readOnly]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  const loadLogs = useCallback(async () => {
    if (!formId) return;
    setLogsLoading(true);
    setLogsError(null);
    try {
      const items = await getSensitiveVaultLogs(formId);
      setLogs(items);
    } catch (err) {
      setLogsError(
        err instanceof Error ? err.message : 'Gagal memuat riwayat akses brankas.',
      );
    } finally {
      setLogsLoading(false);
    }
  }, [formId]);

  useEffect(() => {
    if (open && tab === 'logs') {
      void loadLogs();
    }
  }, [loadLogs, open, tab]);

  if (!open) return null;

  const isResetFlow = hasVaultPassword && forgotMode;

  const handleRequestResetOtp = async () => {
    if (readOnly || sendingOtp || otpCooldown > 0) return;
    setError(null);
    setSuccessMsg(null);
    setSendingOtp(true);
    try {
      const res = await requestFormSensitiveVaultResetOtp(formId);
      setOtpSent(true);
      setOtpMaskedEmail(res.maskedEmail || ownerEmail);
      setOtpCooldown(res.cooldownSeconds || 60);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim kode OTP ke email pemilik akun.',
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmitPasswordForm = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;
    setError(null);
    setSuccessMsg(null);

    if (isResetFlow && !/^\d{6}$/.test(otpCode.trim())) {
      setError('Masukkan kode OTP 6 digit yang dikirim ke email pemilik akun.');
      return;
    }
    if (!isResetFlow && hasVaultPassword && !currentPassword) {
      setError('Masukkan password brankas saat ini.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password brankas minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      if (isResetFlow) {
        await resetFormSensitiveVaultPassword(formId, {
          otp: otpCode.trim(),
          newPassword,
        });
        setOtpCode('');
        setOtpSent(false);
        setOtpMaskedEmail('');
        setNewPassword('');
        setConfirmPassword('');
        setForgotMode(false);
        setSuccessMsg(
          'Password brankas berhasil direset. Semua file sensitif tetap dapat dibuka dengan password baru.',
        );
      } else {
        await setFormSensitiveVaultPassword(formId, {
          newPassword,
          ...(hasVaultPassword ? { currentPassword } : {}),
        });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccessMsg(
          hasVaultPassword
            ? 'Password brankas berhasil diperbarui.'
            : 'Password brankas berhasil diatur.',
        );
      }
      onUpdated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isResetFlow
            ? 'Gagal mereset password brankas.'
            : 'Gagal menyimpan password brankas.',
      );
    } finally {
      setSaving(false);
    }
  };

  const switchTab = (nextTab: 'password' | 'logs') => {
    setTab(nextTab);
    setError(null);
    setSuccessMsg(null);
  };

  const toggleForgotMode = (nextForgot: boolean) => {
    setForgotMode(nextForgot);
    setError(null);
    setSuccessMsg(null);
    setCurrentPassword('');
    setOtpCode('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] bg-white border border-slate-200 rounded-t-[20px] sm:rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.16)] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate"
              >
                Brankas Sensitif Content
              </h2>
              <p id={descId} className="mt-0.5 text-xs text-slate-500 truncate">
                {formTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan brankas"
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Tab Switcher (hidden in read-only where only Log Akses applies) */}
        {!readOnly && (
          <div className="px-5 sm:px-6 pt-4 pb-1 shrink-0">
            <div
              role="tablist"
              aria-label="Menu pengaturan brankas"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'password'}
                onClick={() => switchTab('password')}
                className={`min-h-9 px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  tab === 'password'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {hasVaultPassword ? 'Password' : 'Atur Password'}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={tab === 'logs'}
                onClick={() => switchTab('logs')}
                className={`min-h-9 px-3 py-1.5 text-xs sm:text-sm rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  tab === 'logs'
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span>Log Akses</span>
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
          {tab === 'password' && !readOnly && (
            <form
              id={passwordFormId}
              onSubmit={(e) => void handleSubmitPasswordForm(e)}
              className="space-y-4"
            >
              {isResetFlow ? (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Pemulihan Password Brankas via OTP</span>
                  </p>
                  <p className="leading-relaxed">
                    {ownerEmail
                      ? 'File responden tetap tersimpan aman dan bisa dibuka dengan password baru. Minta kode OTP 6 digit yang akan dikirim ke email pemilik akun Anda.'
                      : 'Akun Anda belum memiliki alamat email. Tambahkan email atau kaitkan akun Google di menu Akun terlebih dahulu untuk menerima kode OTP reset brankas.'}
                  </p>
                </div>
              ) : (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                    {hasVaultPassword ? (
                      <>
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Brankas sudah terlindungi password.</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Password Brankas belum diatur.</span>
                      </>
                    )}
                  </p>
                  <p className="leading-relaxed">
                    File sensitif dienkripsi sebelum disimpan dan hanya dapat dibuka oleh pemilik formulir selama sesi aktif 15 menit.
                  </p>
                </div>
              )}

              {hasVaultPassword && (
                isResetFlow ? (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="vault-reset-otp"
                        className="block text-xs sm:text-sm font-semibold text-slate-800"
                      >
                        Kode OTP Email
                      </label>
                      <button
                        type="button"
                        disabled={saving || sendingOtp}
                        onClick={() => toggleForgotMode(false)}
                        className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        Gunakan password lama
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        id="vault-reset-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        disabled={saving || !ownerEmail}
                        value={otpCode}
                        onChange={(e) =>
                          setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="000000"
                        className="min-w-0 flex-1 px-3.5 py-2.5 text-sm font-mono tracking-[0.25em] text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-shadow disabled:bg-slate-50 disabled:text-slate-500"
                      />
                      <button
                        type="button"
                        disabled={saving || sendingOtp || otpCooldown > 0 || !ownerEmail}
                        onClick={() => void handleRequestResetOtp()}
                        className="shrink-0 min-h-10 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {sendingOtp && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                        <span>
                          {sendingOtp
                            ? 'Mengirim...'
                            : otpCooldown > 0
                              ? `Kirim Ulang (${otpCooldown}d)`
                              : otpSent
                                ? 'Kirim Ulang'
                                : 'Kirim Kode OTP'}
                        </span>
                      </button>
                    </div>
                    {otpSent && (
                      <p className="mt-1.5 text-xs text-slate-600">
                        Kode OTP 6 digit telah dikirim ke{' '}
                        <span className="font-semibold text-slate-800">
                          {otpMaskedEmail || ownerEmail}
                        </span>
                        . Berlaku 10 menit.
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="vault-current-pw"
                        className="block text-xs sm:text-sm font-semibold text-slate-800"
                      >
                        Password Brankas Saat Ini
                      </label>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => toggleForgotMode(true)}
                        className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        Lupa password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="vault-current-pw"
                        type={showPasswords ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        disabled={saving}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Masukkan password brankas saat ini"
                        className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-shadow disabled:bg-slate-50 disabled:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        aria-label={showPasswords ? 'Sembunyikan password' : 'Tampilkan password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                      >
                        {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )
              )}

              <div>
                <label
                  htmlFor="vault-new-pw"
                  className="block text-xs sm:text-sm font-semibold text-slate-800 mb-1.5"
                >
                  {hasVaultPassword ? 'Password Brankas Baru' : 'Password Brankas'}
                </label>
                <div className="relative">
                  <input
                    id="vault-new-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    disabled={saving}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-shadow disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Gunakan kombinasi minimal 8 karakter yang sulit ditebak.
                </p>
              </div>

              <div>
                <label
                  htmlFor="vault-confirm-pw"
                  className="block text-xs sm:text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Konfirmasi Password
                </label>
                <div className="relative">
                  <input
                    id="vault-confirm-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    disabled={saving}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi password brankas"
                    className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-shadow disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              {successMsg && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}
            </form>
          )}

          {tab === 'logs' && (
            <div className="space-y-3">
              {readOnly && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    Formulir berada di Arsip sehingga hanya riwayat akses yang dapat dilihat.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Riwayat pembukaan file sensitif dan perubahan password brankas.
                </p>
                <button
                  type="button"
                  disabled={logsLoading}
                  onClick={() => void loadLogs()}
                  className="min-h-9 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {logsError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{logsError}</span>
                </div>
              ) : logsLoading ? (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="p-3.5 bg-white space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-5 w-28 bg-slate-100 rounded animate-pulse" />
                        <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
                      </div>
                      <div className="h-3.5 w-48 bg-slate-100 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : logs.length === 0 ? (
                <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-1">
                  <p className="text-sm font-medium text-slate-800">
                    Belum ada log akses
                  </p>
                  <p className="text-xs text-slate-500">
                    Aktivitas pembukaan file sensitif dan perubahan password akan tercatat di sini.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {logs.map((item) => {
                    const meta = LOG_ACTION_LABELS[item.action] ?? LOG_ACTION_LABELS.view;
                    return (
                      <div key={item.id} className="p-3.5 bg-white space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-lg ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-xs text-slate-500 font-mono tabular-nums">
                            {formatIndonesianDateTime(
                              fromMillis(Date.parse(item.createdAt) || Date.now()),
                            )}
                          </span>
                        </div>
                        {item.fileName && (
                          <p className="text-xs font-medium text-slate-800 truncate">
                            File: {item.fileName}
                          </p>
                        )}
                        <p className="text-xs text-slate-500 truncate">
                          {item.actorEmail || item.actorUid}
                          {item.ipAddress ? ` · IP ${item.ipAddress}` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Consistent Pinned Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 shrink-0">
          {tab === 'logs' || readOnly ? (
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              Selesai
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                form={passwordFormId}
                disabled={saving}
                className="w-full sm:w-auto min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{isResetFlow ? 'Reset Password' : 'Simpan Password'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Vault Unlock Modal (15-Minute In-Memory Session)
// ============================================================================

interface VaultUnlockModalProps {
  open: boolean;
  formId: string;
  formTitle: string;
  hasVaultPassword: boolean;
  onOpenSettings?: () => void;
  onUnlocked: (session: VaultUnlockSession) => void;
  onClose: () => void;
}

export function VaultUnlockModal({
  open,
  formId,
  formTitle,
  hasVaultPassword,
  onOpenSettings,
  onUnlocked,
  onClose,
}: VaultUnlockModalProps) {
  const titleId = useId();
  const descId = useId();
  const unlockFormId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setShowPassword(false);
      setError(null);
    }
  }, [open, formId]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    if (hasVaultPassword) {
      passwordInputRef.current?.focus();
    } else {
      dialogRef.current?.focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [hasVaultPassword, open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hasVaultPassword || unlocking) return;
    setUnlocking(true);
    setError(null);
    try {
      const session = await unlockFormSensitiveVault(formId, password);
      setPassword('');
      onUnlocked(session);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuka brankas sensitif.',
      );
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-md max-h-[92dvh] bg-white border border-slate-200 rounded-t-[20px] sm:rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.16)] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate"
              >
                Buka Brankas Sensitif Content
              </h2>
              <p id={descId} className="mt-0.5 text-xs text-slate-500 truncate">
                {formTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog brankas"
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5">
          {!hasVaultPassword ? (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Password Brankas untuk formulir ini belum diatur. Atur password terlebih dahulu untuk membuka sensitif content.
              </p>
            </div>
          ) : (
            <form
              id={unlockFormId}
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4"
            >
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Masukkan password brankas untuk melihat lampiran sensitif. Sesi aktif selama 15 menit dan otomatis terkunci saat halaman dimuat ulang.
              </p>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="vault-unlock-password"
                    className="block text-xs sm:text-sm font-semibold text-slate-800"
                  >
                    Password Brankas
                  </label>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSettings();
                      }}
                      className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap"
                    >
                      Lupa password?
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id="vault-unlock-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={unlocking}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Masukkan password brankas"
                    className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-shadow disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={unlocking}
            onClick={onClose}
            className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            {!hasVaultPassword && !onOpenSettings ? 'Tutup' : 'Batal'}
          </button>

          {!hasVaultPassword ? (
            onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="w-full sm:w-auto min-h-11 sm:min-h-10 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                Atur Password
              </button>
            )
          ) : (
            <button
              type="submit"
              form={unlockFormId}
              disabled={unlocking}
              className="w-full sm:w-auto min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              {unlocking ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <LockOpen className="w-4 h-4 shrink-0" />
              )}
              <span>Buka Brankas</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Secure Watermarked Sensitive File Preview Modal
// ============================================================================

export interface SensitivePreviewTarget {
  formId: string;
  submissionId: string;
  questionId: string;
  fileIndex?: number;
  respondentName: string;
  file: UploadedFileAnswer;
}

interface SensitiveFilePreviewModalProps {
  target: SensitivePreviewTarget | null;
  ownerEmail: string;
  vaultExpiresAt: number | null;
  onLockNow: () => void;
  onVaultLockedError: () => void;
  onClose: () => void;
}

export function SensitiveFilePreviewModal({
  target,
  ownerEmail,
  vaultExpiresAt,
  onLockNow,
  onVaultLockedError,
  onClose,
}: SensitiveFilePreviewModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [openedAtText, setOpenedAtText] = useState('');

  useEffect(() => {
    if (!target) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [target]);

  useEffect(() => {
    if (!target || !vaultExpiresAt) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target, vaultExpiresAt]);

  useEffect(() => {
    if (!target) {
      setBlobUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setBlobUrl(null);
    setOpenedAtText(formatIndonesianDateTime(fromMillis(Date.now())));

    fetchDecryptedSensitiveFileBlob(target.formId, {
      submissionId: target.submissionId,
      questionId: target.questionId,
      ...(typeof target.fileIndex === 'number' ? { fileIndex: target.fileIndex } : {}),
      mode: 'view',
    })
      .then((res) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(res.blob);
        setBlobUrl(createdUrl);
        setResolvedMime(res.contentType);
        setResolvedName(res.fileName || target.file.fileName);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 401 || err.code === 'VAULT_LOCKED')) {
          onVaultLockedError();
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Gagal mendekripsi sensitif content.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [onVaultLockedError, target]);

  const isImage = useMemo(() => {
    const mime = (resolvedMime || target?.file.contentType || '').toLowerCase();
    const name = (resolvedName || target?.file.fileName || '').toLowerCase();
    return mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/.test(name);
  }, [resolvedMime, resolvedName, target]);

  const isPdf = useMemo(() => {
    const mime = (resolvedMime || target?.file.contentType || '').toLowerCase();
    const name = (resolvedName || target?.file.fileName || '').toLowerCase();
    return mime === 'application/pdf' || name.endsWith('.pdf');
  }, [resolvedMime, resolvedName, target]);

  const watermarkText = useMemo(() => {
    const label = ownerEmail || 'Owner Forbuz';
    return `${label} · ${openedAtText}`;
  }, [openedAtText, ownerEmail]);

  if (!target) return null;

  const handleDownloadCopy = async () => {
    if (downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const res = await fetchDecryptedSensitiveFileBlob(target.formId, {
        submissionId: target.submissionId,
        questionId: target.questionId,
        ...(typeof target.fileIndex === 'number' ? { fileIndex: target.fileIndex } : {}),
        mode: 'download',
      });
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName || target.file.fileName || 'file-sensitif';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'VAULT_LOCKED')) {
        onVaultLockedError();
        return;
      }
      setError(err instanceof Error ? err.message : 'Gagal mengunduh sensitif content.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/65 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 w-full sm:max-w-3xl max-h-[94dvh] bg-white border border-slate-200 rounded-t-[20px] sm:rounded-[20px] shadow-[0_16px_48px_rgba(20,35,65,0.22)] flex flex-col overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {resolvedName || target.file.fileName}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 truncate">
                Responden: <span className="font-medium text-slate-700">{target.respondentName}</span>{' '}
                · <span className="font-mono tabular-nums">{formatBytes(target.file.fileSize)}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau sensitif content"
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewer Surface with Dynamic Watermark */}
        <div
          className="relative flex-1 min-h-[300px] bg-slate-100 p-4 sm:p-6 overflow-auto flex items-center justify-center"
          onContextMenu={(e) => e.preventDefault()}
        >
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
              <p className="text-xs font-medium">Mendekripsi file dari brankas...</p>
            </div>
          ) : error ? (
            <div className="max-w-sm bg-white border border-red-200 rounded-2xl p-6 text-center space-y-2.5 shadow-xs">
              <AlertCircle className="w-6 h-6 text-red-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Gagal Membuka File</p>
              <p className="text-xs text-red-700 leading-relaxed">{error}</p>
            </div>
          ) : blobUrl ? (
            <>
              {isImage ? (
                <img
                  src={blobUrl}
                  alt={resolvedName || target.file.fileName}
                  draggable={false}
                  className="max-h-[64vh] max-w-full object-contain rounded-xl shadow-xs select-none"
                />
              ) : isPdf ? (
                <iframe
                  src={`${blobUrl}#toolbar=0`}
                  title={resolvedName || target.file.fileName}
                  className="w-full h-[64vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3 max-w-sm shadow-xs">
                  <FileText className="w-8 h-8 text-slate-500 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 break-all">
                      {resolvedName || target.file.fileName}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                      Pratinjau langsung tidak tersedia untuk format ini. Gunakan tombol Unduh Salinan untuk membuka file.
                    </p>
                  </div>
                </div>
              )}

              {/* Repeating Diagonal Dynamic Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 overflow-hidden flex flex-wrap items-center justify-center gap-x-12 gap-y-16 opacity-25 -rotate-24"
              >
                {Array.from({ length: 12 }).map((_, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] font-mono font-semibold text-slate-800 whitespace-nowrap tracking-wide"
                  >
                    {watermarkText}
                  </span>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
          <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-medium text-emerald-700">
            <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Sesi brankas:{' '}
              <span className="font-mono tabular-nums font-semibold">
                {formatRemainingCountdown(vaultExpiresAt, nowMs)}
              </span>
            </span>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onLockNow();
                onClose();
              }}
              className="w-full sm:w-auto min-h-11 sm:min-h-9 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Kunci Sekarang</span>
            </button>
            <button
              type="button"
              disabled={loading || downloading || Boolean(error)}
              onClick={() => void handleDownloadCopy()}
              className="w-full sm:w-auto min-h-11 sm:min-h-9 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Unduh Salinan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
