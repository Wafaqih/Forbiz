import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCheck, ExternalLink, Lock, MessageCircle, Tag, X } from 'lucide-react';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import {
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
} from '@/src/services/liveSheetService';
import {
  isNonInputQuestionType,
  type FormQuestion,
  type QuestionSnapshot,
  type SubmissionRecord,
  type SubmissionStageState,
  type UploadedFileAnswer,
} from '@/src/types/form';
import { formatFollowersCount } from '@/src/types/socialMedia';
import { maskAccountHolder, type PaymentInfo } from '@/src/types/user';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import { getCustomConditionToneMeta } from '@/src/utils/customCondition';
import { formatIndonesianDateTime } from '@/src/utils/date';
import {
  buildWhatsAppUrl,
  formatDateAnswer,
  formatNumberValue,
  formatWhatsAppDisplay,
} from '@/src/utils/formFieldUtils';
import type { FormStageDefinition } from '@/src/utils/stageWorkflow';

interface SubmissionInspectorModalProps {
  submission: SubmissionRecord | null;
  questions?: FormQuestion[];
  stages?: FormStageDefinition<FormQuestion>[];
  paymentInfoMap?: Record<string, PaymentInfo | null>;
  onOpenSensitiveFile?: (
    submission: SubmissionRecord,
    questionId: string,
    file: UploadedFileAnswer,
    fileIndex?: number,
  ) => void;
  canReviewStage?: (stageId: string) => boolean;
  onReviewStage?: (
    submission: SubmissionRecord,
    stageId: string,
    stageTitle: string,
  ) => void;
  onEditCustomCondition?: (submission: SubmissionRecord) => void;
  onClose: () => void;
}

