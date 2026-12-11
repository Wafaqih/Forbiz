import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Lock,
  MessageCircle,
  Search,
  Table2,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { ApprovementReviewModal } from '@/src/features/live-sheet/ApprovementReviewModal';
import { CustomConditionModal } from '@/src/features/live-sheet/CustomConditionModal';
import {
  LiveSheetSummaryCard,
  type SummaryCrossFilter,
} from '@/src/features/live-sheet/LiveSheetSummaryCard';
import { SubmissionInspectorModal } from '@/src/features/live-sheet/SubmissionInspectorModal';
import { SubmissionTargetStatusView } from '@/src/features/live-sheet/SubmissionTargetStatusView';
import { TakeItemStatusView } from '@/src/features/live-sheet/TakeItemStatusView';
import {
  subscribeBatchGroup,
  subscribeForm,
  subscribeFormQuestions,
} from '@/src/services/formBuilderService';
import {
  buildDynamicSheetColumns,
  doesSubmissionMatchSummaryRow,
  exportBatchGroupToExcel,
  exportSubmissionsToCsv,
  formatAnswerAsText,
  isConsentAnswer,
  isMetricsRowAnswer,
  isSensitiveFileObject,
  isSocialMediaAnswer,
  isTeamChoiceAnswer,
  isUploadedFileAnswer,
  isUploadedFileAnswerArray,
  type ApprovalStatusResolver,
} from '@/src/services/liveSheetService';
import { SocialAccountConfirmModal } from '@/src/components/SocialAccountConfirmModal';
import {
  applySharedSubmissionsCustomCondition,
  bulkUpdateSharedSubmissionApproval,
  getSharedLiveSheetInfo,
  registerSharedLiveSheetViewer,
  resolveShareAccessMode,
  subscribeSharedFormSubmissions,
  subscribeSharedLiveSheetStatus,
  updateSharedSubmissionApproval,
  type LiveSheetShare,
} from '@/src/services/liveSheetShareService';
import type {
  ApprovalStatus,
  BatchGroup,
  FormQuestion,
  FormSummary,
  SubmissionRecord,
} from '@/src/types/form';
import { formatFollowersCount } from '@/src/types/socialMedia';
import {
  APPROVAL_STATUS_META,
  formatApprovalActionLabel,
  normalizeApprovalStatus,
} from '@/src/utils/approvement';
import {
  CUSTOM_CONDITION_UNASSIGNED_KEY,
  getCustomConditionToneMeta,
} from '@/src/utils/customCondition';
import { formatIndonesianDateTime } from '@/src/utils/date';
import {
  buildWhatsAppUrl,
  formatDateAnswer,
  formatMetricsRowAsText,
  formatNumberValue,
  formatWhatsAppDisplay,
} from '@/src/utils/formFieldUtils';
import {
  computeStageProgressSummary,
  extractFormStages,
} from '@/src/utils/stageWorkflow';

type SortField = 'submittedAt' | 'userName';
type SortDirection = 'asc' | 'desc';

const ROWS_PER_PAGE = 100;
const MAX_BULK_APPROVAL_BATCH = 500;
const EMPTY_SUBMISSIONS: SubmissionRecord[] = [];

