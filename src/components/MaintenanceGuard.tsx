import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, Clock, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  fetchMaintenanceStatus,
  isMaintenanceAdminEmail,
  subscribeMaintenanceStatus,
  type MaintenancePhase,
  type MaintenanceStatus,
} from '@/src/services/maintenanceService';

interface MaintenanceContextValue {
  status: MaintenanceStatus | null;
  effectivePhase: MaintenancePhase;
  remainingSeconds: number | null;
  isAdmin: boolean;
  applyStatus: (next: MaintenanceStatus) => void;
}

const MaintenanceContext = createContext<MaintenanceContextValue | null>(null);

export function formatCountdownMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MaintenanceProvider({ children }: { children: ReactNode }) {
  const { profile, firebaseUser, authBusy, loginWithGoogle, logout } = useAuth();
  const [status, setStatus] = useState<MaintenanceStatus | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loggingOut, setLoggingOut] = useState(false);

  const applyStatus = (next: MaintenanceStatus) => {
    const serverMs = Date.parse(next.serverNow);
    if (Number.isFinite(serverMs)) {
      setClockOffsetMs(serverMs - Date.now());
    }
    setNowMs(Date.now());
    setStatus(next);
  };

  useEffect(() => {
    const unsub = subscribeMaintenanceStatus(
      (next) => {
        applyStatus(next);
      },
      () => {
        // Keep current maintenance state quietly if polling fails transiently
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!status || status.phase !== 'countdown' || !status.lockAt) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  const { effectivePhase, remainingSeconds } = useMemo<{
    effectivePhase: MaintenancePhase;
    remainingSeconds: number | null;
  }>(() => {
    if (!status || status.phase === 'normal') {
      return { effectivePhase: 'normal', remainingSeconds: null };
    }
    if (status.phase === 'locked') {
      return { effectivePhase: 'locked', remainingSeconds: 0 };
    }
    const lockAtMs = status.lockAt ? Date.parse(status.lockAt) : NaN;
    if (!Number.isFinite(lockAtMs)) {
      return { effectivePhase: 'normal', remainingSeconds: null };
    }
    const adjustedNowMs = nowMs + clockOffsetMs;
    const diffSec = Math.ceil((lockAtMs - adjustedNowMs) / 1000);
    if (diffSec <= 0) {
      return { effectivePhase: 'locked', remainingSeconds: 0 };
    }
    return { effectivePhase: 'countdown', remainingSeconds: diffSec };
  }, [clockOffsetMs, nowMs, status]);

  useEffect(() => {
    if (
      status?.phase === 'countdown' &&
      effectivePhase === 'locked'
    ) {
      void fetchMaintenanceStatus()
        .then((next) => applyStatus(next))
        .catch(() => {});
    }
  }, [effectivePhase, status?.phase]);

  const currentEmail =
    profile?.email || profile?.googleEmail || firebaseUser?.email || '';
  const isAdmin = isMaintenanceAdminEmail(currentEmail);
  const isSignedIn = Boolean(profile || firebaseUser);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  const showLockedScreen = effectivePhase === 'locked' && !isAdmin;

  return (
    <MaintenanceContext.Provider
      value={{
        status,
        effectivePhase,
        remainingSeconds,
        isAdmin,
        applyStatus,
      }}
    >
      {effectivePhase === 'countdown' && remainingSeconds !== null && (
        <div
          role="status"
          aria-live="polite"
          className="sticky top-0 z-50 w-full bg-amber-500 text-slate-950 border-b border-amber-600/30 px-4 py-2.5 shadow-sm"
        >
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Pemeliharaan sistem dimulai dalam{' '}
              <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-950/10">
                {formatCountdownMmSs(remainingSeconds)}
              </span>
            </span>
            <span className="text-xs sm:text-sm text-slate-900">
              {status?.message ||
                'Mohon selesaikan dan kirim aktivitas Anda sebelum waktu habis.'}
            </span>
          </div>
        </div>
      )}

      {effectivePhase === 'locked' && isAdmin && (
        <div
          role="status"
          className="sticky top-0 z-50 w-full bg-slate-900 text-white border-b border-slate-800 px-4 py-2 text-center text-xs font-medium"
        >
          Mode pemeliharaan aktif (akses pengguna lain ditahan · Anda masuk sebagai admin)
        </div>
      )}

      <div
        aria-hidden={showLockedScreen ? true : undefined}
        className={showLockedScreen ? 'pointer-events-none select-none' : undefined}
      >
        {children}
      </div>

      {showLockedScreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="maintenance-lock-title"
          className="fixed inset-0 z-[100] bg-slate-50/95 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-lg p-6 sm:p-8 text-center space-y-5">
            <img
              src="/assets/logo/Forbuz-logo-new.png"
              alt="Forbuz"
              className="h-8 w-auto mx-auto object-contain"
            />

            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="space-y-2">
              <h1
                id="maintenance-lock-title"
                className="text-xl font-bold text-slate-900"
              >
                Sistem Sedang Dalam Pemeliharaan
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {status?.message ||
                  'Semua aktivitas ditahan sementara untuk pembaruan sistem. Silakan tunggu hingga pemeliharaan selesai.'}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-medium">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Halaman akan aktif otomatis setelah pemeliharaan berakhir
            </div>

            <div className="pt-2 border-t border-slate-100">
              {isSignedIn ? (
                <div className="flex flex-col items-center gap-2">
                  <p className="text-xs text-slate-500 truncate max-w-full">
                    Masuk sebagai {currentEmail || profile?.name || 'Pengguna'}
                  </p>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                  >
                    {loggingOut ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" />
                    )}
                    Keluar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void loginWithGoogle()}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer disabled:opacity-50"
                >
                  {authBusy ? 'Memproses...' : 'Masuk Admin'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </MaintenanceContext.Provider>
  );
}

export function useMaintenance(): MaintenanceContextValue {
  const ctx = useContext(MaintenanceContext);
  if (!ctx) {
    throw new Error('useMaintenance harus digunakan di dalam MaintenanceProvider.');
  }
  return ctx;
}
