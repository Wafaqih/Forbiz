import { useEffect, useState } from 'react';
import { Check, Loader2, RotateCcw, Users, X, XCircle } from 'lucide-react';
import type { SubmissionRecord, SubmissionStageState } from '@/src/types/form';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';

interface ApprovementReviewModalProps {
  submission: SubmissionRecord | null;
  bulkSubmissions?: SubmissionRecord[];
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
  bulkSubmissions,
  stageId,
  stageTitle,
  existingStageState,
  saving,
  error,
  onClose,
  onSubmit,
}: ApprovementReviewModalProps) {
  const [note, setNote] = useState('');
  const [pendingDecision, setPendingDecision] = useState<
    'approved' | 'revision' | 'rejected' | null
  >(null);

  const isBulk = Boolean(bulkSubmissions && bulkSubmissions.length > 0);
  const isOpen = isBulk || Boolean(submission);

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
    if (isBulk) {
      setNote('');
    } else {
      setNote(effectiveNote);
    }
  }, [submission?.id, stageId, effectiveNote, isBulk]);

  useEffect(() => {
    if (!saving) {
      setPendingDecision(null);
    }
  }, [saving]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, saving]);

  if (!isOpen) return null;

  const currentStatus = normalizeApprovalStatus(effectiveStatusRaw);
  const statusMeta = APPROVAL_STATUS_META[currentStatus];
  const statusLabel = formatApprovalActionLabel(
    effectiveStatusRaw,
    effectiveByRole,
    effectiveByName,
  );

  const bulkCount = bulkSubmissions?.length ?? 0;
  const bulkNamesPreview = isBulk
    ? (() => {
        const names = (bulkSubmissions ?? []).map((item) => item.userName);
        if (names.length <= 3) return names.join(', ');
        return `${names.slice(0, 3).join(', ')}, dan ${names.length - 3} lainnya`;
      })()
    : '';

  const handleDecisionClick = (
    decision: 'approved' | 'revision' | 'rejected',
  ) => {
    setPendingDecision(decision);
    void onSubmit(decision, note, stageId);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="approvement-review-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200/80 rounded-[20px] shadow-xl overflow-hidden fb-modal-panel">
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="approvement-review-title"
              className="text-base font-bold text-slate-900"
            >
              {isBulk ? 'Review & Approval Massal' : 'Review & Approval'}
            </h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {isBulk
                ? stageTitle
                  ? `${bulkCount} respons dipilih · ${stageTitle}`
                  : `${bulkCount} respons dipilih`
                : stageTitle
                  ? `${submission?.userName ?? ''} · ${stageTitle}`
                  : (submission?.userName ?? '')}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup review & approval"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {isBulk ? (
            <div className="px-3.5 py-2.5 bg-brand-50/75 border border-brand-200/80 rounded-xl space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-800">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>{bulkCount} responden akan diperbarui sekaligus</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {bulkNamesPreview}
              </p>
            </div>
          ) : (
            <div>
              <span
                className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-lg ${statusMeta.badgeClass}`}
              >
                {statusLabel}
              </span>
            </div>
          )}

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
              placeholder={
                isBulk
                  ? 'Tambahkan catatan yang akan diterapkan ke seluruh respons terpilih...'
                  : 'Tambahkan catatan revisi atau alasan penolakan jika diperlukan...'
              }
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 resize-none disabled:opacity-70 transition-all"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
            >
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecisionClick('approved')}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {saving && pendingDecision === 'approved' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Setujui</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecisionClick('revision')}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-2.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {saving && pendingDecision === 'revision' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>Perlu Revisi</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecisionClick('rejected')}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {saving && pendingDecision === 'rejected' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>Tolak</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
