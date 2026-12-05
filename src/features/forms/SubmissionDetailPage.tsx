import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Lock,
  MessageCircle,
  Pencil,
} from 'lucide-react';
import {
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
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
import {
  buildWhatsAppUrl,
  formatDateAnswer,
  formatNumberValue,
  formatWhatsAppDisplay,
} from '@/src/utils/formFieldUtils';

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
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="w-full max-w-md">
          <AuthFormCard reason="Masuk ke Forbuz untuk melihat detail jawaban." />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
        <div className="max-w-3xl mx-auto relative z-10 space-y-5" aria-label="Memuat jawaban">
          <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 space-y-3">
            <div className="h-6 w-56 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
          </div>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="fb-finance-surface border border-slate-200/80 rounded-3xl p-6 space-y-2.5"
            >
              <div className="h-4 w-44 bg-slate-100 rounded animate-pulse" />
              <div className="h-4 w-64 bg-slate-100 rounded animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!submission) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas flex items-center justify-center">
        <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center max-w-md w-full space-y-4 fb-panel-enter">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <p className="text-base font-semibold text-slate-900">
            Respons tidak ditemukan
          </p>
          <div>
            <Link
              to="/submitted"
              className="inline-flex items-center justify-center min-h-11 sm:min-h-9 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98]"
            >
              Kembali ke Formulir Diisi
            </Link>
          </div>
        </div>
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
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      <div className="max-w-3xl mx-auto relative z-10 space-y-6 fb-panel-enter">
        {/* Top Header Card */}
        <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <Link
              to="/submitted"
              aria-label="Kembali ke Formulir Diisi"
              className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 text-slate-600 hover:text-slate-900 bg-slate-100/80 hover:bg-slate-200/80 rounded-full transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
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
          </div>

          {showApprovalInfo && (
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <span
                  className={`inline-flex items-center px-3 py-1 text-xs font-medium rounded-full border ${approvalMeta.badgeClass}`}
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
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-full shadow-xs transition-all active:scale-[0.98] shrink-0 self-start sm:self-auto"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit & Kirim Revisi</span>
                </Link>
              ) : approvalStatus === 'rejected' ? (
                <Link
                  to={`/f/${submission.formId}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] shrink-0 self-start sm:self-auto"
                >
                  <span>Isi Formulir Baru</span>
                </Link>
              ) : null}
            </div>
          )}
        </div>

        {/* Answers List */}
        <div className="space-y-3.5">
          {orderedQuestions.map((q) => {
            const answer = submission.answers?.[q.id];

            return (
              <div
                key={q.id}
                className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-2"
              >
                <p className="text-sm font-semibold text-slate-900">{q.title}</p>

                {answer === undefined ||
                answer === null ||
                answer === '' ||
                (Array.isArray(answer) && answer.length === 0) ? (
                  <p className="text-sm text-slate-400">Tidak diisi</p>
                ) : isUploadedFileAnswerArray(answer) ? (
                  <div className="flex flex-col items-start gap-1.5">
                    {answer.map((fileItem, idx) =>
                      isSensitiveFileObject(fileItem) ? (
                        <span
                          key={`${fileItem.fileName}-${idx}`}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600"
                        >
                          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{fileItem.fileName}</span>
                          <span className="text-xs text-slate-500 font-normal">
                            · Sensitif Content (Hanya Owner)
                          </span>
                        </span>
                      ) : (
                        <a
                          key={`${fileItem.fileName}-${idx}`}
                          href={fileItem.downloadURL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700"
                        >
                          <span>{fileItem.fileName}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ),
                    )}
                  </div>
                ) : Array.isArray(answer) ? (
                  <p className="text-sm text-slate-700">{answer.join(', ')}</p>
                ) : isUploadedFileAnswer(answer) ? (
                  isSensitiveFileObject(answer) ? (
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
                ) : isMetricsRowAnswer(answer) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {Object.entries(answer.values ?? {}).map(([k, v]) => (
                      <div
                        key={k}
                        className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl"
                      >
                        <p className="text-[11px] font-medium text-slate-500">{k}</p>
                        <p className="text-sm font-medium text-slate-900">
                          {v === undefined || v === null || v === '' ? '-' : String(v)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : isConsentAnswer(answer) ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                        answer.agreed
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {answer.agreed && <Check className="w-3.5 h-3.5" />}
                      {answer.agreed ? 'Disetujui' : 'Tidak dicentang'}
                    </span>
                    {answer.agreed && answer.agreedAt && (
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        {formatDateAnswer(answer.agreedAt, { includeTime: true })}
                      </span>
                    )}
                  </div>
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
                ) : q.type === 'whatsapp' && typeof answer === 'string' ? (
                  (() => {
                    const waUrl = buildWhatsAppUrl(answer);
                    const display = formatWhatsAppDisplay(answer) || answer;
                    return (
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm font-mono tabular-nums text-slate-900">
                          {display}
                        </span>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-full transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Chat WA</span>
                          </a>
                        )}
                      </div>
                    );
                  })()
                ) : q.type === 'number' ? (
                  <p className="text-sm font-medium text-slate-800 font-mono tabular-nums">
                    {formatNumberValue(answer, { allowDecimal: true })}
                  </p>
                ) : q.type === 'date' ? (
                  <p className="text-sm text-slate-700">
                    {formatDateAnswer(answer)}
                  </p>
                ) : (
                  <p className="text-sm text-slate-700 whitespace-pre-line">
                    {String(answer)}
                  </p>
                )}
              </div>
            );
          })}

          {Array.isArray(submission.takeItems) && submission.takeItems.length > 0 && (
            <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-3.5">
              <p className="text-xs font-semibold text-slate-600">
                Item · {submission.takeItems[0].listTitle}
              </p>
              <div className="divide-y divide-slate-100 border border-slate-200/80 bg-slate-50/60 rounded-2xl overflow-hidden">
                {submission.takeItems.map((item, idx) => (
                  <div
                    key={item.itemId}
                    className="px-4 py-3 flex items-center justify-between gap-3"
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
                      className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-100 hover:bg-brand-100 rounded-full cursor-pointer shrink-0 transition-colors"
                    >
                      {copiedId === item.itemId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Salin</span>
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
    </div>
  );
}