export function SharedLiveSheetPage() {
  const { shareToken } = useParams<{ shareToken: string }>();
  const { authStatus } = useAuth();

  const [shareState, setShareState] = useState<
    { kind: 'loading' } | { kind: 'revoked' } | { kind: 'ok'; share: LiveSheetShare }
  >({ kind: 'loading' });
  const [status, setStatus] = useState<'loading' | 'active' | 'revoked'>('loading');
  const [shareRootId, setShareRootId] = useState<string | null>(null);
  const [formTitleFallback, setFormTitleFallback] = useState('');

  const [batchGroup, setBatchGroup] = useState<BatchGroup | null>(null);
  const [batchGroupReady, setBatchGroupReady] = useState(false);
  const [selectedBatchFormId, setSelectedBatchFormId] = useState<string | null>(null);

  const [form, setForm] = useState<FormSummary | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [dataReady, setDataReady] = useState(false);

  const [activeTab, setActiveTab] = useState<'responses' | 'take_item' | 'targets'>('responses');
  const [activeStageKey, setActiveStageKey] = useState<'overview' | string>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'all' | ApprovalStatus>('all');
  const [conditionFilter, setConditionFilter] = useState<'all' | string>('all');
  const [sortField, setSortField] = useState<SortField>('submittedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [showSummaryPanel, setShowSummaryPanel] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [summaryFilter, setSummaryFilter] = useState<SummaryCrossFilter | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [showAllRows, setShowAllRows] = useState(false);
  const [selectedSubmission, setSelectedSubmission] =
    useState<SubmissionRecord | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    submission: SubmissionRecord;
    stageId?: string;
    stageTitle?: string;
  } | null>(null);
  const [selectedReviewIds, setSelectedReviewIds] = useState<string[]>([]);
  const [bulkReviewOpen, setBulkReviewOpen] = useState(false);
  const [bulkReviewFeedback, setBulkReviewFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [conditionModalOpen, setConditionModalOpen] = useState(false);
  const [conditionBulkOpen, setConditionBulkOpen] = useState(false);
  const [conditionTarget, setConditionTarget] = useState<SubmissionRecord | null>(
    null,
  );
  const [conditionSaving, setConditionSaving] = useState(false);
  const [conditionError, setConditionError] = useState<string | null>(null);
  const [confirmSocial, setConfirmSocial] = useState<{
    platform: string;
    username: string;
    accountUrl: string;
  } | null>(null);
  const [exportingGroup, setExportingGroup] = useState(false);

  const batchTabListRef = useRef<HTMLDivElement | null>(null);
  const batchTabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const headerReviewCheckboxRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!shareToken) {
      setShareState({ kind: 'revoked' });
      return;
    }

    let active = true;
    let unsubStatus: (() => void) | undefined;
    setShareState({ kind: 'loading' });
    setBatchGroup(null);
    setBatchGroupReady(false);
    setSelectedBatchFormId(null);
    setDataReady(false);
    setSummaryFilter(null);

    const init = async () => {
      try {
        const info = await getSharedLiveSheetInfo(shareToken);
        if (!active) return;

        if (info.state !== 'ok') {
          setShareState({ kind: 'revoked' });
          return;
        }

        setShareState({ kind: 'ok', share: info.share });

        unsubStatus = subscribeSharedLiveSheetStatus(
          shareToken,
          () => {
            if (active) setShareState({ kind: 'revoked' });
          },
          (updatedShare) => {
            if (active) setShareState({ kind: 'ok', share: updatedShare });
          },
        );
      } catch {
        if (active) setShareState({ kind: 'revoked' });
      }
    };

    void init();
    return () => {
      active = false;
      unsubStatus?.();
    };
  }, [shareToken]);

  const accessMode =
    shareState.kind === 'ok'
      ? resolveShareAccessMode(shareState.share.accessMode)
      : 'public';
  const isClientMode = accessMode === 'client';
  const isPartnerMode = accessMode === 'partner';
  const partnerNeedsAuth = isPartnerMode && authStatus !== 'authenticated';

  useEffect(() => {
    if (shareState.kind === 'loading') {
      setStatus('loading');
      return;
    }

    if (shareState.kind === 'revoked') {
      setStatus('revoked');
      return;
    }

    const { share } = shareState;
    setShareRootId(share.formId);
    setFormTitleFallback(share.formTitle);
    setStatus('active');
  }, [shareState]);

  useEffect(() => {
    if (
      status === 'active' &&
      isPartnerMode &&
      authStatus === 'authenticated' &&
      shareState.kind === 'ok'
    ) {
      void registerSharedLiveSheetViewer(shareState.share, '').catch(() => {
        // Non-blocking viewer registration
      });
    }
  }, [authStatus, isPartnerMode, shareState, status]);

  useEffect(() => {
    if (status !== 'active' || !shareRootId || partnerNeedsAuth) return;

    setBatchGroupReady(false);
    const unsubGroup = subscribeBatchGroup(
      shareRootId,
      (nextGroup) => {
        setBatchGroup(nextGroup);
        setBatchGroupReady(true);
      },
      () => {
        setBatchGroup(null);
        setBatchGroupReady(true);
      },
      shareToken,
    );

    return () => {
      unsubGroup();
    };
  }, [partnerNeedsAuth, shareRootId, shareToken, status]);

  const batches = useMemo(() => batchGroup?.items ?? [], [batchGroup]);
  const hasMultipleBatches = batches.length > 1;

  const activeFormId = useMemo(() => {
    if (!shareRootId) return null;
    if (batches.length > 0) {
      if (
        selectedBatchFormId &&
        batches.some((b) => b.formId === selectedBatchFormId)
      ) {
        return selectedBatchFormId;
      }
      return batches[0].formId;
    }
    return shareRootId;
  }, [batches, selectedBatchFormId, shareRootId]);

  useEffect(() => {
    if (status !== 'active' || !batchGroupReady || !shareToken || partnerNeedsAuth) {
      return;
    }

    if (!activeFormId) {
      setForm(null);
      setQuestions([]);
      setSubmissions([]);
      setDataReady(true);
      return;
    }

    setDataReady(false);
    setSelectedSubmission(null);
    setReviewTarget(null);
    setConditionModalOpen(false);
    setConditionBulkOpen(false);
    setConditionTarget(null);
    setConditionError(null);
    setActiveStageKey('overview');
    setApprovalFilter('all');
    setConditionFilter('all');
    let questionsReady = false;
    let submissionsReady = false;
    const checkReady = () => {
      if (questionsReady && submissionsReady) setDataReady(true);
    };

    const handleDenied = () => {
      setStatus((prev) => (prev === 'active' ? 'revoked' : prev));
    };

    const unsubForm = subscribeForm(
      activeFormId,
      (nextForm) => {
        setForm(nextForm);
      },
      handleDenied,
      shareToken,
    );

    const unsubQuestions = subscribeFormQuestions(
      activeFormId,
      (nextQuestions) => {
        setQuestions(nextQuestions);
        questionsReady = true;
        checkReady();
      },
      handleDenied,
      shareToken,
    );

    const unsubSubmissions = subscribeSharedFormSubmissions(
      shareToken,
      activeFormId,
      (nextSubmissions) => {
        setSubmissions(nextSubmissions);
        submissionsReady = true;
        checkReady();
      },
      handleDenied,
    );

    return () => {
      unsubForm();
      unsubQuestions();
      unsubSubmissions();
    };
  }, [accessMode, activeFormId, batchGroupReady, partnerNeedsAuth, shareToken, status]);

  const canViewTargetsTab = Boolean(isPartnerMode && form?.submissionTargetEnabled);

  useEffect(() => {
    if (
      (!form?.takeItemListId && activeTab === 'take_item') ||
      (!canViewTargetsTab && activeTab === 'targets')
    ) {
      setActiveTab('responses');
    }
  }, [activeTab, canViewTargetsTab, form?.takeItemListId]);

  useEffect(() => {
    if (!hasMultipleBatches || !activeFormId) return;
    const container = batchTabListRef.current;
    const activeButton = batchTabButtonRefs.current[activeFormId];
    if (!container || !activeButton) return;

    const containerRect = container.getBoundingClientRect();
    const buttonRect = activeButton.getBoundingClientRect();

    if (buttonRect.left < containerRect.left) {
      container.scrollBy({
        left: buttonRect.left - containerRect.left - 12,
        behavior: 'smooth',
      });
    } else if (buttonRect.right > containerRect.right) {
      container.scrollBy({
        left: buttonRect.right - containerRect.right + 12,
        behavior: 'smooth',
      });
    }
  }, [activeFormId, hasMultipleBatches, batches.length]);

  const teamChoiceQuestionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const q of questions) {
      if (q.type === 'choice_team') ids.add(q.id);
    }
    for (const sub of submissions) {
      for (const snap of sub.questionSnapshots ?? []) {
        if (snap.type === 'choice_team') ids.add(snap.id);
      }
      for (const [key, val] of Object.entries(sub.answers ?? {})) {
        if (isTeamChoiceAnswer(val)) ids.add(key);
      }
    }
    return ids;
  }, [questions, submissions]);

  const visibleQuestions = useMemo(
    () =>
      isClientMode
        ? questions.filter((q) => q.type !== 'choice_team')
        : questions,
    [isClientMode, questions],
  );

  const visibleSubmissions = useMemo(() => {
    if (!isClientMode) return submissions;
    return submissions.map((sub) => {
      const nextAnswers: typeof sub.answers = {};
      for (const [key, val] of Object.entries(sub.answers ?? {})) {
        if (teamChoiceQuestionIds.has(key) || isTeamChoiceAnswer(val)) continue;
        nextAnswers[key] = val;
      }
      return {
        ...sub,
        answers: nextAnswers,
        questionSnapshots: (sub.questionSnapshots ?? []).filter(
          (snap) => snap.type !== 'choice_team',
        ),
      };
    });
  }, [isClientMode, submissions, teamChoiceQuestionIds]);

  const stages = useMemo(
    () => extractFormStages(form, visibleQuestions),
    [form, visibleQuestions],
  );
  const isStagedForm = stages.length > 1;

  useEffect(() => {
    if (
      activeStageKey !== 'overview' &&
      !stages.some((st) => st.stageId === activeStageKey)
    ) {
      setActiveStageKey('overview');
    }
  }, [activeStageKey, stages]);

  const activeStage = useMemo(
    () =>
      isStagedForm && activeStageKey !== 'overview'
        ? stages.find((st) => st.stageId === activeStageKey) ?? null
        : null,
    [activeStageKey, isStagedForm, stages],
  );

  const columns = useMemo(() => {
    if (activeStage) {
      const stageScopedSubs = visibleSubmissions.map((sub) => ({
        ...sub,
        questionSnapshots: sub.stageStates?.[activeStage.stageId]?.questionSnapshots ?? [],
      }));
      return buildDynamicSheetColumns(activeStage.inputQuestions, stageScopedSubs);
    }
    return buildDynamicSheetColumns(visibleQuestions, visibleSubmissions);
  }, [activeStage, visibleQuestions, visibleSubmissions]);

  const hasApprovementColumn = useMemo(() => {
    if (activeStage) {
      return (
        Boolean(activeStage.approvementEnabled) ||
        visibleSubmissions.some((s) => {
          const st = s.stageStates?.[activeStage.stageId];
          return Boolean(st && st.approvalStatus !== 'pending');
        })
      );
    }
    return (
      Boolean(form?.approvementEnabled) ||
      (isStagedForm && stages.some((st) => st.approvementEnabled)) ||
      visibleSubmissions.some(
        (s) => Boolean(s.approvalStatus) && s.approvalStatus !== 'pending',
      )
    );
  }, [activeStage, form?.approvementEnabled, isStagedForm, stages, visibleSubmissions]);

  const canReview = useMemo(() => {
    if (!(isClientMode || isPartnerMode)) return false;
    if (activeStage) {
      return Boolean(
        activeStage.approvementEnabled &&
          activeStage.approvementRoles.includes(accessMode),
      );
    }
    if (isStagedForm) return false;
    return Boolean(
      form?.approvementEnabled && form.approvementRoles?.includes(accessMode),
    );
  }, [
    accessMode,
    activeStage,
    form?.approvementEnabled,
    form?.approvementRoles,
    isClientMode,
    isPartnerMode,
    isStagedForm,
  ]);

  useEffect(() => {
    setSummaryFilter(null);
  }, [activeFormId, activeStageKey]);

  const getSummaryApprovalStatus = useCallback<ApprovalStatusResolver>(
    (sub) => {
      if (activeStage) {
        const st = sub.stageStates?.[activeStage.stageId];
        return st ? st.approvalStatus : null;
      }
      return sub.approvalStatus;
    },
    [activeStage],
  );

  const customConditions = useMemo(
    () => form?.customConditions ?? [],
    [form?.customConditions],
  );

  const customConditionMap = useMemo(
    () => new Map(customConditions.map((cond) => [cond.id, cond])),
    [customConditions],
  );

  const hasCustomConditions = useMemo(
    () =>
      customConditions.length > 0 ||
      visibleSubmissions.some((sub) => Boolean(sub.customConditionId)),
    [customConditions.length, visibleSubmissions],
  );

  useEffect(() => {
    if (
      conditionFilter !== 'all' &&
      conditionFilter !== CUSTOM_CONDITION_UNASSIGNED_KEY &&
      !customConditions.some((c) => c.id === conditionFilter) &&
      !visibleSubmissions.some((s) => s.customConditionId === conditionFilter)
    ) {
      setConditionFilter('all');
    }
  }, [conditionFilter, customConditions, visibleSubmissions]);

  const baseFilteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const byStatus =
      hasApprovementColumn && approvalFilter !== 'all'
        ? visibleSubmissions.filter((sub) => {
            if (activeStage) {
              const st = sub.stageStates?.[activeStage.stageId];
              if (!st) return false;
              return normalizeApprovalStatus(st.approvalStatus) === approvalFilter;
            }
            return normalizeApprovalStatus(sub.approvalStatus) === approvalFilter;
          })
        : visibleSubmissions;

    const byCondition =
      conditionFilter === 'all'
        ? byStatus
        : conditionFilter === CUSTOM_CONDITION_UNASSIGNED_KEY
          ? byStatus.filter((sub) => !sub.customConditionId)
          : byStatus.filter((sub) => sub.customConditionId === conditionFilter);

    const filtered = q
      ? byCondition.filter((sub) => {
          if (sub.userName.toLowerCase().includes(q)) return true;
          if (
            sub.customConditionLabel?.toLowerCase().includes(q) ||
            sub.customConditionNote?.toLowerCase().includes(q)
          ) {
            return true;
          }
          return columns.some((col) =>
            formatAnswerAsText(sub.answers?.[col.id], col.question)
              .toLowerCase()
              .includes(q),
          );
        })
      : [...byCondition];

    filtered.sort((a, b) => {
      if (sortField === 'userName') {
        const cmp = a.userName.localeCompare(b.userName, 'id');
        return sortDirection === 'asc' ? cmp : -cmp;
      }
      if (activeStage) {
        const aState = a.stageStates?.[activeStage.stageId];
        const bState = b.stageStates?.[activeStage.stageId];
        const aSubmitted = Boolean(aState?.status === 'submitted');
        const bSubmitted = Boolean(bState?.status === 'submitted');
        if (aSubmitted !== bSubmitted) return aSubmitted ? -1 : 1;
        const aTime = aState?.submittedAt ? Date.parse(aState.submittedAt) || 0 : 0;
        const bTime = bState?.submittedAt ? Date.parse(bState.submittedAt) || 0 : 0;
        return sortDirection === 'asc' ? aTime - bTime : bTime - aTime;
      }
      const aTime = a.submittedAt?.toMillis?.() ?? 0;
      const bTime = b.submittedAt?.toMillis?.() ?? 0;
      return sortDirection === 'asc' ? aTime - bTime : bTime - aTime;
    });

    return filtered;
  }, [
    activeStage,
    approvalFilter,
    columns,
    conditionFilter,
    hasApprovementColumn,
    searchQuery,
    sortDirection,
    sortField,
    visibleSubmissions,
  ]);

  const filteredAndSorted = useMemo(() => {
    if (!summaryFilter) return baseFilteredAndSorted;
    const summaryQuestion =
      columns.find((col) => col.id === summaryFilter.groupBy)?.question ??
      (activeStage ? activeStage.inputQuestions : visibleQuestions).find(
        (q) => q.id === summaryFilter.groupBy,
      );
    return baseFilteredAndSorted.filter((sub) =>
      doesSubmissionMatchSummaryRow(
        sub,
        summaryFilter.groupBy,
        summaryFilter.rowKey,
        summaryQuestion,
        getSummaryApprovalStatus,
      ),
    );
  }, [
    activeStage,
    baseFilteredAndSorted,
    columns,
    getSummaryApprovalStatus,
    summaryFilter,
    visibleQuestions,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeFormId,
    activeStageKey,
    approvalFilter,
    conditionFilter,
    searchQuery,
    sortDirection,
    sortField,
    summaryFilter,
  ]);

  const hasMoreThanPage = filteredAndSorted.length > ROWS_PER_PAGE;
  const isPaginated = !showAllRows && hasMoreThanPage;
  const totalPages = isPaginated
    ? Math.max(1, Math.ceil(filteredAndSorted.length / ROWS_PER_PAGE))
    : 1;
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = isPaginated ? (safePage - 1) * ROWS_PER_PAGE : 0;
  const paginatedRows = useMemo(
    () =>
      isPaginated
        ? filteredAndSorted.slice(pageStartIndex, pageStartIndex + ROWS_PER_PAGE)
        : filteredAndSorted,
    [filteredAndSorted, isPaginated, pageStartIndex],
  );

  const canApplyCustomCondition = Boolean(
    (isClientMode || isPartnerMode) && hasCustomConditions,
  );
  const canSelectRows = canReview || canApplyCustomCondition;

  const isRowReviewable = useCallback(
    (sub: SubmissionRecord) => {
      if (!canReview) return false;
      if (activeStage) {
        return sub.stageStates?.[activeStage.stageId]?.status === 'submitted';
      }
      return true;
    },
    [activeStage, canReview],
  );

  const reviewableFilteredIds = useMemo(
    () => filteredAndSorted.filter(isRowReviewable).map((sub) => sub.id),
    [filteredAndSorted, isRowReviewable],
  );

  const reviewablePageIds = useMemo(
    () => paginatedRows.filter(isRowReviewable).map((sub) => sub.id),
    [isRowReviewable, paginatedRows],
  );

  const selectableFilteredIds = useMemo(
    () =>
      canApplyCustomCondition
        ? filteredAndSorted.map((sub) => sub.id)
        : reviewableFilteredIds,
    [canApplyCustomCondition, filteredAndSorted, reviewableFilteredIds],
  );

  const selectablePageIds = useMemo(
    () =>
      canApplyCustomCondition
        ? paginatedRows.map((sub) => sub.id)
        : reviewablePageIds,
    [canApplyCustomCondition, paginatedRows, reviewablePageIds],
  );

  const selectedReviewSet = useMemo(
    () => new Set(selectedReviewIds),
    [selectedReviewIds],
  );

  const selectedRowSubmissions = useMemo(
    () =>
      visibleSubmissions.filter(
        (sub) =>
          selectedReviewSet.has(sub.id) &&
          (canApplyCustomCondition || isRowReviewable(sub)),
      ),
    [canApplyCustomCondition, isRowReviewable, selectedReviewSet, visibleSubmissions],
  );

  const selectedBulkSubmissions = useMemo(
    () => selectedRowSubmissions.filter(isRowReviewable),
    [isRowReviewable, selectedRowSubmissions],
  );

  const allPageRowsSelected =
    selectablePageIds.length > 0 &&
    selectablePageIds.every((id) => selectedReviewSet.has(id));
  const somePageRowsSelected =
    !allPageRowsSelected &&
    selectablePageIds.some((id) => selectedReviewSet.has(id));

  useEffect(() => {
    if (headerReviewCheckboxRef.current) {
      headerReviewCheckboxRef.current.indeterminate = somePageRowsSelected;
    }
  }, [somePageRowsSelected]);

  useEffect(() => {
    setSelectedReviewIds([]);
    setBulkReviewOpen(false);
    setBulkReviewFeedback(null);
    setConditionModalOpen(false);
    setConditionBulkOpen(false);
    setConditionTarget(null);
    setConditionError(null);
    setShowAllRows(false);
  }, [activeFormId, activeStageKey]);

  useEffect(() => {
    const allowed = new Set(selectableFilteredIds);
    setSelectedReviewIds((prev) => {
      const next = prev.filter((id) => allowed.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectableFilteredIds]);

  const handleToggleReviewSelection = (submissionId: string) => {
    setBulkReviewFeedback(null);
    setSelectedReviewIds((prev) => {
      if (prev.includes(submissionId)) {
        return prev.filter((id) => id !== submissionId);
      }
      if (prev.length >= MAX_BULK_APPROVAL_BATCH) {
        setBulkReviewFeedback({
          type: 'error',
          message: `Maksimal ${MAX_BULK_APPROVAL_BATCH} respons dapat dipilih sekaligus.`,
        });
        return prev;
      }
      return [...prev, submissionId];
    });
  };

  const handleTogglePageReviewSelection = () => {
    if (selectablePageIds.length === 0) return;
    setBulkReviewFeedback(null);
    setSelectedReviewIds((prev) => {
      const prevSet = new Set(prev);
      const selectedOnPage = selectablePageIds.filter((id) => prevSet.has(id));
      const reachedBatchCap =
        selectablePageIds.length > MAX_BULK_APPROVAL_BATCH &&
        selectedOnPage.length >= MAX_BULK_APPROVAL_BATCH;
      if (selectedOnPage.length === selectablePageIds.length || reachedBatchCap) {
        const pageSet = new Set(selectablePageIds);
        return prev.filter((id) => !pageSet.has(id));
      }
      const next = [...prev];
      for (const id of selectablePageIds) {
        if (next.length >= MAX_BULK_APPROVAL_BATCH) break;
        if (!prevSet.has(id)) {
          next.push(id);
          prevSet.add(id);
        }
      }
      return next;
    });
  };

  const handleSelectAllFilteredForReview = () => {
    setBulkReviewFeedback(null);
    setSelectedReviewIds(selectableFilteredIds.slice(0, MAX_BULK_APPROVAL_BATCH));
  };

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'userName' ? 'asc' : 'desc');
    }
  };

  const handleSubmitReview = async (
    decision: 'approved' | 'revision' | 'rejected',
    note: string,
    stageId?: string,
  ) => {
    if (!shareToken || reviewSaving) return;

    if (bulkReviewOpen) {
      if (selectedBulkSubmissions.length === 0) {
        setBulkReviewOpen(false);
        return;
      }
      setReviewSaving(true);
      setReviewError(null);
      setBulkReviewFeedback(null);
      try {
        const targetStageId = stageId ?? activeStage?.stageId;
        const result = await bulkUpdateSharedSubmissionApproval(shareToken, {
          submissionIds: selectedBulkSubmissions.map((item) => item.id),
          decision,
          note,
          ...(targetStageId ? { stageId: targetStageId } : {}),
        });
        if (result.updated.length > 0) {
          const updatedMap = new Map(
            result.updated.map((item) => [item.id, item]),
          );
          setSubmissions((prev) =>
            prev.map((item) => updatedMap.get(item.id) ?? item),
          );
          setSelectedSubmission((prev) =>
            prev ? (updatedMap.get(prev.id) ?? prev) : null,
          );
        }

        if (result.failed.length === 0) {
          setBulkReviewOpen(false);
          setSelectedReviewIds([]);
          setBulkReviewFeedback({
            type: 'success',
            message: `${result.updated.length} respons berhasil diperbarui.`,
          });
        } else if (result.updated.length > 0) {
          setBulkReviewOpen(false);
          setSelectedReviewIds(result.failed.map((item) => item.submissionId));
          setBulkReviewFeedback({
            type: 'error',
            message: `${result.updated.length} respons berhasil diperbarui, ${result.failed.length} gagal: ${result.failed[0].message}`,
          });
        } else {
          setReviewError(
            result.failed[0]?.message ||
              'Gagal memperbarui status Review & Approval massal.',
          );
        }
      } catch (error) {
        setReviewError(
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui status Review & Approval massal.',
        );
      } finally {
        setReviewSaving(false);
      }
      return;
    }

    if (!reviewTarget) return;
    setReviewSaving(true);
    setReviewError(null);
    try {
      const updated = await updateSharedSubmissionApproval(
        shareToken,
        reviewTarget.submission.id,
        {
          decision,
          note,
          ...(stageId ?? reviewTarget.stageId
            ? { stageId: stageId ?? reviewTarget.stageId }
            : {}),
        },
      );
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setSelectedSubmission((prev) =>
        prev?.id === updated.id ? updated : prev,
      );
      setReviewTarget(null);
    } catch (error) {
      setReviewError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status Review & Approval.',
      );
    } finally {
      setReviewSaving(false);
    }
  };

  const handleApplyCustomCondition = async (input: {
    conditionId: string | null;
    note: string;
  }) => {
    if (!shareToken || !canApplyCustomCondition || conditionSaving) return;
    const targetIds = conditionBulkOpen
      ? selectedRowSubmissions.map((item) => item.id)
      : conditionTarget
        ? [conditionTarget.id]
        : [];
    if (targetIds.length === 0) {
      setConditionModalOpen(false);
      return;
    }

    setConditionSaving(true);
    setConditionError(null);
    try {
      const updated = await applySharedSubmissionsCustomCondition(shareToken, {
        submissionIds: targetIds,
        conditionId: input.conditionId,
        note: input.note,
      });
      const updatedMap = new Map(updated.map((item) => [item.id, item]));
      setSubmissions((prev) =>
        prev.map((item) => updatedMap.get(item.id) ?? item),
      );
      setSelectedSubmission((prev) =>
        prev ? (updatedMap.get(prev.id) ?? prev) : null,
      );

      if (conditionBulkOpen) {
        setSelectedReviewIds([]);
        setBulkReviewFeedback({
          type: 'success',
          message: input.conditionId
            ? `${updated.length} respons berhasil ditandai kondisinya.`
            : `Penanda kondisi pada ${updated.length} respons berhasil dihapus.`,
        });
      }
      setConditionModalOpen(false);
      setConditionBulkOpen(false);
      setConditionTarget(null);
    } catch (error) {
      setConditionError(
        error instanceof Error
          ? error.message
          : 'Gagal menerapkan kondisi kustom.',
      );
      throw error;
    } finally {
      setConditionSaving(false);
    }
  };

  const isLoggedIn = authStatus === 'authenticated';
  const partnerAuthLoading = isPartnerMode && authStatus === 'loading';

  return (
    <div className="min-h-screen fb-finance-canvas">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center shrink-0"
          >
            <img
              src="/assets/logo/Forbuz-logo-new.png"
              alt="Forbuz"
              className="h-7 w-auto object-contain"
            />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center justify-center min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-50/90 hover:bg-slate-100 border border-slate-200/80 rounded-xl transition-colors whitespace-nowrap"
          >
            {isLoggedIn ? 'Ke Dashboard' : 'Masuk'}
          </Link>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8">
        {status === 'loading' ||
        partnerAuthLoading ||
        (status === 'active' && !partnerNeedsAuth && !batchGroupReady) ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 fb-panel-enter">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
            <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
          </div>
        ) : status === 'revoked' ? (
          <div className="fb-finance-surface border border-slate-200/80 rounded-2xl p-8 text-center max-w-md mx-auto fb-panel-enter">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto mb-4">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Tautan Live Sheet Tidak Aktif
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Tautan tidak ditemukan atau sudah dinonaktifkan oleh pemilik formulir.
            </p>
            <Link
              to="/"
              className="inline-flex items-center justify-center min-h-10 mt-6 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors"
            >
              {isLoggedIn ? 'Kembali ke Dashboard' : 'Masuk ke Forbuz'}
            </Link>
          </div>
        ) : partnerNeedsAuth ? (
          <div className="max-w-md mx-auto py-4 fb-panel-enter">
            <AuthFormCard reason="Masuk ke Forbuz untuk mengakses Live Sheet Partner." />
          </div>
        ) : (
          <div className="space-y-5 sm:space-y-6 fb-panel-enter">
            <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200/80">
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-brand-100 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0 shadow-xs">
                  <Table2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                    {batchGroup?.title || (form?.title ?? formTitleFallback)}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                    <span className="font-sans font-medium text-slate-600">
                      {isPartnerMode
                        ? 'Akses Partner'
                        : isClientMode
                          ? 'Akses Klien'
                          : 'Pemantauan Realtime (Hanya Baca)'}
                    </span>
                    {dataReady && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {typeof form?.responseLimit === 'number' && form.responseLimit >= 1
                            ? `${submissions.length}/${form.responseLimit} respons`
                            : `${submissions.length} respons`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {(isClientMode || isPartnerMode) && (
                <button
                  type="button"
                  disabled={
                    hasMultipleBatches
                      ? exportingGroup || !dataReady
                      : !dataReady || filteredAndSorted.length === 0
                  }
                  onClick={async () => {
                    if (hasMultipleBatches && batches.length > 0) {
                      setExportingGroup(true);
                      try {
                        await exportBatchGroupToExcel(
                          batchGroup?.title || form?.title || formTitleFallback,
                          batches,
                          shareToken,
                          isClientMode,
                        );
                      } catch (err) {
                        console.error('Gagal mengekspor grup sheet:', err);
                      } finally {
                        setExportingGroup(false);
                      }
                    } else {
                      const baseTitle = form?.title ?? formTitleFallback;
                      if (activeStage) {
                        const exportRows = filteredAndSorted.map((sub) => {
                          const stState = sub.stageStates?.[activeStage.stageId];
                          return {
                            ...sub,
                            submittedAt: (stState?.submittedAt ?? null) as unknown as SubmissionRecord['submittedAt'],
                            approvementEnabled: activeStage.approvementEnabled,
                            approvalStatus: stState?.approvalStatus ?? 'pending',
                            approvalByRole: stState?.approvalByRole ?? null,
                            approvalByName: stState?.approvalByName ?? null,
                            approvalNote: stState?.approvalNote ?? '',
                          };
                        });
                        exportSubmissionsToCsv(
                          `${baseTitle}-${activeStage.title}`,
                          columns,
                          exportRows,
                          {
                            includeApprovement: hasApprovementColumn,
                            includeCustomConditions: hasCustomConditions,
                          },
                        );
                      } else {
                        exportSubmissionsToCsv(baseTitle, columns, filteredAndSorted, {
                          includeApprovement: hasApprovementColumn,
                          includeCustomConditions: hasCustomConditions,
                        });
                      }
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {exportingGroup ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {hasMultipleBatches
                    ? exportingGroup
                      ? 'Mengekspor...'
                      : 'Export Group Sheet (.xlsx)'
                    : 'Export CSV'}
                </button>
              )}
            </header>

            {hasMultipleBatches && (
              <div
                ref={batchTabListRef}
                role="tablist"
                aria-label="Pilih Sheet Live Sheet"
                className="inline-flex max-w-full items-center gap-1 p-1 bg-slate-100/90 border border-slate-200/80 rounded-xl overflow-x-auto max-md:[scrollbar-width:none] max-md:[-ms-overflow-style:none] max-md:[&::-webkit-scrollbar]:hidden"
              >
                {batches.map((b) => {
                  const isSelected = activeFormId === b.formId;
                  return (
                    <button
                      key={b.formId}
                      ref={(el) => {
                        batchTabButtonRefs.current[b.formId] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedBatchFormId(b.formId)}
                      className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-white text-brand-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {b.title || `Sheet ${b.batchNumber}`}
                    </button>
                  );
                })}
              </div>
            )}

            {!dataReady ? (
              <div className="fb-finance-surface border border-slate-200/80 rounded-2xl py-16 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
                <p className="text-sm text-slate-600">Memuat Live Sheet...</p>
              </div>
            ) : (
              <>
                {(form?.takeItemListId || canViewTargetsTab) && (
                  <div
                    role="tablist"
                    aria-label="Tampilan Live Sheet"
                    className="inline-flex max-w-full items-center gap-1 p-1 bg-slate-100/90 border border-slate-200/80 rounded-xl overflow-x-auto max-md:[scrollbar-width:none] max-md:[-ms-overflow-style:none] max-md:[&::-webkit-scrollbar]:hidden"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'responses'}
                      onClick={() => setActiveTab('responses')}
                      className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        activeTab === 'responses'
                          ? 'bg-white text-brand-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Respons Formulir
                    </button>
                    {form?.takeItemListId && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'take_item'}
                        onClick={() => setActiveTab('take_item')}
                        className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                          activeTab === 'take_item'
                            ? 'bg-white text-brand-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Status Item
                      </button>
                    )}
                    {canViewTargetsTab && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'targets'}
                        onClick={() => setActiveTab('targets')}
                        className={`shrink-0 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                          activeTab === 'targets'
                            ? 'bg-white text-brand-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Target Responden
                      </button>
                    )}
                  </div>
                )}

                {form?.takeItemListId && activeTab === 'take_item' ? (
                  <TakeItemStatusView listId={form.takeItemListId} shareToken={shareToken} />
                ) : canViewTargetsTab && form && activeTab === 'targets' ? (
                  <SubmissionTargetStatusView formId={form.id} shareToken={shareToken} />
                ) : (
                  <>
                  {isStagedForm && (
                    <div
                      role="tablist"
                      aria-label="Halaman Pengiriman Formulir"
                      className="flex items-center gap-2 overflow-x-auto pb-1 max-md:[scrollbar-width:none] max-md:[-ms-overflow-style:none] max-md:[&::-webkit-scrollbar]:hidden"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeStageKey === 'overview'}
                        onClick={() => setActiveStageKey('overview')}
                        className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border transition-all cursor-pointer whitespace-nowrap ${
                          activeStageKey === 'overview'
                            ? 'bg-brand-50 text-brand-700 border-brand-200 shadow-xs font-semibold'
                            : 'bg-white/95 text-slate-600 border-slate-200/80 hover:text-slate-900 hover:bg-white'
                        }`}
                      >
                        <span>Ringkasan Peserta</span>
                        <span className="text-[11px] font-mono tabular-nums opacity-75">
                          {visibleSubmissions.length}
                        </span>
                      </button>
                      {stages.map((st, idx) => {
                        const isSelected = activeStageKey === st.stageId;
                        const submittedCount = visibleSubmissions.filter(
                          (sub) => sub.stageStates?.[st.stageId]?.status === 'submitted',
                        ).length;
                        return (
                          <button
                            key={st.stageId}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => setActiveStageKey(st.stageId)}
                            className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border transition-all cursor-pointer whitespace-nowrap ${
                              isSelected
                                ? 'bg-brand-50 text-brand-700 border-brand-200 shadow-xs font-semibold'
                                : 'bg-white/95 text-slate-600 border-slate-200/80 hover:text-slate-900 hover:bg-white'
                            }`}
                          >
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              H{idx + 1}
                            </span>
                            <span>{st.title}</span>
                            <span className="text-[11px] font-mono tabular-nums opacity-75">
                              {submittedCount}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                <div
                  className={
                    showSummaryPanel && baseFilteredAndSorted.length > 0
                      ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_348px] xl:grid-cols-[minmax(0,1fr)_368px] gap-5 items-start'
                      : ''
                  }
                >
                  <div className="fb-finance-surface border border-slate-200/80 rounded-2xl overflow-hidden min-w-0">
                    <div className="p-4 sm:px-5 border-b border-slate-200/80 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                          <div className="relative flex-1 max-w-sm">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="search"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder="Cari nama pengirim atau jawaban..."
                              aria-label="Cari respons"
                              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all"
                            />
                          </div>

                          {hasApprovementColumn && (
                            <select
                              value={approvalFilter}
                              onChange={(e) =>
                                setApprovalFilter(e.target.value as 'all' | ApprovalStatus)
                              }
                              aria-label="Filter status review & approval"
                              className="px-3.5 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer"
                            >
                              <option value="all">Semua Status</option>
                              <option value="pending">Menunggu Review</option>
                              <option value="approved">Disetujui</option>
                              <option value="revision">Perlu Revisi</option>
                              <option value="rejected">Ditolak</option>
                            </select>
                          )}

                          {hasCustomConditions && (
                            <select
                              value={conditionFilter}
                              onChange={(e) => setConditionFilter(e.target.value)}
                              aria-label="Filter kondisi kustom"
                              className="px-3.5 py-2 text-sm text-slate-900 bg-slate-50/90 border border-slate-200/90 rounded-xl focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition-all cursor-pointer"
                            >
                              <option value="all">Semua Kondisi</option>
                              <option value={CUSTOM_CONDITION_UNASSIGNED_KEY}>
                                Belum Ditandai
                              </option>
                              {customConditions.map((cond) => (
                                <option key={cond.id} value={cond.id}>
                                  {cond.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100/80 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                            {filteredAndSorted.length} dari {submissions.length}
                          </span>

                          {hasMoreThanPage && (
                            <div
                              role="group"
                              aria-label="Jumlah baris ditampilkan"
                              className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/80 shrink-0"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAllRows(false);
                                  setCurrentPage(1);
                                }}
                                aria-pressed={!showAllRows}
                                className={`min-h-8 px-2.5 py-1 text-xs font-medium rounded-[10px] transition-colors cursor-pointer whitespace-nowrap ${
                                  !showAllRows
                                    ? 'bg-white text-brand-700 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                100 baris
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAllRows(true);
                                  setCurrentPage(1);
                                }}
                                aria-pressed={showAllRows}
                                className={`min-h-8 px-2.5 py-1 text-xs font-medium rounded-[10px] transition-colors cursor-pointer whitespace-nowrap ${
                                  showAllRows
                                    ? 'bg-white text-brand-700 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Semua
                              </button>
                            </div>
                          )}

                          {baseFilteredAndSorted.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowSummaryPanel((prev) => !prev)}
                              aria-expanded={showSummaryPanel}
                              className={`inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                showSummaryPanel
                                  ? 'bg-brand-50 text-brand-700 border-brand-200 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50'
                              }`}
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                              <span>Ringkasan &amp; Grafik</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {summaryFilter && (
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-brand-50/80 border border-brand-200/80 text-xs">
                          <span className="text-brand-900 truncate">
                            Filter Ringkasan ({summaryFilter.groupLabel}):{' '}
                            <span className="font-semibold">{summaryFilter.rowLabel}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setSummaryFilter(null)}
                            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-900 shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      )}

                      {bulkReviewFeedback && (
                        <div
                          role={bulkReviewFeedback.type === 'error' ? 'alert' : 'status'}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
                            bulkReviewFeedback.type === 'success'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-red-50 border-red-200 text-red-700'
                          }`}
                        >
                          <span className="font-medium">{bulkReviewFeedback.message}</span>
                          <button
                            type="button"
                            onClick={() => setBulkReviewFeedback(null)}
                            aria-label="Tutup notifikasi review massal"
                            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {canSelectRows && selectedRowSubmissions.length > 0 && (
                      <div className="px-4 sm:px-5 py-3 bg-brand-50/85 border-b border-brand-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-semibold text-brand-900">
                            {selectedRowSubmissions.length} respons dipilih
                          </span>
                          {selectableFilteredIds.length > selectedRowSubmissions.length &&
                            selectedRowSubmissions.length < MAX_BULK_APPROVAL_BATCH && (
                            <button
                              type="button"
                              onClick={handleSelectAllFilteredForReview}
                              className="font-semibold text-brand-700 hover:text-brand-900 underline underline-offset-2 cursor-pointer"
                            >
                              Pilih semua terfilter (
                              {Math.min(selectableFilteredIds.length, MAX_BULK_APPROVAL_BATCH)})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedReviewIds([])}
                            className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal pilih
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                          {canApplyCustomCondition && (
                            <button
                              type="button"
                              onClick={() => {
                                setConditionError(null);
                                setConditionTarget(null);
                                setConditionBulkOpen(true);
                                setConditionModalOpen(true);
                              }}
                              className={`inline-flex items-center justify-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap ${
                                canReview && selectedBulkSubmissions.length > 0
                                  ? 'text-brand-700 bg-white border border-brand-200 hover:bg-brand-50'
                                  : 'text-white bg-brand-600 hover:bg-brand-700'
                              }`}
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>Tandai Kondisi ({selectedRowSubmissions.length})</span>
                            </button>
                          )}

                          {canReview && selectedBulkSubmissions.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTarget(null);
                                setReviewError(null);
                                setBulkReviewOpen(true);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>Review Massal ({selectedBulkSubmissions.length})</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {submissions.length === 0 ? (
                      <div className="py-16 px-6 text-center max-w-md mx-auto">
                        <div className="w-11 h-11 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center mx-auto mb-3">
                          <Table2 className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          Belum ada respons masuk
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          Respons baru akan tampil otomatis di halaman ini secara realtime.
                        </p>
                      </div>
                    ) : filteredAndSorted.length === 0 ? (
                      <div className="py-12 px-6 text-center space-y-3">
                        <p className="text-sm text-slate-500">
                          Tidak ada respons yang cocok dengan filter saat ini.
                        </p>
                        {summaryFilter && (
                          <button
                            type="button"
                            onClick={() => setSummaryFilter(null)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer"
                          >
                            Hapus filter ringkasan
                          </button>
                        )}
                      </div>
                    ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold text-slate-600">
                              {canSelectRows && (
                                <th className="py-3 pl-4 pr-2 w-10 text-center whitespace-nowrap">
                                  <input
                                    ref={headerReviewCheckboxRef}
                                    type="checkbox"
                                    checked={allPageRowsSelected}
                                    disabled={selectablePageIds.length === 0}
                                    onChange={handleTogglePageReviewSelection}
                                    aria-label="Pilih semua respons di halaman ini"
                                    className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed align-middle"
                                  />
                                </th>
                              )}
                              <th className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSort('userName')}
                                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                                >
                                  <span>Nama Pengguna</span>
                                  {sortField === 'userName' &&
                                    (sortDirection === 'asc' ? (
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    ) : (
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    ))}
                                </button>
                              </th>
                              <th className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSort('submittedAt')}
                                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                                >
                                  <span>
                                    {activeStage
                                      ? 'Waktu Kirim Halaman'
                                      : isStagedForm
                                        ? 'Mulai Mengisi'
                                        : 'Waktu Pengiriman'}
                                  </span>
                                  {sortField === 'submittedAt' &&
                                    (sortDirection === 'asc' ? (
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    ) : (
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    ))}
                                </button>
                              </th>
                              {isStagedForm && !activeStage ? (
                                <>
                                  <th className="py-3 px-4 whitespace-nowrap">Progres</th>
                                  {stages.map((st, idx) => (
                                    <th
                                      key={st.stageId}
                                      className="py-3 px-4 whitespace-nowrap max-w-[180px] truncate"
                                      title={st.title}
                                    >
                                      H{idx + 1}: {st.title}
                                    </th>
                                  ))}
                                </>
                              ) : (
                                columns.map((col) => (
                                  <th
                                    key={col.id}
                                    className="py-3 px-4 whitespace-nowrap max-w-[220px] truncate"
                                    title={
                                      col.isArchived ? `${col.title} (Versi Lama)` : col.title
                                    }
                                  >
                                    {col.title}
                                    {col.isArchived && (
                                      <span className="ml-1 text-slate-400 font-normal">
                                        (Lama)
                                      </span>
                                    )}
                                  </th>
                                ))
                              )}
                              {hasApprovementColumn && (
                                <th className="py-3 px-4 whitespace-nowrap">
                                  Status Review &amp; Approval
                                </th>
                              )}
                              {hasCustomConditions && (
                                <th className="py-3 px-4 whitespace-nowrap">
                                  Kondisi
                                </th>
                              )}
                              <th className="py-3 px-4 text-right whitespace-nowrap">
                                {canReview ? 'Aksi' : 'Detail'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {paginatedRows.map((sub) => {
                              const isOverviewMode = isStagedForm && !activeStage;
                              const stageState = activeStage
                                ? sub.stageStates?.[activeStage.stageId] ?? null
                                : null;
                              const progress = isOverviewMode
                                ? computeStageProgressSummary(stages, sub.stageStates)
                                : null;
                              const canReviewRow = activeStage
                                ? canReview && stageState?.status === 'submitted'
                                : canReview;
                              const canSelectRow = canApplyCustomCondition || canReviewRow;
                              const isRowSelected =
                                canSelectRow && selectedReviewSet.has(sub.id);
                              const activeConditionDef = sub.customConditionId
                                ? customConditionMap.get(sub.customConditionId)
                                : undefined;
                              const rowConditionMeta = sub.customConditionId
                                ? getCustomConditionToneMeta(
                                    activeConditionDef?.tone ?? sub.customConditionTone,
                                  )
                                : null;

                              return (
                                <tr
                                  key={sub.id}
                                  className={`transition-colors align-top ${
                                    isRowSelected
                                      ? 'bg-brand-50/50 hover:bg-brand-50/75'
                                      : rowConditionMeta
                                        ? rowConditionMeta.rowTintClass
                                        : 'hover:bg-slate-50/80'
                                  }`}
                                >
                                  {canSelectRows && (
                                    <td
                                      className={`py-3 pl-3.5 pr-2 text-center whitespace-nowrap border-l-4 ${
                                        rowConditionMeta
                                          ? rowConditionMeta.rowAccentBorderClass
                                          : 'border-l-transparent'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isRowSelected}
                                        disabled={!canSelectRow}
                                        onChange={() => handleToggleReviewSelection(sub.id)}
                                        title={
                                          canSelectRow
                                            ? `Pilih ${sub.userName}`
                                            : 'Peserta belum mengirim halaman ini'
                                        }
                                        aria-label={`Pilih respons ${sub.userName}`}
                                        className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed align-middle"
                                      />
                                    </td>
                                  )}
                                  <td
                                    className={`py-3 px-4 font-medium text-slate-900 whitespace-nowrap ${
                                      !canSelectRows
                                        ? `border-l-4 ${
                                            rowConditionMeta
                                              ? rowConditionMeta.rowAccentBorderClass
                                              : 'border-l-transparent'
                                          }`
                                        : ''
                                    }`}
                                  >
                                    {sub.userName}
                                  </td>
                                  <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                                    {activeStage
                                      ? stageState?.submittedAt
                                        ? formatIndonesianDateTime(stageState.submittedAt)
                                        : 'Belum mengisi'
                                      : formatIndonesianDateTime(sub.submittedAt)}
                                  </td>
                                  {isOverviewMode && progress ? (
                                    <>
                                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                        {progress.submittedCount}/{progress.totalStages} halaman
                                      </td>
                                      {stages.map((st) => {
                                        const stState = sub.stageStates?.[st.stageId];
                                        if (!stState) {
                                          return (
                                            <td key={st.stageId} className="py-3 px-4 whitespace-nowrap">
                                              <span className="text-xs text-slate-400">Belum</span>
                                            </td>
                                          );
                                        }
                                        const stNorm = normalizeApprovalStatus(stState.approvalStatus);
                                        const stMeta = APPROVAL_STATUS_META[stNorm];
                                        return (
                                          <td key={st.stageId} className="py-3 px-4 whitespace-nowrap">
                                            <button
                                              type="button"
                                              onClick={() => setActiveStageKey(st.stageId)}
                                              className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-md cursor-pointer ${
                                                st.approvementEnabled || stNorm !== 'pending'
                                                  ? stMeta.badgeClass
                                                  : 'bg-brand-50 text-brand-700 border-brand-200'
                                              }`}
                                            >
                                              {st.approvementEnabled || stNorm !== 'pending'
                                                ? stMeta.shortLabel
                                                : 'Terkirim'}
                                            </button>
                                          </td>
                                        );
                                      })}
                                    </>
                                  ) : (
                                    columns.map((col) => {
                                      const val = sub.answers?.[col.id];
                                      const renderFileCell = (
                                        fileItem: { fileName: string; downloadURL: string; isSensitive?: boolean; locked?: boolean },
                                      ) =>
                                        isSensitiveFileObject(fileItem) ? (
                                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                            <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                            <span>Sensitif Content · Hanya Owner</span>
                                          </span>
                                        ) : (
                                          <a
                                            href={fileItem.downloadURL}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-brand-600 hover:text-brand-700 font-medium truncate max-w-[200px]"
                                          >
                                            <span className="truncate">{fileItem.fileName}</span>
                                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                          </a>
                                        );

                                      return (
                                        <td
                                          key={col.id}
                                          className="py-3 px-4 text-slate-700 max-w-[240px]"
                                        >
                                          {val === undefined ||
                                          val === null ||
                                          val === '' ||
                                          (Array.isArray(val) && val.length === 0) ? (
                                            <span className="text-slate-400">-</span>
                                          ) : isUploadedFileAnswerArray(val) ? (
                                            <div className="flex flex-col items-start gap-1">
                                              {val.map((fileItem, fileIdx) => (
                                                <div key={`${fileItem.fileName}-${fileIdx}`}>
                                                  {renderFileCell(fileItem)}
                                                </div>
                                              ))}
                                            </div>
                                          ) : Array.isArray(val) ? (
                                            <span className="line-clamp-2">
                                              {val.join(', ')}
                                            </span>
                                          ) : isUploadedFileAnswer(val) ? (
                                            renderFileCell(val)
                                          ) : isTeamChoiceAnswer(val) ? (
                                            <span className="line-clamp-2">
                                              {val.teamName}
                                            </span>
                                          ) : isMetricsRowAnswer(val) ? (
                                            <span
                                              className="line-clamp-2 text-xs text-slate-700"
                                              title={formatMetricsRowAsText(
                                                val,
                                                col.question?.metricsSettings,
                                              )}
                                            >
                                              {formatMetricsRowAsText(
                                                val,
                                                col.question?.metricsSettings,
                                              ) || '-'}
                                            </span>
                                          ) : isConsentAnswer(val) ? (
                                            <span
                                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border ${
                                                val.agreed
                                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                                              }`}
                                            >
                                              {val.agreed && <Check className="w-3 h-3" />}
                                              {val.agreed ? 'Disetujui' : 'Tidak dicentang'}
                                            </span>
                                          ) : isSocialMediaAnswer(val) ? (
                                            <div className="space-y-1">
                                              {Object.values(val).map((item, idx) => (
                                                <div key={idx} className="flex items-center gap-1.5 flex-wrap text-xs">
                                                  <span className="font-semibold text-slate-700">{item.platform}:</span>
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
                                                      className="font-medium text-brand-600 hover:text-brand-700 underline cursor-pointer"
                                                    >
                                                      @{item.username}
                                                    </button>
                                                  ) : (
                                                    <span className="text-slate-800">@{item.username}</span>
                                                  )}
                                                  {item.followersCount !== null &&
                                                    item.followersCount !== undefined && (
                                                      <span className="text-slate-500 tabular-nums">
                                                        ({formatFollowersCount(item.followersCount)})
                                                      </span>
                                                    )}
                                                </div>
                                              ))}
                                            </div>
                                          ) : col.question?.type === 'whatsapp' &&
                                            typeof val === 'string' ? (
                                            (() => {
                                              const waUrl = buildWhatsAppUrl(val);
                                              const display =
                                                formatWhatsAppDisplay(val) || val;
                                              return (
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  <span className="font-mono tabular-nums text-xs text-slate-900">
                                                    {display}
                                                  </span>
                                                  {waUrl && (
                                                    <a
                                                      href={waUrl}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors"
                                                    >
                                                      <MessageCircle className="w-3 h-3" />
                                                      <span>Chat WA</span>
                                                    </a>
                                                  )}
                                                </div>
                                              );
                                            })()
                                          ) : col.question?.type === 'number' ? (
                                            <span className="font-mono tabular-nums font-medium text-slate-900">
                                              {formatNumberValue(
                                                val,
                                                col.question.numberSettings,
                                              )}
                                            </span>
                                          ) : col.question?.type === 'date' ? (
                                            <span className="line-clamp-2">
                                              {formatDateAnswer(
                                                val,
                                                col.question.dateSettings,
                                              )}
                                            </span>
                                          ) : (
                                            <span className="line-clamp-2">
                                              {String(val)}
                                            </span>
                                          )}
                                        </td>
                                      );
                                    })
                                  )}
                                  {hasApprovementColumn && (() => {
                                    if (activeStage && !stageState) {
                                      return (
                                        <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                                          -
                                        </td>
                                      );
                                    }
                                    const targetStatus = activeStage
                                      ? stageState?.approvalStatus
                                      : sub.approvalStatus;
                                    const targetRole = activeStage
                                      ? stageState?.approvalByRole
                                      : sub.approvalByRole;
                                    const targetName = activeStage
                                      ? stageState?.approvalByName
                                      : sub.approvalByName;
                                    const targetNote = activeStage
                                      ? stageState?.approvalNote
                                      : sub.approvalNote;
                                    const appStatus = normalizeApprovalStatus(targetStatus);
                                    const meta = APPROVAL_STATUS_META[appStatus];
                                    const actionLabel = formatApprovalActionLabel(
                                      targetStatus,
                                      targetRole,
                                      targetName,
                                    );
                                    return (
                                      <td className="py-3 px-4 max-w-[240px]">
                                        <span
                                          className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-md whitespace-nowrap ${meta.badgeClass}`}
                                        >
                                          {actionLabel}
                                        </span>
                                        {targetNote && (
                                          <p
                                            className="mt-1 text-xs text-slate-500 line-clamp-1"
                                            title={targetNote}
                                          >
                                            {targetNote}
                                          </p>
                                        )}
                                      </td>
                                    );
                                  })()}
                                  {hasCustomConditions && (
                                    <td className="py-3 px-4 max-w-[220px]">
                                      {canApplyCustomCondition ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setConditionError(null);
                                              setConditionBulkOpen(false);
                                              setConditionTarget(sub);
                                              setConditionModalOpen(true);
                                            }}
                                            className="text-left group cursor-pointer focus:outline-none"
                                          >
                                            {sub.customConditionId && rowConditionMeta ? (
                                              <span
                                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded-md whitespace-nowrap ${rowConditionMeta.badgeClass}`}
                                              >
                                                <span
                                                  aria-hidden="true"
                                                  className={`w-1.5 h-1.5 rounded-full ${rowConditionMeta.dotClass}`}
                                                />
                                                <span>
                                                  {activeConditionDef?.label ||
                                                    sub.customConditionLabel ||
                                                    'Kondisi Kustom'}
                                                </span>
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-400 hover:text-brand-600 hover:bg-brand-50/70 rounded-md transition-colors whitespace-nowrap">
                                                <Tag className="w-3 h-3" />
                                                <span>Tandai</span>
                                              </span>
                                            )}
                                          </button>
                                          {sub.customConditionNote && (
                                            <p
                                              className="mt-1 text-xs text-slate-500 line-clamp-1"
                                              title={sub.customConditionNote}
                                            >
                                              {sub.customConditionNote}
                                            </p>
                                          )}
                                        </>
                                      ) : sub.customConditionId && rowConditionMeta ? (
                                        <div>
                                          <span
                                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded-md whitespace-nowrap ${rowConditionMeta.badgeClass}`}
                                          >
                                            <span
                                              aria-hidden="true"
                                              className={`w-1.5 h-1.5 rounded-full ${rowConditionMeta.dotClass}`}
                                            />
                                            <span>
                                              {activeConditionDef?.label ||
                                                sub.customConditionLabel ||
                                                'Kondisi Kustom'}
                                            </span>
                                          </span>
                                          {sub.customConditionNote && (
                                            <p
                                              className="mt-1 text-xs text-slate-500 line-clamp-1"
                                              title={sub.customConditionNote}
                                            >
                                              {sub.customConditionNote}
                                            </p>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-xs text-slate-400">-</span>
                                      )}
                                    </td>
                                  )}
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {canReviewRow && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReviewError(null);
                                            setReviewTarget({
                                              submission: sub,
                                              ...(activeStage
                                                ? {
                                                    stageId: activeStage.stageId,
                                                    stageTitle: activeStage.title,
                                                  }
                                                : {}),
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                        >
                                          <ClipboardCheck className="w-3.5 h-3.5" />
                                          Review
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setSelectedSubmission(sub)}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-brand-600 hover:text-brand-700 hover:bg-brand-50 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        Detail
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {hasMoreThanPage && (
                        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200/80 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <span className="text-slate-600 font-mono tabular-nums">
                            {showAllRows
                              ? `Menampilkan semua ${filteredAndSorted.length} respons`
                              : `Menampilkan ${pageStartIndex + 1}–${pageStartIndex + paginatedRows.length} dari ${filteredAndSorted.length} respons`}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {!showAllRows && totalPages > 1 && (
                              <>
                                <button
                                  type="button"
                                  disabled={safePage <= 1}
                                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                  className="min-h-9 px-3.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                                >
                                  Sebelumnya
                                </button>
                                <span className="px-2 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                                  Hal {safePage} / {totalPages}
                                </span>
                                <button
                                  type="button"
                                  disabled={safePage >= totalPages}
                                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                  className="min-h-9 px-3.5 py-1.5 font-medium text-slate-700 bg-white border border-slate-200/90 rounded-xl hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                                >
                                  Berikutnya
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setShowAllRows((prev) => !prev);
                                setCurrentPage(1);
                              }}
                              className="min-h-9 px-3.5 py-1.5 font-medium text-brand-700 bg-brand-50/80 border border-brand-200/90 rounded-xl hover:bg-brand-100/70 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              {showAllRows
                                ? 'Batasi 100 baris'
                                : `Tampilkan semua (${filteredAndSorted.length})`}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                  {showSummaryPanel && baseFilteredAndSorted.length > 0 && (
                    <aside className="order-first lg:order-last lg:sticky lg:top-6 min-w-0">
                      <LiveSheetSummaryCard
                        submissions={baseFilteredAndSorted}
                        columns={columns}
                        questions={activeStage ? activeStage.inputQuestions : visibleQuestions}
                        hasApprovement={hasApprovementColumn}
                        hasCustomConditions={hasCustomConditions}
                        customConditions={customConditions}
                        getApprovalStatus={getSummaryApprovalStatus}
                        activeFilter={summaryFilter}
                        onSelectFilter={setSummaryFilter}
                        onClose={() => setShowSummaryPanel(false)}
                      />
                    </aside>
                  )}
                </div>
                </>
              )}
            </>
            )}
          </div>
        )}
      </main>

      <SubmissionInspectorModal
        submission={selectedSubmission}
        questions={visibleQuestions}
        stages={isStagedForm ? stages : undefined}
        canReviewStage={(stageId) => {
          if (!(isClientMode || isPartnerMode)) return false;
          const st = stages.find((item) => item.stageId === stageId);
          return Boolean(st?.approvementEnabled && st.approvementRoles.includes(accessMode));
        }}
        onReviewStage={(sub, stageId, stageTitle) => {
          setReviewError(null);
          setReviewTarget({ submission: sub, stageId, stageTitle });
        }}
        onEditCustomCondition={
          canApplyCustomCondition
            ? (sub) => {
                setConditionError(null);
                setConditionBulkOpen(false);
                setConditionTarget(sub);
                setConditionModalOpen(true);
              }
            : undefined
        }
        onClose={() => setSelectedSubmission(null)}
      />

      {canApplyCustomCondition && (
        <CustomConditionModal
          open={conditionModalOpen}
          mode="apply"
          onChangeMode={() => {}}
          allowManage={false}
          conditions={customConditions}
          isBatchGroup={hasMultipleBatches}
          targetSubmission={conditionBulkOpen ? null : conditionTarget}
          bulkSubmissions={
            conditionBulkOpen ? selectedRowSubmissions : EMPTY_SUBMISSIONS
          }
          saving={conditionSaving}
          error={conditionError}
          onApplyCondition={handleApplyCustomCondition}
          onClose={() => {
            setConditionModalOpen(false);
            setConditionBulkOpen(false);
            setConditionTarget(null);
            setConditionError(null);
          }}
        />
      )}

      <ApprovementReviewModal
        submission={bulkReviewOpen ? null : (reviewTarget?.submission ?? null)}
        bulkSubmissions={bulkReviewOpen ? selectedBulkSubmissions : undefined}
        stageId={bulkReviewOpen ? activeStage?.stageId : reviewTarget?.stageId}
        stageTitle={bulkReviewOpen ? activeStage?.title : reviewTarget?.stageTitle}
        existingStageState={
          !bulkReviewOpen && reviewTarget?.stageId
            ? (reviewTarget.submission.stageStates?.[reviewTarget.stageId] ?? null)
            : null
        }
        saving={reviewSaving}
        error={reviewError}
        onClose={() => {
          setReviewTarget(null);
          setBulkReviewOpen(false);
          setReviewError(null);
        }}
        onSubmit={handleSubmitReview}
      />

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
