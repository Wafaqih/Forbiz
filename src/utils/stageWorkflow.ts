import {
  isNonInputQuestionType,
  type ApprovalStatus,
  type ApprovementRole,
  type FirstPageSettings,
  type PageBreakSettings,
  type QuestionSnapshot,
  type StageGateCondition,
  type SubmissionStageState,
} from '../types/form.ts';

function normalizeStageApprovalStatus(raw?: string | null): ApprovalStatus {
  if (raw === 'approved' || raw === 'revision' || raw === 'rejected') {
    return raw;
  }
  return 'pending';
}

function formatStageDateTime(ms: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export interface StageSourceForm {
  title?: string | null;
  approvementEnabled?: boolean | null;
  approvementRoles?: unknown;
  submissionOpenAt?: unknown;
  submissionCloseAt?: unknown;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
  bannerUrl?: string | null;
  firstPageSettings?: FirstPageSettings | null;
}

export interface StageSourceQuestion {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  order: number;
  pageBreakSettings?: PageBreakSettings | Record<string, unknown> | null | unknown;
}

export interface StageFirstVisualPage {
  title: string;
  description: string;
  allowSkipNextTime: boolean;
  nextButtonLabel: string;
}

export interface FormStageDefinition<Q extends StageSourceQuestion = StageSourceQuestion> {
  stageId: string;
  stageIndex: number;
  title: string;
  description: string;
  gateCondition: StageGateCondition;
  approvementEnabled: boolean;
  approvementRoles: ApprovementRole[];
  openAtMs: number | null;
  closeAtMs: number | null;
  nextButtonLabel: string;
  takeItemListId: string | null;
  takeItemListTitle: string | null;
  bannerUrl: string;
  breakQuestion: Q | null;
  questions: Q[];
  inputQuestions: Q[];
  firstVisualPage?: StageFirstVisualPage;
}

export type StageAccessReason =
  | 'ready'
  | 'already_submitted'
  | 'revision_requested'
  | 'rejected_self'
  | 'rejected_previous'
  | 'requires_stage_1'
  | 'waiting_prev_submitted'
  | 'waiting_prev_approved'
  | 'before_open'
  | 'after_close';

export interface StageAccessResult {
  isSubmitted: boolean;
  isLocked: boolean;
  canSubmit: boolean;
  canRevise: boolean;
  isReadOnly: boolean;
  approvalStatus: ApprovalStatus | null;
  reason: StageAccessReason;
  message: string;
}

export interface StageProgressSummary {
  totalStages: number;
  submittedCount: number;
  approvedCount: number;
  pendingReviewCount: number;
  revisionStageIds: string[];
  rejectedStageIds: string[];
  isFullyCompleted: boolean;
  recommendedStageIndex: number;
}

const VALID_ROLES = new Set<ApprovementRole>(['owner', 'partner', 'client']);

function normalizeRoles(raw: unknown): ApprovementRole[] {
  if (!Array.isArray(raw)) return ['owner'];
  const cleaned = raw.filter(
    (r): r is ApprovementRole => typeof r === 'string' && VALID_ROLES.has(r as ApprovementRole),
  );
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : ['owner'];
}

export function toStageTimestampMillis(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof value === 'object') {
    const rec = value as { toMillis?: () => number; toDate?: () => Date };
    if (typeof rec.toMillis === 'function') {
      const ms = rec.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof rec.toDate === 'function') {
      const d = rec.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null;
    }
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function isStageBreakQuestion(q: Pick<StageSourceQuestion, 'type' | 'pageBreakSettings'>): boolean {
  if (q.type !== 'page_break') return false;
  const settings = q.pageBreakSettings as PageBreakSettings | null | undefined;
  return settings?.mode === 'stage';
}

function cleanOptionalId(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export function extractFormStages<Q extends StageSourceQuestion>(
  form: StageSourceForm | null | undefined,
  questions: Q[],
): FormStageDefinition<Q>[] {
  const sorted = [...questions].sort((a, b) => a.order - b.order);
  const globalBannerUrl = typeof form?.bannerUrl === 'string' ? form.bannerUrl : '';
  const fps =
    form?.firstPageSettings && typeof form.firstPageSettings === 'object'
      ? form.firstPageSettings
      : null;

  // Modern explicit per-page configuration path
  if (fps) {
    type RawSlice = { pageIndex: number; breakItem: Q | null; items: Q[] };
    const slices: RawSlice[] = [{ pageIndex: 0, breakItem: null, items: [] }];
    for (const q of sorted) {
      if (q.type === 'page_break') {
        slices.push({ pageIndex: slices.length, breakItem: q, items: [] });
      } else {
        slices[slices.length - 1].items.push(q);
      }
    }

    const stages: FormStageDefinition<Q>[] = [];
    let pendingSlices: RawSlice[] = [];

    for (let i = 0; i < slices.length; i += 1) {
      const slice = slices[i];
      pendingSlices.push(slice);

      const isLastSlice = i === slices.length - 1;
      const isSubmitBoundary =
        isLastSlice ||
        (i === 0
          ? fps.mode === 'stage'
          : (slice.breakItem?.pageBreakSettings as PageBreakSettings | undefined)?.mode ===
            'stage');

      if (!isSubmitBoundary) {
        continue;
      }

      const stageIndex = stages.length;
      const firstSlice = pendingSlices[0];
      const lastSlice = pendingSlices[pendingSlices.length - 1];

      const stageQuestions: Q[] = [...firstSlice.items];
      for (let k = 1; k < pendingSlices.length; k += 1) {
        if (pendingSlices[k].breakItem) {
          stageQuestions.push(pendingSlices[k].breakItem!);
        }
        stageQuestions.push(...pendingSlices[k].items);
      }

      const firstVisualPage: StageFirstVisualPage =
        firstSlice.pageIndex === 0
          ? {
              title: fps.title?.trim() || 'Halaman 1',
              description: typeof fps.description === 'string' ? fps.description : '',
              allowSkipNextTime: slices.length > 1 && fps.mode !== 'stage' ? Boolean(fps.allowSkipNextTime) : false,
              nextButtonLabel: fps.nextButtonLabel?.trim() || 'Berikutnya',
            }
          : (() => {
              const fbPb = (firstSlice.breakItem?.pageBreakSettings ?? {}) as PageBreakSettings;
              return {
                title:
                  firstSlice.breakItem?.title?.trim() ||
                  `Halaman ${firstSlice.pageIndex + 1}`,
                description:
                  typeof firstSlice.breakItem?.description === 'string'
                    ? firstSlice.breakItem.description
                    : '',
                allowSkipNextTime:
                  firstSlice.pageIndex < slices.length - 1 && fbPb.mode !== 'stage'
                    ? Boolean(fbPb.allowSkipNextTime)
                    : false,
                nextButtonLabel: fbPb.nextButtonLabel?.trim() || 'Berikutnya',
              };
            })();

      if (lastSlice.pageIndex === 0) {
        const takeId =
          fps.takeItemListId !== undefined
            ? cleanOptionalId(fps.takeItemListId)
            : cleanOptionalId(form?.takeItemListId);
        const takeTitle = takeId
          ? fps.takeItemListTitle !== undefined
            ? cleanOptionalId(fps.takeItemListTitle)
            : cleanOptionalId(form?.takeItemListTitle)
          : null;
        const customBtn =
          typeof fps.nextButtonLabel === 'string' &&
          fps.nextButtonLabel.trim() &&
          fps.nextButtonLabel.trim() !== 'Berikutnya'
            ? fps.nextButtonLabel.trim()
            : '';

        stages.push({
          stageId: 'stage_1',
          stageIndex,
          title: fps.title?.trim() || 'Halaman 1',
          description: typeof fps.description === 'string' ? fps.description : '',
          gateCondition: 'none',
          approvementEnabled:
            fps.approvementEnabled !== undefined
              ? Boolean(fps.approvementEnabled)
              : Boolean(form?.approvementEnabled),
          approvementRoles:
            fps.approvementRoles !== undefined
              ? normalizeRoles(fps.approvementRoles)
              : normalizeRoles(form?.approvementRoles),
          openAtMs:
            fps.openAt !== undefined
              ? toStageTimestampMillis(fps.openAt)
              : toStageTimestampMillis(form?.submissionOpenAt),
          closeAtMs:
            fps.closeAt !== undefined
              ? toStageTimestampMillis(fps.closeAt)
              : toStageTimestampMillis(form?.submissionCloseAt),
          nextButtonLabel: customBtn || 'Kirim Halaman 1',
          takeItemListId: takeId,
          takeItemListTitle: takeTitle,
          bannerUrl: globalBannerUrl,
          breakQuestion: null,
          questions: stageQuestions,
          inputQuestions: stageQuestions.filter((q) => !isNonInputQuestionType(q.type)),
          firstVisualPage,
        });
      } else {
        const pb = (lastSlice.breakItem?.pageBreakSettings ?? {}) as PageBreakSettings;
        const stageId =
          stageIndex === 0
            ? 'stage_1'
            : typeof pb.stageId === 'string' && pb.stageId.trim()
              ? pb.stageId.trim()
              : lastSlice.breakItem?.id || `stage_${stageIndex + 1}`;
        const gateCondition: StageGateCondition =
          stageIndex === 0
            ? 'none'
            : pb.gateCondition === 'none' ||
                pb.gateCondition === 'submitted' ||
                pb.gateCondition === 'approved'
              ? pb.gateCondition
              : 'approved';
        const takeId = cleanOptionalId(pb.takeItemListId);
        const takeTitle = takeId ? cleanOptionalId(pb.takeItemListTitle) : null;
        const rawLabel =
          typeof pb.nextButtonLabel === 'string' ? pb.nextButtonLabel.trim() : '';
        const customBtn = rawLabel && rawLabel !== 'Berikutnya' ? rawLabel : '';

        stages.push({
          stageId,
          stageIndex,
          title:
            lastSlice.breakItem?.title?.trim() ||
            `Halaman ${lastSlice.pageIndex + 1}`,
          description:
            typeof lastSlice.breakItem?.description === 'string'
              ? lastSlice.breakItem.description
              : '',
          gateCondition,
          approvementEnabled: Boolean(pb.approvementEnabled),
          approvementRoles: normalizeRoles(pb.approvementRoles),
          openAtMs: toStageTimestampMillis(pb.openAt),
          closeAtMs: toStageTimestampMillis(pb.closeAt),
          nextButtonLabel: customBtn || `Kirim Halaman ${lastSlice.pageIndex + 1}`,
          takeItemListId: takeId,
          takeItemListTitle: takeTitle,
          bannerUrl: globalBannerUrl,
          breakQuestion: lastSlice.breakItem,
          questions: stageQuestions,
          inputQuestions: stageQuestions.filter((q) => !isNonInputQuestionType(q.type)),
          firstVisualPage,
        });
      }

      pendingSlices = [];
    }

    if (stages.length === 1) {
      const only = stages[0];
      const hasDefaultStageBtn = /^Kirim Halaman \d+$/.test(only.nextButtonLabel);
      if (!only.nextButtonLabel || hasDefaultStageBtn) {
        only.nextButtonLabel = 'Kirim Formulir';
      }
      if (only.firstVisualPage && slices.length === 1) {
        only.firstVisualPage.nextButtonLabel = only.nextButtonLabel;
      }
    }

    return stages;
  }

  // Legacy path (when firstPageSettings is not yet set on existing forms)
  const stage1Questions: Q[] = [];
  const stages: FormStageDefinition<Q>[] = [
    {
      stageId: 'stage_1',
      stageIndex: 0,
      title: 'Halaman 1',
      description: '',
      gateCondition: 'none',
      approvementEnabled: Boolean(form?.approvementEnabled),
      approvementRoles: normalizeRoles(form?.approvementRoles),
      openAtMs: toStageTimestampMillis(form?.submissionOpenAt),
      closeAtMs: toStageTimestampMillis(form?.submissionCloseAt),
      nextButtonLabel: 'Kirim Halaman 1',
      takeItemListId: cleanOptionalId(form?.takeItemListId),
      takeItemListTitle: cleanOptionalId(form?.takeItemListTitle),
      bannerUrl: globalBannerUrl,
      breakQuestion: null,
      questions: stage1Questions,
      inputQuestions: [],
    },
  ];

  for (const q of sorted) {
    if (isStageBreakQuestion(q)) {
      const settings = (q.pageBreakSettings ?? {}) as PageBreakSettings;
      const nextIndex = stages.length;
      const stageId =
        typeof settings.stageId === 'string' && settings.stageId.trim()
          ? settings.stageId.trim()
          : q.id || `stage_${nextIndex + 1}`;
      const gateCondition: StageGateCondition =
        settings.gateCondition === 'none' ||
        settings.gateCondition === 'submitted' ||
        settings.gateCondition === 'approved'
          ? settings.gateCondition
          : 'approved';
      const takeItemListId = cleanOptionalId(settings.takeItemListId);
      const takeItemListTitle = takeItemListId
        ? cleanOptionalId(settings.takeItemListTitle)
        : null;

      stages.push({
        stageId,
        stageIndex: nextIndex,
        title: q.title?.trim() || `Halaman ${nextIndex + 1}`,
        description: typeof q.description === 'string' ? q.description : '',
        gateCondition,
        approvementEnabled: Boolean(settings.approvementEnabled),
        approvementRoles: normalizeRoles(settings.approvementRoles),
        openAtMs: toStageTimestampMillis(settings.openAt),
        closeAtMs: toStageTimestampMillis(settings.closeAt),
        nextButtonLabel:
          typeof settings.nextButtonLabel === 'string' && settings.nextButtonLabel.trim()
            ? settings.nextButtonLabel.trim()
            : `Kirim Halaman ${nextIndex + 1}`,
        takeItemListId,
        takeItemListTitle,
        bannerUrl: globalBannerUrl,
        breakQuestion: q,
        questions: [],
        inputQuestions: [],
      });
      continue;
    }

    stages[stages.length - 1].questions.push(q);
  }

  for (const stage of stages) {
    stage.inputQuestions = stage.questions.filter((q) => !isNonInputQuestionType(q.type));
  }

  if (stages.length === 1) {
    stages[0].nextButtonLabel = 'Kirim Formulir';
  }

  return stages;
}

export function sanitizeStageStatesRecord(
  raw: unknown,
): Record<string, SubmissionStageState> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, SubmissionStageState> = {};

  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    const stageId =
      typeof rec.stageId === 'string' && rec.stageId.trim()
        ? rec.stageId.trim().slice(0, 64)
        : key.slice(0, 64);
    const stageIndex =
      typeof rec.stageIndex === 'number' && Number.isFinite(rec.stageIndex)
        ? Math.max(0, Math.floor(rec.stageIndex))
        : 0;
    const stageTitle =
      typeof rec.stageTitle === 'string' && rec.stageTitle.trim()
        ? rec.stageTitle.trim().slice(0, 150)
        : `Halaman ${stageIndex + 1}`;
    const approvalStatus = normalizeStageApprovalStatus(
      typeof rec.approvalStatus === 'string' ? rec.approvalStatus : 'pending',
    );
    const approvalRoleRaw = rec.approvalByRole;
    const approvalByRole: ApprovementRole | null =
      approvalRoleRaw === 'owner' ||
      approvalRoleRaw === 'partner' ||
      approvalRoleRaw === 'client'
        ? approvalRoleRaw
        : null;

    const snapshots: QuestionSnapshot[] | undefined = Array.isArray(rec.questionSnapshots)
      ? rec.questionSnapshots
          .filter(
            (s): s is QuestionSnapshot =>
              Boolean(s) &&
              typeof s === 'object' &&
              typeof (s as QuestionSnapshot).id === 'string' &&
              typeof (s as QuestionSnapshot).title === 'string',
          )
          .slice(0, 100)
      : undefined;

    result[stageId] = {
      stageId,
      stageIndex,
      stageTitle,
      status: 'submitted',
      submittedAt:
        typeof rec.submittedAt === 'string' && rec.submittedAt
          ? rec.submittedAt
          : new Date(0).toISOString(),
      ...(snapshots ? { questionSnapshots: snapshots } : {}),
      approvementEnabled: Boolean(rec.approvementEnabled),
      approvalStatus,
      approvalNote: typeof rec.approvalNote === 'string' ? rec.approvalNote : '',
      approvalByRole,
      approvalByUid: typeof rec.approvalByUid === 'string' ? rec.approvalByUid : null,
      approvalByName: typeof rec.approvalByName === 'string' ? rec.approvalByName : null,
      approvalUpdatedAt:
        typeof rec.approvalUpdatedAt === 'string' ? rec.approvalUpdatedAt : null,
      revisionSubmittedAt:
        typeof rec.revisionSubmittedAt === 'string' ? rec.revisionSubmittedAt : null,
    };
  }

  return result;
}

export function evaluateStageAccess<Q extends StageSourceQuestion>(
  stages: FormStageDefinition<Q>[],
  stageIndex: number,
  stageStates: Record<string, SubmissionStageState> | null | undefined,
  nowMs: number = Date.now(),
): StageAccessResult {
  const stage = stages[stageIndex];
  if (!stage) {
    return {
      isSubmitted: false,
      isLocked: true,
      canSubmit: false,
      canRevise: false,
      isReadOnly: true,
      approvalStatus: null,
      reason: 'requires_stage_1',
      message: 'Halaman tidak ditemukan.',
    };
  }

  const states = stageStates ?? {};
  const currentState = states[stage.stageId];

  if (currentState?.status === 'submitted') {
    const approvalStatus = normalizeStageApprovalStatus(currentState.approvalStatus);
    if (approvalStatus === 'revision') {
      return {
        isSubmitted: true,
        isLocked: false,
        canSubmit: false,
        canRevise: true,
        isReadOnly: false,
        approvalStatus,
        reason: 'revision_requested',
        message: 'Halaman ini perlu direvisi sesuai catatan peninjau.',
      };
    }
    if (approvalStatus === 'rejected') {
      return {
        isSubmitted: true,
        isLocked: false,
        canSubmit: false,
        canRevise: false,
        isReadOnly: true,
        approvalStatus,
        reason: 'rejected_self',
        message: 'Pengajuan pada halaman ini ditolak.',
      };
    }
    return {
      isSubmitted: true,
      isLocked: false,
      canSubmit: false,
      canRevise: false,
      isReadOnly: true,
      approvalStatus,
      reason: 'already_submitted',
      message:
        approvalStatus === 'approved'
          ? 'Halaman ini sudah disetujui.'
          : stage.approvementEnabled
            ? 'Halaman ini sudah dikirim dan sedang menunggu review.'
            : 'Halaman ini sudah dikirim.',
    };
  }

  if (stageIndex > 0) {
    const hasRejectedEarlier = stages
      .slice(0, stageIndex)
      .some((prev) => states[prev.stageId]?.approvalStatus === 'rejected');
    if (hasRejectedEarlier) {
      return {
        isSubmitted: false,
        isLocked: true,
        canSubmit: false,
        canRevise: false,
        isReadOnly: true,
        approvalStatus: null,
        reason: 'rejected_previous',
        message: 'Halaman sebelumnya ditolak sehingga halaman berikutnya tidak dapat dilanjutkan.',
      };
    }

    const stage1 = stages[0];
    if (!states[stage1.stageId]) {
      return {
        isSubmitted: false,
        isLocked: true,
        canSubmit: false,
        canRevise: false,
        isReadOnly: true,
        approvalStatus: null,
        reason: 'requires_stage_1',
        message: `Selesaikan dan kirim "${stage1.title}" terlebih dahulu untuk memulai pengisian.`,
      };
    }

    const prevStage = stages[stageIndex - 1];
    const prevState = states[prevStage.stageId];

    if (stage.gateCondition === 'approved') {
      if (!prevState || prevState.status !== 'submitted') {
        return {
          isSubmitted: false,
          isLocked: true,
          canSubmit: false,
          canRevise: false,
          isReadOnly: true,
          approvalStatus: null,
          reason: 'waiting_prev_approved',
          message: `Halaman ini terkunci hingga "${prevStage.title}" dikirim dan disetujui.`,
        };
      }
      if (prevState.approvalStatus !== 'approved') {
        return {
          isSubmitted: false,
          isLocked: true,
          canSubmit: false,
          canRevise: false,
          isReadOnly: true,
          approvalStatus: null,
          reason: 'waiting_prev_approved',
          message:
            prevState.approvalStatus === 'revision'
              ? `"${prevStage.title}" sedang berstatus Perlu Revisi. Kirim ulang revisi dan tunggu persetujuan untuk membuka halaman ini.`
              : `Menunggu "${prevStage.title}" disetujui untuk membuka halaman ini.`,
        };
      }
    } else if (stage.gateCondition === 'submitted') {
      if (!prevState || prevState.status !== 'submitted') {
        return {
          isSubmitted: false,
          isLocked: true,
          canSubmit: false,
          canRevise: false,
          isReadOnly: true,
          approvalStatus: null,
          reason: 'waiting_prev_submitted',
          message: `Kirim "${prevStage.title}" terlebih dahulu untuk membuka halaman ini.`,
        };
      }
    }
  }

  if (stage.openAtMs !== null && nowMs < stage.openAtMs) {
    return {
      isSubmitted: false,
      isLocked: true,
      canSubmit: false,
      canRevise: false,
      isReadOnly: true,
      approvalStatus: null,
      reason: 'before_open',
      message: `Halaman ini dibuka pada ${formatStageDateTime(stage.openAtMs)}.`,
    };
  }

  if (stage.closeAtMs !== null && nowMs > stage.closeAtMs) {
    return {
      isSubmitted: false,
      isLocked: true,
      canSubmit: false,
      canRevise: false,
      isReadOnly: true,
      approvalStatus: null,
      reason: 'after_close',
      message: `Waktu pengisian halaman ini telah berakhir pada ${formatStageDateTime(stage.closeAtMs)}.`,
    };
  }

  return {
    isSubmitted: false,
    isLocked: false,
    canSubmit: true,
    canRevise: false,
    isReadOnly: false,
    approvalStatus: null,
    reason: 'ready',
    message: '',
  };
}

export function computeAggregateStageApproval<Q extends StageSourceQuestion>(
  stages: FormStageDefinition<Q>[],
  stageStates: Record<string, SubmissionStageState>,
): ApprovalStatus {
  if (stages.length === 0) return 'pending';

  for (const stage of stages) {
    const st = stageStates[stage.stageId];
    if (st?.approvalStatus === 'rejected') return 'rejected';
  }

  for (const stage of stages) {
    const st = stageStates[stage.stageId];
    if (st?.approvalStatus === 'revision') return 'revision';
  }

  const allSubmitted = stages.every((s) => stageStates[s.stageId]?.status === 'submitted');
  if (!allSubmitted) {
    return 'pending';
  }

  const approvementStages = stages.filter((s) => s.approvementEnabled);
  if (approvementStages.length === 0) {
    return 'approved';
  }

  const allApproved = approvementStages.every(
    (s) => stageStates[s.stageId]?.approvalStatus === 'approved',
  );
  return allApproved ? 'approved' : 'pending';
}

export function computeStageProgressSummary<Q extends StageSourceQuestion>(
  stages: FormStageDefinition<Q>[],
  stageStates: Record<string, SubmissionStageState> | null | undefined,
  nowMs: number = Date.now(),
): StageProgressSummary {
  const states = stageStates ?? {};
  let submittedCount = 0;
  let approvedCount = 0;
  let pendingReviewCount = 0;
  const revisionStageIds: string[] = [];
  const rejectedStageIds: string[] = [];

  let firstRevisionIdx = -1;
  let firstReadyIdx = -1;
  let lastSubmittedIdx = -1;

  stages.forEach((stage, idx) => {
    const st = states[stage.stageId];
    if (st?.status === 'submitted') {
      submittedCount += 1;
      lastSubmittedIdx = idx;
      const status = normalizeStageApprovalStatus(st.approvalStatus);
      if (status === 'approved' || (!stage.approvementEnabled && status === 'pending')) {
        approvedCount += 1;
      } else if (status === 'revision') {
        revisionStageIds.push(stage.stageId);
        if (firstRevisionIdx === -1) firstRevisionIdx = idx;
      } else if (status === 'rejected') {
        rejectedStageIds.push(stage.stageId);
      } else {
        pendingReviewCount += 1;
      }
    } else if (firstReadyIdx === -1) {
      const access = evaluateStageAccess(stages, idx, states, nowMs);
      if (access.canSubmit) {
        firstReadyIdx = idx;
      }
    }
  });

  const recommendedStageIndex =
    firstRevisionIdx >= 0
      ? firstRevisionIdx
      : firstReadyIdx >= 0
        ? firstReadyIdx
        : Math.max(0, lastSubmittedIdx);

  return {
    totalStages: stages.length,
    submittedCount,
    approvedCount,
    pendingReviewCount,
    revisionStageIds,
    rejectedStageIds,
    isFullyCompleted:
      stages.length > 0 &&
      submittedCount === stages.length &&
      revisionStageIds.length === 0 &&
      rejectedStageIds.length === 0 &&
      pendingReviewCount === 0,
    recommendedStageIndex,
  };
}

export function mergeQuestionSnapshots(
  existing: unknown,
  incoming: QuestionSnapshot[],
): QuestionSnapshot[] {
  const map = new Map<string, QuestionSnapshot>();
  if (Array.isArray(existing)) {
    for (const item of existing) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as QuestionSnapshot).id === 'string'
      ) {
        const snap = item as QuestionSnapshot;
        map.set(snap.id, snap);
      }
    }
  }
  for (const snap of incoming) {
    if (snap && typeof snap.id === 'string') {
      map.set(snap.id, snap);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.order - b.order);
}

function toStageIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function hydrateStageStatesWithFallback<Q extends StageSourceQuestion>(
  sub: {
    stageStates?: unknown;
    approvalStatus?: string | null;
    approvalNote?: string | null;
    approvalByRole?: string | null;
    approvalByUid?: string | null;
    approvalByName?: string | null;
    approvalUpdatedAt?: Date | string | null;
    revisionSubmittedAt?: Date | string | null;
    submittedAt?: Date | string | null;
  },
  stages: FormStageDefinition<Q>[],
): Record<string, SubmissionStageState> {
  const existing = sanitizeStageStatesRecord(sub.stageStates);
  const stage1 = stages[0];
  if (stage1 && !existing[stage1.stageId]) {
    const stage1Status = normalizeStageApprovalStatus(sub.approvalStatus);
    const stage1Role: ApprovementRole | null =
      sub.approvalByRole === 'owner' ||
      sub.approvalByRole === 'partner' ||
      sub.approvalByRole === 'client'
        ? sub.approvalByRole
        : null;
    existing[stage1.stageId] = {
      stageId: stage1.stageId,
      stageIndex: 0,
      stageTitle: stage1.title,
      status: 'submitted',
      submittedAt: toStageIsoString(sub.submittedAt) ?? '',
      approvementEnabled: stage1.approvementEnabled,
      approvalStatus: stage1Status,
      approvalNote: sub.approvalNote ?? '',
      approvalByRole: stage1Role,
      approvalByUid: sub.approvalByUid ?? null,
      approvalByName: sub.approvalByName ?? null,
      approvalUpdatedAt: toStageIsoString(sub.approvalUpdatedAt),
      revisionSubmittedAt: toStageIsoString(sub.revisionSubmittedAt),
    };
  }
  return existing;
}

