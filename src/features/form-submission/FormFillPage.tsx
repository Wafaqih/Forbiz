import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Target,
  X,
} from 'lucide-react';
import { LinkifiedText } from '@/src/components/LinkifiedText';
import { ContentBlockDisplay } from '@/src/components/ContentBlockDisplay';
import {
  CopySnippetDisplay,
  FileAttachmentDisplay,
  ImageContentDisplay,
  LinkCardDisplay,
  VideoEmbedDisplay,
} from '@/src/components/ContentComponentsDisplay';
import { ReadOnlyTextDisplay } from '@/src/components/ReadOnlyTextDisplay';
import {
  PageStepNavigator,
  type PageStepMeta,
} from '@/src/components/PageBreakComponents';
import { SectionGroupDisplay } from '@/src/components/SectionComponents';
import { useAuth } from '@/src/features/auth/AuthContext';
import { groupItemsByPage, groupItemsBySection } from '@/src/utils/sectionGrouping';
import { subscribeForm } from '@/src/services/formBuilderService';
import {
  isSensitiveFileAnswer,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
} from '@/src/services/liveSheetService';
import {
  getAcceptAttribute,
  getFormForSubmission,
  getFormQuestionsForSubmission,
  getFormScheduleState,
  getMyRevisionSubmission,
  getMyStageProgress,
  getSubmissionById,
  isFormQuotaFull,
  submitFormResponse,
  submitRevisionResponse,
  subscribeMyFormSubmissionCount,
  validateFileAgainstSettings,
} from '@/src/services/submissionService';
import { formatApprovalActionLabel } from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';
import {
  computeStageProgressSummary,
  evaluateStageAccess,
  extractFormStages,
} from '@/src/utils/stageWorkflow';
import {
  isTakeItemAvailableAt,
  isTakeItemTakenByUser,
  subscribeTakeItemList,
  subscribeTakeItems,
} from '@/src/services/takeItemService';
import {
  SUBMISSION_TARGET_STATUS_META,
  cancelSubmissionTarget,
  createSubmissionTarget,
  subscribeMyFormSubmissionTarget,
  updateSubmissionTarget,
  type MyFormTargetState,
} from '@/src/services/submissionTargetService';
import {
  formatCurrencyIDR,
  formatWhatsAppDisplay,
  isConsentAnswer,
  isMetricsRowAnswer,
  isUploadedFileAnswerArray,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
  parseNumericValue,
} from '@/src/utils/formFieldUtils';
import {
  isNonInputQuestionType,
  type ConsentAnswer,
  type FirstPageSettings,
  type FormQuestion,
  type FormSummary,
  type MetricsRowAnswer,
  type PageBreakMode,
  type QuestionAnswerValue,
  type SubmissionRecord,
  type SubmissionTargetRecord,
  type SubmissionTargetStatus,
  type TakeItem,
  type TakeItemList,
  type UploadFileCategory,
  type UploadedFileAnswer,
} from '@/src/types/form';
import { toCompatTimestamp } from '@/src/types/timestamp';
import {
  SOCIAL_URL_MAX_LENGTH,
  SOCIAL_USERNAME_MAX_LENGTH,
  addSocialAccount,
  subscribeSocialAccounts,
} from '@/src/services/socialMediaService';
import {
  buildSocialAccountUrl,
  formatFollowersCount,
  normalizeSocialUsername,
  type SocialAccount,
  type SocialMediaAnswer,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import type { UserProfile } from '@/src/types/user';

const UPLOAD_CATEGORY_LABELS: Record<UploadFileCategory, string> = {
  any: 'Semua jenis file',
  image: 'Gambar',
  pdf: 'PDF',
  document: 'Dokumen',
  spreadsheet: 'Spreadsheet',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getTargetBarClass(status: SubmissionTargetStatus): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-500';
    case 'overdue':
      return 'bg-red-500';
    case 'completed_late':
      return 'bg-amber-500';
    case 'cancelled':
      return 'bg-slate-300';
    default:
      return 'bg-brand-600';
  }
}

function getSkipStorageKey(formId: string, uid: string | null): string {
  return `forbuz:skip_pages:${formId}:${uid ?? 'guest'}`;
}