export function SubmissionInspectorModal({
  submission,
  questions,
  stages,
  paymentInfoMap,
  onOpenSensitiveFile,
  canReviewStage,
  onReviewStage,
  onEditCustomCondition,
  onClose,
}: SubmissionInspectorModalProps) {
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);

  useEffect(() => {
    if (!submission) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submission]);

  const stageSections = useMemo(() => {
    if (!submission) return null;
    const stateList = Object.values(submission.stageStates ?? {}).sort(
      (a, b) => a.stageIndex - b.stageIndex,
    );
    const hasMultiStages = (stages?.length ?? 0) > 1 || stateList.length > 1;
    if (!hasMultiStages) return null;

    type Section = {
      stageId: string;
      stageIndex: number;
      title: string;
      approvementEnabled: boolean;
      state: SubmissionStageState | null;
      questions: QuestionSnapshot[];
    };

    const map = new Map<string, Section>();
    for (const st of stages ?? []) {
      const state = submission.stageStates?.[st.stageId] ?? null;
      const qMap = new Map<string, QuestionSnapshot>();
      for (const q of st.inputQuestions) {
        qMap.set(q.id, { id: q.id, title: q.title, type: q.type, order: q.order });
      }
      for (const snap of state?.questionSnapshots ?? []) {
        if (!isNonInputQuestionType(snap.type) && !qMap.has(snap.id)) {
          qMap.set(snap.id, snap);
        }
      }
      map.set(st.stageId, {
        stageId: st.stageId,
        stageIndex: st.stageIndex,
        title: st.title,
        approvementEnabled: st.approvementEnabled || Boolean(state?.approvementEnabled),
        state,
        questions: Array.from(qMap.values()).sort((a, b) => a.order - b.order),
      });
    }

    for (const state of stateList) {
      if (!map.has(state.stageId)) {
        map.set(state.stageId, {
          stageId: state.stageId,
          stageIndex: state.stageIndex,
          title: state.stageTitle || `Halaman ${state.stageIndex + 1}`,
          approvementEnabled: Boolean(state.approvementEnabled),
          state,
          questions: [...(state.questionSnapshots ?? [])]
            .filter((s) => !isNonInputQuestionType(s.type))
            .sort((a, b) => a.order - b.order),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.stageIndex - b.stageIndex);
  }, [stages, submission]);

  if (!submission) return null;

  const snapshots = [...(submission.questionSnapshots ?? [])]
    .filter((s) => !isNonInputQuestionType(s.type))
    .sort((a, b) => a.order - b.order);

  const renderSingleFile = (
    file: UploadedFileAnswer,
    questionId: string,
    fileIndex?: number,
  ) => {
    if (isSensitiveFileObject(file)) {
      return onOpenSensitiveFile ? (
        <button
          type="button"
          onClick={() =>
            onOpenSensitiveFile(submission, questionId, file, fileIndex)
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition-colors cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>{file.fileName} · Buka File</span>
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>{file.fileName} · Sensitif Content (Hanya Owner)</span>
        </span>
      );
    }

    return (
      <a
        href={file.downloadURL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700"
      >
        <span>{file.fileName}</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
      </a>
    );
  };

  const renderQuestionRow = (q: QuestionSnapshot) => {
    const answer = submission.answers?.[q.id];
    const questionMeta = questions?.find((item) => item.id === q.id);
    return (
      <div
        key={q.id}
        className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1"
      >
        <p className="text-xs font-medium text-slate-500">{q.title}</p>
        {answer === undefined ||
        answer === null ||
        answer === '' ||
        (Array.isArray(answer) && answer.length === 0) ? (
          <p className="text-sm text-slate-400">Tidak diisi</p>
        ) : isUploadedFileAnswerArray(answer) ? (
          <div className="flex flex-col items-start gap-1.5">
            {answer.map((fileItem, idx) => (
              <div key={`${fileItem.fileName}-${idx}`}>
                {renderSingleFile(fileItem, q.id, idx)}
              </div>
            ))}
          </div>
        ) : Array.isArray(answer) ? (
          <p className="text-sm text-slate-900">{answer.join(', ')}</p>
        ) : isUploadedFileAnswer(answer) ? (
          renderSingleFile(answer, q.id)
        ) : isTeamChoiceAnswer(answer) ? (
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900">{answer.teamName}</p>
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
        ) : isMetricsRowAnswer(answer) ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {questionMeta?.metricsSettings?.fields?.length
              ? questionMeta.metricsSettings.fields.map((field) => {
                  const rawVal = answer.values?.[field.id];
                  const hasVal =
                    rawVal !== undefined && rawVal !== null && rawVal !== '';
                  const display = hasVal
                    ? field.type === 'currency'
                      ? formatNumberValue(rawVal, {
                          mode: 'currency',
                          allowDecimal: false,
                        })
                      : field.type === 'number'
                        ? formatNumberValue(rawVal, {
                            mode: 'number',
                            allowDecimal: true,
                            unit: field.unit,
                          })
                        : field.unit?.trim()
                          ? `${rawVal} ${field.unit.trim()}`
                          : String(rawVal)
                    : '-';
                  return (
                    <div
                      key={field.id}
                      className="px-3 py-2 bg-slate-50/90 border border-slate-200/80 rounded-xl"
                    >
                      <p className="text-[11px] font-medium text-slate-500">
                        {field.label}
                      </p>
                      <p
                        className={`text-sm font-medium text-slate-900 ${
                          field.type !== 'text' ? 'font-mono tabular-nums' : ''
                        }`}
                      >
                        {display}
                      </p>
                    </div>
                  );
                })
              : Object.entries(answer.values ?? {}).map(([k, v]) => (
                  <div
                    key={k}
                    className="px-3 py-2 bg-slate-50/90 border border-slate-200/80 rounded-xl"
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
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-lg border ${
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Chat WA</span>
                  </a>
                )}
              </div>
            );
          })()
        ) : q.type === 'number' ? (
          <p className="text-sm font-medium text-slate-900 font-mono tabular-nums">
            {formatNumberValue(answer, questionMeta?.numberSettings)}
          </p>
        ) : q.type === 'date' ? (
          <p className="text-sm text-slate-900">
            {formatDateAnswer(answer, questionMeta?.dateSettings)}
          </p>
        ) : (
          <p className="text-sm text-slate-900 whitespace-pre-line">{String(answer)}</p>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="submission-detail-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop"
      >
        <div
          className="fixed inset-0"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 w-full max-w-xl max-h-[85vh] bg-white border border-slate-200/80 rounded-[20px] shadow-xl flex flex-col overflow-hidden fb-modal-panel">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="submission-detail-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                {submission.userName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                <span>{formatIndonesianDateTime(submission.submittedAt)}</span>
                <span aria-hidden="true">·</span>
                <span>Versi {submission.formVersion}</span>
                {stageSections && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">
                      {stageSections.filter((s) => s.state?.status === 'submitted').length}/
                      {stageSections.length} halaman
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail respons"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-5">
            {(submission.customConditionId || onEditCustomCondition) && (
              <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-slate-500">
                    {onEditCustomCondition
                      ? 'Kondisi Kustom (Internal Owner)'
                      : 'Kondisi Kustom'}
                  </p>
                  {submission.customConditionId ? (
                    (() => {
                      const toneMeta = getCustomConditionToneMeta(
                        submission.customConditionTone,
                      );
                      return (
                        <div className="space-y-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-md ${toneMeta.badgeClass}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-full ${toneMeta.dotClass}`}
                            />
                            <span>
                              {submission.customConditionLabel || 'Kondisi Kustom'}
                            </span>
                          </span>
                          {submission.customConditionNote && (
                            <p className="text-xs text-slate-600 whitespace-pre-line">
                              Catatan: {submission.customConditionNote}
                            </p>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <p className="text-xs text-slate-400">Belum ditandai</p>
                  )}
                </div>

                {onEditCustomCondition && (
                  <button
                    type="button"
                    onClick={() => onEditCustomCondition(submission)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer shrink-0"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>
                      {submission.customConditionId ? 'Ubah Kondisi' : 'Tandai'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {!stageSections &&
              (submission.approvementEnabled ||
                (submission.approvalStatus &&
                  submission.approvalStatus !== 'pending')) &&
              (() => {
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

            {stageSections ? (
              stageSections.map((section) => {
                const stState = section.state;
                const stStatus = normalizeApprovalStatus(stState?.approvalStatus);
                const stMeta = APPROVAL_STATUS_META[stStatus];
                const showStageStatus =
                  Boolean(stState) &&
                  (section.approvementEnabled || stStatus !== 'pending');
                const canReviewThis = Boolean(
                  stState?.status === 'submitted' &&
                    onReviewStage &&
                    canReviewStage?.(section.stageId),
                );

                return (
                  <div
                    key={section.stageId}
                    className="pb-5 border-b border-slate-200 last:border-b-0 last:pb-0 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {section.title}
                          </h3>
                          {showStageStatus && stState && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border rounded-md ${stMeta.badgeClass}`}
                            >
                              {formatApprovalActionLabel(
                                stState.approvalStatus,
                                stState.approvalByRole,
                                stState.approvalByName,
                              )}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          {stState?.submittedAt
                            ? `Dikirim ${formatIndonesianDateTime(stState.submittedAt)}`
                            : 'Belum dikirim'}
                        </p>
                        {stState?.approvalNote && (
                          <p className="text-xs text-slate-600 whitespace-pre-line">
                            Catatan: {stState.approvalNote}
                          </p>
                        )}
                      </div>

                      {canReviewThis && (
                        <button
                          type="button"
                          onClick={() =>
                            onReviewStage?.(submission, section.stageId, section.title)
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors cursor-pointer shrink-0"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                      )}
                    </div>

                    {!stState ? (
                      <p className="text-xs text-slate-400">
                        Peserta belum mengisi halaman ini.
                      </p>
                    ) : section.questions.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Tidak ada pertanyaan pada halaman ini.
                      </p>
                    ) : (
                      <div className="space-y-3.5">
                        {section.questions.map((q) => renderQuestionRow(q))}
                      </div>
                    )}
                  </div>
                );
              })
            ) : snapshots.length === 0 ? (
              <p className="text-sm text-slate-500">
                Tidak ada pertanyaan pada versi formulir ini.
              </p>
            ) : (
              snapshots.map((q) => renderQuestionRow(q))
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