export function buildRecapStageProgress<Q extends StageSourceQuestion>(
  stages: FormStageDefinition<Q>[],
  stageStates: Record<string, SubmissionStageState>,
): {
  totalStages: number;
  submittedCount: number;
  approvedCount: number;
  isFullySubmitted: boolean;
  isFullyApproved: boolean;
  stages: Array<{
    stageId: string;
    stageIndex: number;
    stageTitle: string;
    submitted: boolean;
    approvalStatus: ApprovalStatus;
  }>;
} {
  let submittedCount = 0;
  let approvedCount = 0;
  let hasAnyApprovement = false;

  const items = stages.map((stage, idx) => {
    if (stage.approvementEnabled) hasAnyApprovement = true;
    const st = stageStates[stage.stageId];
    const submitted = st?.status === 'submitted';
    const approvalStatus = submitted
      ? normalizeStageApprovalStatus(st?.approvalStatus)
      : 'pending';
    if (submitted) {
      submittedCount += 1;
      if (approvalStatus === 'approved' || !stage.approvementEnabled) {
        approvedCount += 1;
      }
    }
    return {
      stageId: stage.stageId,
      stageIndex: idx,
      stageTitle: stage.title,
      submitted,
      approvalStatus,
    };
  });

  const isFullySubmitted = stages.length > 0 && submittedCount === stages.length;
  const isFullyApproved =
    isFullySubmitted &&
    (!hasAnyApprovement ||
      items.every(
        (item, idx) =>
          !stages[idx]?.approvementEnabled || item.approvalStatus === 'approved',
      ));

  return {
    totalStages: stages.length,
    submittedCount,
    approvedCount,
    isFullySubmitted,
    isFullyApproved,
    stages: items,
  };
}

