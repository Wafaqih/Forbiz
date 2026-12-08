import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Mail } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  normalizeUsernamePreview,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
} from '@/src/utils/validation';

interface AuthFormCardProps {
  reason?: string | null;
  initialMode?: 'register' | 'login';
  className?: string;
}

function GoogleLogoIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthFormCard({
  reason,
  initialMode = 'register',
  className = '',
}: AuthFormCardProps) {
  const {
    authBusy,
    authError,
    clearAuthError,
    instantRegister,
    loginWithPassword,
    requestAccountPasswordReset,
    confirmAccountPasswordReset,
    loginWithGoogle,
  } = useAuth();

  const [mode, setMode] = useState<'register' | 'login' | 'forgot'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot password state
  const [forgotStep, setForgotStep] = useState<'request' | 'confirm'>('request');
  const [resetEmail, setResetEmail] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showResetPasswords, setShowResetPasswords] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const previewUsername = normalizeUsernamePreview(displayName);
  const displayedError = localError || authError;

  const clearAllErrors = () => {
    if (localError) setLocalError(null);
    if (authError) clearAuthError();
  };

  const handleSwitchMode = (nextMode: 'register' | 'login' | 'forgot') => {
    clearAllErrors();
    if (nextMode === 'forgot') {
      setForgotStep('request');
      setOtpCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowResetPasswords(false);
      if (identifier.includes('@') && !resetEmail) {
        setResetEmail(identifier.trim());
      }
    }
    setMode(nextMode);
  };

  const handleInstantRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    clearAllErrors();
    await instantRegister(displayName);
  };

  const handlePasswordLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    clearAllErrors();
    await loginWithPassword(identifier, password);
  };

  const handleGoogleSignIn = async () => {
    if (authBusy) return;
    clearAllErrors();
    await loginWithGoogle();
  };

  const handleRequestResetOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    if (authBusy || cooldownSec > 0) return;
    clearAllErrors();
    const clean = resetEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setLocalError('Masukkan alamat email yang valid.');
      return;
    }
    const res = await requestAccountPasswordReset(clean);
    if (res) {
      setMaskedEmail(res.maskedEmail || clean);
      setCooldownSec(res.cooldownSeconds || 60);
      setForgotStep('confirm');
    }
  };

  const handleConfirmResetOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    clearAllErrors();

    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setLocalError('Kode OTP harus terdiri dari 6 digit angka.');
      return;
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH || newPassword.length > PASSWORD_MAX_LENGTH) {
      setLocalError(`Password baru harus ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} karakter.`);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setLocalError('Konfirmasi password baru tidak cocok.');
      return;
    }

    await confirmAccountPasswordReset({
      email: resetEmail.trim().toLowerCase(),
      otp: cleanOtp,
      newPassword,
    });
  };

  return (
    <div
      className={`bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs ${className}`}
    >
      <div>
        {mode === 'forgot' && (
          <button
            type="button"
            disabled={authBusy}
            onClick={() => handleSwitchMode('login')}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer disabled:opacity-60"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Masuk</span>
          </button>
        )}
        <h2 className="text-lg font-semibold text-slate-900">
          {mode === 'register'
            ? 'Daftar Cepat'
            : mode === 'forgot'
              ? 'Reset Password Akun'
              : 'Masuk ke Forbuz'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {mode === 'forgot'
            ? forgotStep === 'request'
              ? 'Masukkan alamat email akun Anda untuk menerima kode OTP verifikasi.'
              : 'Masukkan kode OTP 6 digit dari email Anda dan buat password baru.'
            : reason ||
              (mode === 'register'
                ? 'Cukup masukkan nama tampilan untuk langsung mulai menggunakan Forbuz.'
                : 'Masuk dengan username atau email dan password Anda.')}
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{displayedError}</span>
        </div>
      )}

      {mode === 'register' ? (
        <form onSubmit={(e) => void handleInstantRegister(e)} className="space-y-4">
          <div>
            <label
              htmlFor="auth-display-name"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Nama Tampilan
            </label>
            <input
              id="auth-display-name"
              type="text"
              required
              autoFocus
              disabled={authBusy}
              minLength={USER_NAME_MIN_LENGTH}
              maxLength={USER_NAME_MAX_LENGTH}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                clearAllErrors();
              }}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
            />
            {previewUsername && (
              <p className="mt-1.5 text-xs text-slate-500">
                Username akun:{' '}
                <span className="font-mono text-slate-700">@{previewUsername}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Mulai Sekarang
          </button>
        </form>
      ) : mode === 'login' ? (
        <form onSubmit={(e) => void handlePasswordLogin(e)} className="space-y-4">
          <div>
            <label
              htmlFor="auth-login-identifier"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Username atau Email
            </label>
            <input
              id="auth-login-identifier"
              type="text"
              required
              autoFocus
              autoComplete="username"
              disabled={authBusy}
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                clearAllErrors();
              }}
              placeholder="username atau email@contoh.com"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="auth-login-password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => handleSwitchMode('forgot')}
                className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                Lupa password?
              </button>
            </div>
            <div className="relative">
              <input
                id="auth-login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                disabled={authBusy}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearAllErrors();
                }}
                placeholder="Masukkan password akun"
                className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Masuk
          </button>
        </form>
      ) : forgotStep === 'request' ? (
        <form onSubmit={(e) => void handleRequestResetOtp(e)} className="space-y-4">
          <div>
            <label
              htmlFor="auth-forgot-email"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Email Akun
            </label>
            <input
              id="auth-forgot-email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              disabled={authBusy}
              value={resetEmail}
              onChange={(e) => {
                setResetEmail(e.target.value);
                clearAllErrors();
              }}
              placeholder="nama@email.com"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Kode OTP 6 digit akan dikirim jika email terdaftar di Forbuz.
            </p>
          </div>

          <button
            type="submit"
            disabled={authBusy || cooldownSec > 0}
            className="w-full min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            {authBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
            <span>
              {cooldownSec > 0 ? `Tunggu ${cooldownSec} detik` : 'Kirim Kode OTP'}
            </span>
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleConfirmResetOtp(e)} className="space-y-4">
          <div className="p-3 rounded-xl bg-brand-50 border border-brand-100 text-xs text-slate-700 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="leading-relaxed">
                Jika email terdaftar, kode OTP telah dikirim ke{' '}
                <span className="font-semibold text-slate-900">{maskedEmail || resetEmail}</span>.
                Berlaku 10 menit.
              </p>
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  disabled={authBusy || cooldownSec > 0}
                  onClick={() => void handleRequestResetOtp()}
                  className="font-semibold text-brand-600 hover:text-brand-700 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                >
                  {cooldownSec > 0 ? `Kirim ulang (${cooldownSec}d)` : 'Kirim ulang kode'}
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    clearAllErrors();
                    setForgotStep('request');
                  }}
                  className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-60"
                >
                  Ganti email
                </button>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-forgot-otp"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Kode OTP (6 digit)
            </label>
            <input
              id="auth-forgot-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              maxLength={6}
              disabled={authBusy}
              value={otpCode}
              onChange={(e) => {
                setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                clearAllErrors();
              }}
              placeholder="000000"
              className="w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.25em] text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="auth-forgot-new-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Password Baru
            </label>
            <div className="relative">
              <input
                id="auth-forgot-new-password"
                type={showResetPasswords ? 'text' : 'password'}
                required
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_LENGTH}
                autoComplete="new-password"
                disabled={authBusy}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  clearAllErrors();
                }}
                placeholder="Minimal 8 karakter"
                className="w-full pr-11 px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowResetPasswords((prev) => !prev)}
                aria-label={showResetPasswords ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showResetPasswords ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-forgot-confirm-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Konfirmasi Password Baru
            </label>
            <input
              id="auth-forgot-confirm-password"
              type={showResetPasswords ? 'text' : 'password'}
              required
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_LENGTH}
              autoComplete="new-password"
              disabled={authBusy}
              value={confirmNewPassword}
              onChange={(e) => {
                setConfirmNewPassword(e.target.value);
                clearAllErrors();
              }}
              placeholder="Ulangi password baru"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 disabled:bg-slate-50 disabled:cursor-not-allowed transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            Simpan Password & Masuk
          </button>
        </form>
      )}

      {mode !== 'forgot' && (
        <>
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="px-3 text-xs text-slate-400 shrink-0">atau</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <button
            type="button"
            disabled={authBusy}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
          >
            <GoogleLogoIcon />
            <span>Masuk dengan Google</span>
          </button>
        </>
      )}

      <div className="pt-1 text-center text-sm text-slate-600">
        {mode === 'register' ? (
          <>
            Sudah punya akun?{' '}
            <button
              type="button"
              disabled={authBusy}
              onClick={() => handleSwitchMode('login')}
              className="font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              Masuk
            </button>
          </>
        ) : mode === 'login' ? (
          <>
            Belum punya akun?{' '}
            <button
              type="button"
              disabled={authBusy}
              onClick={() => handleSwitchMode('register')}
              className="font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              Daftar cepat
            </button>
          </>
        ) : (
          <>
            Ingat password Anda?{' '}
            <button
              type="button"
              disabled={authBusy}
              onClick={() => handleSwitchMode('login')}
              className="font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              Masuk sekarang
            </button>
          </>
        )}
      </div>
    </div>
  );
}

interface AuthPageProps {
  subtitle?: string;
}

export function AuthPage({ subtitle }: AuthPageProps = {}) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center flex flex-col items-center">
          <div className="flex items-center justify-center mb-2">
            <img
              src="/assets/logo/Forbuz-logo-new.png"
              alt="Forbuz"
              className="h-10 w-auto object-contain"
            />
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {subtitle ??
              'Solusi digital untuk menyederhanakan pengelolaan pekerjaan, koordinasi tim, pengumpulan data, dan pelaporan.'}
          </p>
        </div>

        <AuthFormCard />
      </div>
    </div>
  );
}
