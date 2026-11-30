import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';

export interface SuccessToastItem {
  id: number;
  message: string;
}

interface SuccessToastProps {
  toast: SuccessToastItem | null;
  onDismiss: () => void;
  durationMs?: number;
}

export function SuccessToast({
  toast,
  onDismiss,
  durationMs = 3000,
}: SuccessToastProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 flex justify-center sm:justify-end px-4 sm:px-0">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto relative overflow-hidden flex items-center gap-3 w-full sm:w-auto sm:min-w-[280px] max-w-sm px-4 py-3 bg-white/95 backdrop-blur-sm border border-emerald-200 rounded-xl shadow-lg shadow-slate-900/8"
          >
            <motion.span
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{
                type: 'spring',
                stiffness: 440,
                damping: 22,
                delay: 0.04,
              }}
              className="w-7 h-7 rounded-full bg-emerald-100 flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Check className="w-4 h-4 text-emerald-600" strokeWidth={2.5} />
            </motion.span>

            <span className="text-sm font-medium text-slate-900 leading-snug flex-1">
              {toast.message}
            </span>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="p-1 text-slate-400 hover:text-slate-600 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>

            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: durationMs / 1000, ease: 'linear' }}
              style={{ transformOrigin: 'left' }}
              className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500/80"
              aria-hidden="true"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