function readSkippedPageKeys(formId: string, uid: string | null): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getSkipStorageKey(formId, uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeSkippedPageKeys(formId: string, uid: string | null, keys: string[]) {
  if (typeof window === 'undefined') return;
  try {
    if (keys.length === 0) {
      window.localStorage.removeItem(getSkipStorageKey(formId, uid));
    } else {
      window.localStorage.setItem(getSkipStorageKey(formId, uid), JSON.stringify(keys));
    }
  } catch {
    // Ignore localStorage quota/privacy errors gracefully
  }
}

function getFillPageSkipKey(page: { breakItem: FormQuestion | null }, pageIndex: number): string {
  return pageIndex === 0 ? 'page_0' : page.breakItem?.id || `page_${pageIndex}`;
}

function isFillPageSkippable(
  page: { breakItem: FormQuestion | null; items: FormQuestion[] },
  pageIndex: number,
  totalPages: number,
  firstPageSettings?: FirstPageSettings | null,
  stageFirstVisualPage?: { allowSkipNextTime: boolean } | null,
): boolean {
  if (pageIndex >= totalPages - 1) return false;
  const hasRequired = page.items.some(
    (q) => !isNonInputQuestionType(q.type) && Boolean(q.required),
  );
  if (hasRequired) return false;
  if (pageIndex === 0) {
    return Boolean(
      stageFirstVisualPage?.allowSkipNextTime ?? firstPageSettings?.allowSkipNextTime,
    );
  }
  return (
    page.breakItem?.pageBreakSettings?.mode !== 'stage' &&
    Boolean(page.breakItem?.pageBreakSettings?.allowSkipNextTime)
  );
}

export function FormFillPage() {
  const { formId } = useParams<{ formId: string }>();
  const [searchParams] = useSearchParams();
  const reviseSubmissionId = searchParams.get('revise');
  const sharedByUid = searchParams.get('sharedBy');
  const sharedConnId = searchParams.get('conn');
  const { profile, authStatus, openAuthPrompt } = useAuth();

  const [loading, setLoading] = useState(true);
  const [formState, setFormState] = useState<'ok' | 'not_found' | 'unavailable'>('ok');
  const [form, setForm] = useState<FormSummary | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [takeItemList, setTakeItemList] = useState<TakeItemList | null>(null);
  const [takeItems, setTakeItems] = useState<TakeItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [answers, setAnswers] = useState<Record<string, QuestionAnswerValue>>({});
  const [otherChoiceInputs, setOtherChoiceInputs] = useState<Record<string, string>>({});
  const [otherTeamInputs, setOtherTeamInputs] = useState<Record<string, string>>({});
  const [manualSocialModes, setManualSocialModes] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [manualSocialInputs, setManualSocialInputs] = useState<
    Record<string, Record<string, string>>
  >({});
  const [quickSocialQuestionId, setQuickSocialQuestionId] = useState<string | null>(null);
  const [quickSocialPlatform, setQuickSocialPlatform] = useState<SocialPlatform>('Instagram');
  const [quickSocialUsername, setQuickSocialUsername] = useState('');
  const [quickSocialUrl, setQuickSocialUrl] = useState('');
  const [quickSocialUrlManuallyEdited, setQuickSocialUrlManuallyEdited] = useState(false);
  const [quickSocialFollowers, setQuickSocialFollowers] = useState('');
  const [quickSocialSaving, setQuickSocialSaving] = useState(false);
  const [quickSocialError, setQuickSocialError] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<Record<string, File>>({});
  const [existingFileAnswers, setExistingFileAnswers] = useState<
    Record<string, UploadedFileAnswer>
  >({});
  const [pendingMultiFiles, setPendingMultiFiles] = useState<Record<string, File[]>>({});
  const [existingMultiFileAnswers, setExistingMultiFileAnswers] = useState<
    Record<string, UploadedFileAnswer[]>
  >({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorTriggerCount, setErrorTriggerCount] = useState(0);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [submittedWasRevision, setSubmittedWasRevision] = useState(false);
  const [revisionTarget, setRevisionTarget] = useState<SubmissionRecord | null>(null);
  const [revisionChecking, setRevisionChecking] = useState(false);
  const hydratedRevisionIdRef = useRef<string | null>(null);
  const requestedStageParam = searchParams.get('stage');
  const [stageProgressSubmission, setStageProgressSubmission] =
    useState<SubmissionRecord | null>(null);
  const [rejectedStage1Submission, setRejectedStage1Submission] =
    useState<SubmissionRecord | null>(null);
  const [stageProgressLoaded, setStageProgressLoaded] = useState(false);
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  const [reapplyingAfterReject, setReapplyingAfterReject] = useState(false);
  const [submittedStageTitle, setSubmittedStageTitle] = useState<string | null>(null);
  const initializedStageIndexRef = useRef<string | null>(null);
  const hydratedStageSubmissionKeyRef = useRef<string | null>(null);
  const [mySocialAccounts, setMySocialAccounts] = useState<SocialAccount[]>([]);
  const [mySubmissionCount, setMySubmissionCount] = useState<number | null>(null);
  const [mySubmissionCountLoaded, setMySubmissionCountLoaded] = useState(false);

  const [targetState, setTargetState] = useState<MyFormTargetState | null>(null);
  const [targetLoaded, setTargetLoaded] = useState(false);
  const [targetModalMode, setTargetModalMode] = useState<'create' | 'edit' | null>(null);
  const [targetQtyInput, setTargetQtyInput] = useState('1');
  const [targetSaving, setTargetSaving] = useState(false);
  const [targetCancelling, setTargetCancelling] = useState(false);
  const [confirmCancelTarget, setConfirmCancelTarget] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [targetWarningNotice, setTargetWarningNotice] = useState<string | null>(null);
  const autoPromptedTargetFormRef = useRef<string | null>(null);
  const autoPromptedAuthTargetFormRef = useRef<string | null>(null);
  const autoSelectedTeamRef = useRef<string | null>(null);
  const [skippedPageKeys, setSkippedPageKeys] = useState<string[]>([]);
  const autoSkippedInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!formId) return;

    let active = true;
    let unsubForm: (() => void) | null = null;

    const loadForm = async () => {
      setLoading(true);
      try {
        const result = await getFormForSubmission(formId);
        if (!active) return;

        if (result.state !== 'ok') {
          setFormState(result.state);
          setForm(null);
          setLoading(false);
          return;
        }

        setFormState('ok');
        setForm(result.form);

        if (result.form.status === 'Published') {
          const qList = await getFormQuestionsForSubmission(formId);
          if (!active) return;
          setQuestions(qList);
        }

        setLoading(false);

        unsubForm = subscribeForm(
          formId,
          (liveForm) => {
            if (!active) return;
            if (!liveForm) {
              setFormState('not_found');
              setForm(null);
              return;
            }
            setForm(liveForm);
          },
          undefined,
          undefined,
          true,
        );
      } catch {
        if (!active) return;
        setFormState('unavailable');
        setForm(null);
        setLoading(false);
      }
    };

    void loadForm();
    return () => {
      active = false;
      if (unsubForm) unsubForm();
    };
  }, [formId]);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setMySocialAccounts([]);
      return;
    }
    const unsub = subscribeSocialAccounts(profileUid, setMySocialAccounts);
    return () => unsub();
  }, [profileUid]);

  useEffect(() => {
    if (
      !form?.id ||
      !form.submissionTargetEnabled ||
      !profileUid ||
      form.status !== 'Published' ||
      form.isArchived
    ) {
      setTargetState(null);
      setTargetLoaded(false);
      setTargetModalMode(null);
      return;
    }

    setTargetLoaded(false);
    const unsub = subscribeMyFormSubmissionTarget(form.id, profileUid, (nextState) => {
      setTargetState(nextState);
      setTargetLoaded(true);
    });
    return () => unsub();
  }, [form?.id, form?.isArchived, form?.status, form?.submissionTargetEnabled, profileUid]);

  useEffect(() => {
    const hasPerUserLimit =
      typeof form?.perUserResponseLimit === 'number' &&
      form.perUserResponseLimit >= 1;
    if (!form?.id || !profileUid || !hasPerUserLimit || form.status !== 'Published' || form.isArchived) {
      setMySubmissionCount(null);
      setMySubmissionCountLoaded(!hasPerUserLimit || !profileUid);
      return;
    }

    setMySubmissionCountLoaded(false);
    const unsub = subscribeMyFormSubmissionCount(form.id, profileUid, (count) => {
      setMySubmissionCount(count);
      setMySubmissionCountLoaded(true);
    });
    return () => unsub();
  }, [form?.id, form?.isArchived, form?.perUserResponseLimit, form?.status, profileUid]);

  useEffect(() => {
    if (submittedId) return;
    if (!form?.id || form.isArchived || form.status === 'Draft' || !profileUid) {
      setRevisionTarget(null);
      setRevisionChecking(false);
      return;
    }

    let active = true;
    const loadRevision = async () => {
      setRevisionChecking(true);
      try {
        let target: SubmissionRecord | null = null;
        if (reviseSubmissionId) {
          const candidate = await getSubmissionById(reviseSubmissionId);
          if (
            candidate &&
            candidate.formId === form.id &&
            candidate.userId === profileUid &&
            candidate.approvalStatus === 'revision'
          ) {
            target = candidate;
          }
        }
        if (!target) {
          target = await getMyRevisionSubmission(form.id);
        }
        if (!active) return;
        setRevisionTarget(target);
        if (target && questions.length === 0) {
          const qList = await getFormQuestionsForSubmission(form.id);
          if (!active) return;
          setQuestions(qList);
        }
      } catch {
        if (active) setRevisionTarget(null);
      } finally {
        if (active) setRevisionChecking(false);
      }
    };

    void loadRevision();
    return () => {
      active = false;
    };
  }, [
    form?.id,
    form?.isArchived,
    form?.status,
    profileUid,
    questions.length,
    reviseSubmissionId,
    submittedId,
  ]);

  const stages = extractFormStages(form, questions);
  const isStagedForm = stages.length > 1;
  const safeStageIndex = isStagedForm
    ? Math.min(activeStageIndex, Math.max(0, stages.length - 1))
    : 0;
  const activeStage = stages[safeStageIndex] ?? stages[0];
  const stageAccess = isStagedForm
    ? evaluateStageAccess(stages, safeStageIndex, stageProgressSubmission?.stageStates, nowMs)
    : null;
  const activeStageState =
    isStagedForm && activeStage
      ? stageProgressSubmission?.stageStates?.[activeStage.stageId] ?? null
      : null;
  const stageProgressSummary = isStagedForm
    ? computeStageProgressSummary(stages, stageProgressSubmission?.stageStates, nowMs)
    : null;

  const activeStageTakeItemListId = activeStage
    ? activeStage.takeItemListId ?? null
    : form?.takeItemListId ?? null;
  const activeStageTakeItemListTitle = activeStage
    ? activeStage.takeItemListTitle ?? null
    : form?.takeItemListTitle ?? null;

  const effectiveScheduleForm =
    !isStagedForm && form?.firstPageSettings && activeStage
      ? {
          ...form,
          submissionOpenAt:
            activeStage.openAtMs !== null ? toCompatTimestamp(activeStage.openAtMs) : null,
          submissionCloseAt:
            activeStage.closeAtMs !== null ? toCompatTimestamp(activeStage.closeAtMs) : null,
        }
      : form;

  const stageQuestionsSource = isStagedForm
    ? (activeStage?.questions ?? [])
    : questions;
  const formPages = groupItemsByPage(
    stageQuestionsSource,
    isStagedForm ? `stage-${safeStageIndex}` : 'fill',
  );
  const safePageIndex = Math.min(currentPageIndex, Math.max(0, formPages.length - 1));
  const activePage = formPages[safePageIndex] ?? formPages[0];
  const isMultiPageForm = formPages.length > 1;
  const isFirstFormPage = safePageIndex === 0;
  const isLastFormPage = safePageIndex >= formPages.length - 1;
  const activePageSkipKey = activePage
    ? getFillPageSkipKey(activePage, safePageIndex)
    : 'page_0';
  const isCurrentPageSkippable = activePage
    ? isFillPageSkippable(
        activePage,
        safePageIndex,
        formPages.length,
        form?.firstPageSettings,
        safePageIndex === 0 ? activeStage?.firstVisualPage : null,
      )
    : false;
  const isCurrentPageMarkedSkip =
    isCurrentPageSkippable && skippedPageKeys.includes(activePageSkipKey);

  useEffect(() => {
    if (!form?.id) {
      setSkippedPageKeys([]);
      return;
    }
    setSkippedPageKeys(readSkippedPageKeys(form.id, profileUid));
  }, [form?.id, profileUid]);

  useEffect(() => {
    if (
      !form?.id ||
      loading ||
      revisionChecking ||
      revisionTarget ||
      stageProgressSubmission ||
      submittedId ||
      requestedStageParam ||
      formPages.length <= 1 ||
      (isStagedForm && Boolean(profileUid) && !stageProgressLoaded)
    ) {
      return;
    }

    const initKey = `${form.id}:${profileUid ?? 'guest'}:s${safeStageIndex}`;
    if (autoSkippedInitKeyRef.current === initKey) return;
    autoSkippedInitKeyRef.current = initKey;

    const savedKeys = readSkippedPageKeys(form.id, profileUid);
    if (savedKeys.length === 0) return;

    let targetIdx = 0;
    while (targetIdx < formPages.length - 1) {
      const candidatePage = formPages[targetIdx];
      const key = getFillPageSkipKey(candidatePage, targetIdx);
      const eligible = isFillPageSkippable(
        candidatePage,
        targetIdx,
        formPages.length,
        form.firstPageSettings,
        targetIdx === 0 ? activeStage?.firstVisualPage : null,
      );
      if (eligible && savedKeys.includes(key)) {
        targetIdx += 1;
      } else {
        break;
      }
    }

    if (targetIdx > 0) {
      setCurrentPageIndex(targetIdx);
    }
  }, [
    activeStage?.firstVisualPage,
    form?.firstPageSettings,
    form?.id,
    formPages,
    isStagedForm,
    loading,
    profileUid,
    requestedStageParam,
    revisionChecking,
    revisionTarget,
    safeStageIndex,
    stageProgressLoaded,
    stageProgressSubmission,
    submittedId,
  ]);

  const handleToggleSkipPage = (pageKey: string) => {
    if (!form?.id) return;
    setSkippedPageKeys((prev) => {
      const next = prev.includes(pageKey)
        ? prev.filter((k) => k !== pageKey)
        : [...prev, pageKey];
      writeSkippedPageKeys(form.id, profileUid, next);
      return next;
    });
  };

  useEffect(() => {
    const listId = form?.status === 'Published' ? activeStageTakeItemListId : null;
    if (!listId) {
      setTakeItemList(null);
      setTakeItems([]);
      return;
    }

    const unsubList = subscribeTakeItemList(
      listId,
      setTakeItemList,
      undefined,
      undefined,
      true,
    );
    const unsubItems = subscribeTakeItems(
      listId,
      setTakeItems,
      undefined,
      undefined,
      true,
    );

    return () => {
      unsubList();
      unsubItems();
    };
  }, [activeStageTakeItemListId, form?.status]);

  useEffect(() => {
    if (submittedId) return;
    const hasTimed =
      Boolean(activeStageTakeItemListId) &&
      takeItems.some((item) => item.status === 'reserved' && item.takenUntil !== null);
    const hasSchedule =
      Boolean(form?.submissionOpenAt || form?.submissionCloseAt) ||
      questions.some(
        (q) =>
          q.type === 'page_break' &&
          q.pageBreakSettings?.mode === 'stage' &&
          Boolean(q.pageBreakSettings.openAt || q.pageBreakSettings.closeAt),
      );
    if (!hasTimed && !hasSchedule) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    activeStageTakeItemListId,
    form?.submissionOpenAt,
    form?.submissionCloseAt,
    questions,
    submittedId,
    takeItems,
  ]);

  const hydrateFromSubmissionAnswers = (
    sub: SubmissionRecord,
    qList: FormQuestion[],
  ) => {
    const nextAnswers: Record<string, QuestionAnswerValue> = {};
    const nextOtherChoices: Record<string, string> = {};
    const nextOtherTeams: Record<string, string> = {};
    const nextManualModes: Record<string, Record<string, boolean>> = {};
    const nextManualInputs: Record<string, Record<string, string>> = {};
    const nextExistingFiles: Record<string, UploadedFileAnswer> = {};
    const nextExistingMultiFiles: Record<string, UploadedFileAnswer[]> = {};

    for (const q of qList) {
      const raw = sub.answers?.[q.id];
      if (raw === undefined || raw === null) continue;

      if (q.type === 'upload_file') {
        if (q.uploadSettings?.allowMultiple) {
          if (isUploadedFileAnswerArray(raw)) {
            nextExistingMultiFiles[q.id] = raw;
          } else if (isUploadedFileAnswer(raw)) {
            nextExistingMultiFiles[q.id] = [raw];
          }
        } else {
          if (isUploadedFileAnswer(raw)) {
            nextExistingFiles[q.id] = raw;
          } else if (isUploadedFileAnswerArray(raw) && raw.length > 0) {
            nextExistingFiles[q.id] = raw[0];
          }
        }
      } else if (q.type === 'choice_team') {
        if (isTeamChoiceAnswer(raw)) {
          if (raw.connectionId === 'other') {
            nextAnswers[q.id] = '__other__';
            nextOtherTeams[q.id] = raw.teamName;
          } else {
            const matched = q.teamChoiceSettings?.teams.find(
              (t) => t.connectionId === raw.connectionId,
            );
            if (matched) {
              nextAnswers[q.id] = raw.connectionId;
            } else if (raw.teamName && q.teamChoiceSettings?.allowOther !== false) {
              nextAnswers[q.id] = '__other__';
              nextOtherTeams[q.id] = raw.teamName;
            }
          }
        } else if (typeof raw === 'string') {
          nextAnswers[q.id] = raw;
        }
      } else if (
        (q.type === 'choice' || q.type === 'checkbox' || q.type === 'dropdown') &&
        q.choiceSettings
      ) {
        const opts = new Set(q.choiceSettings.options ?? []);
        const allowOther = q.choiceSettings.allowOther !== false;
        if (
          (q.type === 'checkbox' || (q.type === 'choice' && q.choiceSettings.allowMultiple)) &&
          Array.isArray(raw)
        ) {
          const selected: string[] = [];
          for (const item of raw) {
            const str = String(item);
            if (opts.has(str)) {
              selected.push(str);
            } else if (allowOther && !nextOtherChoices[q.id]) {
              selected.push('__other__');
              nextOtherChoices[q.id] = str;
            }
          }
          nextAnswers[q.id] = selected;
        } else if (typeof raw === 'string') {
          if (opts.has(raw)) {
            nextAnswers[q.id] = raw;
          } else if (allowOther) {
            nextAnswers[q.id] = '__other__';
            nextOtherChoices[q.id] = raw;
          }
        }
      } else if (q.type === 'number') {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          nextAnswers[q.id] = String(raw);
        } else if (typeof raw === 'string') {
          nextAnswers[q.id] = raw;
        }
      } else if (q.type === 'metrics_row') {
        if (isMetricsRowAnswer(raw)) {
          nextAnswers[q.id] = raw;
        }
      } else if (q.type === 'consent') {
        if (isConsentAnswer(raw)) {
          nextAnswers[q.id] = raw;
        }
      } else if (q.type === 'social_media') {
        if (isSocialMediaAnswer(raw)) {
          nextAnswers[q.id] = raw;
          const allowManual = Boolean(q.socialMediaSettings?.allowManual);
          if (allowManual) {
            for (const [plat, entry] of Object.entries(raw)) {
              if (entry && entry.accountUrl === '') {
                nextManualModes[q.id] = {
                  ...(nextManualModes[q.id] ?? {}),
                  [plat]: true,
                };
                nextManualInputs[q.id] = {
                  ...(nextManualInputs[q.id] ?? {}),
                  [plat]: entry.username ?? '',
                };
              }
            }
          }
        }
      } else if (typeof raw === 'string') {
        nextAnswers[q.id] = raw;
      }
    }

    setAnswers(nextAnswers);
    setOtherChoiceInputs(nextOtherChoices);
    setOtherTeamInputs(nextOtherTeams);
    setManualSocialModes(nextManualModes);
    setManualSocialInputs(nextManualInputs);
    setExistingFileAnswers(nextExistingFiles);
    setExistingMultiFileAnswers(nextExistingMultiFiles);
    setPendingFiles({});
    setPendingMultiFiles({});
    setFieldErrors({});
    setSubmitError(null);
  };

  useEffect(() => {
    if (!form?.id || !isStagedForm || !profileUid || form.status === 'Draft' || form.isArchived) {
      setStageProgressSubmission(null);
      setRejectedStage1Submission(null);
      setStageProgressLoaded(!isStagedForm || !profileUid);
      return;
    }

    let active = true;
    setStageProgressLoaded(false);
    const loadStageProgress = async () => {
      try {
        const res = await getMyStageProgress(form.id);
        if (!active) return;
        setStageProgressSubmission(res.submission);
        setRejectedStage1Submission(res.rejectedStage1Submission);
      } catch {
        if (!active) return;
        setStageProgressSubmission(null);
        setRejectedStage1Submission(null);
      } finally {
        if (active) setStageProgressLoaded(true);
      }
    };

    void loadStageProgress();
    return () => {
      active = false;
    };
  }, [form?.id, form?.isArchived, form?.status, isStagedForm, profileUid]);

  useEffect(() => {
    if (!form?.id || !isStagedForm || !stageProgressLoaded || questions.length === 0) return;
    const initKey = `${form.id}:${profileUid ?? 'guest'}:${requestedStageParam ?? ''}:${reviseSubmissionId ?? ''}`;
    if (initializedStageIndexRef.current === initKey) return;
    initializedStageIndexRef.current = initKey;

    if (requestedStageParam) {
      const idx = stages.findIndex((s) => s.stageId === requestedStageParam);
      if (idx >= 0) {
        setActiveStageIndex(idx);
        return;
      }
    }
    if (stageProgressSummary) {
      setActiveStageIndex(stageProgressSummary.recommendedStageIndex);
    }
  }, [
    form?.id,
    isStagedForm,
    profileUid,
    questions.length,
    requestedStageParam,
    reviseSubmissionId,
    stageProgressLoaded,
    stageProgressSummary,
    stages,
  ]);

  useEffect(() => {
    if (!isStagedForm || !stageProgressSubmission || questions.length === 0) return;
    const statesKey = Object.entries(stageProgressSubmission.stageStates ?? {})
      .map(([k, v]) => `${k}:${v.approvalStatus}:${v.revisionSubmittedAt ?? v.submittedAt}`)
      .join('|');
    const hydrateKey = `${stageProgressSubmission.id}:${statesKey}`;
    if (hydratedStageSubmissionKeyRef.current === hydrateKey) return;
    hydratedStageSubmissionKeyRef.current = hydrateKey;
    hydrateFromSubmissionAnswers(stageProgressSubmission, questions);
  }, [isStagedForm, questions, stageProgressSubmission]);

  useEffect(() => {
    if (isStagedForm || !revisionTarget || questions.length === 0) return;
    if (hydratedRevisionIdRef.current === revisionTarget.id) return;
    hydratedRevisionIdRef.current = revisionTarget.id;
    hydrateFromSubmissionAnswers(revisionTarget, questions);
  }, [isStagedForm, questions, revisionTarget]);

  useEffect(() => {
    if (!form?.id || questions.length === 0 || reviseSubmissionId || revisionTarget) return;
    if (!sharedByUid && !sharedConnId) return;
    const key = `${form.id}:${sharedByUid ?? ''}:${sharedConnId ?? ''}`;
    if (autoSelectedTeamRef.current === key) return;
    autoSelectedTeamRef.current = key;

    setAnswers((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const q of questions) {
        if (q.type !== 'choice_team') continue;
        if (typeof next[q.id] === 'string' && String(next[q.id]).trim().length > 0) continue;
        const teams = q.teamChoiceSettings?.teams ?? [];
        const matched = teams.find(
          (t) =>
            (sharedByUid && t.memberId === sharedByUid) ||
            (sharedConnId && t.connectionId === sharedConnId),
        );
        if (matched) {
          next[q.id] = matched.connectionId;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [form?.id, questions, reviseSubmissionId, revisionTarget, sharedByUid, sharedConnId]);

  const clearFieldError = (questionId: string) => {
    setFieldErrors((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleToggleChoiceMultiple = (questionId: string, option: string) => {
    clearFieldError(questionId);
    setAnswers((prev) => {
      const current = Array.isArray(prev[questionId])
        ? (prev[questionId] as string[])
        : [];
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [questionId]: next };
    });
  };

  const handleFileChange = (question: FormQuestion, file: File | null) => {
    if (!file) return;
    const check = validateFileAgainstSettings(file, question.uploadSettings);
    if (!check.valid) {
      setFieldErrors((prev) => ({
        ...prev,
        [question.id]: check.error ?? 'File tidak valid.',
      }));
      return;
    }

    clearFieldError(question.id);
    setPendingFiles((prev) => ({ ...prev, [question.id]: file }));
  };

  const handleRemoveFile = (questionId: string) => {
    setPendingFiles((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleRemoveExistingFile = (questionId: string) => {
    setExistingFileAnswers((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleMultiFilesAdd = (question: FormQuestion, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const maxFiles = Math.min(10, Math.max(2, question.uploadSettings?.maxFiles ?? 5));
    const currentExistingCount = existingMultiFileAnswers[question.id]?.length ?? 0;
    const currentPending = pendingMultiFiles[question.id] ?? [];
    const remainingSlots = maxFiles - currentExistingCount - currentPending.length;

    if (remainingSlots <= 0) {
      setFieldErrors((prev) => ({
        ...prev,
        [question.id]: `Maksimal ${maxFiles} file sudah tercapai.`,
      }));
      return;
    }

    const incoming = Array.from(fileList);
    const validToAdd: File[] = [];
    for (const file of incoming) {
      if (validToAdd.length >= remainingSlots) {
        setFieldErrors((prev) => ({
          ...prev,
          [question.id]: `Maksimal ${maxFiles} file yang dapat diunggah.`,
        }));
        break;
      }
      const check = validateFileAgainstSettings(file, question.uploadSettings);
      if (!check.valid) {
        setFieldErrors((prev) => ({
          ...prev,
          [question.id]: `${file.name}: ${check.error ?? 'File tidak valid.'}`,
        }));
        return;
      }
      validToAdd.push(file);
    }

    if (validToAdd.length > 0) {
      clearFieldError(question.id);
      setPendingMultiFiles((prev) => ({
        ...prev,
        [question.id]: [...(prev[question.id] ?? []), ...validToAdd],
      }));
    }
  };

  const handleRemoveMultiPendingFile = (questionId: string, index: number) => {
    clearFieldError(questionId);
    setPendingMultiFiles((prev) => {
      const current = prev[questionId] ?? [];
      const nextList = current.filter((_, i) => i !== index);
      if (nextList.length === 0) {
        const next = { ...prev };
        delete next[questionId];
        return next;
      }
      return { ...prev, [questionId]: nextList };
    });
  };

  const handleRemoveMultiExistingFile = (questionId: string, index: number) => {
    clearFieldError(questionId);
    setExistingMultiFileAnswers((prev) => {
      const current = prev[questionId] ?? [];
      const nextList = current.filter((_, i) => i !== index);
      if (nextList.length === 0) {
        const next = { ...prev };
        delete next[questionId];
        return next;
      }
      return { ...prev, [questionId]: nextList };
    });
  };

  const handleResetForNewSubmission = () => {
    setAnswers({});
    setOtherChoiceInputs({});
    setOtherTeamInputs({});
    setManualSocialModes({});
    setManualSocialInputs({});
    setQuickSocialQuestionId(null);
    setQuickSocialUsername('');
    setQuickSocialUrl('');
    setQuickSocialUrlManuallyEdited(false);
    setQuickSocialFollowers('');
    setQuickSocialError(null);
    setPendingFiles({});
    setExistingFileAnswers({});
    setPendingMultiFiles({});
    setExistingMultiFileAnswers({});
    setFieldErrors({});
    setSubmitError(null);
    setSubmittedId(null);
    setSubmittedWasRevision(false);
    setRevisionTarget(null);
    hydratedRevisionIdRef.current = null;
    autoSelectedTeamRef.current = null;
  };

  const openQuickSocialRegister = (question: FormQuestion) => {
    const platforms = question.socialMediaSettings?.platforms ?? [];
    if (platforms.length === 0) return;
    if (quickSocialQuestionId === question.id) {
      setQuickSocialQuestionId(null);
      setQuickSocialError(null);
      return;
    }
    const firstMissing =
      platforms.find((p) => !mySocialAccounts.some((acc) => acc.platform === p)) ??
      platforms[0];
    setQuickSocialQuestionId(question.id);
    setQuickSocialPlatform(firstMissing);
    setQuickSocialUsername('');
    setQuickSocialUrl('');
    setQuickSocialUrlManuallyEdited(false);
    setQuickSocialFollowers('');
    setQuickSocialError(null);
  };

  const handleSaveQuickSocial = async (questionId: string) => {
    if (!profile || quickSocialSaving) return;
    const cleanUsername = normalizeSocialUsername(quickSocialUsername).slice(
      0,
      SOCIAL_USERNAME_MAX_LENGTH,
    );
    if (!cleanUsername) {
      setQuickSocialError('Username wajib diisi.');
      return;
    }

    const trimmedFollowers = quickSocialFollowers.trim();
    let parsedFollowers: number | null = null;
    if (trimmedFollowers) {
      const digitsOnly = trimmedFollowers.replace(/[.,\s]/g, '');
      if (!/^\d+$/.test(digitsOnly)) {
        setQuickSocialError('Jumlah followers harus berupa angka bulat positif.');
        return;
      }
      parsedFollowers = Number(digitsOnly);
      if (!Number.isSafeInteger(parsedFollowers) || parsedFollowers > 2_000_000_000) {
        setQuickSocialError('Jumlah followers melebihi batas maksimal.');
        return;
      }
    }

    const rawUrl =
      quickSocialUrl.trim() ||
      buildSocialAccountUrl(quickSocialPlatform, cleanUsername);
    const cleanUrl = rawUrl.slice(0, SOCIAL_URL_MAX_LENGTH);
    if (cleanUrl) {
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setQuickSocialError('Link akun harus menggunakan http:// atau https://.');
          return;
        }
      } catch {
        setQuickSocialError('Format link akun tidak valid.');
        return;
      }
    }

    setQuickSocialSaving(true);
    setQuickSocialError(null);
    try {
      const id = await addSocialAccount(profile.uid, {
        platform: quickSocialPlatform,
        username: cleanUsername,
        accountUrl: cleanUrl,
        followersCount: parsedFollowers,
      });

      setMySocialAccounts((prev) => {
        if (prev.some((acc) => acc.id === id)) return prev;
        return [
          {
            id,
            uid: profile.uid,
            platform: quickSocialPlatform,
            username: cleanUsername,
            accountUrl: cleanUrl,
            followersCount: parsedFollowers,
          },
          ...prev,
        ];
      });

      clearFieldError(questionId);
      setManualSocialModes((prev) => ({
        ...prev,
        [questionId]: {
          ...(prev[questionId] ?? {}),
          [quickSocialPlatform]: false,
        },
      }));
      setAnswers((prev) => {
        const prevObj =
          typeof prev[questionId] === 'object' &&
          prev[questionId] !== null &&
          !Array.isArray(prev[questionId])
            ? (prev[questionId] as SocialMediaAnswer)
            : {};
        return {
          ...prev,
          [questionId]: {
            ...prevObj,
            [quickSocialPlatform]: {
              platform: quickSocialPlatform,
              username: cleanUsername,
              accountUrl: cleanUrl,
              followersCount: parsedFollowers,
            },
          },
        };
      });

      setQuickSocialQuestionId(null);
      setQuickSocialUsername('');
      setQuickSocialUrl('');
      setQuickSocialUrlManuallyEdited(false);
      setQuickSocialFollowers('');
    } catch (error) {
      setQuickSocialError(
        error instanceof Error
          ? error.message
          : 'Gagal mendaftarkan akun media sosial.',
      );
    } finally {
      setQuickSocialSaving(false);
    }
  };

  const myTakenCount = profile
    ? takeItems.filter((item) => isTakeItemTakenByUser(item, profile.uid, nowMs)).length
    : 0;
  const availableTakeCount = takeItems.filter((item) =>
    isTakeItemAvailableAt(item, nowMs),
  ).length;

  const quotaFull = form ? isFormQuotaFull(form) : false;
  const perUserQuotaFull = Boolean(
    form &&
      profile &&
      typeof form.perUserResponseLimit === 'number' &&
      form.perUserResponseLimit >= 1 &&
      mySubmissionCount !== null &&
      mySubmissionCount >= form.perUserResponseLimit,
  );
  const hasActiveStageJourney = Boolean(isStagedForm && stageProgressSubmission);
  const scheduleState = effectiveScheduleForm
    ? getFormScheduleState(effectiveScheduleForm, nowMs)
    : 'open';
  const activeTarget = targetState?.activeTarget ?? null;
  const latestCompletedTarget = targetState?.latestCompletedTarget ?? null;
  const isTargetGateApplicable = Boolean(
    form &&
      form.submissionTargetEnabled &&
      form.status === 'Published' &&
      !form.isArchived &&
      !revisionTarget &&
      !hasActiveStageJourney &&
      scheduleState === 'open' &&
      !quotaFull &&
      !perUserQuotaFull,
  );

  useEffect(() => {
    if (
      !form?.id ||
      !isTargetGateApplicable ||
      submittedId ||
      authStatus !== 'unauthenticated'
    ) {
      return;
    }
    if (autoPromptedAuthTargetFormRef.current === form.id) return;
    autoPromptedAuthTargetFormRef.current = form.id;
    openAuthPrompt(
      'Masuk ke Forbuz untuk menetapkan target pengisian sebelum mengisi formulir ini.',
    );
  }, [authStatus, form?.id, isTargetGateApplicable, openAuthPrompt, submittedId]);

  useEffect(() => {
    if (
      !form?.id ||
      !isTargetGateApplicable ||
      activeStageTakeItemListId ||
      (isMultiPageForm && !isLastFormPage) ||
      !profileUid ||
      !targetLoaded ||
      submittedId ||
      activeTarget ||
      latestCompletedTarget
    ) {
      return;
    }
    if (autoPromptedTargetFormRef.current === form.id) return;
    autoPromptedTargetFormRef.current = form.id;
    setTargetQtyInput('1');
    setTargetError(null);
    setConfirmCancelTarget(false);
    setTargetModalMode('create');
  }, [
    activeStageTakeItemListId,
    activeTarget,
    form?.id,
    isLastFormPage,
    isMultiPageForm,
    isTargetGateApplicable,
    latestCompletedTarget,
    profileUid,
    submittedId,
    targetLoaded,
  ]);

  const openCreateTargetModal = () => {
    setTargetQtyInput('1');
    setTargetError(null);
    setConfirmCancelTarget(false);
    setTargetModalMode('create');
  };

  const openEditTargetModal = (target: SubmissionTargetRecord) => {
    setTargetQtyInput(String(target.targetQuantity));
    setTargetError(null);
    setConfirmCancelTarget(false);
    setTargetModalMode('edit');
  };

  const handleSaveTarget = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || !profile || !targetModalMode || targetSaving || targetCancelling) return;

    const parsedQty = Number(targetQtyInput);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 100000) {
      setTargetError('Jumlah target harus berupa bilangan bulat minimal 1.');
      return;
    }

    if (
      targetModalMode === 'edit' &&
      activeTarget &&
      parsedQty < activeTarget.completedQuantity
    ) {
      setTargetError(
        `Jumlah target tidak boleh kurang dari pengisian yang sudah tercatat (${activeTarget.completedQuantity}).`,
      );
      return;
    }

    setTargetSaving(true);
    setTargetError(null);
    try {
      if (targetModalMode === 'create') {
        const created = await createSubmissionTarget({
          formId: form.id,
          userId: profile.uid,
          userName: profile.name,
          targetQuantity: parsedQty,
        });
        setTargetState((prev) => ({
          activeTarget: created,
          latestCompletedTarget: prev?.latestCompletedTarget ?? null,
        }));
      } else if (activeTarget) {
        const prevQty = activeTarget.targetQuantity;
        const updated = await updateSubmissionTarget({
          targetId: activeTarget.id,
          formId: form.id,
          userId: profile.uid,
          targetQuantity: parsedQty,
        });
        const isFinished =
          updated.status === 'completed' || updated.status === 'completed_late';
        setTargetState((prev) => ({
          activeTarget: isFinished ? null : updated,
          latestCompletedTarget: isFinished
            ? updated
            : prev?.latestCompletedTarget ?? null,
        }));
        if (updated.targetQuantity !== prevQty) {
          setTargetWarningNotice(
            activeStageTakeItemListId
              ? `Peringatan: Target pengisian diubah manual dari ${prevQty} menjadi ${updated.targetQuantity}. Perubahan manual tidak menambah atau melepas item yang Anda ambil.`
              : `Peringatan: Target pengisian diubah manual dari ${prevQty} menjadi ${updated.targetQuantity}.`,
          );
        }
      }
      setTargetModalMode(null);
      setSubmitError(null);
    } catch (error) {
      setTargetError(
        error instanceof Error ? error.message : 'Gagal menyimpan target pengisian.',
      );
    } finally {
      setTargetSaving(false);
    }
  };

  const handleCancelTarget = async () => {
    if (!form || !profile || !activeTarget || targetSaving || targetCancelling) return;
    setTargetCancelling(true);
    setTargetError(null);
    try {
      await cancelSubmissionTarget({
        targetId: activeTarget.id,
        formId: form.id,
        userId: profile.uid,
      });
      setTargetState((prev) => ({
        activeTarget: null,
        latestCompletedTarget: prev?.latestCompletedTarget ?? null,
      }));
      setConfirmCancelTarget(false);
      setTargetModalMode(null);
    } catch (error) {
      setTargetError(
        error instanceof Error ? error.message : 'Gagal membatalkan target pengisian.',
      );
    } finally {
      setTargetCancelling(false);
    }
  };

  const validateFormFields = (
    includeSocialMedia: boolean,
    targetQuestions: FormQuestion[] = questions,
  ) => {
    const nextErrors: Record<string, string> = {};

    for (const q of targetQuestions) {
      if (isNonInputQuestionType(q.type)) {
        continue;
      }

      if (q.type === 'choice_team' && answers[q.id] === '__other__') {
        if (!(otherTeamInputs[q.id] ?? '').trim()) {
          nextErrors[q.id] = 'Masukkan nama tim lainnya.';
        }
        continue;
      }

      if (q.type === 'choice' || q.type === 'checkbox' || q.type === 'dropdown') {
        const val = answers[q.id];
        if (q.type === 'checkbox' || (q.type === 'choice' && q.choiceSettings?.allowMultiple)) {
          const list = Array.isArray(val)
            ? val.filter((item): item is string => typeof item === 'string')
            : [];
          if (list.includes('__other__') && !(otherChoiceInputs[q.id] ?? '').trim()) {
            nextErrors[q.id] = 'Masukkan pilihan lainnya.';
          } else if (q.required && list.length === 0) {
            nextErrors[q.id] = 'Pilih minimal satu opsi.';
          }
        } else if (val === '__other__') {
          if (!(otherChoiceInputs[q.id] ?? '').trim()) {
            nextErrors[q.id] = 'Masukkan pilihan lainnya.';
          }
        } else if (q.required && (typeof val !== 'string' || val.trim().length === 0)) {
          nextErrors[q.id] = 'Pertanyaan ini wajib dipilih.';
        }
        continue;
      }

      if (q.type === 'number') {
        const raw = answers[q.id];
        const str = raw === undefined || raw === null ? '' : String(raw).trim();
        if (!str) {
          if (q.required) {
            nextErrors[q.id] = 'Angka wajib diisi.';
          }
          continue;
        }
        const parsed = parseNumericValue(str);
        if (parsed === null) {
          nextErrors[q.id] = 'Masukkan angka yang valid.';
        } else if (!q.numberSettings?.allowDecimal && !Number.isInteger(parsed)) {
          nextErrors[q.id] = 'Masukkan bilangan bulat tanpa desimal.';
        } else if (typeof q.numberSettings?.min === 'number' && parsed < q.numberSettings.min) {
          nextErrors[q.id] =
            q.numberSettings.mode === 'currency'
              ? `Minimal ${formatCurrencyIDR(q.numberSettings.min)}.`
              : `Nilai minimal adalah ${q.numberSettings.min}.`;
        } else if (typeof q.numberSettings?.max === 'number' && parsed > q.numberSettings.max) {
          nextErrors[q.id] =
            q.numberSettings.mode === 'currency'
              ? `Maksimal ${formatCurrencyIDR(q.numberSettings.max)}.`
              : `Nilai maksimal adalah ${q.numberSettings.max}.`;
        }
        continue;
      }

      if (q.type === 'metrics_row') {
        const fields = q.metricsSettings?.fields ?? [];
        const metricAns = isMetricsRowAnswer(answers[q.id])
          ? (answers[q.id] as MetricsRowAnswer).values
          : {};
        for (const field of fields) {
          const rawF = metricAns[field.id];
          const strF = rawF === undefined || rawF === null ? '' : String(rawF).trim();
          if ((q.required || field.required) && !strF) {
            nextErrors[q.id] = `Lengkapi kolom "${field.label}".`;
            break;
          }
          if (strF && (field.type === 'number' || field.type === 'currency')) {
            if (parseNumericValue(strF) === null) {
              nextErrors[q.id] = `Kolom "${field.label}" harus berupa angka yang valid.`;
              break;
            }
          }
        }
        continue;
      }

      if (q.type === 'consent') {
        if (q.required) {
          const val = answers[q.id];
          if (!isConsentAnswer(val) || !val.agreed) {
            nextErrors[q.id] = 'Anda wajib menyetujui pernyataan konfirmasi ini.';
          }
        }
        continue;
      }

      if (q.type === 'whatsapp') {
        const rawWa = typeof answers[q.id] === 'string' ? (answers[q.id] as string).trim() : '';
        if (!rawWa) {
          if (q.required) {
            nextErrors[q.id] = 'Nomor WhatsApp wajib diisi.';
          }
        } else if (
          !isValidWhatsAppNumber(rawWa, q.whatsappSettings?.defaultCountryCode ?? '+62')
        ) {
          nextErrors[q.id] = 'Masukkan nomor WhatsApp yang valid (9–15 digit).';
        }
        continue;
      }

      if (q.type === 'upload_file') {
        if (q.uploadSettings?.allowMultiple) {
          const totalFiles =
            (pendingMultiFiles[q.id]?.length ?? 0) +
            (existingMultiFileAnswers[q.id]?.length ?? 0);
          const maxFiles = Math.min(10, Math.max(2, q.uploadSettings.maxFiles ?? 5));
          if (q.required && totalFiles === 0) {
            nextErrors[q.id] = 'Minimal 1 file wajib diunggah.';
          } else if (totalFiles > maxFiles) {
            nextErrors[q.id] = `Maksimal ${maxFiles} file yang dapat diunggah.`;
          }
        } else if (q.required && !pendingFiles[q.id] && !existingFileAnswers[q.id]) {
          nextErrors[q.id] = 'File wajib diunggah.';
        }
        continue;
      }

      if (q.type === 'social_media') {
        const allowManual = Boolean(q.socialMediaSettings?.allowManual);
        if (!includeSocialMedia && !allowManual) continue;

        const targetPlatforms = q.socialMediaSettings?.platforms ?? [];
        if (targetPlatforms.length === 0) continue;

        const val = answers[q.id] as SocialMediaAnswer | undefined;
        const missingRequired = targetPlatforms.filter((p) => {
          const cleanUser = (val?.[p]?.username ?? '').trim().replace(/^@+/, '');
          return q.required && !cleanUser;
        });

        if (missingRequired.length > 0) {
          nextErrors[q.id] = allowManual
            ? `Lengkapi akun untuk: ${missingRequired.join(', ')}.`
            : `Pilih akun untuk: ${missingRequired.join(', ')}.`;
        }
        continue;
      }

      if (!q.required) continue;

      if (q.type === 'choice_team') {
        const val = answers[q.id];
        if (typeof val !== 'string' || val.trim().length === 0) {
          nextErrors[q.id] = 'Pilih salah satu tim.';
        }
      } else {
        const val = answers[q.id];
        if (typeof val !== 'string' || val.trim().length === 0) {
          nextErrors[q.id] = 'Pertanyaan ini wajib diisi.';
        }
      }
    }

    return nextErrors;
  };

  const executeSubmit = async (submitter: UserProfile) => {
    if (!form || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (isStagedForm && activeStage) {
        const targetQs = activeStage.questions;
        if (stageAccess?.canRevise && stageProgressSubmission) {
          const result = await submitRevisionResponse({
            submissionId: stageProgressSubmission.id,
            form,
            questions: targetQs,
            userId: submitter.uid,
            userName: submitter.name,
            textAndChoiceAnswers: answers,
            otherChoiceInputs,
            otherTeamInputs,
            pendingFiles,
            existingFileAnswers,
            pendingMultiFiles,
            existingMultiFileAnswers,
            stageId: activeStage.stageId,
          });
          setSubmittedWasRevision(true);
          setSubmittedStageTitle(activeStage.title);
          setRevisionTarget(null);
          setSubmittedId(result.submissionId);
        } else {
          const existingId = stageProgressSubmission?.id;
          const result = await submitFormResponse({
            form,
            questions: targetQs,
            userId: submitter.uid,
            userName: submitter.name,
            textAndChoiceAnswers: answers,
            otherChoiceInputs,
            otherTeamInputs,
            pendingFiles,
            pendingMultiFiles,
            stageId: activeStage.stageId,
            ...(existingId ? { existingSubmissionId: existingId } : {}),
          });
          setSubmittedWasRevision(false);
          setSubmittedStageTitle(activeStage.title);
          if (!existingId) {
            setMySubmissionCount((prev) => (prev ?? 0) + 1);
          }
          setSubmittedId(result.submissionId);
        }
        const refreshed = await getMyStageProgress(form.id);
        setStageProgressSubmission(refreshed.submission);
        setRejectedStage1Submission(refreshed.rejectedStage1Submission);
        setReapplyingAfterReject(false);
        return;
      }

      if (revisionTarget) {
        const result = await submitRevisionResponse({
          submissionId: revisionTarget.id,
          form,
          questions,
          userId: submitter.uid,
          userName: submitter.name,
          textAndChoiceAnswers: answers,
          otherChoiceInputs,
          otherTeamInputs,
          pendingFiles,
          existingFileAnswers,
          pendingMultiFiles,
          existingMultiFileAnswers,
        });
        setSubmittedWasRevision(true);
        setSubmittedStageTitle(null);
        setRevisionTarget(null);
        setSubmittedId(result.submissionId);
      } else {
        const result = await submitFormResponse({
          form,
          questions,
          userId: submitter.uid,
          userName: submitter.name,
          textAndChoiceAnswers: answers,
          otherChoiceInputs,
          otherTeamInputs,
          pendingFiles,
          pendingMultiFiles,
        });
        setSubmittedWasRevision(false);
        setSubmittedStageTitle(null);
        setMySubmissionCount((prev) => (prev ?? 0) + 1);
        setSubmittedId(result.submissionId);
      }
    } catch (error) {
      let friendly = 'Gagal mengirim formulir. Pastikan formulir masih dibuka dan coba lagi.';
      if (error instanceof Error) {
        try {
          const parsed = JSON.parse(error.message) as { error?: string };
          if (parsed.error && parsed.error.toLowerCase().includes('permission')) {
            friendly =
              'Pengiriman ditolak oleh aturan keamanan. Pastikan formulir masih berstatus Published dan muat ulang halaman.';
          }
        } catch {
          if (error.message.trim().length > 0) {
            friendly = error.message;
          }
        }
      }
      setSubmitError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  const formPageMetas: PageStepMeta[] = formPages.map((p, idx) => {
    const isLast = idx === formPages.length - 1;
    const effectiveMode: PageBreakMode = isLast ? 'stage' : 'pagination';
    if (idx === 0) {
      const fvp = activeStage?.firstVisualPage;
      const firstTitle =
        fvp?.title?.trim() ||
        (!isStagedForm ? form?.firstPageSettings?.title?.trim() : '') ||
        p.breakItem?.title?.trim() ||
        'Halaman 1';
      const firstDesc =
        typeof fvp?.description === 'string'
          ? fvp.description
          : !isStagedForm && typeof form?.firstPageSettings?.description === 'string'
            ? form.firstPageSettings.description
            : p.breakItem?.description ?? '';
      return {
        pageIndex: 0,
        title: firstTitle,
        description: firstDesc,
        mode: effectiveMode,
        locked: false,
      };
    }
    return {
      pageIndex: idx,
      title: p.breakItem?.title?.trim() || `Halaman ${idx + 1}`,
      description: p.breakItem?.description ?? '',
      mode: effectiveMode,
      locked: idx > safePageIndex,
    };
  });

  const stageStepMetas: PageStepMeta[] = isStagedForm
    ? stages.map((st, idx) => {
        const access = evaluateStageAccess(
          stages,
          idx,
          stageProgressSubmission?.stageStates,
          nowMs,
        );
        const stState = stageProgressSubmission?.stageStates?.[st.stageId];
        let statusTone: PageStepMeta['statusTone'] = 'neutral';
        let statusLabel = 'Belum diisi';
        if (stState?.status === 'submitted') {
          if (stState.approvalStatus === 'approved' || !st.approvementEnabled) {
            statusTone = 'success';
            statusLabel = st.approvementEnabled ? 'Disetujui' : 'Terkirim';
          } else if (stState.approvalStatus === 'revision') {
            statusTone = 'warning';
            statusLabel = 'Perlu Revisi';
          } else if (stState.approvalStatus === 'rejected') {
            statusTone = 'danger';
            statusLabel = 'Ditolak';
          } else {
            statusTone = 'warning';
            statusLabel = 'Menunggu Review';
          }
        } else if (access.isLocked) {
          statusTone = 'neutral';
          statusLabel = 'Terkunci';
        } else {
          statusLabel = 'Siap Diisi';
        }
        return {
          pageIndex: idx,
          title: st.title,
          description: st.description,
          mode: 'stage',
          gateCondition: st.gateCondition,
          locked: access.isLocked,
          completed: statusTone === 'success',
          statusTone,
          statusLabel,
        };
      })
    : [];

  const handleNextPage = () => {
    if (!activePage || isLastFormPage) return;
    const pageErrors = validateFormFields(Boolean(profile), activePage.items);
    const pageQuestionIds = new Set(activePage.items.map((item) => item.id));
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const qId of pageQuestionIds) {
        delete next[qId];
      }
      return { ...next, ...pageErrors };
    });

    if (Object.keys(pageErrors).length > 0) {
      setErrorTriggerCount((prev) => prev + 1);
      setSubmitError('Harap lengkapi semua kolom yang wajib diisi pada halaman ini.');
      return;
    }

    setSubmitError(null);
    setCurrentPageIndex(Math.min(formPages.length - 1, safePageIndex + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrevPage = () => {
    if (isFirstFormPage) return;
    setSubmitError(null);
    setCurrentPageIndex(Math.max(0, safePageIndex - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || submitting) return;

    if (isStagedForm && stageAccess) {
      if (stageAccess.isLocked) {
        setSubmitError(stageAccess.message || 'Halaman ini belum dapat diisi saat ini.');
        return;
      }
      if (stageAccess.isReadOnly) {
        setSubmitError(stageAccess.message || 'Halaman ini sudah dikirim.');
        return;
      }
    }

    if (!revisionTarget && !hasActiveStageJourney) {
      if (isFormQuotaFull(form)) {
        setSubmitError('Kuota pengisian formulir sudah penuh.');
        return;
      }
      if (perUserQuotaFull) {
        setSubmitError(
          `Anda telah mencapai batas maksimal pengisian (${form.perUserResponseLimit} kali) untuk formulir ini.`,
        );
        return;
      }

      const currentScheduleState = effectiveScheduleForm
        ? getFormScheduleState(effectiveScheduleForm, Date.now())
        : 'open';
      if (currentScheduleState === 'before_open') {
        setSubmitError(
          `Formulir belum dibuka untuk pengiriman. Pengisian dibuka pada ${formatIndonesianDateTime(effectiveScheduleForm?.submissionOpenAt)}.`,
        );
        return;
      }
      if (currentScheduleState === 'after_close') {
        setSubmitError(
          `Waktu pengisian formulir telah berakhir pada ${formatIndonesianDateTime(effectiveScheduleForm?.submissionCloseAt)}.`,
        );
        return;
      }
    }

    setSubmitError(null);

    if (
      form.submissionTargetEnabled &&
      !revisionTarget &&
      !hasActiveStageJourney &&
      profile &&
      !activeTarget
    ) {
      if (activeStageTakeItemListId) {
        setSubmitError(
          'Ambil item pada daftar item terlebih dahulu sebelum mengirim formulir.',
        );
      } else {
        openCreateTargetModal();
        setSubmitError(
          'Tetapkan target pengisian terlebih dahulu sebelum mengirim formulir.',
        );
      }
      return;
    }

    if (!profile) {
      const preAuthErrors = validateFormFields(false, stageQuestionsSource);
      if (Object.keys(preAuthErrors).length > 0) {
        setFieldErrors(preAuthErrors);
        setErrorTriggerCount((prev) => prev + 1);
        const errPageIdx = formPages.findIndex((p) =>
          p.items.some((item) => Boolean(preAuthErrors[item.id])),
        );
        if (errPageIdx >= 0 && errPageIdx !== safePageIndex) {
          setCurrentPageIndex(errPageIdx);
        }
        setSubmitError('Harap lengkapi semua kolom yang wajib diisi.');
        return;
      }

      const needsSocialSelection = stageQuestionsSource.some(
        (q) =>
          q.required &&
          q.type === 'social_media' &&
          !q.socialMediaSettings?.allowManual,
      );
      openAuthPrompt(
        isStagedForm
          ? 'Masuk atau daftar agar progres pengisian Anda tersimpan di akun Anda.'
          : 'Daftar atau masuk untuk mengirim formulir. Nama tampilan Anda akan dicatat sebagai pengirim.',
        (freshProfile) => {
          if (!needsSocialSelection) {
            void executeSubmit(freshProfile);
          }
        },
      );
      return;
    }

    const nextErrors = validateFormFields(true, stageQuestionsSource);
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorTriggerCount((prev) => prev + 1);
      const errPageIdx = formPages.findIndex((p) =>
        p.items.some((item) => Boolean(nextErrors[item.id])),
      );
      if (errPageIdx >= 0 && errPageIdx !== safePageIndex) {
        setCurrentPageIndex(errPageIdx);
      }
      setSubmitError('Harap lengkapi semua kolom yang wajib diisi.');
      return;
    }

    await executeSubmit(profile);
  };

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-clip">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-14 flex items-center justify-between">
        <Link
          to="/"
          className="flex items-center"
        >
          <img
            src="/assets/logo/Forbuz-logo-new.png"
            alt="Forbuz"
            className="h-7 w-auto object-contain"
          />
        </Link>
        {profile ? (
          <Link
            to="/"
            className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            Ke Dashboard
          </Link>
        ) : (
          <button
            type="button"
            onClick={() =>
              openAuthPrompt('Masuk atau daftar untuk menggunakan akun Forbuz Anda.')
            }
            className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            Masuk
          </button>
        )}
      </header>

      <main className="w-full min-w-0 max-w-2xl mx-auto px-4 py-6 sm:py-10">
        {loading ||
        (form?.submissionTargetEnabled && authStatus === 'loading') ||
        (Boolean(profileUid) &&
          typeof form?.perUserResponseLimit === 'number' &&
          form.perUserResponseLimit >= 1 &&
          !mySubmissionCountLoaded &&
          !submittedId &&
          !revisionTarget) ||
        (revisionChecking &&
          (form?.status === 'Closed' || Boolean(reviseSubmissionId))) ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat formulir...</p>
          </div>
        ) : formState !== 'ok' || !form ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              Formulir Tidak Tersedia
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Tautan formulir tidak ditemukan atau formulir belum dipublikasikan oleh pemiliknya.
            </p>
            <Link
              to="/"
              className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        ) : form.status === 'Draft' ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">
              Formulir Masih Berstatus Draft
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Formulir ini belum dipublikasikan sehingga belum dapat menerima respons.
            </p>
            {profile && form.ownerId === profile.uid && (
              <Link
                to={`/forms/${form.id}/edit`}
                className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
              >
                Buka Editor
              </Link>
            )}
          </div>
        ) : reviseSubmissionId &&
          !profile &&
          !form.isArchived &&
          !submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <Pencil className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Masuk untuk Mengedit Revisi
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Masuk ke akun pengirim untuk melanjutkan revisi pada <strong>{form.title}</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                openAuthPrompt(
                  'Masuk ke akun Anda untuk mengedit dan mengirim ulang revisi formulir.',
                )
              }
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
            >
              Masuk ke Akun
            </button>
          </div>
        ) : (Boolean(profileUid) && isStagedForm && !stageProgressLoaded && !submittedId) ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat progres halaman Anda...</p>
          </div>
        ) : (form.isArchived || (form.status === 'Closed' && !revisionTarget)) &&
          !submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              {form.isArchived ? 'Formulir Diarsipkan' : 'Formulir Sudah Ditutup'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{form.title}</strong> tidak lagi menerima pengiriman jawaban baru.
            </p>
          </div>
        ) : scheduleState === 'before_open' && !submittedId && !revisionTarget && !hasActiveStageJourney ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-3">
              <Clock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Formulir Belum Dibuka
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{form.title}</strong> hanya dapat dikirim pada jadwal yang ditentukan:{' '}
              <span className="font-medium text-slate-900">
                {formatIndonesianDateTime(effectiveScheduleForm?.submissionOpenAt)}
                {effectiveScheduleForm?.submissionCloseAt
                  ? ` – ${formatIndonesianDateTime(effectiveScheduleForm.submissionCloseAt)}`
                  : ''}
              </span>
              .
            </p>
          </div>
        ) : scheduleState === 'after_close' && !submittedId && !revisionTarget && !hasActiveStageJourney ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Jadwal Pengisian Berakhir
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Waktu pengisian dan pengiriman untuk <strong>{form.title}</strong> telah berakhir pada{' '}
              <span className="font-medium text-slate-900">
                {formatIndonesianDateTime(effectiveScheduleForm?.submissionCloseAt)}
              </span>
              .
            </p>
          </div>
        ) : quotaFull && !submittedId && !revisionTarget && !hasActiveStageJourney ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Kuota Pengisian Sudah Penuh
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{form.title}</strong> telah mencapai batas maksimal{' '}
              <span className="font-mono tabular-nums">{form.responseLimit}</span>{' '}
              pengisian.
            </p>
          </div>
        ) : perUserQuotaFull && !submittedId && !revisionTarget && !hasActiveStageJourney ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Batas Pengisian Anda Tercapai
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Anda telah mengisi <strong>{form.title}</strong> sebanyak{' '}
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {mySubmissionCount}/{form.perUserResponseLimit}
              </span>{' '}
              kali (batas maksimal per responden).
            </p>
            <Link
              to="/"
              className="inline-block mt-6 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg"
            >
              Kembali ke Dashboard
            </Link>
          </div>
        ) : isStagedForm &&
          rejectedStage1Submission &&
          !stageProgressSubmission &&
          !reapplyingAfterReject &&
          !submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-slate-900">
                Pengajuan Halaman 1 Ditolak
              </h1>
              <p className="text-sm text-slate-600">
                Pengajuan Anda pada <strong>{form.title}</strong> ditandai ditolak pada halaman awal sehingga halaman berikutnya tidak dibuka.
              </p>
              {rejectedStage1Submission.approvalNote?.trim() && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 max-w-md mx-auto">
                  Catatan: {rejectedStage1Submission.approvalNote.trim()}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {!quotaFull && !perUserQuotaFull && scheduleState === 'open' && (
                <button
                  type="button"
                  onClick={() => {
                    handleResetForNewSubmission();
                    setReapplyingAfterReject(true);
                    setActiveStageIndex(0);
                    setCurrentPageIndex(0);
                  }}
                  className="px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  Ajukan Ulang Halaman 1
                </button>
              )}
              <Link
                to={`/submitted/${rejectedStage1Submission.id}`}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Lihat Riwayat
              </Link>
            </div>
          </div>
        ) : isTargetGateApplicable && !profile && !submittedId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
            <div className="w-10 h-10 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center mx-auto">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Masuk untuk Mengisi Formulir
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {activeStageTakeItemListId ? (
                  <>
                    Formulir <strong>{form.title}</strong> terhubung dengan daftar item dan target pengisian. Masuk ke akun terdaftar untuk mengambil item dan mengisi formulir.
                  </>
                ) : (
                  <>
                    Formulir <strong>{form.title}</strong> mewajibkan akun terdaftar untuk menetapkan target pengisian.
                  </>
                )}
              </p>
              {form.submissionTargetDescription && (
                <p className="mt-2 text-xs text-slate-500 whitespace-pre-line">
                  {form.submissionTargetDescription}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openAuthPrompt(
                    activeStageTakeItemListId
                      ? 'Masuk ke Forbuz untuk mengambil item, mencatat target pengisian, dan mengisi formulir ini.'
                      : 'Masuk ke Forbuz untuk menetapkan target pengisian sebelum mengisi formulir ini.',
                  )
                }
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
              >
                Masuk ke Akun
              </button>
              {activeStageTakeItemListId && (
                <Link
                  to={`/take/${activeStageTakeItemListId}?returnTo=${encodeURIComponent(
                    isStagedForm && activeStage
                      ? `/f/${form.id}?stage=${encodeURIComponent(activeStage.stageId)}`
                      : `/f/${form.id}`,
                  )}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Lihat Daftar Item
                </Link>
              )}
            </div>
          </div>
        ) : submittedId ? (() => {
          const nextStageIdx = isStagedForm ? safeStageIndex + 1 : -1;
          const nextStage =
            isStagedForm && nextStageIdx < stages.length ? stages[nextStageIdx] : null;
          const nextStageAccess =
            isStagedForm && nextStage
              ? evaluateStageAccess(
                  stages,
                  nextStageIdx,
                  stageProgressSubmission?.stageStates,
                  Date.now(),
                )
              : null;

          return (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5">
            <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {submittedWasRevision
                  ? submittedStageTitle
                    ? `Revisi ${submittedStageTitle} Berhasil Dikirim`
                    : 'Revisi Berhasil Dikirim'
                  : submittedStageTitle
                    ? `${submittedStageTitle} Berhasil Dikirim`
                    : 'Formulir Berhasil Dikirim'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Terima kasih, <span className="font-medium text-slate-900">{profile?.name ?? 'Pengguna'}</span>.{' '}
                {submittedWasRevision ? (
                  <>
                    Revisi Anda untuk <strong>{form.title}</strong> kini berstatus Menunggu Review.
                  </>
                ) : isStagedForm && nextStage ? (
                  nextStageAccess?.canSubmit ? (
                    <>
                      Anda dapat langsung melanjutkan ke <strong>{nextStage.title}</strong>.
                    </>
                  ) : (
                    <>
                      {nextStageAccess?.message || `Progres Anda pada ${form.title} telah tersimpan.`}
                    </>
                  )
                ) : (
                  <>
                    Respons Anda untuk <strong>{form.title}</strong> telah tersimpan.
                  </>
                )}
              </p>
              {isStagedForm && stageProgressSummary && (
                <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
                  Progres halaman: {stageProgressSummary.submittedCount}/{stageProgressSummary.totalStages} halaman dikirim
                </p>
              )}
              {form.submissionTargetEnabled &&
                (activeTarget || latestCompletedTarget) && (() => {
                  const summaryTarget = activeTarget ?? latestCompletedTarget;
                  if (!summaryTarget) return null;
                  const meta = SUBMISSION_TARGET_STATUS_META[summaryTarget.status];
                  return (
                    <p className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
                      Progres target:{' '}
                      <strong className="text-slate-900">
                        {summaryTarget.completedQuantity}/{summaryTarget.targetQuantity}
                      </strong>
                      {summaryTarget.remainingQuantity > 0
                        ? ` · Sisa ${summaryTarget.remainingQuantity}`
                        : ''}{' '}
                      ·{' '}
                      <span className={`font-sans font-medium ${meta.textClass}`}>
                        {meta.label}
                      </span>
                    </p>
                  );
                })()}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isStagedForm && nextStage && nextStageAccess?.canSubmit && (
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedId(null);
                    setSubmittedStageTitle(null);
                    setActiveStageIndex(nextStageIdx);
                    setCurrentPageIndex(0);
                    setPendingFiles({});
                    setPendingMultiFiles({});
                    setFieldErrors({});
                    setSubmitError(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
                >
                  Lanjut ke {nextStage.title}
                </button>
              )}
              <Link
                to={`/submitted/${submittedId}`}
                className={`px-4 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  isStagedForm && nextStage && nextStageAccess?.canSubmit
                    ? 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-50'
                    : 'text-white bg-brand-600 hover:bg-brand-700'
                }`}
              >
                Lihat Jawaban Saya
              </Link>
              {isStagedForm ? (
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedId(null);
                    setSubmittedStageTitle(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Lihat Ringkasan Halaman
                </button>
              ) : (
                !submittedWasRevision &&
                !quotaFull &&
                !perUserQuotaFull && (
                  <button
                    type="button"
                    onClick={handleResetForNewSubmission}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Kirim Jawaban Lain
                  </button>
                )
              )}
            </div>
            {!submittedWasRevision && !isStagedForm && perUserQuotaFull && (
              <p className="text-xs text-slate-500">
                Anda telah mencapai batas maksimal pengisian ({mySubmissionCount}/{form.perUserResponseLimit}) untuk formulir ini.
              </p>
            )}
          </div>
          );
        })() : (
          <form onSubmit={handleSubmit} className="w-full min-w-0 space-y-4">
            {/* Header Card */}
            <div className="w-full min-w-0 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {form.bannerUrl && (
                <div className="w-full h-40 sm:h-48 bg-slate-100 overflow-hidden border-b border-slate-200">
                  <img src={form.bannerUrl} alt="Form Banner" className="w-full h-full object-cover" />
                </div>
              )}
              <div className="p-5 sm:p-8">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere]">
                  {form.title}
                </h1>
                {form.description && (
                  <p className="mt-2 text-sm text-slate-600 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                    <LinkifiedText text={form.description} />
                  </p>
                )}

              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-slate-600">
                  <span>
                    Mengisi sebagai{' '}
                    <strong className="font-semibold text-slate-900">
                      {profile ? `${profile.name} (@${profile.username})` : 'Tamu'}
                    </strong>
                  </span>
                  {!profile && (
                    <button
                      type="button"
                      onClick={() =>
                        openAuthPrompt(
                          'Masuk atau daftar cepat agar riwayat pengisian tersimpan di akun Anda.',
                        )
                      }
                      className="text-xs font-medium text-brand-600 hover:text-brand-700 underline underline-offset-2 cursor-pointer"
                    >
                      Masuk / Daftar
                    </button>
                  )}
                </div>
                <span className="text-xs text-slate-500">
                  Oleh {form.ownerName}
                  {typeof form.responseLimit === 'number' &&
                    form.responseLimit >= 1 && (
                      <>
                        {' · '}
                        <span className="font-mono tabular-nums">
                          Kuota {form.responseCount}/{form.responseLimit}
                        </span>
                      </>
                    )}
                  {typeof form.perUserResponseLimit === 'number' &&
                    form.perUserResponseLimit >= 1 && (
                      <>
                        {' · '}
                        <span className="font-mono tabular-nums">
                          {profile && mySubmissionCount !== null
                            ? `Pengisian Anda ${mySubmissionCount}/${form.perUserResponseLimit}`
                            : `Maks. ${form.perUserResponseLimit}x/responden`}
                        </span>
                      </>
                    )}
                </span>
              </div>
            </div>
          </div>

            {form.submissionTargetEnabled && profile && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                {targetWarningNotice && (
                  <div
                    role="status"
                    className="flex items-start justify-between gap-2.5 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{targetWarningNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTargetWarningNotice(null)}
                      aria-label="Tutup peringatan target"
                      className="p-0.5 text-amber-700 hover:text-amber-900 rounded cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {!targetLoaded ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-600" />
                    <span>Memuat target pengisian...</span>
                  </div>
                ) : activeTarget ? (() => {
                  const statusMeta = SUBMISSION_TARGET_STATUS_META[activeTarget.status];
                  return (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Target className="w-4 h-4 text-brand-600 shrink-0" />
                          <span>Target Pengisian</span>
                        </div>
                        {!activeStageTakeItemListId && (
                          <button
                            type="button"
                            onClick={() => openEditTargetModal(activeTarget)}
                            className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer whitespace-nowrap"
                          >
                            Edit Target
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-600">
                          <span className="font-semibold text-slate-900">
                            {activeTarget.completedQuantity}/{activeTarget.targetQuantity} tercapai
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">
                            Sisa {activeTarget.remainingQuantity}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-sans font-medium ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                          {activeStageTakeItemListId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans text-slate-500">
                                {myTakenCount} item diambil
                              </span>
                            </>
                          )}
                        </div>
                        {activeTarget.deadlineAt && (
                          <span className="text-slate-500 font-mono tabular-nums">
                            Deadline {formatIndonesianDateTime(activeTarget.deadlineAt)}
                          </span>
                        )}
                      </div>

                      <div
                        role="progressbar"
                        aria-label="Progress target pengisian"
                        aria-valuenow={activeTarget.progressPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${getTargetBarClass(activeTarget.status)}`}
                          style={{ width: `${activeTarget.progressPercent}%` }}
                        />
                      </div>

                      {activeStageTakeItemListId &&
                        myTakenCount > 0 &&
                        activeTarget.targetQuantity !== myTakenCount && (
                          <p className="text-xs text-amber-700 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Target ({activeTarget.targetQuantity}) berbeda dengan jumlah item yang Anda ambil ({myTakenCount}).
                            </span>
                          </p>
                        )}

                      {form.submissionTargetDescription && (
                        <p className="text-xs text-slate-500 whitespace-pre-line">
                          {form.submissionTargetDescription}
                        </p>
                      )}
                    </>
                  );
                })() : latestCompletedTarget ? (() => {
                  const statusMeta = SUBMISSION_TARGET_STATUS_META[latestCompletedTarget.status];
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Target className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Target Sebelumnya Selesai</span>
                        </div>
                        <p className="text-xs text-slate-600 font-mono tabular-nums">
                          {latestCompletedTarget.completedQuantity}/{latestCompletedTarget.targetQuantity} ·{' '}
                          <span className={`font-sans font-medium ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                        {activeStageTakeItemListId ? (
                          <Link
                            to={`/take/${activeStageTakeItemListId}?returnTo=${encodeURIComponent(
                              isStagedForm && activeStage
                                ? `/f/${form.id}?stage=${encodeURIComponent(activeStage.stageId)}`
                                : `/f/${form.id}`,
                            )}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            Ambil Item Lagi
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={openCreateTargetModal}
                            className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Buat Target Baru
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })() : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Target className="w-4 h-4 text-brand-600 shrink-0" />
                        <span>
                          {activeStageTakeItemListId
                            ? 'Ambil Item untuk Memulai Target'
                            : 'Target Pengisian Belum Ditetapkan'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 whitespace-pre-line">
                        {form.submissionTargetDescription ||
                          (activeStageTakeItemListId
                            ? 'Ambil item pada daftar item terhubung untuk membuat dan menyesuaikan target pengisian Anda secara otomatis.'
                            : 'Tetapkan target jumlah pengisian terlebih dahulu sebelum mengirim formulir.')}
                      </p>
                      {form.submissionTargetDeadlineEnabled &&
                        form.submissionTargetFixedDeadlineAt && (
                          <p className="text-xs text-slate-600 font-mono tabular-nums">
                            Deadline {formatIndonesianDateTime(form.submissionTargetFixedDeadlineAt)}
                          </p>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                      {activeStageTakeItemListId ? (
                        <Link
                          to={`/take/${activeStageTakeItemListId}?returnTo=${encodeURIComponent(
                            isStagedForm && activeStage
                              ? `/f/${form.id}?stage=${encodeURIComponent(activeStage.stageId)}`
                              : `/f/${form.id}`,
                          )}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          Ambil Item
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={openCreateTargetModal}
                          className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Tetapkan Target
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!isStagedForm && revisionTarget && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                <Pencil className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div className="text-sm text-amber-900 space-y-0.5">
                  <p className="font-semibold">
                    {formatApprovalActionLabel(
                      revisionTarget.approvalStatus,
                      revisionTarget.approvalByRole,
                      revisionTarget.approvalByName,
                    )}
                  </p>
                  {revisionTarget.approvalNote?.trim() && (
                    <p className="text-xs text-amber-800">
                      Catatan: {revisionTarget.approvalNote.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}

            {isStagedForm && (
              <PageStepNavigator
                pages={stageStepMetas}
                currentPageIndex={safeStageIndex}
                allowStepClick
                onSelectPage={(idx) => {
                  const targetMeta = stageStepMetas[idx];
                  if (targetMeta && !targetMeta.locked) {
                    setSubmitError(null);
                    setActiveStageIndex(idx);
                    setCurrentPageIndex(0);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
              />
            )}

            {isStagedForm && stageAccess?.canRevise && activeStageState && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                <Pencil className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div className="text-sm text-amber-900 space-y-0.5">
                  <p className="font-semibold">
                    {formatApprovalActionLabel(
                      activeStageState.approvalStatus,
                      activeStageState.approvalByRole,
                      activeStageState.approvalByName,
                    )}
                  </p>
                  {activeStageState.approvalNote?.trim() && (
                    <p className="text-xs text-amber-800">
                      Catatan: {activeStageState.approvalNote.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}

            {isStagedForm && stageAccess?.isReadOnly && !stageAccess.isLocked && (
              <div
                className={`border rounded-xl p-4 flex items-start gap-3 ${
                  stageAccess.approvalStatus === 'approved'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : stageAccess.approvalStatus === 'rejected'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                {stageAccess.approvalStatus === 'approved' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                ) : stageAccess.approvalStatus === 'rejected' ? (
                  <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                )}
                <div className="text-sm space-y-0.5">
                  <p className="font-semibold">{stageAccess.message}</p>
                  {activeStageState?.approvalNote?.trim() && (
                    <p className="text-xs opacity-90">
                      Catatan: {activeStageState.approvalNote.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Question Cards */}
            {(() => {
              const renderFillQuestionItem = (q: FormQuestion) => {
              if (q.type === 'read_only_text') {
                return (
                  <ReadOnlyTextDisplay
                    key={q.id}
                    title={q.title}
                    description={q.description}
                    settings={q.readOnlyTextSettings}
                  />
                );
              }
              if (q.type === 'content_block') {
                return (
                  <ContentBlockDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.contentBlockSettings}
                  />
                );
              }
              if (q.type === 'image') {
                return (
                  <ImageContentDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.imageSettings}
                  />
                );
              }
              if (q.type === 'copy_snippet') {
                return (
                  <CopySnippetDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.copySnippetSettings}
                  />
                );
              }
              if (q.type === 'file_attachment') {
                return (
                  <FileAttachmentDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.fileAttachmentSettings}
                  />
                );
              }
              if (q.type === 'video_embed') {
                return (
                  <VideoEmbedDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.videoEmbedSettings}
                  />
                );
              }
              if (q.type === 'link_card') {
                return (
                  <LinkCardDisplay
                    key={q.id}
                    title={q.title}
                    settings={q.linkCardSettings}
                  />
                );
              }
              if (q.type === 'separator') {
                return (
                  <div key={q.id} className="py-1">
                    <hr className="border-t border-slate-200" />
                  </div>
                );
              }

              const errorMsg = fieldErrors[q.id];
              const selectedFile = pendingFiles[q.id];

              return (
                <div
                  key={q.id}
                  className={`w-full min-w-0 bg-white border rounded-xl p-5 sm:p-6 space-y-3 ${
                    errorMsg ? 'border-red-300' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                        {q.title}
                        {q.required && <span className="text-red-600 ml-1">*</span>}
                      </p>
                      {q.description && (
                        <p className="mt-1 text-xs text-slate-500 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                          <LinkifiedText text={q.description} />
                        </p>
                      )}
                    </div>

                    {profile &&
                      q.type === 'social_media' &&
                      (q.socialMediaSettings?.platforms ?? []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => openQuickSocialRegister(q)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 shrink-0 cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Daftarkan akun</span>
                        </button>
                      )}
                  </div>

                  {q.type === 'short_text' && (
                    <input
                      type="text"
                      value={
                        typeof answers[q.id] === 'string'
                          ? (answers[q.id] as string)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        clearFieldError(q.id);
                        setAnswers((prev) => ({ ...prev, [q.id]: val }));
                      }}
                      placeholder="Masukkan jawaban Anda"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                    />
                  )}

                  {q.type === 'long_text' && (
                    <textarea
                      rows={4}
                      value={
                        typeof answers[q.id] === 'string'
                          ? (answers[q.id] as string)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        clearFieldError(q.id);
                        setAnswers((prev) => ({ ...prev, [q.id]: val }));
                      }}
                      placeholder="Masukkan jawaban lengkap Anda"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                    />
                  )}

                  {q.type === 'number' && (() => {
                    const numCfg = q.numberSettings;
                    const isCurrency = numCfg?.mode === 'currency';
                    const rawVal =
                      typeof answers[q.id] === 'string' || typeof answers[q.id] === 'number'
                        ? String(answers[q.id])
                        : '';
                    const parsedPreview = parseNumericValue(rawVal);

                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-600 focus-within:border-brand-600">
                          {isCurrency && (
                            <span className="px-3 py-2.5 text-sm font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200 shrink-0">
                              Rp
                            </span>
                          )}
                          <input
                            type="number"
                            inputMode={numCfg?.allowDecimal ? 'decimal' : 'numeric'}
                            step={numCfg?.allowDecimal ? 'any' : '1'}
                            min={numCfg?.min ?? undefined}
                            max={numCfg?.max ?? undefined}
                            value={rawVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              clearFieldError(q.id);
                              setAnswers((prev) => ({ ...prev, [q.id]: val }));
                            }}
                            placeholder={isCurrency ? '0' : 'Masukkan angka'}
                            className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-transparent focus:outline-none font-mono tabular-nums"
                          />
                          {!isCurrency && numCfg?.unit && (
                            <span className="px-3 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200 shrink-0">
                              {numCfg.unit}
                            </span>
                          )}
                        </div>
                        {isCurrency && parsedPreview !== null && (
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {formatCurrencyIDR(parsedPreview)}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'date' && (() => {
                    const includeTime = Boolean(q.dateSettings?.includeTime);
                    return (
                      <input
                        type={includeTime ? 'datetime-local' : 'date'}
                        value={
                          typeof answers[q.id] === 'string'
                            ? (answers[q.id] as string)
                            : ''
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          clearFieldError(q.id);
                          setAnswers((prev) => ({ ...prev, [q.id]: val }));
                        }}
                        className="w-full sm:w-auto sm:min-w-[220px] max-w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 font-mono tabular-nums"
                      />
                    );
                  })()}

                  {q.type === 'dropdown' && q.choiceSettings && (() => {
                    const allowOther = q.choiceSettings.allowOther !== false;
                    const currentVal =
                      typeof answers[q.id] === 'string' ? (answers[q.id] as string) : '';
                    return (
                      <div className="space-y-2.5">
                        <select
                          value={currentVal}
                          onChange={(e) => {
                            clearFieldError(q.id);
                            setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }));
                          }}
                          className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                        >
                          <option value="">-- Pilih jawaban --</option>
                          {q.choiceSettings.options.map((opt, idx) => (
                            <option key={idx} value={opt}>
                              {opt}
                            </option>
                          ))}
                          {allowOther && <option value="__other__">Lainnya</option>}
                        </select>
                        {allowOther && currentVal === '__other__' && (
                          <input
                            type="text"
                            maxLength={150}
                            value={otherChoiceInputs[q.id] ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              clearFieldError(q.id);
                              setOtherChoiceInputs((prev) => ({
                                ...prev,
                                [q.id]: val,
                              }));
                            }}
                            placeholder="Masukkan pilihan lainnya..."
                            className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                          />
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'metrics_row' && (() => {
                    const fields = q.metricsSettings?.fields ?? [];
                    const currentMetric = isMetricsRowAnswer(answers[q.id])
                      ? (answers[q.id] as MetricsRowAnswer)
                      : { kind: 'metrics_row' as const, values: {} };
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                        {fields.map((field) => {
                          const rawVal = currentMetric.values[field.id];
                          const strVal =
                            rawVal === undefined || rawVal === null ? '' : String(rawVal);
                          const isCurrency = field.type === 'currency';
                          const isNum = field.type === 'number' || isCurrency;
                          return (
                            <div key={field.id} className="space-y-1 min-w-0">
                              <label className="block text-xs font-medium text-slate-700 break-words">
                                {field.label}
                                {(field.required || q.required) && (
                                  <span className="text-red-600 ml-0.5">*</span>
                                )}
                              </label>
                              <div className="flex items-center min-w-0 border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-600 focus-within:border-brand-600">
                                {isCurrency && (
                                  <span className="px-2.5 py-2 text-xs font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200 shrink-0">
                                    Rp
                                  </span>
                                )}
                                <input
                                  type={isNum ? 'number' : 'text'}
                                  inputMode={isNum ? 'decimal' : 'text'}
                                  step={isNum ? 'any' : undefined}
                                  maxLength={isNum ? undefined : 300}
                                  value={strVal}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    clearFieldError(q.id);
                                    setAnswers((prev) => {
                                      const prevRow = isMetricsRowAnswer(prev[q.id])
                                        ? (prev[q.id] as MetricsRowAnswer)
                                        : { kind: 'metrics_row' as const, values: {} };
                                      return {
                                        ...prev,
                                        [q.id]: {
                                          kind: 'metrics_row',
                                          values: {
                                            ...prevRow.values,
                                            [field.id]: nextVal,
                                          },
                                        },
                                      };
                                    });
                                  }}
                                  placeholder={isCurrency ? '0' : isNum ? '0' : 'Isi nilai'}
                                  className={`w-full min-w-0 px-3 py-2 text-sm text-slate-900 bg-transparent focus:outline-none ${
                                    isNum ? 'font-mono tabular-nums' : ''
                                  }`}
                                />
                                {!isCurrency && field.unit && (
                                  <span className="px-2.5 py-2 text-[11px] font-medium text-slate-500 bg-slate-50 border-l border-slate-200 shrink-0">
                                    {field.unit}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {q.type === 'consent' && (() => {
                    const consentCfg = q.consentSettings ?? {
                      statement: '',
                      checkboxLabel: 'Saya menyetujui pernyataan di atas',
                    };
                    const currentConsent = isConsentAnswer(answers[q.id])
                      ? (answers[q.id] as ConsentAnswer)
                      : null;
                    const agreed = Boolean(currentConsent?.agreed);
                    return (
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                        {consentCfg.statement && (
                          <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                            <LinkifiedText text={consentCfg.statement} />
                          </p>
                        )}
                        <label className="flex items-start gap-2.5 text-sm font-medium text-slate-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={agreed}
                            onChange={(e) => {
                              clearFieldError(q.id);
                              const checked = e.target.checked;
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: checked
                                  ? {
                                      kind: 'consent',
                                      agreed: true,
                                      agreedAt: new Date().toISOString(),
                                    }
                                  : { kind: 'consent', agreed: false },
                              }));
                            }}
                            className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                          />
                          <span>
                            {consentCfg.checkboxLabel || 'Saya menyetujui pernyataan di atas'}
                          </span>
                        </label>
                      </div>
                    );
                  })()}

                  {q.type === 'whatsapp' && (() => {
                    const defaultCode = q.whatsappSettings?.defaultCountryCode ?? '+62';
                    const rawVal =
                      typeof answers[q.id] === 'string' ? (answers[q.id] as string) : '';
                    const validWa = rawVal.trim()
                      ? isValidWhatsAppNumber(rawVal, defaultCode)
                      : false;
                    const normalizedWa = rawVal.trim()
                      ? normalizeWhatsAppNumber(rawVal, defaultCode)
                      : '';
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-600 focus-within:border-brand-600">
                          <span className="px-3 py-2.5 text-xs font-mono font-semibold text-slate-600 bg-slate-50 border-r border-slate-200 shrink-0">
                            {defaultCode}
                          </span>
                          <input
                            type="tel"
                            inputMode="tel"
                            maxLength={32}
                            value={rawVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              clearFieldError(q.id);
                              setAnswers((prev) => ({ ...prev, [q.id]: val }));
                            }}
                            placeholder="081234567890"
                            className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-transparent focus:outline-none font-mono tabular-nums"
                          />
                        </div>
                        {validWa && normalizedWa && (
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            Terformat: {formatWhatsAppDisplay(normalizedWa)}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {(q.type === 'choice' || q.type === 'checkbox') && q.choiceSettings && (() => {
                    const isMultiple = q.type === 'checkbox' || q.choiceSettings.allowMultiple;
                    const allowOther = q.choiceSettings.allowOther !== false;
                    const otherSelected = isMultiple
                      ? Array.isArray(answers[q.id]) &&
                        (answers[q.id] as string[]).includes('__other__')
                      : answers[q.id] === '__other__';

                    return (
                      <div className="space-y-2.5">
                        {q.choiceSettings.options.map((opt, idx) => {
                          const checked = isMultiple
                            ? Array.isArray(answers[q.id]) &&
                              (answers[q.id] as string[]).includes(opt)
                            : answers[q.id] === opt;

                          return (
                            <label
                              key={idx}
                              className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer min-w-0"
                            >
                              <input
                                type={isMultiple ? 'checkbox' : 'radio'}
                                name={`question-${q.id}`}
                                checked={checked}
                                onChange={() => {
                                  if (isMultiple) {
                                    handleToggleChoiceMultiple(q.id, opt);
                                  } else {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({ ...prev, [q.id]: opt }));
                                  }
                                }}
                                className="mt-1 shrink-0 text-brand-600 focus:ring-brand-600"
                              />
                              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                                {opt}
                              </span>
                            </label>
                          );
                        })}

                        {allowOther && (
                          <div className="space-y-2">
                            <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer min-w-0">
                              <input
                                type={isMultiple ? 'checkbox' : 'radio'}
                                name={`question-${q.id}`}
                                checked={otherSelected}
                                onChange={() => {
                                  if (isMultiple) {
                                    handleToggleChoiceMultiple(q.id, '__other__');
                                  } else {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({ ...prev, [q.id]: '__other__' }));
                                  }
                                }}
                                className="mt-1 shrink-0 text-brand-600 focus:ring-brand-600"
                              />
                              <span>Lainnya</span>
                            </label>
                            {otherSelected && (
                              <input
                                type="text"
                                maxLength={150}
                                value={otherChoiceInputs[q.id] ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  clearFieldError(q.id);
                                  setOtherChoiceInputs((prev) => ({
                                    ...prev,
                                    [q.id]: val,
                                  }));
                                }}
                                placeholder="Masukkan pilihan lainnya..."
                                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'choice_team' && (() => {
                    const teamOptions = q.teamChoiceSettings?.teams ?? [];
                    const allowOther = q.teamChoiceSettings?.allowOther !== false;
                    return (
                      <div className="space-y-2.5">
                        {teamOptions.length === 0 && !allowOther ? (
                          <p className="text-xs text-slate-500">
                            Belum ada pilihan tim tersedia.
                          </p>
                        ) : (
                          <>
                            {teamOptions.map((team) => (
                              <label
                                key={team.connectionId}
                                className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer min-w-0"
                              >
                                <input
                                  type="radio"
                                  name={`question-${q.id}`}
                                  checked={answers[q.id] === team.connectionId}
                                  onChange={() => {
                                    clearFieldError(q.id);
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: team.connectionId,
                                    }));
                                  }}
                                  className="mt-1 shrink-0 text-brand-600 focus:ring-brand-600"
                                />
                                <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                                  {team.teamName}
                                </span>
                              </label>
                            ))}

                            {allowOther && (
                              <div className="space-y-2">
                                <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer min-w-0">
                                  <input
                                    type="radio"
                                    name={`question-${q.id}`}
                                    checked={answers[q.id] === '__other__'}
                                    onChange={() => {
                                      clearFieldError(q.id);
                                      setAnswers((prev) => ({
                                        ...prev,
                                        [q.id]: '__other__',
                                      }));
                                    }}
                                    className="mt-1 shrink-0 text-brand-600 focus:ring-brand-600"
                                  />
                                  <span>Lainnya</span>
                                </label>
                                {answers[q.id] === '__other__' && (
                                  <input
                                    type="text"
                                    maxLength={100}
                                    value={otherTeamInputs[q.id] ?? ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      clearFieldError(q.id);
                                      setOtherTeamInputs((prev) => ({
                                        ...prev,
                                        [q.id]: val,
                                      }));
                                    }}
                                    placeholder="Masukkan nama tim..."
                                    className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                                  />
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'social_media' && (() => {
                    const allowManual = Boolean(q.socialMediaSettings?.allowManual);
                    const platforms = q.socialMediaSettings?.platforms ?? [];
                    const isQuickOpen = quickSocialQuestionId === q.id;

                    if (platforms.length === 0) {
                      return (
                        <p className="text-xs text-slate-500">
                          Belum ada platform yang tersedia.
                        </p>
                      );
                    }

                    return (
                      <div className="space-y-3">
                        {profile && isQuickOpen && (
                          <div className="p-3.5 bg-brand-50/50 border border-brand-200 rounded-lg space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <select
                                value={quickSocialPlatform}
                                onChange={(e) => {
                                  const nextPlatform = e.target.value as SocialPlatform;
                                  setQuickSocialPlatform(nextPlatform);
                                  if (!quickSocialUrlManuallyEdited) {
                                    setQuickSocialUrl(
                                      buildSocialAccountUrl(nextPlatform, quickSocialUsername),
                                    );
                                  }
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                aria-label="Platform akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              >
                                {platforms.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                                value={quickSocialUsername}
                                onChange={(e) => {
                                  const nextUsername = e.target.value;
                                  setQuickSocialUsername(nextUsername);
                                  if (!quickSocialUrlManuallyEdited) {
                                    setQuickSocialUrl(
                                      buildSocialAccountUrl(quickSocialPlatform, nextUsername),
                                    );
                                  }
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder="Username"
                                aria-label="Username akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              />
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={quickSocialFollowers}
                                onChange={(e) => {
                                  setQuickSocialFollowers(e.target.value);
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder="Jumlah followers (opsional)"
                                aria-label="Jumlah followers akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 tabular-nums"
                              />
                              <input
                                type="url"
                                maxLength={SOCIAL_URL_MAX_LENGTH}
                                value={quickSocialUrl}
                                onChange={(e) => {
                                  const nextUrl = e.target.value;
                                  setQuickSocialUrl(nextUrl);
                                  setQuickSocialUrlManuallyEdited(nextUrl.trim().length > 0);
                                  if (quickSocialError) setQuickSocialError(null);
                                }}
                                placeholder={
                                  buildSocialAccountUrl(quickSocialPlatform, 'username') ||
                                  'Link akun (https://...)'
                                }
                                aria-label="Link akun baru"
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                              />
                            </div>

                            {quickSocialError && (
                              <p className="text-xs text-red-600">{quickSocialError}</p>
                            )}

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={quickSocialSaving}
                                onClick={() => void handleSaveQuickSocial(q.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                              >
                                {quickSocialSaving && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                Simpan Akun
                              </button>
                              <button
                                type="button"
                                disabled={quickSocialSaving}
                                onClick={() => {
                                  setQuickSocialQuestionId(null);
                                  setQuickSocialError(null);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        )}

                        {!profile && !allowManual ? (
                          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-slate-600">
                              Platform: {platforms.join(', ')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                openAuthPrompt(
                                  'Masuk atau daftar untuk memilih atau mendaftarkan akun media sosial Anda.',
                                )
                              }
                              className="text-xs font-medium text-brand-600 hover:text-brand-700 underline cursor-pointer"
                            >
                              Masuk untuk memilih akun
                            </button>
                          </div>
                        ) : (
                          platforms.map((platform) => {
                            const matchingAccounts = mySocialAccounts.filter(
                              (acc) => acc.platform === platform,
                            );
                            const selectedVal = (
                              answers[q.id] as SocialMediaAnswer | undefined
                            )?.[platform];
                            const manualUsername =
                              manualSocialInputs[q.id]?.[platform] ?? '';
                            const isManualSelected = Boolean(
                              manualSocialModes[q.id]?.[platform],
                            );

                            const updateManualUsername = (nextUsername: string) => {
                              clearFieldError(q.id);
                              setManualSocialModes((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...(prev[q.id] ?? {}),
                                  [platform]: true,
                                },
                              }));
                              setManualSocialInputs((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...(prev[q.id] ?? {}),
                                  [platform]: nextUsername,
                                },
                              }));
                              setAnswers((prev) => {
                                const prevObj =
                                  typeof prev[q.id] === 'object' &&
                                  prev[q.id] !== null &&
                                  !Array.isArray(prev[q.id])
                                    ? (prev[q.id] as SocialMediaAnswer)
                                    : {};
                                return {
                                  ...prev,
                                  [q.id]: {
                                    ...prevObj,
                                    [platform]: {
                                      platform,
                                      username: nextUsername,
                                      accountUrl: '',
                                    },
                                  },
                                };
                              });
                            };

                            const renderManualInput = () => (
                              <input
                                type="text"
                                maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                                value={manualUsername}
                                onChange={(e) => updateManualUsername(e.target.value)}
                                placeholder={`Username ${platform}`}
                                aria-label={`Username ${platform}`}
                                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                              />
                            );

                            return (
                              <div
                                key={platform}
                                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5 min-w-0"
                              >
                                <p className="text-xs font-semibold text-slate-800">
                                  {platform}
                                </p>

                                {!profile || matchingAccounts.length === 0 ? (
                                  allowManual ? (
                                    renderManualInput()
                                  ) : (
                                    <p className="text-xs text-slate-500">
                                      Belum ada akun {platform} terdaftar.
                                    </p>
                                  )
                                ) : (
                                  <div className="space-y-2 min-w-0">
                                    {matchingAccounts.map((acc) => {
                                      const isSelected =
                                        !isManualSelected &&
                                        selectedVal?.username === acc.username &&
                                        (selectedVal?.accountUrl ?? '') ===
                                          (acc.accountUrl ?? '');

                                      return (
                                        <label
                                          key={acc.id}
                                          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-800 cursor-pointer min-w-0"
                                        >
                                          <input
                                            type="radio"
                                            name={`social-${q.id}-${platform}`}
                                            checked={isSelected}
                                            onChange={() => {
                                              clearFieldError(q.id);
                                              setManualSocialModes((prev) => ({
                                                ...prev,
                                                [q.id]: {
                                                  ...(prev[q.id] ?? {}),
                                                  [platform]: false,
                                                },
                                              }));
                                              setAnswers((prev) => {
                                                const prevObj =
                                                  typeof prev[q.id] === 'object' &&
                                                  prev[q.id] !== null &&
                                                  !Array.isArray(prev[q.id])
                                                    ? (prev[q.id] as SocialMediaAnswer)
                                                    : {};
                                                return {
                                                  ...prev,
                                                  [q.id]: {
                                                    ...prevObj,
                                                    [platform]: {
                                                      platform,
                                                      username: acc.username,
                                                      accountUrl:
                                                        acc.accountUrl ||
                                                        buildSocialAccountUrl(platform, acc.username),
                                                      followersCount: acc.followersCount ?? null,
                                                    },
                                                  },
                                                };
                                              });
                                            }}
                                            className="shrink-0 text-brand-600 focus:ring-brand-600"
                                          />
                                          <span className="font-medium break-words">@{acc.username}</span>
                                          {acc.followersCount !== null &&
                                            acc.followersCount !== undefined && (
                                              <span className="text-xs text-slate-500 tabular-nums">
                                                · {formatFollowersCount(acc.followersCount)} followers
                                              </span>
                                            )}
                                          {acc.accountUrl && (
                                            <span className="text-xs text-slate-500 truncate max-w-full sm:max-w-[200px]">
                                              ({acc.accountUrl})
                                            </span>
                                          )}
                                        </label>
                                      );
                                    })}

                                    {allowManual && (
                                      <div className="space-y-2">
                                        <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                                          <input
                                            type="radio"
                                            name={`social-${q.id}-${platform}`}
                                            checked={isManualSelected}
                                            onChange={() =>
                                              updateManualUsername(manualUsername)
                                            }
                                            className="text-brand-600 focus:ring-brand-600"
                                          />
                                          <span>Input manual</span>
                                        </label>
                                        {isManualSelected && renderManualInput()}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })()}

                  {q.type === 'upload_file' && q.uploadSettings && (() => {
                    const isMultiUpload = Boolean(q.uploadSettings.allowMultiple);
                    const maxFiles = Math.min(10, Math.max(2, q.uploadSettings.maxFiles ?? 5));
                    const existingMulti = existingMultiFileAnswers[q.id] ?? [];
                    const pendingMulti = pendingMultiFiles[q.id] ?? [];
                    const totalMultiCount = existingMulti.length + pendingMulti.length;

                    return (
                      <div className="space-y-2 min-w-0">
                        {q.uploadSettings.isSensitive && (
                          <div className="flex items-start gap-2 px-3 py-2 bg-amber-50/80 border border-amber-200 rounded-lg text-xs text-amber-900 min-w-0">
                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span className="min-w-0 break-words">
                              Sensitif content dienkripsi dan hanya dapat dilihat oleh pemilik formulir.
                            </span>
                          </div>
                        )}

                        {isMultiUpload ? (
                          <div className="space-y-2 min-w-0">
                            {existingMulti.map((fileAns, idx) => (
                              <div
                                key={`existing-${idx}-${fileAns.fileName}`}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg min-w-0"
                              >
                                <div className="min-w-0 flex-1">
                                  {isSensitiveFileAnswer(fileAns) ? (
                                    <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700 min-w-0 max-w-full">
                                      <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span className="truncate min-w-0">
                                        Sensitif content tersimpan · {fileAns.fileName}
                                      </span>
                                    </span>
                                  ) : (
                                    <a
                                      href={fileAns.downloadURL}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 min-w-0 max-w-full"
                                    >
                                      <span className="truncate min-w-0">{fileAns.fileName}</span>
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                    </a>
                                  )}
                                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                                    {formatFileSize(fileAns.fileSize)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMultiExistingFile(q.id, idx)}
                                  aria-label="Hapus file tersimpan"
                                  className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ))}

                            {pendingMulti.map((file, idx) => (
                              <div
                                key={`pending-${idx}-${file.name}`}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg min-w-0"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-medium text-slate-900 truncate">
                                    {file.name}
                                  </p>
                                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                                    {formatFileSize(file.size)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMultiPendingFile(q.id, idx)}
                                  aria-label="Hapus file terpilih"
                                  className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ))}

                            {totalMultiCount < maxFiles && (
                              <label className="w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-dashed border-slate-300 hover:border-brand-400 rounded-lg bg-slate-50 cursor-pointer transition-colors">
                                <div className="flex items-start sm:items-center gap-3 text-xs text-slate-600 min-w-0">
                                  <FileUp className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
                                  <span className="min-w-0 break-words">
                                    Tambah file ({totalMultiCount}/{maxFiles} file ·{' '}
                                    {q.uploadSettings.acceptedTypes
                                      .map((t) => UPLOAD_CATEGORY_LABELS[t])
                                      .join(', ')}{' '}
                                    · Maks {q.uploadSettings.maxSizeMB} MB/file)
                                  </span>
                                </div>
                                <span className="text-xs font-medium text-brand-600 shrink-0">
                                  Pilih File
                                </span>
                                <input
                                  type="file"
                                  multiple
                                  className="hidden"
                                  accept={getAcceptAttribute(q.uploadSettings)}
                                  onChange={(e) => {
                                    handleMultiFilesAdd(q, e.target.files);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        ) : selectedFile ? (
                          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {selectedFile.name}
                              </p>
                              <p className="text-xs text-slate-500 font-mono tabular-nums">
                                {formatFileSize(selectedFile.size)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveFile(q.id)}
                              aria-label="Hapus file terpilih"
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : existingFileAnswers[q.id] ? (
                          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                            <div className="min-w-0 flex-1">
                              {isSensitiveFileAnswer(existingFileAnswers[q.id]) ? (
                                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700 min-w-0 max-w-full">
                                  <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span className="truncate min-w-0">
                                    Sensitif content tersimpan · {existingFileAnswers[q.id].fileName}
                                  </span>
                                </span>
                              ) : (
                                <a
                                  href={existingFileAnswers[q.id].downloadURL}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 min-w-0 max-w-full"
                                >
                                  <span className="truncate min-w-0">
                                    {existingFileAnswers[q.id].fileName}
                                  </span>
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                </a>
                              )}
                              <p className="text-xs text-slate-500 font-mono tabular-nums">
                                {formatFileSize(existingFileAnswers[q.id].fileSize)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveExistingFile(q.id)}
                              aria-label="Ganti atau hapus file sebelumnya"
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <label className="w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-dashed border-slate-300 hover:border-brand-400 rounded-lg bg-slate-50 cursor-pointer transition-colors">
                            <div className="flex items-start sm:items-center gap-3 text-xs text-slate-600 min-w-0">
                              <FileUp className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
                              <span className="min-w-0 break-words">
                                Pilih file ({q.uploadSettings.acceptedTypes
                                  .map((t) => UPLOAD_CATEGORY_LABELS[t])
                                  .join(', ')}{' '}
                                · Maks {q.uploadSettings.maxSizeMB} MB)
                              </span>
                            </div>
                            <span className="text-xs font-medium text-brand-600 shrink-0">
                              Pilih File
                            </span>
                            <input
                              type="file"
                              className="hidden"
                              accept={getAcceptAttribute(q.uploadSettings)}
                              onChange={(e) => {
                                handleFileChange(q, e.target.files?.[0] ?? null);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        )}
                      </div>
                    );
                  })()}

                  {errorMsg && (
                    <p role="alert" className="text-xs text-red-600">
                      {errorMsg}
                    </p>
                  )}
                </div>
              );
              };

              const { leadingItems, sections } = groupItemsBySection(
                activePage?.items ?? stageQuestionsSource,
                `fill-s${safeStageIndex}-p${safePageIndex}`,
              );

              if (isStagedForm && stageAccess?.isLocked) {
                const recommendedIdx = stageProgressSummary?.recommendedStageIndex ?? 0;
                const canJumpRecommended =
                  recommendedIdx !== safeStageIndex &&
                  !stageStepMetas[recommendedIdx]?.locked;
                return (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-slate-900">
                        {activeStage?.title || 'Halaman Terkunci'}
                      </h2>
                      <p className="text-sm text-slate-600">{stageAccess.message}</p>
                    </div>
                    {canJumpRecommended && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveStageIndex(recommendedIdx);
                          setCurrentPageIndex(0);
                          setSubmitError(null);
                        }}
                        className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                      >
                        Buka {stages[recommendedIdx]?.title ?? `Halaman ${recommendedIdx + 1}`}
                      </button>
                    )}
                  </div>
                );
              }

              const isStageFieldsReadOnly = Boolean(isStagedForm && stageAccess?.isReadOnly);
              const singlePageSubheaderTitle =
                !isStagedForm && !isMultiPageForm
                  ? (activeStage?.firstVisualPage?.title?.trim() ||
                      form.firstPageSettings?.title?.trim() ||
                      '')
                  : '';
              const singlePageSubheaderDesc =
                !isStagedForm && !isMultiPageForm
                  ? (activeStage?.firstVisualPage?.description?.trim() ||
                      form.firstPageSettings?.description?.trim() ||
                      '')
                  : '';
              const showSinglePageSubheader = Boolean(
                !isStagedForm &&
                  !isMultiPageForm &&
                  ((singlePageSubheaderTitle && singlePageSubheaderTitle !== 'Halaman 1') ||
                    singlePageSubheaderDesc),
              );

              return (
                <>
                  {isMultiPageForm && (
                    <PageStepNavigator
                      pages={formPageMetas}
                      currentPageIndex={safePageIndex}
                      allowStepClick
                      onSelectPage={(idx) => {
                        if (idx <= safePageIndex) {
                          setSubmitError(null);
                          setCurrentPageIndex(idx);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                    />
                  )}
                  {showSinglePageSubheader && (
                    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-1">
                      {singlePageSubheaderTitle && (
                        <h2 className="text-sm sm:text-base font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                          {singlePageSubheaderTitle}
                        </h2>
                      )}
                      {singlePageSubheaderDesc && (
                        <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed break-words [overflow-wrap:anywhere]">
                          <LinkifiedText text={singlePageSubheaderDesc} />
                        </p>
                      )}
                    </div>
                  )}
                  <fieldset
                    disabled={isStageFieldsReadOnly}
                    className={`min-w-0 [min-inline-size:0] w-full max-w-full space-y-4 ${isStageFieldsReadOnly ? 'opacity-90' : ''}`}
                  >
                    {leadingItems.map((q) => renderFillQuestionItem(q))}
                    {sections.map((group) => {
                      const requiredCount = group.items.filter(
                        (item) => item.required,
                      ).length;
                      const hasError = group.items.some((item) =>
                        Boolean(fieldErrors[item.id]),
                      );
                      return (
                        <SectionGroupDisplay
                          key={group.sectionKey}
                          title={group.section.title}
                          description={group.section.description}
                          settings={group.section.sectionSettings}
                          itemCount={group.items.length}
                          requiredCount={requiredCount}
                          hasError={hasError}
                          errorTriggerCount={errorTriggerCount}
                        >
                          {group.items.map((item) => renderFillQuestionItem(item))}
                        </SectionGroupDisplay>
                      );
                    })}
                  </fieldset>
                </>
              );
            })()}

            {/* Take Item Card (Standalone, Live) */}
            {activeStageTakeItemListId &&
              isLastFormPage &&
              !(isStagedForm && stageAccess?.isLocked) && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-brand-600">
                    <Layers className="w-3.5 h-3.5" />
                    <span>Item</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {takeItemList?.title || activeStageTakeItemListTitle || 'Item'}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {availableTakeCount}/{takeItems.length} tersedia
                    {myTakenCount > 0 ? ` · ${myTakenCount} Anda ambil` : ''}
                  </p>
                </div>

                <Link
                  to={`/take/${activeStageTakeItemListId}?returnTo=${encodeURIComponent(
                    isStagedForm && activeStage
                      ? `/f/${form.id}?stage=${encodeURIComponent(activeStage.stageId)}`
                      : `/f/${form.id}`,
                  )}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors shrink-0 self-start sm:self-auto whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Item
                </Link>
              </div>
            )}

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {!(isStagedForm && stageAccess?.isLocked) && (() => {
              const nextPageBtnLabel =
                safePageIndex === 0
                  ? activeStage?.firstVisualPage?.nextButtonLabel?.trim() ||
                    form.firstPageSettings?.nextButtonLabel?.trim() ||
                    'Berikutnya'
                  : activePage?.breakItem?.pageBreakSettings?.nextButtonLabel?.trim() ||
                    'Berikutnya';

              return (
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                {!isFirstFormPage ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handlePrevPage}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Sebelumnya
                  </button>
                ) : (
                  <div />
                )}

                {!isLastFormPage ? (
                  <div className="flex flex-wrap items-center justify-end gap-3 ml-auto">
                    {isCurrentPageSkippable && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isCurrentPageMarkedSkip}
                          onChange={() => handleToggleSkipPage(activePageSkipKey)}
                          className="w-4 h-4 accent-brand-600 rounded border-slate-300 cursor-pointer"
                        />
                        <span>Lewati halaman ini di pengisian berikutnya</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={handleNextPage}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {nextPageBtnLabel}
                    </button>
                  </div>
                ) : isStagedForm && stageAccess?.isReadOnly ? (() => {
                  const nextIdx = safeStageIndex + 1;
                  const nextUnlocked =
                    nextIdx < stages.length && !stageStepMetas[nextIdx]?.locked;
                  if (!nextUnlocked) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStageIndex(nextIdx);
                        setCurrentPageIndex(0);
                        setSubmitError(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer sm:whitespace-nowrap text-center"
                    >
                      Lanjut ke {stages[nextIdx]?.title ?? `Halaman ${nextIdx + 1}`}
                    </button>
                  );
                })() : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer sm:whitespace-nowrap text-center"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    {submitting
                      ? 'Mengirim...'
                      : isStagedForm
                        ? stageAccess?.canRevise
                          ? `Kirim Ulang Revisi ${activeStage?.title ?? ''}`.trim()
                          : activeStage?.nextButtonLabel || `Kirim ${activeStage?.title ?? 'Halaman'}`
                        : revisionTarget
                          ? 'Kirim Ulang Revisi'
                          : activeStage?.nextButtonLabel || 'Kirim Formulir'}
                  </button>
                )}
              </div>
              );
            })()}
          </form>
        )}
      </main>

      {targetModalMode && form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => {
              if (!targetSaving && !targetCancelling) setTargetModalMode(null);
            }}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveTarget}
            className="relative z-10 bg-white rounded-2xl shadow-xl max-w-md w-full border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                {targetModalMode === 'create'
                  ? 'Tetapkan Target Pengisian'
                  : 'Edit Target Pengisian'}
              </h2>
              <button
                type="button"
                disabled={targetSaving || targetCancelling}
                onClick={() => setTargetModalMode(null)}
                aria-label="Tutup modal target"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {form.submissionTargetDescription && (
                <p className="text-xs text-slate-600 whitespace-pre-line">
                  {form.submissionTargetDescription}
                </p>
              )}

              {targetModalMode === 'edit' && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p>
                    <strong>Peringatan:</strong> Mengubah target secara manual akan dicatat pada riwayat dan mengirim notifikasi peringatan.
                    {activeStageTakeItemListId
                      ? ` Perubahan manual tidak menambah atau melepas item yang Anda ambil (saat ini: ${myTakenCount} item).`
                      : ''}
                  </p>
                </div>
              )}

              {targetModalMode === 'create' && activeStageTakeItemListId && (
                <div className="flex items-start justify-between gap-3 p-3 rounded-lg bg-brand-50/60 border border-brand-200 text-xs text-slate-700">
                  <p>
                    Anda juga dapat langsung klik <strong>Ambil</strong> pada daftar item agar target dibuat dan bertambah otomatis (+1 per item).
                  </p>
                  <Link
                    to={`/take/${activeStageTakeItemListId}?returnTo=${encodeURIComponent(
                      isStagedForm && activeStage
                        ? `/f/${form.id}?stage=${encodeURIComponent(activeStage.stageId)}`
                        : `/f/${form.id}`,
                    )}`}
                    onClick={() => setTargetModalMode(null)}
                    className="font-semibold text-brand-700 hover:text-brand-800 whitespace-nowrap shrink-0"
                  >
                    Buka Item &rarr;
                  </Link>
                </div>
              )}

              <div>
                <label
                  htmlFor="submission-target-qty"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Jumlah Target Pengisian
                </label>
                <input
                  id="submission-target-qty"
                  type="number"
                  required
                  min={
                    targetModalMode === 'edit' && activeTarget
                      ? Math.max(1, activeTarget.completedQuantity)
                      : 1
                  }
                  max={100000}
                  step={1}
                  value={targetQtyInput}
                  onChange={(e) => {
                    setTargetQtyInput(e.target.value);
                    if (targetError) setTargetError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 font-mono tabular-nums"
                />
                {targetModalMode === 'edit' && activeTarget && (
                  <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                    Sudah tercatat: {activeTarget.completedQuantity}
                    {activeStageTakeItemListId ? ` · Item diambil: ${myTakenCount}` : ''}
                  </p>
                )}
              </div>

              {(form.submissionTargetDeadlineEnabled ||
                activeTarget?.deadlineAt ||
                form.submissionTargetFixedDeadlineAt) && (
                <div className="flex items-center justify-between gap-3 py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <span className="font-medium text-slate-700">
                    Deadline
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {activeTarget?.deadlineAt || form.submissionTargetFixedDeadlineAt
                      ? formatIndonesianDateTime(
                          activeTarget?.deadlineAt ?? form.submissionTargetFixedDeadlineAt,
                        )
                      : 'Belum ditentukan'}
                  </span>
                </div>
              )}

              {targetModalMode === 'edit' && activeTarget?.wasEverOverdue && (
                <p className="text-xs text-amber-700">
                  Target ini pernah melewati deadline; status tetap Overdue hingga target terpenuhi.
                </p>
              )}

              {targetError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {targetError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              {targetModalMode === 'edit' &&
              activeTarget &&
              activeTarget.completedQuantity === 0 ? (
                confirmCancelTarget ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={targetSaving || targetCancelling}
                      onClick={() => void handleCancelTarget()}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {targetCancelling ? 'Membatalkan...' : 'Ya, Batalkan'}
                    </button>
                    <button
                      type="button"
                      disabled={targetSaving || targetCancelling}
                      onClick={() => setConfirmCancelTarget(false)}
                      className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={targetSaving || targetCancelling}
                    onClick={() => setConfirmCancelTarget(true)}
                    className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                  >
                    Batalkan Target
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={targetSaving || targetCancelling}
                  onClick={() => setTargetModalMode(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={targetSaving || targetCancelling}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {targetSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan Target
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
