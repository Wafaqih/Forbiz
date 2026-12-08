import { useEffect, useState } from 'react';
import { Check, Loader2, RotateCcw, X, XCircle } from 'lucide-react';
import type { SubmissionRecord, SubmissionStageState } from '@/src/types/form';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';

interface ApprovementReviewModalProps {
  submission: SubmissionRecord | null;
  stageId?: string;
  stageTitle?: string;
  existingStageState?: SubmissionStageState | null;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (
    decision: 'approved' | 'revision' | 'rejected',
    note: string,
    stageId?: string,
  ) => Promise<void> | void;
}

export function ApprovementReviewModal({
  submission,
  stageId,
  stageTitle,
  existingStageState,
  saving,
  error,
  onClose,
  onSubmit,
}: ApprovementReviewModalProps) {
  const [note, setNote] = useState('');

  const effectiveStatusRaw = stageId
    ? existingStageState?.approvalStatus
    : submission?.approvalStatus;
  const effectiveByRole = stageId
    ? existingStageState?.approvalByRole
    : submission?.approvalByRole;
  const effectiveByName = stageId
    ? existingStageState?.approvalByName
    : submission?.approvalByName;
  const effectiveNote = stageId
    ? (existingStageState?.approvalNote ?? '')
    : (submission?.approvalNote ?? '');

  useEffect(() => {
    setNote(effectiveNote);
  }, [submission?.id, stageId, effectiveNote]);

  useEffect(() => {
    if (!submission) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving, submission]);

  if (!submission) return null;

  const currentStatus = normalizeApprovalStatus(effectiveStatusRaw);
  const statusMeta = APPROVAL_STATUS_META[currentStatus];
  const statusLabel = formatApprovalActionLabel(
    effectiveStatusRaw,
    effectiveByRole,
    effectiveByName,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="approvement-review-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="approvement-review-title"
              className="text-base font-bold text-slate-900"
            >
              Review &amp; Approval
            </h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {stageTitle ? `${submission.userName} · ${stageTitle}` : submission.userName}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup review & approval"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <span
              className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-lg ${statusMeta.badgeClass}`}
            >
              {statusLabel}
            </span>
          </div>

          <div>
            <label
              htmlFor="approvement-note-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Catatan (Opsional)
            </label>
            <textarea
              id="approvement-note-input"
              rows={3}
              maxLength={500}
              disabled={saving}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Tambahkan catatan revisi atau alasan penolakan jika diperlukan..."
              className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 resize-none disabled:opacity-70"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}

          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSubmit('approved', note, stageId)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Setujui</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void onSubmit('revision', note, stageId)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Perlu Revisi</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void onSubmit('rejected', note, stageId)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Tolak</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
