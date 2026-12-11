import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArchiveRestore,
  ArrowLeft,
  Check,
  CopyPlus,
  ExternalLink,
  Eye,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  QrCode,
  ScrollText,
  Send,
  ShieldCheck,
  Table2,
  Target,
  Users,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import {
  ActivePageSettingsCard,
  FormPageTabBar,
  type ActivePageSettingsValue,
  type BuilderPageTabItem,
} from '@/src/components/PageBreakComponents';
import { QrCodeModal } from '@/src/components/QrCodeModal';
import { QuotaSettingsModal } from '@/src/components/QuotaSettingsModal';
import { FormVaultSettingsModal } from '@/src/components/SensitiveVaultModals';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  getNextUpgradeTier,
  isComponentUnlockedByLimits,
  isPremiumComponentType,
  PLAN_DEFINITIONS,
  PREMIUM_COMPONENT_LABELS,
  PREMIUM_COMPONENT_TO_KETENGAN_ID,
  PREMIUM_COMPONENT_TYPES,
  type PaidPlanTier,
  type PaygItemId,
  type PremiumComponentType,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { compressImageFileToDataUrl } from '@/src/utils/imageCompression';
import {
  ComponentCategoryDock,
  type ComponentCategory,
} from '@/src/features/form-builder/ComponentPickerModal';
import {
  getQuestionPreviewLabel,
  QuestionEditorCard,
} from '@/src/features/form-builder/QuestionEditorCard';
import { FormBriefModal } from '@/src/features/forms/FormBriefModal';
import {
  addFormQuestion,
  closeForm,
  createFormBatch,
  deleteFormQuestion,
  duplicateFormQuestion,
  FORM_DESC_MAX_LENGTH,
  FORM_RESPONSE_LIMIT_MAX,
  FORM_TITLE_MAX_LENGTH,
  publishForm,
  reorderFormQuestions,
  saveFormQuestion,
  setFormArchived,
  subscribeBatchGroup,
  subscribeForm,
  subscribeFormQuestions,
  updateFormMetadata,
  updateFormPerUserResponseLimit,
  updateFormResponseLimit,
  updateFormSubmissionTargetConfig,
} from '@/src/services/formBuilderService';
import {
  createTakeItemList,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import {
  isNonInputQuestionType,
  type BatchGroup,
  type FirstPageSettings,
  type FormQuestion,
  type FormSummary,
  type PageBreakMode,
  type PageBreakSettings,
  type QuestionType,
  type StageGateCondition,
  type TakeItemList,
} from '@/src/types/form';
import type { TeamConnection } from '@/src/types/user';
import type { CompatTimestamp } from '@/src/types/timestamp';
import { ApiError } from '@/src/utils/apiClient';
import { groupItemsByPage } from '@/src/utils/sectionGrouping';
import { buildShareUrl } from '@/src/utils/shareUrl';

function toLocalDateTimeInput(ts?: CompatTimestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '';
  const d = ts.toDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoStringOrNull(ts?: CompatTimestamp | string | null): string | null {
  if (!ts) return null;
  if (typeof ts === 'string') {
    const ms = Date.parse(ts);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  }
  if (typeof ts.toDate === 'function') {
    const d = ts.toDate();
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function buildFirstPageSettingsFromForm(
  formData?: FormSummary | null,
  currentQuestions?: FormQuestion[],
): FirstPageSettings {
  const fps = formData?.firstPageSettings;
  if (fps && typeof fps === 'object') {
    return {
      title: typeof fps.title === 'string' ? fps.title : 'Halaman 1',
      description: typeof fps.description === 'string' ? fps.description : '',
      mode: fps.mode === 'pagination' ? 'pagination' : 'stage',
      allowSkipNextTime: Boolean(fps.allowSkipNextTime),
      gateCondition: fps.gateCondition ?? 'approved',
      approvementEnabled: Boolean(fps.approvementEnabled),
      approvementRoles:
        Array.isArray(fps.approvementRoles) && fps.approvementRoles.length > 0
          ? fps.approvementRoles
          : ['owner'],
      openAt: fps.openAt ?? null,
      closeAt: fps.closeAt ?? null,
      nextButtonLabel:
        typeof fps.nextButtonLabel === 'string' ? fps.nextButtonLabel : '',
      takeItemListId: fps.takeItemListId ?? null,
      takeItemListTitle: fps.takeItemListTitle ?? null,
    };
  }

  const firstBreak = (currentQuestions ?? []).find((q) => q.type === 'page_break');
  const legacyMode: PageBreakMode = firstBreak
    ? firstBreak.pageBreakSettings?.mode === 'stage'
      ? 'stage'
      : 'pagination'
    : 'stage';

  return {
    title: 'Halaman 1',
    description: '',
    mode: legacyMode,
    allowSkipNextTime: false,
    gateCondition: 'approved',
    approvementEnabled: Boolean(formData?.approvementEnabled),
    approvementRoles:
      formData?.approvementRoles && formData.approvementRoles.length > 0
        ? formData.approvementRoles
        : ['owner', 'partner', 'client'],
    openAt: toIsoStringOrNull(formData?.submissionOpenAt),
    closeAt: toIsoStringOrNull(formData?.submissionCloseAt),
    nextButtonLabel: '',
    takeItemListId: formData?.takeItemListId ?? null,
    takeItemListTitle: formData?.takeItemListTitle ?? null,
  };
}

function toActivePageSettingsValue(
  fps: FirstPageSettings,
): ActivePageSettingsValue {
  return {
    title: fps.title ?? 'Halaman 1',
    description: fps.description ?? '',
    mode: fps.mode === 'pagination' ? 'pagination' : 'stage',
    allowSkipNextTime: Boolean(fps.allowSkipNextTime),
    gateCondition: fps.gateCondition ?? 'approved',
    approvementEnabled: Boolean(fps.approvementEnabled),
    approvementRoles:
      fps.approvementRoles && fps.approvementRoles.length > 0
        ? fps.approvementRoles
        : ['owner'],
    openAt: fps.openAt ?? null,
    closeAt: fps.closeAt ?? null,
    nextButtonLabel: fps.nextButtonLabel ?? '',
    takeItemListId: fps.takeItemListId ?? null,
    takeItemListTitle: fps.takeItemListTitle ?? null,
  };
}

export function FormBuilderPage() {
  const { formId } = useParams<{ formId: string }>();
  const { profile, entitlement, refreshEntitlement } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState<FormSummary | null>(null);
  const [formLoaded, setFormLoaded] = useState(false);
  const [batchGroup, setBatchGroup] = useState<BatchGroup | null>(null);

  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [bannerUrl, setBannerUrl] = useState<string>('');
  const [showBannerPlaceholder, setShowBannerPlaceholder] = useState<boolean>(false);
  const bannerUrlRef = useRef(bannerUrl);
  bannerUrlRef.current = bannerUrl;
  const bannerFileInputRef = useRef<HTMLInputElement>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [partnerTeams, setPartnerTeams] = useState<TeamConnection[]>([]);
  const [responseLimitEnabled, setResponseLimitEnabled] = useState(false);
  const [responseLimitInput, setResponseLimitInput] = useState('10');
  const [perUserResponseLimitEnabled, setPerUserResponseLimitEnabled] =
    useState(false);
  const [perUserResponseLimitInput, setPerUserResponseLimitInput] =
    useState('5');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const activePageIndexRef = useRef(activePageIndex);
  activePageIndexRef.current = activePageIndex;
  const [confirmDeletePageIndex, setConfirmDeletePageIndex] = useState<
    number | null
  >(null);
  const [firstPageSettings, setFirstPageSettings] =
    useState<FirstPageSettings>(() => buildFirstPageSettingsFromForm(null));
  const firstPageSettingsRef = useRef(firstPageSettings);
  firstPageSettingsRef.current = firstPageSettings;

  const [activeSettingModal, setActiveSettingModal] = useState<
    'quota' | 'target' | 'vault' | null
  >(null);
  const [targetEnabledDraft, setTargetEnabledDraft] = useState(false);
  const [targetDescriptionDraft, setTargetDescriptionDraft] = useState('');
  const [targetFixedDeadlineDraft, setTargetFixedDeadlineDraft] = useState('');
  const [targetConfigError, setTargetConfigError] = useState<string | null>(null);
  const [savingTargetConfig, setSavingTargetConfig] = useState(false);

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');
  const [upgradeInitialTab, setUpgradeInitialTab] = useState<'pass' | 'payg'>('pass');
  const [upgradeInitialPaygItem, setUpgradeInitialPaygItem] = useState<
    PaygItemId | undefined
  >(undefined);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [activeComponentModal, setActiveComponentModal] =
    useState<ComponentCategory | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);

  const metaTimerRef = useRef<number | null>(null);
  const limitTimerRef = useRef<number | null>(null);
  const perUserLimitTimerRef = useRef<number | null>(null);
  const questionTimersRef = useRef<Record<string, number>>({});
  const isLocalMetaDirtyRef = useRef(false);
  const isLocalLimitDirtyRef = useRef(false);
  const isLocalPerUserLimitDirtyRef = useRef(false);
  const dirtyQuestionIdsRef = useRef<Set<string>>(new Set());
  const addQuestionLockRef = useRef(false);
  const activeQuestionIdRef = useRef<string | null>(null);
  activeQuestionIdRef.current = activeQuestionId;
  const pendingFocusQuestionIdRef = useRef<string | null>(null);
  const pendingInsertOrderRef = useRef<number | null>(null);
  const questionCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const titleRef = useRef(title);
  titleRef.current = title;
  const descriptionRef = useRef(description);
  descriptionRef.current = description;
  const formRef = useRef(form);
  formRef.current = form;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const responseLimitEnabledRef = useRef(responseLimitEnabled);
  responseLimitEnabledRef.current = responseLimitEnabled;
  const responseLimitInputRef = useRef(responseLimitInput);
  responseLimitInputRef.current = responseLimitInput;
  const perUserResponseLimitEnabledRef = useRef(perUserResponseLimitEnabled);
  perUserResponseLimitEnabledRef.current = perUserResponseLimitEnabled;
  const perUserResponseLimitInputRef = useRef(perUserResponseLimitInput);
  perUserResponseLimitInputRef.current = perUserResponseLimitInput;

  const descriptionTextAreaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = descriptionTextAreaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }
  }, [description]);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!formId || !profileUid) {
      setForm(null);
      setQuestions([]);
      setFormLoaded(false);
      setQuestionsLoaded(false);
      return;
    }

    const unsubForm = subscribeForm(formId, (nextForm) => {
      setForm(nextForm);
      setFormLoaded(true);
      if (nextForm && !isLocalMetaDirtyRef.current) {
        setTitle(nextForm.title ?? '');
        setDescription(nextForm.description ?? '');
        setBannerUrl(nextForm.bannerUrl ?? '');
        if (nextForm.bannerUrl) {
          setShowBannerPlaceholder(true);
        }
        const hydratedFps = buildFirstPageSettingsFromForm(
          nextForm,
          questionsRef.current,
        );
        firstPageSettingsRef.current = hydratedFps;
        setFirstPageSettings(hydratedFps);
      }
      if (nextForm && !isLocalLimitDirtyRef.current) {
        const hasLimit =
          typeof nextForm.responseLimit === 'number' && nextForm.responseLimit >= 1;
        setResponseLimitEnabled(hasLimit);
        if (hasLimit) {
          setResponseLimitInput(String(nextForm.responseLimit));
        }
      }
      if (nextForm && !isLocalPerUserLimitDirtyRef.current) {
        const hasPerUserLimit =
          typeof nextForm.perUserResponseLimit === 'number' &&
          nextForm.perUserResponseLimit >= 1;
        setPerUserResponseLimitEnabled(hasPerUserLimit);
        if (hasPerUserLimit) {
          setPerUserResponseLimitInput(String(nextForm.perUserResponseLimit));
        }
      }
    });

    const unsubQuestions = subscribeFormQuestions(formId, (nextQuestions) => {
      setQuestions((prev) => {
        const next =
          dirtyQuestionIdsRef.current.size === 0
            ? nextQuestions
            : nextQuestions.map((remoteQ) => {
                if (dirtyQuestionIdsRef.current.has(remoteQ.id)) {
                  const localQ = prev.find((p) => p.id === remoteQ.id);
                  return localQ ? { ...localQ, order: remoteQ.order } : remoteQ;
                }
                return remoteQ;
              });
        questionsRef.current = next;
        return next;
      });
      if (
        formRef.current &&
        !formRef.current.firstPageSettings &&
        !isLocalMetaDirtyRef.current
      ) {
        const hydratedFps = buildFirstPageSettingsFromForm(
          formRef.current,
          nextQuestions,
        );
        firstPageSettingsRef.current = hydratedFps;
        setFirstPageSettings(hydratedFps);
      }
      setQuestionsLoaded(true);
    });

    return () => {
      unsubForm();
      unsubQuestions();
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      if (limitTimerRef.current) window.clearTimeout(limitTimerRef.current);
      if (perUserLimitTimerRef.current) window.clearTimeout(perUserLimitTimerRef.current);
      Object.values(questionTimersRef.current).forEach((t) => window.clearTimeout(t));
    };
  }, [formId, profileUid]);

  useEffect(() => {
    setActiveQuestionId(null);
    activeQuestionIdRef.current = null;
    pendingFocusQuestionIdRef.current = null;
    pendingInsertOrderRef.current = null;
    setActivePageIndex(0);
    activePageIndexRef.current = 0;
    setConfirmDeletePageIndex(null);
  }, [formId]);

  useEffect(() => {
    if (!activeQuestionId) return;
    if (pendingFocusQuestionIdRef.current === activeQuestionId) return;
    if (questionsLoaded && !questions.some((q) => q.id === activeQuestionId)) {
      setActiveQuestionId(null);
      activeQuestionIdRef.current = null;
    }
  }, [activeQuestionId, questions, questionsLoaded]);

  useEffect(() => {
    const pendingId = pendingFocusQuestionIdRef.current;
    if (!pendingId) return;
    if (!questions.some((q) => q.id === pendingId)) return;
    pendingFocusQuestionIdRef.current = null;
    pendingInsertOrderRef.current = null;
    window.requestAnimationFrame(() => {
      const cardEl = questionCardRefs.current[pendingId];
      if (!cardEl) return;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      cardEl.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    });
  }, [questions]);

  useEffect(() => {
    if (!profileUid) return;
    const unsubTakeItems = subscribeUserTakeItemLists(profileUid, setTakeItemLists);
    const unsubTeams = subscribeMyTeamConnections(profileUid, (conns) => {
      setPartnerTeams(conns.filter((c) => c.relationType === 'partner'));
    });
    return () => {
      unsubTakeItems();
      unsubTeams();
    };
  }, [profileUid]);

  useEffect(() => {
    if (!form?.batchGroupId || !profileUid) {
      setBatchGroup(null);
      return;
    }
    const unsubGroup = subscribeBatchGroup(form.batchGroupId, setBatchGroup);
    return () => unsubGroup();
  }, [form?.batchGroupId, profileUid]);

  const isArchived = Boolean(form?.isArchived);
  const isClosed = form?.status === 'Closed' || isArchived;
  const isOwner = Boolean(form && profile && form.ownerId === profile.uid);
  const maxAllowedResponses = Math.min(
    FORM_RESPONSE_LIMIT_MAX,
    entitlement.limits.maxResponsesPerForm,
  );
  const allowUnlimitedResponses =
    entitlement.limits.maxResponsesPerForm >= FORM_RESPONSE_LIMIT_MAX;

  const persistMetaNow = useCallback(
    async (overrideFps?: FirstPageSettings) => {
      if (!formId || isClosed) return;
      if (metaTimerRef.current) {
        window.clearTimeout(metaTimerRef.current);
        metaTimerRef.current = null;
      }
      isLocalMetaDirtyRef.current = false;
      setSaveState('saving');
      setActionError(null);
      try {
        await updateFormMetadata(formId, {
          title: titleRef.current,
          description: descriptionRef.current,
          bannerUrl: bannerUrlRef.current,
          firstPageSettings: overrideFps ?? firstPageSettingsRef.current,
        });
        setSaveState('saved');
      } catch (error) {
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan perubahan formulir.',
        );
        throw error;
      }
    },
    [formId, isClosed],
  );

  const scheduleMetaSave = useCallback(() => {
    if (!formId || isClosed) return;
    isLocalMetaDirtyRef.current = true;
    setSaveState('saving');
    setActionError(null);

    if (metaTimerRef.current) {
      window.clearTimeout(metaTimerRef.current);
    }

    metaTimerRef.current = window.setTimeout(async () => {
      try {
        await updateFormMetadata(formId, {
          title: titleRef.current,
          description: descriptionRef.current,
          bannerUrl: bannerUrlRef.current,
          firstPageSettings: firstPageSettingsRef.current,
        });
        isLocalMetaDirtyRef.current = false;
        setSaveState('saved');
      } catch (error) {
        isLocalMetaDirtyRef.current = false;
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan perubahan formulir.',
        );
      }
    }, 700);
  }, [formId, isClosed]);

  const handleTitleChange = (value: string) => {
    titleRef.current = value;
    setTitle(value);
    scheduleMetaSave();
  };

  const handleDescriptionChange = (value: string) => {
    descriptionRef.current = value;
    setDescription(value);
    scheduleMetaSave();
  };

  const handleQuestionChange = (updated: FormQuestion) => {
    if (!formId || isClosed) return;

    dirtyQuestionIdsRef.current.add(updated.id);
    setQuestions((prev) => {
      const next = prev.map((q) => (q.id === updated.id ? updated : q));
      questionsRef.current = next;
      return next;
    });
    setSaveState('saving');
    setActionError(null);

    const existingTimer = questionTimersRef.current[updated.id];
    if (existingTimer) {
      window.clearTimeout(existingTimer);
    }

    questionTimersRef.current[updated.id] = window.setTimeout(async () => {
      try {
        const latestQ =
          questionsRef.current.find((q) => q.id === updated.id) ?? updated;
        await saveFormQuestion(formId, latestQ);
        const latestForm = formRef.current;
        if (latestForm?.status === 'Published') {
          await updateFormMetadata(formId, {
            title: titleRef.current,
            description: descriptionRef.current,
            nextVersion: (latestForm.currentVersion ?? 1) + 1,
          });
        }
        dirtyQuestionIdsRef.current.delete(updated.id);
        setSaveState('saved');
      } catch (error) {
        dirtyQuestionIdsRef.current.delete(updated.id);
        setSaveState('idle');
        if (
          error instanceof ApiError &&
          (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
        ) {
          const isVault =
            updated.type === 'upload_file' && updated.uploadSettings?.isSensitive;
          const compPaygId = isVault
            ? 'feature_vault_30d'
            : isPremiumComponentType(updated.type)
              ? PREMIUM_COMPONENT_TO_KETENGAN_ID[updated.type]
              : undefined;
          setUpgradeInitialTier(isVault ? 'creator' : 'pic');
          setUpgradeInitialTab('payg');
          setUpgradeInitialPaygItem(compPaygId);
          setUpgradeReason(error.message);
          setUpgradeModalOpen(true);
          return;
        }
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan perubahan pertanyaan.',
        );
      }
    }, 700);
  };

  const handleAddQuestion = useCallback(
    async (type: QuestionType): Promise<boolean> => {
      if (!formId || isClosed || addQuestionLockRef.current) return false;

      if (
        formRef.current?.status === 'Published' &&
        !isComponentUnlockedByLimits(type, entitlement.limits)
      ) {
        const compLabel = isPremiumComponentType(type)
          ? PREMIUM_COMPONENT_LABELS[type]
          : type;
        setUpgradeInitialTier('pic');
        setUpgradeInitialTab('payg');
        setUpgradeInitialPaygItem(
          isPremiumComponentType(type)
            ? PREMIUM_COMPONENT_TO_KETENGAN_ID[type]
            : undefined,
        );
        setUpgradeReason(
          `Formulir berstatus Published. Untuk menambahkan komponen ${compLabel}, aktifkan paket berbayar atau beli Ketengan komponen tersebut.`,
        );
        setUpgradeModalOpen(true);
        return false;
      }

      if (
        type === 'page_break' &&
        entitlement.limits.maxPageBreaksPerForm !== null &&
        entitlement.limits.maxPageBreaksPerForm > 0
      ) {
        const currentBreaks = questionsRef.current.filter(
          (q) => q.type === 'page_break',
        ).length;
        if (currentBreaks >= entitlement.limits.maxPageBreaksPerForm) {
          const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
          setUpgradeInitialTier(nextTier);
          setUpgradeInitialTab('payg');
          setUpgradeInitialPaygItem('feature_multipage_30d');
          setUpgradeReason(
            `Batas ${entitlement.limits.maxPageBreaksPerForm} Halaman Baru per formulir telah tercapai. Upgrade paket atau aktifkan Ketengan Halaman Baru.`,
          );
          setUpgradeModalOpen(true);
          return false;
        }
      }

      addQuestionLockRef.current = true;
      setActionBusy(true);
      setSaveState('saving');
      setActionError(null);
      try {
        const defaultUploadSize = Math.min(5, entitlement.limits.maxUploadSizeMB);
        const currentQuestions = questionsRef.current;
        const currentPages = groupItemsByPage(currentQuestions, 'builder');
        const safePageIdx = Math.min(
          activePageIndexRef.current,
          Math.max(0, currentPages.length - 1),
        );
        const currentActivePage = currentPages[safePageIdx] ?? currentPages[0];
        const currentActiveId = activeQuestionIdRef.current;
        const activeIndexOnPage = currentActiveId
          ? currentActivePage.items.findIndex((q) => q.id === currentActiveId)
          : -1;

        let insertOrder: number;
        if (activeIndexOnPage !== -1) {
          const globalActiveIdx = currentQuestions.findIndex(
            (q) => q.id === currentActiveId,
          );
          insertOrder =
            globalActiveIdx !== -1 ? globalActiveIdx + 1 : currentQuestions.length;
        } else if (safePageIdx < currentPages.length - 1) {
          const nextBreakId = currentPages[safePageIdx + 1]?.breakItem?.id;
          const nextBreakIdx = nextBreakId
            ? currentQuestions.findIndex((q) => q.id === nextBreakId)
            : -1;
          insertOrder =
            nextBreakIdx !== -1 ? nextBreakIdx : currentQuestions.length;
        } else {
          insertOrder = currentQuestions.length;
        }

        const newQuestionId = await addFormQuestion(
          formId,
          type,
          insertOrder,
          defaultUploadSize,
        );
        activeQuestionIdRef.current = newQuestionId;
        setActiveQuestionId(newQuestionId);
        pendingFocusQuestionIdRef.current = newQuestionId;
        pendingInsertOrderRef.current = insertOrder;

        const latestForm = formRef.current;
        if (latestForm?.status === 'Published') {
          await updateFormMetadata(formId, {
            title: titleRef.current,
            description: descriptionRef.current,
            nextVersion: (latestForm.currentVersion ?? 1) + 1,
          });
        }
        setSaveState('saved');
        return true;
      } catch (error) {
        setSaveState('idle');
        if (
          error instanceof ApiError &&
          (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
        ) {
          setUpgradeInitialTier(
            isPremiumComponentType(type)
              ? entitlement.effectiveTier === 'starter'
                ? 'pic'
                : getNextUpgradeTier(entitlement.effectiveTier)
              : getNextUpgradeTier(entitlement.effectiveTier),
          );
          setUpgradeInitialTab('payg');
          setUpgradeInitialPaygItem(
            isPremiumComponentType(type)
              ? PREMIUM_COMPONENT_TO_KETENGAN_ID[type]
              : undefined,
          );
          setUpgradeReason(error.message);
          setUpgradeModalOpen(true);
          return false;
        }
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menambahkan pertanyaan baru.',
        );
        return false;
      } finally {
        addQuestionLockRef.current = false;
        setActionBusy(false);
      }
    },
    [
      entitlement.effectiveTier,
      entitlement.limits,
      formId,
      isClosed,
    ],
  );

  const handleDuplicateQuestion = async (question: FormQuestion, index: number) => {
    if (!formId || isClosed) return;
    setActionBusy(true);
    setSaveState('saving');
    setActionError(null);
    try {
      const duplicatedId = await duplicateFormQuestion(formId, question, index + 1);
      activeQuestionIdRef.current = duplicatedId;
      setActiveQuestionId(duplicatedId);
      pendingFocusQuestionIdRef.current = duplicatedId;
      pendingInsertOrderRef.current = index + 1;
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        const isVault =
          question.type === 'upload_file' && question.uploadSettings?.isSensitive;
        setUpgradeInitialTier(
          isVault
            ? 'creator'
            : isPremiumComponentType(question.type)
              ? 'pic'
              : getNextUpgradeTier(entitlement.effectiveTier),
        );
        setUpgradeInitialTab('payg');
        setUpgradeInitialPaygItem(
          isVault
            ? 'feature_vault_30d'
            : isPremiumComponentType(question.type)
              ? PREMIUM_COMPONENT_TO_KETENGAN_ID[question.type]
              : undefined,
        );
        setUpgradeReason(error.message);
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal menduplikasi pertanyaan.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!formId || isClosed) return;
    const existingTimer = questionTimersRef.current[questionId];
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      delete questionTimersRef.current[questionId];
    }
    dirtyQuestionIdsRef.current.delete(questionId);
    if (activeQuestionIdRef.current === questionId) {
      activeQuestionIdRef.current = null;
      setActiveQuestionId(null);
    }
    if (pendingFocusQuestionIdRef.current === questionId) {
      pendingFocusQuestionIdRef.current = null;
      pendingInsertOrderRef.current = null;
    }
    const remainingIds = questionsRef.current
      .filter((q) => q.id !== questionId)
      .map((q) => q.id);

    setSaveState('saving');
    setActionError(null);
    try {
      await deleteFormQuestion(formId, questionId);
      if (remainingIds.length > 0) {
        await reorderFormQuestions(formId, remainingIds);
      }
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error ? error.message : 'Gagal menghapus pertanyaan.',
      );
    }
  };

  const handleMoveQuestion = async (
    index: number,
    direction: 'up' | 'down',
  ) => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const previousQuestions = questionsRef.current;
    if (
      !formId ||
      isClosed ||
      targetIndex < 0 ||
      targetIndex >= previousQuestions.length
    ) {
      return;
    }

    const reordered = [...previousQuestions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const withOrder = reordered.map((q, idx) => ({ ...q, order: idx }));
    questionsRef.current = withOrder;
    setQuestions(withOrder);

    setSaveState('saving');
    setActionError(null);
    try {
      await reorderFormQuestions(
        formId,
        withOrder.map((q) => q.id),
      );
      setSaveState('saved');
    } catch (error) {
      questionsRef.current = previousQuestions;
      setQuestions(previousQuestions);
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal mengubah urutan pertanyaan.',
      );
    }
  };

  const handleMoveQuestionToPage = async (
    questionId: string,
    targetPageIndex: number,
  ) => {
    if (!formId || isClosed) return;
    const previousQuestions = questionsRef.current;
    const movingQuestion = previousQuestions.find((q) => q.id === questionId);
    if (!movingQuestion) return;

    const withoutMoved = previousQuestions.filter((q) => q.id !== questionId);
    const updatedPages = groupItemsByPage(withoutMoved, 'builder');
    const safeTargetIdx = Math.max(
      0,
      Math.min(targetPageIndex, updatedPages.length - 1),
    );

    let insertAt = withoutMoved.length;
    if (safeTargetIdx < updatedPages.length - 1) {
      const nextBreakId = updatedPages[safeTargetIdx + 1]?.breakItem?.id;
      const nextBreakIdx = nextBreakId
        ? withoutMoved.findIndex((q) => q.id === nextBreakId)
        : -1;
      if (nextBreakIdx !== -1) {
        insertAt = nextBreakIdx;
      }
    }

    const reordered = [...withoutMoved];
    reordered.splice(insertAt, 0, movingQuestion);
    const withOrder = reordered.map((q, idx) => ({ ...q, order: idx }));

    questionsRef.current = withOrder;
    setQuestions(withOrder);
    activePageIndexRef.current = safeTargetIdx;
    setActivePageIndex(safeTargetIdx);
    activeQuestionIdRef.current = questionId;
    setActiveQuestionId(questionId);

    setSaveState('saving');
    setActionError(null);
    try {
      await reorderFormQuestions(
        formId,
        withOrder.map((q) => q.id),
      );
      setSaveState('saved');
    } catch (error) {
      questionsRef.current = previousQuestions;
      setQuestions(previousQuestions);
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal memindahkan komponen ke halaman tujuan.',
      );
    }
  };

  const handleFirstPageSettingsChange = (nextVal: ActivePageSettingsValue) => {
    if (!formId || isClosed) return;
    const prevFps = firstPageSettingsRef.current;
    const nextFps: FirstPageSettings = {
      title: nextVal.title,
      description: nextVal.description,
      mode: nextVal.mode,
      allowSkipNextTime: Boolean(nextVal.allowSkipNextTime),
      gateCondition: nextVal.gateCondition,
      approvementEnabled: Boolean(nextVal.approvementEnabled),
      approvementRoles:
        nextVal.approvementRoles && nextVal.approvementRoles.length > 0
          ? nextVal.approvementRoles
          : ['owner'],
      openAt: nextVal.openAt ?? null,
      closeAt: nextVal.closeAt ?? null,
      nextButtonLabel: nextVal.nextButtonLabel,
      takeItemListId: nextVal.takeItemListId ?? null,
      takeItemListTitle: nextVal.takeItemListTitle ?? null,
    };

    const structuralChanged =
      prevFps.mode !== nextFps.mode ||
      Boolean(prevFps.allowSkipNextTime) !== Boolean(nextFps.allowSkipNextTime) ||
      Boolean(prevFps.approvementEnabled) !==
        Boolean(nextFps.approvementEnabled) ||
      JSON.stringify(prevFps.approvementRoles ?? []) !==
        JSON.stringify(nextFps.approvementRoles ?? []) ||
      (prevFps.openAt ?? null) !== (nextFps.openAt ?? null) ||
      (prevFps.closeAt ?? null) !== (nextFps.closeAt ?? null) ||
      (prevFps.takeItemListId ?? null) !== (nextFps.takeItemListId ?? null);

    firstPageSettingsRef.current = nextFps;
    setFirstPageSettings(nextFps);

    if (structuralChanged) {
      void persistMetaNow(nextFps).catch(() => {
        firstPageSettingsRef.current = prevFps;
        setFirstPageSettings(prevFps);
      });
    } else {
      scheduleMetaSave();
    }
  };

  const handleActivePageSettingsChange = (nextVal: ActivePageSettingsValue) => {
    if (!formId || isClosed) return;
    const pagesNow = groupItemsByPage(questionsRef.current, 'builder');
    const safeIdx = Math.min(
      activePageIndexRef.current,
      Math.max(0, pagesNow.length - 1),
    );
    if (safeIdx === 0) {
      handleFirstPageSettingsChange(nextVal);
      return;
    }

    const activeBreak = pagesNow[safeIdx]?.breakItem;
    if (!activeBreak) return;

    const existingSettings: PageBreakSettings =
      activeBreak.pageBreakSettings ?? { mode: 'pagination' };
    const updatedBreak: FormQuestion = {
      ...activeBreak,
      required: false,
      title: nextVal.title,
      description: nextVal.description,
      pageBreakSettings: {
        ...existingSettings,
        mode: nextVal.mode,
        stageId:
          existingSettings.stageId ||
          (nextVal.mode === 'stage' ? `stg_${activeBreak.id}` : undefined),
        allowSkipNextTime: Boolean(nextVal.allowSkipNextTime),
        gateCondition: nextVal.gateCondition,
        approvementEnabled: Boolean(nextVal.approvementEnabled),
        approvementRoles:
          nextVal.approvementRoles && nextVal.approvementRoles.length > 0
            ? nextVal.approvementRoles
            : ['owner'],
        openAt: nextVal.openAt ?? null,
        closeAt: nextVal.closeAt ?? null,
        nextButtonLabel: nextVal.nextButtonLabel,
        takeItemListId: nextVal.takeItemListId ?? null,
        takeItemListTitle: nextVal.takeItemListTitle ?? null,
      },
    };
    handleQuestionChange(updatedBreak);
  };

  const handleAddPage = async () => {
    if (!formId || isClosed || addQuestionLockRef.current) return;

    if (
      formRef.current?.status === 'Published' &&
      !isComponentUnlockedByLimits('page_break', entitlement.limits)
    ) {
      setUpgradeInitialTier('pic');
      setUpgradeInitialTab('payg');
      setUpgradeInitialPaygItem(
        PREMIUM_COMPONENT_TO_KETENGAN_ID.page_break ?? 'feature_multipage_30d',
      );
      setUpgradeReason(
        `Formulir berstatus Published. Untuk menambahkan halaman baru, aktifkan paket berbayar atau beli Ketengan ${PREMIUM_COMPONENT_LABELS.page_break}.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    const currentBreaks = questionsRef.current.filter(
      (q) => q.type === 'page_break',
    ).length;

    if (
      entitlement.limits.maxPageBreaksPerForm !== null &&
      entitlement.limits.maxPageBreaksPerForm > 0 &&
      currentBreaks >= entitlement.limits.maxPageBreaksPerForm
    ) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setUpgradeInitialTier(nextTier);
      setUpgradeInitialTab('payg');
      setUpgradeInitialPaygItem('feature_multipage_30d');
      setUpgradeReason(
        `Batas ${entitlement.limits.maxPageBreaksPerForm} Halaman Baru per formulir telah tercapai. Upgrade paket atau aktifkan Ketengan Halaman Baru.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    addQuestionLockRef.current = true;
    setActionBusy(true);
    setSaveState('saving');
    setActionError(null);
    try {
      const currentQuestions = questionsRef.current;
      const insertOrder = currentQuestions.length;
      const nextPageNumber = currentBreaks + 2;

      // When expanding a 1-page form without Page 1 Item/Schedule/Approval,
      // switch Page 1 to Halaman Biasa so Page 2 naturally becomes the Submit page.
      if (currentBreaks === 0) {
        const curFps = firstPageSettingsRef.current;
        const hasPage1SubmitFeatures = Boolean(
          curFps.takeItemListId ||
            curFps.openAt ||
            curFps.closeAt ||
            curFps.approvementEnabled,
        );
        if (!hasPage1SubmitFeatures) {
          const nextFps: FirstPageSettings = {
            ...curFps,
            mode: 'pagination',
            nextButtonLabel:
              curFps.nextButtonLabel?.trim() &&
              curFps.nextButtonLabel.trim() !== 'Kirim Formulir'
                ? curFps.nextButtonLabel
                : 'Berikutnya',
          };
          firstPageSettingsRef.current = nextFps;
          setFirstPageSettings(nextFps);
          await persistMetaNow(nextFps);
        } else if (!formRef.current?.firstPageSettings) {
          await persistMetaNow(curFps);
        }
      }

      const defaultUploadSize = Math.min(5, entitlement.limits.maxUploadSizeMB);
      const newBreakId = await addFormQuestion(
        formId,
        'page_break',
        insertOrder,
        defaultUploadSize,
      );

      const initialBreakTitle = `Halaman ${nextPageNumber}`;
      const newBreakQuestion: FormQuestion = {
        id: newBreakId,
        type: 'page_break',
        title: initialBreakTitle,
        description: '',
        required: false,
        order: insertOrder,
        pageBreakSettings: {
          mode: 'pagination',
          nextButtonLabel: 'Berikutnya',
        },
      };

      setQuestions((prev) => {
        const next = prev.some((q) => q.id === newBreakId)
          ? prev.map((q) => (q.id === newBreakId ? newBreakQuestion : q))
          : [...prev, newBreakQuestion];
        questionsRef.current = next;
        return next;
      });
      await saveFormQuestion(formId, newBreakQuestion);

      activeQuestionIdRef.current = null;
      setActiveQuestionId(null);
      activePageIndexRef.current = currentBreaks + 1;
      setActivePageIndex(currentBreaks + 1);
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeInitialTab('payg');
        setUpgradeInitialPaygItem(
          PREMIUM_COMPONENT_TO_KETENGAN_ID.page_break ?? 'feature_multipage_30d',
        );
        setUpgradeReason(error.message);
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal menambahkan halaman baru.',
      );
    } finally {
      addQuestionLockRef.current = false;
      setActionBusy(false);
    }
  };

  const executeDeletePageAt = async (pageIndexToDelete: number) => {
    if (!formId || isClosed || pageIndexToDelete <= 0) return;
    const pagesNow = groupItemsByPage(questionsRef.current, 'builder');
    const targetSlice = pagesNow[pageIndexToDelete];
    if (!targetSlice?.breakItem) return;

    const targetBreakId = targetSlice.breakItem.id;
    const remainingBreakCount = pagesNow.length - 2;
    const nextTabIdx = Math.max(0, pageIndexToDelete - 1);

    setConfirmDeletePageIndex(null);
    activePageIndexRef.current = nextTabIdx;
    setActivePageIndex(nextTabIdx);
    activeQuestionIdRef.current = null;
    setActiveQuestionId(null);

    await handleDeleteQuestion(targetBreakId);

    // If reverting back to a 1-page form, ensure Page 1 returns to Stage (Submit) mode
    if (remainingBreakCount <= 0) {
      const curFps = firstPageSettingsRef.current;
      if (curFps.mode !== 'stage') {
        const nextFps: FirstPageSettings = {
          ...curFps,
          mode: 'stage',
          allowSkipNextTime: false,
          nextButtonLabel:
            curFps.nextButtonLabel === 'Berikutnya' ? '' : curFps.nextButtonLabel,
        };
        firstPageSettingsRef.current = nextFps;
        setFirstPageSettings(nextFps);
        await persistMetaNow(nextFps);
      }
    }
  };

  const handleCreateStageTakeItem = async (
    stageTitle: string,
  ): Promise<{ listId: string; listTitle: string } | null> => {
    if (!profile || isClosed) return null;
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && takeItemLists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setUpgradeInitialTier(nextTier);
      setUpgradeInitialTab('payg');
      setUpgradeInitialPaygItem('extra_take_items_3');
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Tambah +3 Daftar Item lewat Ketengan atau aktifkan ${PLAN_DEFINITIONS[nextTier].name}.`,
      );
      setUpgradeModalOpen(true);
      return null;
    }

    const baseTitle = stageTitle.trim() || titleRef.current.trim() || 'Halaman';
    const defaultTitle = `${baseTitle.slice(0, 170)} - Item`;
    const newListId = await createTakeItemList(
      profile.uid,
      profile.name,
      defaultTitle,
    );
    return { listId: newListId, listTitle: defaultTitle };
  };

  const handleLimitModeChange = async (enabled: boolean) => {
    if (!formId || isClosed) return;
    if (!enabled && !allowUnlimitedResponses) {
      setActiveSettingModal(null);
      setUpgradeInitialTier('agency');
      setUpgradeReason(
        `Paket ${PLAN_DEFINITIONS[entitlement.effectiveTier].name} mendukung maksimal ${maxAllowedResponses.toLocaleString('id-ID')} respons per formulir. Aktifkan paket Business untuk mode tanpa batas.`,
      );
      setUpgradeModalOpen(true);
      return;
    }
    if (limitTimerRef.current) {
      window.clearTimeout(limitTimerRef.current);
      limitTimerRef.current = null;
    }
    const previousEnabled = responseLimitEnabledRef.current;
    isLocalLimitDirtyRef.current = false;
    responseLimitEnabledRef.current = enabled;
    setResponseLimitEnabled(enabled);
    setSaveState('saving');
    setActionError(null);

    try {
      if (enabled) {
        const parsed = Number.parseInt(responseLimitInputRef.current, 10);
        const defaultLimit =
          Number.isFinite(parsed) && parsed >= 1
            ? Math.min(maxAllowedResponses, parsed)
            : Math.min(
                maxAllowedResponses,
                Math.max(10, (formRef.current?.responseCount ?? 0) + 1),
              );
        responseLimitInputRef.current = String(defaultLimit);
        setResponseLimitInput(String(defaultLimit));
        await updateFormResponseLimit(formId, defaultLimit);
      } else {
        await updateFormResponseLimit(formId, null);
      }
      setSaveState('saved');
    } catch (error) {
      responseLimitEnabledRef.current = previousEnabled;
      setResponseLimitEnabled(previousEnabled);
      setSaveState('idle');
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        setActiveSettingModal(null);
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(error.message);
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui kuota pengisian formulir.',
      );
    }
  };

  const handleLimitValueChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    responseLimitInputRef.current = digitsOnly;
    setResponseLimitInput(digitsOnly);
    if (!formId || isClosed || !responseLimitEnabledRef.current) return;

    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      isLocalLimitDirtyRef.current = true;
      return;
    }

    const clamped = Math.min(maxAllowedResponses, parsed);
    isLocalLimitDirtyRef.current = true;
    setSaveState('saving');
    setActionError(null);

    if (limitTimerRef.current) {
      window.clearTimeout(limitTimerRef.current);
    }

    limitTimerRef.current = window.setTimeout(async () => {
      try {
        await updateFormResponseLimit(formId, clamped);
        isLocalLimitDirtyRef.current = false;
        setSaveState('saved');
      } catch (error) {
        isLocalLimitDirtyRef.current = false;
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan batas kuota formulir.',
        );
      }
    }, 700);
  };

  const handleLimitBlur = async () => {
    if (!formId || isClosed || !responseLimitEnabledRef.current) return;
    const parsed = Number.parseInt(responseLimitInputRef.current, 10);
    const clamped =
      Number.isFinite(parsed) && parsed >= 1
        ? Math.min(maxAllowedResponses, parsed)
        : 1;

    if (String(clamped) !== responseLimitInputRef.current) {
      responseLimitInputRef.current = String(clamped);
      setResponseLimitInput(String(clamped));
    }

    if (limitTimerRef.current) {
      window.clearTimeout(limitTimerRef.current);
      limitTimerRef.current = null;
    }

    if (isLocalLimitDirtyRef.current || clamped !== formRef.current?.responseLimit) {
      setSaveState('saving');
      setActionError(null);
      try {
        await updateFormResponseLimit(formId, clamped);
        isLocalLimitDirtyRef.current = false;
        setSaveState('saved');
      } catch (error) {
        isLocalLimitDirtyRef.current = false;
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan batas kuota formulir.',
        );
      }
    }
  };

  const handlePerUserLimitModeChange = async (enabled: boolean) => {
    if (!formId || isClosed) return;
    if (perUserLimitTimerRef.current) {
      window.clearTimeout(perUserLimitTimerRef.current);
      perUserLimitTimerRef.current = null;
    }
    const previousEnabled = perUserResponseLimitEnabledRef.current;
    isLocalPerUserLimitDirtyRef.current = false;
    perUserResponseLimitEnabledRef.current = enabled;
    setPerUserResponseLimitEnabled(enabled);
    setSaveState('saving');
    setActionError(null);

    try {
      if (enabled) {
        const parsed = Number.parseInt(perUserResponseLimitInputRef.current, 10);
        const defaultLimit =
          Number.isFinite(parsed) && parsed >= 1
            ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsed)
            : 5;
        perUserResponseLimitInputRef.current = String(defaultLimit);
        setPerUserResponseLimitInput(String(defaultLimit));
        await updateFormPerUserResponseLimit(formId, defaultLimit);
      } else {
        await updateFormPerUserResponseLimit(formId, null);
      }
      setSaveState('saved');
    } catch (error) {
      perUserResponseLimitEnabledRef.current = previousEnabled;
      setPerUserResponseLimitEnabled(previousEnabled);
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui batas pengisian per responden.',
      );
    }
  };

  const handlePerUserLimitValueChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    perUserResponseLimitInputRef.current = digitsOnly;
    setPerUserResponseLimitInput(digitsOnly);
    if (!formId || isClosed || !perUserResponseLimitEnabledRef.current) return;

    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      isLocalPerUserLimitDirtyRef.current = true;
      return;
    }

    const clamped = Math.min(FORM_RESPONSE_LIMIT_MAX, parsed);
    isLocalPerUserLimitDirtyRef.current = true;
    setSaveState('saving');
    setActionError(null);

    if (perUserLimitTimerRef.current) {
      window.clearTimeout(perUserLimitTimerRef.current);
    }

    perUserLimitTimerRef.current = window.setTimeout(async () => {
      try {
        await updateFormPerUserResponseLimit(formId, clamped);
        isLocalPerUserLimitDirtyRef.current = false;
        setSaveState('saved');
      } catch (error) {
        isLocalPerUserLimitDirtyRef.current = false;
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan batas pengisian per responden.',
        );
      }
    }, 700);
  };

  const handlePerUserLimitBlur = async () => {
    if (!formId || isClosed || !perUserResponseLimitEnabledRef.current) return;
    const parsed = Number.parseInt(perUserResponseLimitInputRef.current, 10);
    const clamped =
      Number.isFinite(parsed) && parsed >= 1
        ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsed)
        : 1;

    if (String(clamped) !== perUserResponseLimitInputRef.current) {
      perUserResponseLimitInputRef.current = String(clamped);
      setPerUserResponseLimitInput(String(clamped));
    }

    if (perUserLimitTimerRef.current) {
      window.clearTimeout(perUserLimitTimerRef.current);
      perUserLimitTimerRef.current = null;
    }

    if (
      isLocalPerUserLimitDirtyRef.current ||
      clamped !== formRef.current?.perUserResponseLimit
    ) {
      setSaveState('saving');
      setActionError(null);
      try {
        await updateFormPerUserResponseLimit(formId, clamped);
        isLocalPerUserLimitDirtyRef.current = false;
        setSaveState('saved');
      } catch (error) {
        isLocalPerUserLimitDirtyRef.current = false;
        setSaveState('idle');
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan batas pengisian per responden.',
        );
      }
    }
  };

  const flushPendingSaves = useCallback(async () => {
    if (!formId || isClosed) return;

    if (metaTimerRef.current) {
      window.clearTimeout(metaTimerRef.current);
      metaTimerRef.current = null;
    }

    if (limitTimerRef.current) {
      window.clearTimeout(limitTimerRef.current);
      limitTimerRef.current = null;
    }

    if (perUserLimitTimerRef.current) {
      window.clearTimeout(perUserLimitTimerRef.current);
      perUserLimitTimerRef.current = null;
    }

    const pendingQuestionIds = Array.from(dirtyQuestionIdsRef.current);
    pendingQuestionIds.forEach((qId) => {
      const t = questionTimersRef.current[qId];
      if (t) {
        window.clearTimeout(t);
        delete questionTimersRef.current[qId];
      }
    });

    const saveTasks: Promise<void>[] = [];

    if (isLocalMetaDirtyRef.current) {
      saveTasks.push(
        updateFormMetadata(formId, {
          title: titleRef.current,
          description: descriptionRef.current,
          bannerUrl: bannerUrlRef.current,
          firstPageSettings: firstPageSettingsRef.current,
        }).then(() => {
          isLocalMetaDirtyRef.current = false;
        }),
      );
    }

    if (isLocalLimitDirtyRef.current) {
      const parsed = Number.parseInt(responseLimitInputRef.current, 10);
      const nextLimit = responseLimitEnabledRef.current
        ? Number.isFinite(parsed) && parsed >= 1
          ? Math.min(maxAllowedResponses, parsed)
          : 1
        : null;
      saveTasks.push(
        updateFormResponseLimit(formId, nextLimit).then(() => {
          isLocalLimitDirtyRef.current = false;
        }),
      );
    }

    if (isLocalPerUserLimitDirtyRef.current) {
      const parsed = Number.parseInt(perUserResponseLimitInputRef.current, 10);
      const nextPerUserLimit = perUserResponseLimitEnabledRef.current
        ? Number.isFinite(parsed) && parsed >= 1
          ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsed)
          : 1
        : null;
      saveTasks.push(
        updateFormPerUserResponseLimit(formId, nextPerUserLimit).then(() => {
          isLocalPerUserLimitDirtyRef.current = false;
        }),
      );
    }

    pendingQuestionIds.forEach((qId) => {
      const q = questionsRef.current.find((item) => item.id === qId);
      if (q) {
        saveTasks.push(
          saveFormQuestion(formId, q).then(() => {
            dirtyQuestionIdsRef.current.delete(qId);
          }),
        );
      }
    });

    if (saveTasks.length > 0) {
      setSaveState('saving');
      await Promise.all(saveTasks);
      setSaveState('saved');
    }
  }, [formId, isClosed, maxAllowedResponses]);

  const openUpgradeForPublishLock = (
    lockedList: PremiumComponentType[],
    customReason?: string,
  ) => {
    const names = lockedList.map((t) => PREMIUM_COMPONENT_LABELS[t]).join(', ');
    setUpgradeInitialTier('pic');
    if (lockedList.length === 1) {
      setUpgradeInitialTab('payg');
      setUpgradeInitialPaygItem(PREMIUM_COMPONENT_TO_KETENGAN_ID[lockedList[0]]);
    } else {
      setUpgradeInitialTab('pass');
      setUpgradeInitialPaygItem(undefined);
    }
    setUpgradeReason(
      customReason ??
        `Formulir mengandung komponen premium (${names}). Aktifkan paket berbayar untuk membuka semua fitur, atau beli Ketengan komponen terkait sebelum mempublikasikan.`,
    );
    setUpgradeModalOpen(true);
  };

  const handlePublish = async () => {
    if (!formId || isClosed) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await flushPendingSaves();
      const lockedInForm = Array.from(
        new Set(
          questionsRef.current
            .map((q) => q.type)
            .filter(
              (t): t is PremiumComponentType =>
                isPremiumComponentType(t) &&
                !isComponentUnlockedByLimits(t, entitlement.limits),
            ),
        ),
      );
      if (lockedInForm.length > 0) {
        openUpgradeForPublishLock(lockedInForm);
        return;
      }
      const hasSensitive = questionsRef.current.some(
        (q) => q.type === 'upload_file' && Boolean(q.uploadSettings?.isSensitive),
      );
      if (hasSensitive && !entitlement.limits.allowSensitiveVault) {
        setUpgradeInitialTier('creator');
        setUpgradeInitialTab('payg');
        setUpgradeInitialPaygItem('feature_vault_30d');
        setUpgradeReason(
          'Formulir memakai fitur Brankas Sensitif. Aktifkan paket Pro atau Ketengan Brankas Sensitif sebelum mempublikasikan.',
        );
        setUpgradeModalOpen(true);
        return;
      }
      if (hasSensitive && !formRef.current?.hasSensitiveVaultPassword) {
        setActionError(
          'Atur Password Brankas Sensitif Content terlebih dahulu sebelum mempublikasikan formulir.',
        );
        setActiveSettingModal('vault');
        return;
      }
      await publishForm(formId);
    } catch (error) {
      setSaveState('idle');
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        const lockedInForm = Array.from(
          new Set(
            questionsRef.current
              .map((q) => q.type)
              .filter(
                (t): t is PremiumComponentType =>
                  isPremiumComponentType(t) &&
                  !isComponentUnlockedByLimits(t, entitlement.limits),
              ),
          ),
        );
        if (lockedInForm.length > 0) {
          openUpgradeForPublishLock(lockedInForm, error.message);
        } else {
          setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
          setUpgradeInitialTab('pass');
          setUpgradeInitialPaygItem(undefined);
          setUpgradeReason(error.message);
          setUpgradeModalOpen(true);
        }
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal mempublikasikan formulir.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenPreview = async () => {
    if (!formId) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await flushPendingSaves();
      navigate(`/forms/${formId}/preview`);
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuka pratinjau.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenBrief = async () => {
    if (!formId) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await flushPendingSaves();
      setBriefOpen(true);
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuka ringkasan brief.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCloseForm = async () => {
    if (!formId || isClosed) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await closeForm(formId);
      setConfirmClose(false);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal menutup formulir.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleReopenForm = async () => {
    if (!formId || isArchived || form?.status !== 'Closed') return;
    setActionError(null);
    setActionBusy(true);
    try {
      await publishForm(formId);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        const lockedInForm = Array.from(
          new Set(
            questionsRef.current
              .map((q) => q.type)
              .filter(
                (t): t is PremiumComponentType =>
                  isPremiumComponentType(t) &&
                  !isComponentUnlockedByLimits(t, entitlement.limits),
              ),
          ),
        );
        openUpgradeForPublishLock(lockedInForm, error.message);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuka kembali formulir.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestoreArchivedForm = async () => {
    if (!formId || !isArchived) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await setFormArchived(formId, false);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal memulihkan formulir dari arsip.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (!formId) return;
    const shareUrl = buildShareUrl(`/f/${formId}`);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setActionError('Gagal menyalin tautan formulir ke clipboard.');
    }
  };

  const handleCreateBatch = async () => {
    if (!form || !profile || actionBusy) return;
    setActionError(null);

    const maxBatches = entitlement.limits.maxBatchesPerGroup;
    if (maxBatches <= 0) {
      setUpgradeInitialTier('pic');
      setUpgradeReason(
        `Duplikasi sheet formulir tersedia mulai paket Plus (hingga ${PLAN_DEFINITIONS.pic.limits.maxBatchesPerGroup} sheet/grup).`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    const currentBatchCount = batchGroup?.items.length ?? 1;
    if (currentBatchCount >= maxBatches) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Batas ${maxBatches} sheet per grup pada paket Anda telah tercapai. Aktifkan ${nextPlan.name} untuk hingga ${nextPlan.limits.maxBatchesPerGroup} sheet per grup.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setActionBusy(true);
    try {
      await flushPendingSaves();
      const newFormId = await createFormBatch(
        form,
        profile.uid,
        profile.name,
      );
      void refreshEntitlement();
      navigate(`/forms/${newFormId}/edit`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          error.message || 'Kuota formulir atau batas sheet pada paket Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuat sheet baru.',
      );
    } finally {
      setActionBusy(false);
    }
  };



  const handleOpenTargetModal = () => {
    const enabled = Boolean(form?.submissionTargetEnabled);
    setTargetEnabledDraft(enabled);
    setTargetDescriptionDraft(form?.submissionTargetDescription ?? '');
    setTargetFixedDeadlineDraft(
      form?.submissionTargetDeadlineEnabled
        ? toLocalDateTimeInput(form?.submissionTargetFixedDeadlineAt)
        : '',
    );
    setTargetConfigError(null);
    setActiveSettingModal('target');
  };

  const handleSaveTargetConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId || isClosed || savingTargetConfig) return;

    const trimmedDeadline = targetFixedDeadlineDraft.trim();
    const effectiveDeadlineEnabled = targetEnabledDraft && trimmedDeadline.length > 0;

    let fixedDeadlineIso: string | null = null;
    if (effectiveDeadlineEnabled) {
      const parsed = new Date(trimmedDeadline);
      if (Number.isNaN(parsed.getTime())) {
        setTargetConfigError('Format deadline tidak valid.');
        return;
      }
      fixedDeadlineIso = parsed.toISOString();
    }

    setSavingTargetConfig(true);
    setTargetConfigError(null);
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormSubmissionTargetConfig(formId, {
        submissionTargetEnabled: targetEnabledDraft,
        submissionTargetDescription: targetDescriptionDraft,
        submissionTargetDeadlineEnabled: effectiveDeadlineEnabled,
        submissionTargetDeadlineMode: 'owner',
        submissionTargetFixedDeadlineAt: fixedDeadlineIso,
      });
      setSaveState('saved');
      setActiveSettingModal(null);
    } catch (error) {
      setSaveState('idle');
      setTargetConfigError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan pengaturan Submission Target.',
      );
    } finally {
      setSavingTargetConfig(false);
    }
  };

  if (!profile) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip flex items-center justify-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 220"
          preserveAspectRatio="none"
          className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
        >
          <path
            fill="currentColor"
            d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
          />
        </svg>
        <div className="w-full max-w-md relative z-10 fb-panel-enter">
          <AuthFormCard reason="Masuk ke Forbuz untuk mengedit formulir." />
        </div>
      </div>
    );
  }

  if (!formLoaded || !questionsLoaded) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip flex items-center justify-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 220"
          preserveAspectRatio="none"
          className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
        >
          <path
            fill="currentColor"
            d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
          />
        </svg>
        <div className="relative z-10 py-16 flex flex-col items-center justify-center gap-3 fb-panel-enter">
          <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
          <p className="text-sm text-slate-600">Memuat editor formulir...</p>
        </div>
      </div>
    );
  }

  if (!form || !isOwner) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip flex items-center justify-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 220"
          preserveAspectRatio="none"
          className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
        >
          <path
            fill="currentColor"
            d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
          />
        </svg>
        <div className="relative z-10 fb-finance-surface border border-slate-200/80 rounded-3xl p-8 text-center max-w-md w-full fb-panel-enter">
          <p className="text-base font-semibold text-slate-900">
            Formulir tidak ditemukan
          </p>
          <p className="mt-1 text-sm text-slate-600 mb-5">
            Formulir mungkin telah dihapus atau Anda tidak memiliki izin mengeditnya.
          </p>
          <button
            type="button"
            onClick={() => navigate('/forms')}
            className="inline-flex items-center justify-center min-h-10 px-5 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
          >
            Kembali ke Formulir Saya
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
      >
        <path
          fill="currentColor"
          d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
        />
      </svg>

      <div className="max-w-3xl mx-auto relative z-10 space-y-6 pb-6 fb-panel-enter">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3.5 pb-5 border-b border-slate-200/80">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <Link
            to="/forms"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Formulir Saya
          </Link>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-xs text-slate-600 whitespace-nowrap">
            {form.status}
          </span>
          {form.batchGroupId && form.batchNumber && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-xs font-medium text-brand-600 whitespace-nowrap">
                Sheet {form.batchNumber}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {saveState === 'saving'
              ? 'Menyimpan...'
              : saveState === 'saved'
                ? 'Tersimpan otomatis'
                : 'Auto-save aktif'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleOpenPreview()}
            className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>

          <Link
            to={`/forms/${form.id}/sheet`}
            className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors whitespace-nowrap"
          >
            <Table2 className="w-3.5 h-3.5" />
            Live Sheet
          </Link>

          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleOpenBrief()}
            className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-full transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScrollText className="w-3.5 h-3.5" />
            Brief
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleCreateBatch()}
            className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-full transition-colors cursor-pointer whitespace-nowrap"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            Buat Sheet
          </button>

          {form.status === 'Published' && (
            <>
              {!isArchived && (
                <Link
                  to={`/f/${form.id}`}
                  className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Formulir
                </Link>
              )}
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Tautan Tersalin
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    Salin Tautan
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                QR Code
              </button>
            </>
          )}

          {!isArchived && form.status === 'Draft' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Publikasikan
            </button>
          )}

          {!isArchived && form.status === 'Published' && !confirmClose && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmClose(true)}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              Tutup Formulir
            </button>
          )}

          {!isArchived && form.status === 'Closed' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleReopenForm()}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-60 rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              <LockOpen className="w-3.5 h-3.5" />
              Buka Kembali
            </button>
          )}
        </div>
      </div>

      {confirmClose && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-amber-900">
            Menutup formulir akan menghentikan pengiriman baru sementara hingga Anda membukanya kembali.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClose(false)}
              className="min-h-9 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleCloseForm()}
              className="min-h-9 px-4 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-full cursor-pointer"
            >
              Ya, Tutup Formulir
            </button>
          </div>
        </div>
      )}

      {isArchived ? (
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-slate-700">
          <span>
            Formulir ini sedang berada di <strong>Arsip</strong> dan bersifat hanya-baca.
          </span>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleRestoreArchivedForm()}
            className="inline-flex items-center gap-1.5 min-h-9 px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-full transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
            Pulihkan
          </button>
        </div>
      ) : isClosed ? (
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-2xl p-4 sm:p-5 text-sm text-slate-700">
          Formulir ini berstatus <strong>Closed</strong> dan sementara tidak menerima jawaban.
        </div>
      ) : null}

      {actionError && (
        <div
          role="alert"
          className="p-3.5 sm:p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl"
        >
          {actionError}
        </div>
      )}

      {/* Global Form Settings, Banner, Title & Description */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
          {(() => {
            const hasLimit =
              typeof form.responseLimit === 'number' && form.responseLimit >= 1;
            const hasPerUserLimit =
              typeof form.perUserResponseLimit === 'number' &&
              form.perUserResponseLimit >= 1;
            const hasAnyQuota = hasLimit || hasPerUserLimit;
            const quotaTooltipParts = [
              hasLimit
                ? `Kuota total: ${form.responseCount}/${form.responseLimit}`
                : null,
              hasPerUserLimit
                ? `Maks. ${form.perUserResponseLimit}x per responden`
                : null,
            ].filter(Boolean);

            return (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingModal('quota')}
                  aria-label="Kuota pengisian"
                  title={
                    quotaTooltipParts.length > 0
                      ? quotaTooltipParts.join(' · ')
                      : 'Kuota pengisian'
                  }
                  className={
                    hasAnyQuota
                      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                  }
                >
                  <Users
                    className={`w-4 h-4 shrink-0 ${
                      hasAnyQuota ? 'text-brand-600' : ''
                    }`}
                  />
                  {hasAnyQuota && (
                    <span className="font-mono tabular-nums">
                      {hasLimit && hasPerUserLimit
                        ? `${form.responseCount}/${form.responseLimit} · ${form.perUserResponseLimit}/user`
                        : hasLimit
                          ? `${form.responseCount}/${form.responseLimit}`
                          : `Maks ${form.perUserResponseLimit}/user`}
                    </span>
                  )}
                </button>

                {(() => {
                  const hasTarget = Boolean(form.submissionTargetEnabled);
                  const hasDeadline = Boolean(form.submissionTargetDeadlineEnabled);
                  return (
                    <button
                      type="button"
                      onClick={handleOpenTargetModal}
                      aria-label="Submission Target"
                      title={
                        hasTarget
                          ? hasDeadline
                            ? 'Submission Target aktif (deadline aktif)'
                            : 'Submission Target aktif (tanpa deadline)'
                          : 'Submission Target'
                      }
                      className={
                        hasTarget
                          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer'
                          : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                      }
                    >
                      <Target
                        className={`w-4 h-4 shrink-0 ${
                          hasTarget ? 'text-brand-600' : ''
                        }`}
                      />
                      {hasTarget && (
                        <span className="whitespace-nowrap">
                          {hasDeadline ? 'Target · Deadline Aktif' : 'Target · Tanpa Deadline'}
                        </span>
                      )}
                    </button>
                  );
                })()}

                {(() => {
                  const hasSensitiveQuestions = questions.some(
                    (q) => q.type === 'upload_file' && Boolean(q.uploadSettings?.isSensitive),
                  );
                  const hasVaultPassword = Boolean(form.hasSensitiveVaultPassword);
                  const needsVaultSetup = hasSensitiveQuestions && !hasVaultPassword;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          !hasVaultPassword &&
                          !entitlement.limits.allowSensitiveVault
                        ) {
                          setUpgradeInitialTier('creator');
                          setUpgradeInitialTab('payg');
                          setUpgradeInitialPaygItem('feature_vault_30d');
                          setUpgradeReason(
                            'Fitur Brankas Sensitif tersedia mulai paket Pro atau Ketengan Brankas Sensitif (30 hari).',
                          );
                          setUpgradeModalOpen(true);
                          return;
                        }
                        setActiveSettingModal('vault');
                      }}
                      aria-label="Brankas Sensitif Content"
                      title={
                        needsVaultSetup
                          ? 'Brankas Sensitif Content: Password belum diatur'
                          : hasVaultPassword
                            ? 'Brankas Sensitif Content aktif'
                            : 'Brankas Sensitif Content'
                      }
                      className={
                        needsVaultSetup
                          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl transition-colors cursor-pointer'
                          : hasVaultPassword
                            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer'
                            : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                      }
                    >
                      <ShieldCheck
                        className={`w-4 h-4 shrink-0 ${
                          needsVaultSetup
                            ? 'text-amber-600'
                            : hasVaultPassword
                              ? 'text-brand-600'
                              : ''
                        }`}
                      />
                      {(needsVaultSetup || hasVaultPassword) && (
                        <span className="whitespace-nowrap">
                          {needsVaultSetup ? 'Brankas · Atur Password' : 'Brankas Aktif'}
                        </span>
                      )}
                    </button>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => setShowBannerPlaceholder((prev) => !prev)}
                  aria-label="Aktifkan atau Sembunyikan Banner Formulir"
                  title={showBannerPlaceholder ? 'Sembunyikan Banner' : 'Tambahkan Banner'}
                  className={`inline-flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer ${
                    showBannerPlaceholder || bannerUrl
                      ? 'bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100'
                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
              </>
            );
          })()}
        </div>

        {/* Banner Section */}
        {(showBannerPlaceholder || bannerUrl) && (
          <div className="mb-4">
            <input
              ref={bannerFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file || !formId) return;
                try {
                  setActionBusy(true);
                  const compressed = await compressImageFileToDataUrl(file);
                  setBannerUrl(compressed);
                  bannerUrlRef.current = compressed;
                  if (scheduleMetaSave) scheduleMetaSave();
                  await updateFormMetadata(formId, {
                    title: String(title || 'Formulir Tanpa Judul'),
                    description: String(description || ''),
                    bannerUrl: compressed,
                  });
                } catch (err: any) {
                  setActionError(err?.message || 'Gagal mengunggah banner.');
                } finally {
                  setActionBusy(false);
                  if (bannerFileInputRef.current) bannerFileInputRef.current.value = '';
                }
              }}
              className="hidden"
            />
            {bannerUrl ? (
              <div className="relative group rounded-2xl overflow-hidden border border-slate-200/80 bg-slate-100 h-40 sm:h-48">
                <img
                  src={bannerUrl}
                  alt="Form Banner"
                  className="w-full h-full object-cover"
                />
                {!isClosed && (
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => bannerFileInputRef.current?.click()}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-white/25 hover:bg-white/40 backdrop-blur-md rounded-full transition-colors cursor-pointer"
                    >
                      Ubah Banner
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!formId) return;
                        try {
                          setActionBusy(true);
                          setBannerUrl('');
                          bannerUrlRef.current = '';
                          setShowBannerPlaceholder(false);
                          await updateFormMetadata(formId, {
                            title: String(title || 'Formulir Tanpa Judul'),
                            description: String(description || ''),
                            bannerUrl: '',
                          });
                        } catch (err: any) {
                          setActionError(err?.message || 'Gagal menghapus banner.');
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600/80 hover:bg-red-600 rounded-full transition-colors cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            ) : (
              !isClosed && (
                <div className="relative border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-2xl bg-slate-50/70 hover:bg-brand-50/30 transition-colors p-6 text-center">
                  <button
                    type="button"
                    onClick={() => setShowBannerPlaceholder(false)}
                    aria-label="Tutup Banner"
                    className="absolute top-2.5 right-2.5 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => bannerFileInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 mx-auto cursor-pointer text-slate-600 w-full"
                  >
                    <ImageIcon className="w-8 h-8 text-slate-400" />
                    <span className="text-sm font-semibold text-slate-800">Tambahkan Banner Formulir</span>
                    <span className="text-xs text-brand-600 font-medium">Klik untuk unggah gambar</span>
                    <span className="text-[11px] text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200 mt-1 shadow-2xs">
                      Panduan Ukuran: 1200 x 300 px (Rasio 4:1) · Maks 10MB (PNG, JPG, WebP, GIF)
                    </span>
                  </button>
                </div>
              )
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="form-builder-title"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Judul Formulir
          </label>
          <input
            id="form-builder-title"
            type="text"
            disabled={isClosed}
            maxLength={FORM_TITLE_MAX_LENGTH}
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="Masukkan judul formulir"
            className="w-full text-xl sm:text-2xl font-bold tracking-tight text-slate-900 bg-transparent border-b border-slate-200 pb-2 focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>

        <div>
          <label
            htmlFor="form-builder-description"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Deskripsi (Opsional)
          </label>
          <textarea
            ref={descriptionTextAreaRef}
            id="form-builder-description"
            disabled={isClosed}
            rows={2}
            maxLength={FORM_DESC_MAX_LENGTH}
            value={description}
            onChange={(e) => {
              handleDescriptionChange(e.target.value);
              const target = e.target;
              target.style.height = 'auto';
              target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
            }}
            placeholder="Tambahkan keterangan atau petunjuk untuk pengisi formulir"
            className="w-full text-sm text-slate-700 bg-transparent border-b border-slate-200 pb-2 resize-none focus:outline-none focus:border-brand-600 disabled:opacity-70 overflow-y-auto"
          />
        </div>
      </section>

      {/* Page Tabs, Active Page Settings, & Active Page Questions */}
      {(() => {
        const pages = groupItemsByPage(questions, 'builder');
        const safeActivePageIndex = Math.min(
          activePageIndex,
          Math.max(0, pages.length - 1),
        );
        const activePage = pages[safeActivePageIndex] ?? pages[0];
        const breakCount = Math.max(0, pages.length - 1);

        const isPageBreakUnlocked = isComponentUnlockedByLimits(
          'page_break',
          entitlement.limits,
        );
        const pageBreakLimitReached =
          entitlement.limits.maxPageBreaksPerForm !== null &&
          entitlement.limits.maxPageBreaksPerForm > 0 &&
          breakCount >= entitlement.limits.maxPageBreaksPerForm;
        const addPageLocked =
          (form.status === 'Published' && !isPageBreakUnlocked) ||
          pageBreakLimitReached;

        const getEffectiveModeForPage = (idx: number): PageBreakMode => {
          if (pages.length <= 1 || idx === pages.length - 1) return 'stage';
          if (idx === 0) return firstPageSettings.mode === 'pagination' ? 'pagination' : 'stage';
          return pages[idx]?.breakItem?.pageBreakSettings?.mode === 'stage'
            ? 'stage'
            : 'pagination';
        };

        const builderPageTabs: BuilderPageTabItem[] = pages.map((page, idx) => ({
          pageIndex: idx,
          title:
            idx === 0
              ? firstPageSettings.title?.trim() || 'Halaman 1'
              : page.breakItem?.title?.trim() || `Halaman ${idx + 1}`,
          effectiveMode: getEffectiveModeForPage(idx),
          questionCount: page.items.length,
        }));

        const totalSubmitStages = pages.filter(
          (_, idx) => getEffectiveModeForPage(idx) === 'stage',
        ).length;
        const hasPreviousStage = pages
          .slice(0, safeActivePageIndex)
          .some((_, idx) => getEffectiveModeForPage(idx) === 'stage');

        const activePageSettingsValue: ActivePageSettingsValue =
          safeActivePageIndex === 0
            ? toActivePageSettingsValue(firstPageSettings)
            : (() => {
                const pb = (activePage.breakItem?.pageBreakSettings ??
                  {}) as PageBreakSettings;
                return {
                  title:
                    activePage.breakItem?.title ??
                    `Halaman ${safeActivePageIndex + 1}`,
                  description: activePage.breakItem?.description ?? '',
                  mode: pb.mode === 'stage' ? 'stage' : 'pagination',
                  allowSkipNextTime: Boolean(pb.allowSkipNextTime),
                  gateCondition: (pb.gateCondition ?? 'approved') as StageGateCondition,
                  approvementEnabled: Boolean(pb.approvementEnabled),
                  approvementRoles:
                    pb.approvementRoles && pb.approvementRoles.length > 0
                      ? pb.approvementRoles
                      : ['owner'],
                  openAt: pb.openAt ?? null,
                  closeAt: pb.closeAt ?? null,
                  nextButtonLabel: pb.nextButtonLabel ?? '',
                  takeItemListId: pb.takeItemListId ?? null,
                  takeItemListTitle: pb.takeItemListTitle ?? null,
                };
              })();

        const hasRequiredQuestions = activePage.items.some(
          (q) => !isNonInputQuestionType(q.type) && Boolean(q.required),
        );
        const modeLocked = Boolean(
          (form.responseCount ?? 0) > 0 &&
            pages.length > 1 &&
            safeActivePageIndex < pages.length - 1,
        );

        const activeIndexInPage = activeQuestionId
          ? activePage.items.findIndex((q) => q.id === activeQuestionId)
          : -1;
        const activeQuestionOnPage =
          activeIndexInPage !== -1 ? activePage.items[activeIndexInPage] : null;

        return (
          <>
            <FormPageTabBar
              pages={builderPageTabs}
              activePageIndex={safeActivePageIndex}
              disabled={isClosed}
              busy={actionBusy}
              addPageLocked={addPageLocked}
              onSelectPage={(idx) => {
                activePageIndexRef.current = idx;
                setActivePageIndex(idx);
                activeQuestionIdRef.current = null;
                setActiveQuestionId(null);
              }}
              onAddPage={() => void handleAddPage()}
            />

            <ActivePageSettingsCard
              pageIndex={safeActivePageIndex}
              totalPages={pages.length}
              value={activePageSettingsValue}
              disabled={isClosed}
              modeLocked={modeLocked}
              hasPreviousStage={hasPreviousStage}
              hasRequiredQuestions={hasRequiredQuestions}
              totalSubmitStages={totalSubmitStages}
              takeItemLists={takeItemLists}
              onCreateTakeItemList={handleCreateStageTakeItem}
              onChange={handleActivePageSettingsChange}
              onDeletePage={
                pages.length > 1 && safeActivePageIndex > 0
                  ? () => {
                      if (activePage.items.length > 0) {
                        setConfirmDeletePageIndex(safeActivePageIndex);
                      } else {
                        void executeDeletePageAt(safeActivePageIndex);
                      }
                    }
                  : undefined
              }
            />

            {/* Questions List for Active Page */}
            <section className="space-y-4">
              {!isArchived &&
                form.status !== 'Published' &&
                (() => {
                  const lockedInForm = Array.from(
                    new Set(
                      questions
                        .map((q) => q.type)
                        .filter(
                          (t): t is PremiumComponentType =>
                            isPremiumComponentType(t) &&
                            !isComponentUnlockedByLimits(t, entitlement.limits),
                        ),
                    ),
                  );
                  if (lockedInForm.length === 0) return null;
                  return (
                    <div className="px-4 py-3 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs sm:text-sm text-amber-900 leading-relaxed">
                      Mode pratinjau fitur premium:{' '}
                      <strong className="font-semibold">
                        {lockedInForm
                          .map((t) => PREMIUM_COMPONENT_LABELS[t])
                          .join(', ')}
                      </strong>{' '}
                      dapat dicoba dan dilihat di Preview. Untuk menerbitkan
                      formulir, aktifkan Paket atau Ketengan saat klik
                      Publikasikan.
                    </div>
                  );
                })()}

              {activePage.items.length === 0 ? (
                <div className="fb-finance-surface border border-dashed border-slate-300 rounded-3xl p-8 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    Belum ada komponen pada Halaman {safeActivePageIndex + 1}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Pilih kategori komponen di toolbar bawah untuk menambahkan ke
                    halaman ini.
                  </p>
                </div>
              ) : (
                activePage.items.map((question, itemIdx) => {
                  const globalIdx = questions.findIndex(
                    (q) => q.id === question.id,
                  );
                  const resolvedIdx = globalIdx !== -1 ? globalIdx : 0;
                  const isItemActive = !isClosed && activeQuestionId === question.id;
                  return (
                    <div
                      key={question.id}
                      ref={(node) => {
                        if (node) {
                          questionCardRefs.current[question.id] = node;
                        } else {
                          delete questionCardRefs.current[question.id];
                        }
                      }}
                      onPointerDownCapture={() => {
                        if (!isClosed && activeQuestionIdRef.current !== question.id) {
                          activeQuestionIdRef.current = question.id;
                          setActiveQuestionId(question.id);
                        }
                      }}
                      onFocusCapture={() => {
                        if (!isClosed && activeQuestionIdRef.current !== question.id) {
                          activeQuestionIdRef.current = question.id;
                          setActiveQuestionId(question.id);
                        }
                      }}
                      className="scroll-mt-6 scroll-mb-24"
                    >
                      <QuestionEditorCard
                        question={question}
                        formId={form.id}
                        disabled={isClosed}
                        isActive={isItemActive}
                        ownerTeam={
                          profile
                            ? { uid: profile.uid, name: profile.name }
                            : undefined
                        }
                        partnerTeams={partnerTeams}
                        maxUploadSizeMB={entitlement.limits.maxUploadSizeMB}
                        hasVaultPassword={Boolean(form.hasSensitiveVaultPassword)}
                        allowSensitiveVault={entitlement.limits.allowSensitiveVault}
                        onRequireVaultUpgrade={() => {
                          setUpgradeInitialTier('creator');
                          setUpgradeInitialTab('payg');
                          setUpgradeInitialPaygItem('feature_vault_30d');
                          setUpgradeReason(
                            'Fitur Brankas Sensitif tersedia mulai paket Pro atau Ketengan Brankas Sensitif (30 hari).',
                          );
                          setUpgradeModalOpen(true);
                        }}
                        onOpenVaultSettings={() => setActiveSettingModal('vault')}
                        takeItemLists={takeItemLists}
                        onCreateTakeItemList={handleCreateStageTakeItem}
                        canMoveUp={itemIdx > 0}
                        canMoveDown={itemIdx < activePage.items.length - 1}
                        onChange={handleQuestionChange}
                        onDuplicate={() =>
                          void handleDuplicateQuestion(question, resolvedIdx)
                        }
                        onDelete={() => void handleDeleteQuestion(question.id)}
                        onMoveUp={() => void handleMoveQuestion(resolvedIdx, 'up')}
                        onMoveDown={() =>
                          void handleMoveQuestion(resolvedIdx, 'down')
                        }
                      />
                      {pages.length > 1 && isItemActive && (
                        <div className="mt-1.5 px-3.5 py-2 bg-slate-50/90 border border-slate-200/80 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-600">
                            Pindahkan ke halaman
                          </span>
                          <select
                            aria-label="Pindahkan komponen ke halaman lain"
                            value={safeActivePageIndex}
                            onChange={(e) => {
                              const nextIdx = Number.parseInt(e.target.value, 10);
                              if (
                                Number.isFinite(nextIdx) &&
                                nextIdx !== safeActivePageIndex
                              ) {
                                void handleMoveQuestionToPage(
                                  question.id,
                                  nextIdx,
                                );
                              }
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-brand-600 cursor-pointer"
                          >
                            {builderPageTabs.map((tab) => (
                              <option key={tab.pageIndex} value={tab.pageIndex}>
                                {tab.pageIndex + 1}. {tab.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            {/* Sticky Bottom Component Category Toolbar + Floating Picker */}
            {!isClosed && (
              <ComponentCategoryDock
                activeCategory={activeComponentModal}
                disabled={isClosed}
                busy={actionBusy}
                insertTarget={
                  activeQuestionOnPage
                    ? {
                        position: activeIndexInPage + 1,
                        label: getQuestionPreviewLabel(activeQuestionOnPage),
                      }
                    : null
                }
                onClearInsertTarget={() => {
                  activeQuestionIdRef.current = null;
                  setActiveQuestionId(null);
                }}
                lockedTypes={
                  new Set(
                    PREMIUM_COMPONENT_TYPES.filter(
                      (t) => !isComponentUnlockedByLimits(t, entitlement.limits),
                    ),
                  )
                }
                sectionAriaLabel="Tambah komponen formulir"
                toolbarAriaLabel="Kategori komponen formulir"
                onChangeCategory={setActiveComponentModal}
                onConfirmAdd={handleAddQuestion}
              />
            )}
          </>
        );
      })()}
      </div>
    </div>

      {/* Form Settings Modals (Quota, Item) */}
      {activeSettingModal === 'quota' && (
        <QuotaSettingsModal
          onClose={() => {
            void handleLimitBlur();
            void handlePerUserLimitBlur();
            setActiveSettingModal(null);
          }}
          disabled={isClosed || actionBusy}
          disabledReason={
            isArchived
              ? 'Formulir sedang berada di Arsip sehingga kuota pengisian tidak dapat diubah.'
              : isClosed
                ? 'Formulir berstatus Closed sehingga kuota pengisian tidak dapat diubah.'
                : undefined
          }
          saveState={saveState}
          responseCount={form.responseCount}
          responseLimitEnabled={responseLimitEnabled}
          responseLimitInput={responseLimitInput}
          allowUnlimitedResponses={allowUnlimitedResponses}
          maxAllowedResponses={maxAllowedResponses}
          onLimitModeChange={(enabled) => void handleLimitModeChange(enabled)}
          onLimitValueChange={handleLimitValueChange}
          onLimitBlur={() => void handleLimitBlur()}
          perUserResponseLimitEnabled={perUserResponseLimitEnabled}
          perUserResponseLimitInput={perUserResponseLimitInput}
          maxPerUserResponses={FORM_RESPONSE_LIMIT_MAX}
          onPerUserLimitModeChange={(enabled) =>
            void handlePerUserLimitModeChange(enabled)
          }
          onPerUserLimitValueChange={handlePerUserLimitValueChange}
          onPerUserLimitBlur={() => void handlePerUserLimitBlur()}
        />
      )}

      {confirmDeletePageIndex !== null && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setConfirmDeletePageIndex(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full p-6 border border-slate-200 space-y-4 fb-modal-panel">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Hapus Halaman {confirmDeletePageIndex + 1}?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmDeletePageIndex(null)}
                aria-label="Tutup konfirmasi hapus halaman"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Komponen yang ada di halaman ini akan digabungkan ke halaman
              sebelumnya agar tidak hilang.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeletePageIndex(null)}
                className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() =>
                  void executeDeletePageAt(confirmDeletePageIndex)
                }
                className="min-h-10 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-full transition-colors cursor-pointer"
              >
                Hapus Halaman
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSettingModal === 'target' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => void handleSaveTargetConfig(e)}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Submission Target</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan submission target"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Status Submission Target
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    {targetEnabledDraft
                      ? 'Aktif · Target pengisian dan progres responden dicatat.'
                      : 'Nonaktif · Aktifkan untuk mengatur deadline dan panduan.'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={targetEnabledDraft}
                  aria-label="Aktifkan atau nonaktifkan Submission Target"
                  disabled={isClosed || savingTargetConfig}
                  onClick={() => {
                    setTargetEnabledDraft((prev) => !prev);
                    setTargetConfigError(null);
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    targetEnabledDraft ? 'bg-brand-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      targetEnabledDraft ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div
                className={`space-y-3 transition-opacity ${
                  targetEnabledDraft ? 'opacity-100' : 'opacity-50'
                }`}
              >
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="form-target-fixed-deadline-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Batas Waktu / Deadline (Opsional)
                    </label>
                    {targetFixedDeadlineDraft && (
                      <button
                        type="button"
                        disabled={isClosed || savingTargetConfig || !targetEnabledDraft}
                        onClick={() => {
                          setTargetFixedDeadlineDraft('');
                          setTargetConfigError(null);
                        }}
                        className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                      >
                        Tanpa deadline
                      </button>
                    )}
                  </div>
                  <input
                    id="form-target-fixed-deadline-input"
                    type="datetime-local"
                    disabled={isClosed || savingTargetConfig || !targetEnabledDraft}
                    value={targetFixedDeadlineDraft}
                    onChange={(e) => {
                      setTargetFixedDeadlineDraft(e.target.value);
                      setTargetConfigError(null);
                    }}
                    className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-600 font-mono tabular-nums disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                  />
                  <p className="text-[11px] text-slate-500">
                    Kosongkan jika tanpa deadline. Jika diisi, batas waktu ditentukan oleh pemilik formulir untuk seluruh responden.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="form-target-description-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Panduan / Keterangan untuk Responden (Opsional)
                  </label>
                  <textarea
                    id="form-target-description-input"
                    rows={3}
                    maxLength={1000}
                    disabled={isClosed || savingTargetConfig || !targetEnabledDraft}
                    value={targetDescriptionDraft}
                    onChange={(e) => {
                      setTargetDescriptionDraft(e.target.value);
                      setTargetConfigError(null);
                    }}
                    placeholder="Contoh: Ambil item terlebih dahulu lalu selesaikan sebelum batas waktu."
                    className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 resize-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {targetConfigError && (
                <p role="alert" className="text-xs text-red-600">
                  {targetConfigError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              {!isClosed && (
                <button
                  type="submit"
                  disabled={savingTargetConfig}
                  className="inline-flex items-center gap-1.5 min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  {savingTargetConfig && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Simpan</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      <FormBriefModal
        form={briefOpen ? form : null}
        ownerId={profile?.uid ?? ''}
        onClose={() => setBriefOpen(false)}
      />

      <FormVaultSettingsModal
        open={activeSettingModal === 'vault'}
        formId={form.id}
        formTitle={form.title}
        hasVaultPassword={Boolean(form.hasSensitiveVaultPassword)}
        ownerEmail={profile.email}
        readOnly={isArchived}
        onClose={() => setActiveSettingModal(null)}
        onUpdated={() => {
          setSaveState('saved');
          setActionError(null);
        }}
      />

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        initialTab={upgradeInitialTab}
        initialPaygItem={upgradeInitialPaygItem}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
          setUpgradeInitialTab('pass');
          setUpgradeInitialPaygItem(undefined);
        }}
      />

      <QrCodeModal
        target={
          qrModalOpen && formId
            ? {
                url: buildShareUrl(`/f/${formId}`),
                title: form.title || 'Formulir Forbuz',
                category: 'Formulir Forbuz',
                subtitle: form.description?.trim() || undefined,
              }
            : null
        }
        onClose={() => setQrModalOpen(false)}
      />
    </>
  );
}
