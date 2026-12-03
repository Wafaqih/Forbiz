import { useState } from 'react';
import { ExternalLink, Lock, X } from 'lucide-react';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import {
  isSensitiveFileAnswer,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
} from '@/src/services/liveSheetService';
import type { SubmissionRecord, UploadedFileAnswer } from '@/src/types/form';
import { formatFollowersCount } from '@/src/types/socialMedia';
import { maskAccountHolder, type PaymentInfo } from '@/src/types/user';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';

interface SubmissionInspectorModalProps {
  submission: SubmissionRecord | null;
  paymentInfoMap?: Record<string, PaymentInfo | null>;
  onOpenSensitiveFile?: (
    submission: SubmissionRecord,
    questionId: string,
    file: UploadedFileAnswer,
  ) => void;
  onClose: () => void;
}

export function SubmissionInspectorModal({
  submission,
  paymentInfoMap,
  onOpenSensitiveFile,
  onClose,
}: SubmissionInspectorModalProps) {
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);

  if (!submission) return null;

  const snapshots = [...(submission.questionSnapshots ?? [])].sort(
    (a, b) => a.order - b.order,
  );

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-detail-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      >
        <div className="w-full max-w-xl max-h-[85vh] bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="submission-detail-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                {submission.userName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                <span>{formatIndonesianDateTime(submission.submittedAt)}</span>
                <span aria-hidden="true">·</span>
                <span>Versi {submission.formVersion}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail respons"
              className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-4">
            {(submission.approvementEnabled ||
              (submission.approvalStatus &&
                submission.approvalStatus !== 'pending')) && (() => {
              const status = normalizeApprovalStatus(submission.approvalStatus);
              const meta = APPROVAL_STATUS_META[status];
              const actionLabel = formatApprovalActionLabel(
                submission.approvalStatus,
                submission.approvalByRole,
                submission.approvalByName,
              );
              return (
                <div className="pb-4 border-b border-slate-100 space-y-1.5">
                  <p className="text-xs font-medium text-slate-500">
                    Status Review &amp; Approval
                  </p>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 text-xs font-medium border rounded-lg ${meta.badgeClass}`}
                  >
                    {actionLabel}
                  </span>
                  {submission.approvalNote && (
                    <p className="text-xs text-slate-600 whitespace-pre-line">
                      Catatan: {submission.approvalNote}
                    </p>
                  )}
                </div>
              );
            })()}
            {snapshots.length === 0 ? (
              <p className="text-sm text-slate-500">
                Tidak ada pertanyaan pada versi formulir ini.
              </p>
            ) : (
              snapshots.map((q) => {
                const answer = submission.answers?.[q.id];
                return (
                  <div
                    key={q.id}
                    className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1"
                  >
                    <p className="text-xs font-medium text-slate-500">{q.title}</p>
                    {answer === undefined || answer === '' ? (
                      <p className="text-sm text-slate-400">Tidak diisi</p>
                    ) : Array.isArray(answer) ? (
                      <p className="text-sm text-slate-900">{answer.join(', ')}</p>
                    ) : isUploadedFileAnswer(answer) ? (
                      isSensitiveFileAnswer(answer) ? (
                        onOpenSensitiveFile ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSensitiveFile(submission, q.id, answer)
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>{answer.fileName} · Buka File</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>
                              {answer.fileName} · Sensitif Content (Hanya Owner)
                            </span>
                          </span>
                        )
                      ) : (
                        <a
                          href={answer.downloadURL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700"
                        >
                          <span>{answer.fileName}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )
                    ) : isTeamChoiceAnswer(answer) ? (
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-slate-900">
                          {answer.teamName}
                        </p>
                        {paymentInfoMap?.[answer.memberId] && (
                          <p className="text-xs text-slate-600 font-mono tabular-nums">
                            {paymentInfoMap[answer.memberId]?.providerName} ·{' '}
                            {paymentInfoMap[answer.memberId]?.accountNumber} · a.n.{' '}
                            {maskAccountHolder(
                              paymentInfoMap[answer.memberId]?.accountHolder ?? '',
                            )}
                          </p>
                        )}
                      </div>
                    ) : isSocialMediaAnswer(answer) ? (
                      <div className="space-y-1.5">
                        {Object.values(answer).map((item, idx) => (
                          <div key={idx} className="flex items-center gap-2 flex-wrap text-sm">
                            <span className="font-semibold text-slate-800">
                              {item.platform}:
                            </span>
                            {item.accountUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmSocial({
                                    platform: item.platform,
                                    username: item.username,
                                    accountUrl: item.accountUrl ?? '',
                                  })
                                }
                                className="inline-flex items-center gap-1 font-medium text-brand-600 hover:text-brand-700 underline cursor-pointer"
                              >
                                <span>@{item.username}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-slate-900">@{item.username}</span>
                            )}
                            {item.followersCount !== null &&
                              item.followersCount !== undefined && (
                                <span className="text-xs text-slate-500 tabular-nums">
                                  ({formatFollowersCount(item.followersCount)} followers)
                                </span>
                              )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-900 whitespace-pre-line">
                        {answer}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {confirmSocial && (
        <SocialAccountConfirmModal
          platform={confirmSocial.platform}
          username={confirmSocial.username}
          accountUrl={confirmSocial.accountUrl}
          onClose={() => setConfirmSocial(null)}
        />
      )}
    </>
  );
}
