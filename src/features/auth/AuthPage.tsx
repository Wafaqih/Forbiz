import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { USER_NAME_MAX_LENGTH, USER_NAME_MIN_LENGTH } from '@/src/utils/validation';

type AuthMode = 'login' | 'register';

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

interface AuthFormCardProps {
  reason?: string | null;
  className?: string;
}

export function AuthFormCard({ reason, className = '' }: AuthFormCardProps) {
  const {
    authStatus,
    firebaseUser,
    authBusy,
    authError,
    clearAuthError,
    loginWithGoogle,
    registerWithGoogle,
    completeProfileSetup,
    logout,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (authStatus === 'needs_profile' && firebaseUser?.displayName && !displayName) {
      setDisplayName(firebaseUser.displayName.slice(0, USER_NAME_MAX_LENGTH));
    }
  }, [authStatus, displayName, firebaseUser?.displayName]);

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearAuthError();
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await registerWithGoogle(displayName);
  };

  const handleCompleteProfile = async (e: FormEvent) => {
    e.preventDefault();
    await completeProfileSetup(displayName);
  };

  return (
    <div className={`bg-white border border-slate-200 rounded-xl p-6 sm:p-8 ${className}`}>
      {authStatus === 'needs_profile' && firebaseUser ? (
        <form onSubmit={handleCompleteProfile} className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Lengkapi Nama Tampilan
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Akun Google <span className="font-medium text-slate-800">{firebaseUser.email}</span>{' '}
              belum memiliki profil Forbiz. Masukkan nama tampilan yang akan digunakan pada formulir.
            </p>
          </div>

          <div>
            <label
              htmlFor="complete-display-name"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Nama Tampilan
            </label>
            <input
              id="complete-display-name"
              type="text"
              required
              minLength={USER_NAME_MIN_LENGTH}
              maxLength={USER_NAME_MAX_LENGTH}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (authError) clearAuthError();
              }}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
            />
          </div>

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {authBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
            Simpan dan Lanjutkan
          </button>

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => void logout()}
              disabled={authBusy}
              className="text-sm text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
            >
              Gunakan akun Google lain
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          {reason && (
            <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              {reason}
            </p>
          )}

          <div
            role="tablist"
            aria-label="Pilihan autentikasi"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => handleModeChange('login')}
              className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => handleModeChange('register')}
              className={`py-2 px-3 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {authError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          {mode === 'login' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Masuk ke Forbiz
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Gunakan akun Google yang sudah terhubung dengan profil Forbiz Anda.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loginWithGoogle()}
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
                Masuk dengan Google
              </button>
            </div>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Buat Akun Forbiz
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Tentukan nama tampilan Anda terlebih dahulu, lalu hubungkan dengan akun Google.
                </p>
              </div>

              <div>
                <label
                  htmlFor="register-display-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Nama Tampilan
                </label>
                <input
                  id="register-display-name"
                  type="text"
                  required
                  minLength={USER_NAME_MIN_LENGTH}
                  maxLength={USER_NAME_MAX_LENGTH}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                />
                <p className="mt-1.5 text-xs text-slate-500">
                  Nama ini akan terisi otomatis saat Anda mengisi formulir.
                </p>
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
                Lanjutkan dengan Google
              </button>
            </form>
          )}
        </div>
      )}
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
              src="/assets/logo/Forbiz-logo-new.png"
              alt="Forbiz"
              className="h-10 w-auto object-contain"
            />
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {subtitle ?? 'Solusi digital untuk menyederhanakan pengelolaan pekerjaan, koordinasi tim, pengumpulan data, dan pelaporan.'}
          </p>
        </div>

        <AuthFormCard />
      </div>
    </div>
  );
}
