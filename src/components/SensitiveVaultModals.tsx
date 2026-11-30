import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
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
  const [tab, setTab] = useState<'password' | 'reset' | 'logs'>(initialTab);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [logs, setLogs] = useState<SensitiveVaultLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(readOnly ? 'logs' : initialTab);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setConfirmEmail('');
    setShowPasswords(false);
    setError(null);
    setSuccessMsg(null);
  }, [initialTab, open, readOnly]);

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

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;
    setError(null);
    setSuccessMsg(null);

    if (newPassword.length < 8) {
      setError('Password brankas minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }
    if (hasVaultPassword && !currentPassword) {
      setError('Masukkan password brankas saat ini.');
      return;
    }

    setSaving(true);
    try {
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
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan password brankas.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (readOnly || saving) return;
    setError(null);
    setSuccessMsg(null);

    if (!confirmEmail.trim()) {
      setError('Masukkan email pemilik akun untuk konfirmasi reset.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setSaving(true);
    try {
      await resetFormSensitiveVaultPassword(formId, {
        newPassword,
        confirmEmail: confirmEmail.trim(),
      });
      setNewPassword('');
      setConfirmPassword('');
      setConfirmEmail('');
      setSuccessMsg(
        'Password brankas berhasil direset. Semua sensitif content lama tetap dapat diakses dengan password baru.',
      );
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mereset password brankas.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg max-h-[88vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="w-5 h-5 text-brand-600 shrink-0" />
              <h2 id="vault-settings-title" className="text-base font-bold truncate">
                Brankas Sensitif Content
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 truncate">{formTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan brankas"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-slate-200 flex items-center gap-1 bg-slate-50/70">
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setTab('password');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'password'
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {hasVaultPassword ? 'Ubah Password' : 'Atur Password'}
            </button>
          )}
          {!readOnly && hasVaultPassword && (
            <button
              type="button"
              onClick={() => {
                setTab('reset');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === 'reset'
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Lupa / Reset Password
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTab('logs');
              setError(null);
              setSuccessMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'logs'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Log Akses
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {tab === 'password' && !readOnly && (
            <form onSubmit={(e) => void handleSavePassword(e)} className="space-y-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">
                  {hasVaultPassword
                    ? 'Brankas sudah terlindungi password.'
                    : 'Password Brankas belum diatur.'}
                </p>
                <p>
                  Sensitif content dienkripsi AES-256-GCM sebelum disimpan dan hanya dapat dilihat oleh pemilik formulir setelah membuka brankas (sesi 15 menit di memori).
                </p>
              </div>

              {hasVaultPassword && (
                <div>
                  <label
                    htmlFor="vault-current-pw"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Password Brankas Saat Ini
                  </label>
                  <input
                    id="vault-current-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    disabled={saving}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan password brankas saat ini"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="vault-new-pw"
                  className="block text-xs font-medium text-slate-700 mb-1"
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
                    className="w-full pr-10 px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="vault-confirm-pw"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Password
                </label>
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
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Simpan Password
                </button>
              </div>
            </form>
          )}

          {tab === 'reset' && !readOnly && hasVaultPassword && (
            <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Reset Password Brankas</p>
                <p>
                  File responden yang sudah diunggah tetap tersimpan aman dan tetap bisa dibuka dengan password baru. Konfirmasikan email pemilik akun ({ownerEmail}) untuk melanjutkan.
                </p>
              </div>

              <div>
                <label
                  htmlFor="vault-reset-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Email Pemilik Akun
                </label>
                <input
                  id="vault-reset-email"
                  type="email"
                  required
                  disabled={saving}
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={ownerEmail || 'nama@email.com'}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label
                  htmlFor="vault-reset-new-pw"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password Brankas Baru
                </label>
                <input
                  id="vault-reset-new-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  disabled={saving}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label
                  htmlFor="vault-reset-confirm-pw"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Password Baru
                </label>
                <input
                  id="vault-reset-confirm-pw"
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  disabled={saving}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPasswords}
                  onChange={(e) => setShowPasswords(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                Tampilkan password
              </label>

              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              {successMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Reset Password
                </button>
              </div>
            </form>
          )}

          {tab === 'logs' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Mencatat aktivitas pembukaan sensitif content dan perubahan password brankas.
                </p>
                <button
                  type="button"
                  disabled={logsLoading}
                  onClick={() => void loadLogs()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                  Muat Ulang
                </button>
              </div>

              {logsError ? (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {logsError}
                </div>
              ) : logsLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                  <span>Memuat log akses...</span>
                </div>
              ) : logs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                  Belum ada aktivitas akses sensitif content yang tercatat.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {logs.map((item) => {
                    const meta = LOG_ACTION_LABELS[item.action] ?? LOG_ACTION_LABELS.view;
                    return (
                      <div key={item.id} className="p-3 bg-white space-y-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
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
                        <p className="text-[11px] text-slate-500 truncate">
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-unlock-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 id="vault-unlock-title" className="text-base font-bold text-slate-900">
                Buka Brankas Sensitif Content
              </h2>
              <p className="text-xs text-slate-500 truncate max-w-[210px]">{formTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog brankas"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!hasVaultPassword ? (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              Password Brankas untuk formulir ini belum diatur. Atur password terlebih dahulu untuk membuka sensitif content.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  Atur Password
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <p className="text-xs text-slate-600">
              Masukkan password brankas untuk mendekripsi dan melihat lampiran sensitif. Sesi aktif selama 15 menit dan otomatis terkunci saat halaman dimuat ulang.
            </p>

            <div>
              <label
                htmlFor="vault-unlock-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Password Brankas
              </label>
              <div className="relative">
                <input
                  id="vault-unlock-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  required
                  disabled={unlocking}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Masukkan password brankas"
                  className="w-full pr-10 px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer"
                >
                  Lupa password?
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={unlocking}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {unlocking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LockOpen className="w-3.5 h-3.5" />
                  )}
                  Buka Brankas
                </button>
              </div>
            </div>
          </form>
        )}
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
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [openedAtText, setOpenedAtText] = useState('');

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
    const label = ownerEmail || 'Owner Forbiz';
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sensitive-preview-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/65"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-3xl max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <h2
                id="sensitive-preview-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                {resolvedName || target.file.fileName}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              Responden: <span className="font-sans text-slate-700">{target.respondentName}</span> ·{' '}
              {formatBytes(target.file.fileSize)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono tabular-nums text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
              <Clock className="w-3.5 h-3.5" />
              {formatRemainingCountdown(vaultExpiresAt, nowMs)}
            </span>
            <button
              type="button"
              onClick={() => {
                onLockNow();
                onClose();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Kunci Sekarang
            </button>
            <button
              type="button"
              disabled={loading || downloading || Boolean(error)}
              onClick={() => void handleDownloadCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Unduh Salinan
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau sensitif content"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Surface with Dynamic Watermark */}
        <div
          className="relative flex-1 min-h-[320px] bg-slate-100 p-4 sm:p-6 overflow-auto flex items-center justify-center"
          onContextMenu={(e) => e.preventDefault()}
        >
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-600">
              <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
              <p className="text-xs">Mendekripsi file dari brankas...</p>
            </div>
          ) : error ? (
            <div className="max-w-sm bg-white border border-red-200 rounded-xl p-5 text-center space-y-2">
              <AlertCircle className="w-6 h-6 text-red-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Gagal Membuka File</p>
              <p className="text-xs text-red-700">{error}</p>
            </div>
          ) : blobUrl ? (
            <>
              {isImage ? (
                <img
                  src={blobUrl}
                  alt={resolvedName || target.file.fileName}
                  draggable={false}
                  className="max-h-[68vh] max-w-full object-contain rounded-lg shadow-sm select-none"
                />
              ) : isPdf ? (
                <iframe
                  src={`${blobUrl}#toolbar=0`}
                  title={resolvedName || target.file.fileName}
                  className="w-full h-[68vh] rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3 max-w-sm">
                  <FileText className="w-8 h-8 text-slate-500 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 break-all">
                      {resolvedName || target.file.fileName}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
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
      </div>
    </div>
  );
}
