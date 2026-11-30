import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, Loader2, Lock, Pencil } from 'lucide-react';
import {
  isSensitiveFileAnswer,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
} from '@/src/services/liveSheetService';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { getSubmissionById } from '@/src/services/submissionService';
import type { ClaimedTakeItem, SubmissionRecord } from '@/src/types/form';
import { formatFollowersCount } from '@/src/types/socialMedia';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';

export function SubmissionDetailPage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submission, setSubmission] = useState<SubmissionRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);

  const handleCopyItem = async (item: ClaimedTakeItem) => {
    try {
      await navigator.clipboard.writeText(item.label);
      setCopiedId(item.itemId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!submissionId || !profileUid) {
      setSubmission(null);
      setLoading(false);
      return;
    }
    let active = true;

    const load = async () => {
      setLoading(true);
      try {
        const record = await getSubmissionById(submissionId);
        if (active) setSubmission(record);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [profileUid, submissionId]);

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke Forbiz untuk melihat detail jawaban." />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat jawaban Anda...</p>
      </div>
    );
  }

  if (!submission) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
        <p className="text-base font-semibold text-slate-900">
          Respons tidak ditemukan
        </p>
        <Link
          to="/submitted"
          className="inline-block mt-4 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
        >
          Kembali ke Formulir Diisi
        </Link>
      </div>
    );
  }

  const orderedQuestions = [...(submission.questionSnapshots ?? [])].sort(
    (a, b) => a.order - b.order,
  );

  const showApprovalInfo =
    Boolean(submission.approvementEnabled) ||
    (Boolean(submission.approvalStatus) &&
      submission.approvalStatus !== 'pending');
  const approvalStatus = normalizeApprovalStatus(submission.approvalStatus);
  const approvalMeta = APPROVAL_STATUS_META[approvalStatus];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <Link
          to="/submitted"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Formulir Diisi
        </Link>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {submission.formTitle}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Pemilik: {submission.formOwnerName}</span>
            <span aria-hidden="true">·</span>
            <span>Pengirim: {submission.userName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatIndonesianDateTime(submission.submittedAt)}
            </span>
          </div>
        </div>

        {showApprovalInfo && (
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <span
                className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md border ${approvalMeta.badgeClass}`}
              >
                {formatApprovalActionLabel(
                  submission.approvalStatus,
                  submission.approvalByRole,
                  submission.approvalByName,
                )}
              </span>
              {submission.approvalNote?.trim() && (
                <p className="text-xs text-slate-600">
                  Catatan: {submission.approvalNote.trim()}
                </p>
              )}
            </div>

            {approvalStatus === 'revision' ? (
              <Link
                to={`/f/${submission.formId}?revise=${submission.id}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors shrink-0 self-start sm:self-auto"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit & Kirim Revisi
              </Link>
            ) : approvalStatus === 'rejected' ? (
              <Link
                to={`/f/${submission.formId}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors shrink-0 self-start sm:self-auto"
              >
                Isi Formulir Baru
              </Link>
            ) : null}
          </div>
        )}
      </div>

      <div className="space-y-3">
        {orderedQuestions.map((q) => {
          const answer = submission.answers?.[q.id];

          return (
            <div
              key={q.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5"
            >
              <p className="text-sm font-semibold text-slate-900">{q.title}</p>

              {answer === undefined || answer === '' ? (
                <p className="text-sm text-slate-400">Tidak diisi</p>
              ) : Array.isArray(answer) ? (
                <p className="text-sm text-slate-700">{answer.join(', ')}</p>
              ) : isUploadedFileAnswer(answer) ? (
                isSensitiveFileAnswer(answer) ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>{answer.fileName}</span>
                    <span className="text-xs text-slate-500 font-normal">
                      · Sensitif Content (Hanya Owner)
                    </span>
                  </span>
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
                <p className="text-sm text-slate-700">{answer.teamName}</p>
              ) : isSocialMediaAnswer(answer) ? (
                <div className="space-y-1.5">
                  {Object.values(answer).map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 flex-wrap text-sm">
                      <span className="font-semibold text-slate-800">{item.platform}:</span>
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
                <p className="text-sm text-slate-700 whitespace-pre-line">
                  {answer}
                </p>
              )}
            </div>
          );
        })}

        {Array.isArray(submission.takeItems) && submission.takeItems.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <p className="text-xs font-medium text-slate-500">
              Item · {submission.takeItems[0].listTitle}
            </p>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {submission.takeItems.map((item, idx) => (
                <div
                  key={item.itemId}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {idx + 1}.
                    </span>
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {item.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyItem(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-md cursor-pointer shrink-0"
                  >
                    {copiedId === item.itemId ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Salin
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {confirmSocial && (
        <SocialAccountConfirmModal
          platform={confirmSocial.platform}
          username={confirmSocial.username}
          accountUrl={confirmSocial.accountUrl}
          onClose={() => setConfirmSocial(null)}
        />
      )}
    </div>
  );
}
