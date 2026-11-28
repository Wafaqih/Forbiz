import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';

export function AuthPromptModal() {
  const { authPromptOpen, authPromptReason, authBusy, closeAuthPrompt } = useAuth();

  useEffect(() => {
    if (!authPromptOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !authBusy) {
        closeAuthPrompt();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authBusy, authPromptOpen, closeAuthPrompt]);

  if (!authPromptOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk atau daftar akun Forbiz"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!authBusy) closeAuthPrompt();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl">
        <button
          type="button"
          disabled={authBusy}
          onClick={closeAuthPrompt}
          aria-label="Tutup jendela masuk"
          className="absolute top-3.5 right-3.5 z-20 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <AuthFormCard reason={authPromptReason} className="rounded-2xl shadow-xl" />
      </div>
    </div>
  );
}
