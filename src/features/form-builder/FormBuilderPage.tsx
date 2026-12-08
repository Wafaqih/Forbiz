import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  Check,
  ClipboardCheck,
  CopyPlus,
  ExternalLink,
  Eye,
  Layers,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  QrCode,
  ScrollText,
  Send,
  ShieldCheck,
  Table2,
  Target,
  Users,
  X,
  FileEdit,
  Image as ImageIcon,
} from 'lucide-react';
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
import { QuestionEditorCard } from '@/src/features/form-builder/QuestionEditorCard';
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
  updateFormApprovement,
  updateFormEditAnswers,
  updateFormMetadata,
  updateFormPerUserResponseLimit,
  updateFormResponseLimit,
  updateFormSchedule,
  updateFormSubmissionTargetConfig,
  updateFormTakeItemConfig,
} from '@/src/services/formBuilderService';
import {
  createTakeItemList,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import type {
  ApprovementRole,
  BatchGroup,
  FormQuestion,
  FormSummary,
  QuestionType,
  TakeItemList,
} from '@/src/types/form';
import type { TeamConnection } from '@/src/types/user';
import type { CompatTimestamp } from '@/src/types/timestamp';
import { ApiError } from '@/src/utils/apiClient';
import { APPROVEMENT_ROLE_LABELS } from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';

function toLocalDateTimeInput(ts?: CompatTimestamp | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '';
  const d = ts.toDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatScheduleChip(
  openAt?: CompatTimestamp | null,
  closeAt?: CompatTimestamp | null,
): string {
  if (openAt && closeAt) {
    return `${formatIndonesianDateTime(openAt)} – ${formatIndonesianDateTime(closeAt)}`;
  }
  if (openAt) {
    return `Mulai ${formatIndonesianDateTime(openAt)}`;
  }
  if (closeAt) {
    return `Hingga ${formatIndonesianDateTime(closeAt)}`;
  }
  return '';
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
  const [activeSettingModal, setActiveSettingModal] = useState<
    | 'quota'
    | 'item'
    | 'schedule'
    | 'approvement'
    | 'target'
    | 'vault'
    | 'edit-answers'
    | null
  >(null);
  const [allowEditAnswersDraft, setAllowEditAnswersDraft] = useState(false);
  const [savingEditAnswers, setSavingEditAnswers] = useState(false);
  const [editAnswersError, setEditAnswersError] = useState<string | null>(null);
  const [confirmEditAnswersSave, setConfirmEditAnswersSave] = useState(false);
  const [scheduleOpenInput, setScheduleOpenInput] = useState('');
  const [scheduleCloseInput, setScheduleCloseInput] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [approvementEnabledDraft, setApprovementEnabledDraft] = useState(false);
  const [approvementRolesDraft, setApprovementRolesDraft] = useState<ApprovementRole[]>([
    'owner',
    'partner',
    'client',
  ]);
  const [approvementError, setApprovementError] = useState<string | null>(null);
  const [savingApprovement, setSavingApprovement] = useState(false);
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

  const metaTimerRef = useRef<number | null>(null);
  const limitTimerRef = useRef<number | null>(null);
  const perUserLimitTimerRef = useRef<number | null>(null);
  const questionTimersRef = useRef<Record<string, number>>({});
  const isLocalMetaDirtyRef = useRef(false);
  const isLocalLimitDirtyRef = useRef(false);
  const isLocalPerUserLimitDirtyRef = useRef(false);
  const dirtyQuestionIdsRef = useRef<Set<string>>(new Set());
  const addQuestionLockRef = useRef(false);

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
        if (dirtyQuestionIdsRef.current.size === 0) {
          return nextQuestions;
        }
        return nextQuestions.map((remoteQ) => {
          if (dirtyQuestionIdsRef.current.has(remoteQ.id)) {
            const localQ = prev.find((p) => p.id === remoteQ.id);
            return localQ ?? remoteQ;
          }
          return remoteQ;
        });
      });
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

  const scheduleMetaSave = useCallback(
    () => {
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
    },
    [formId, isClosed],
  );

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
        await addFormQuestion(
          formId,
          type,
          questionsRef.current.length,
          defaultUploadSize,
        );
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
      await duplicateFormQuestion(formId, question, index + 1);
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

  const handleUpdateTakeItem = async (next: {
    listId: string | null;
    listTitle: string | null;
  }) => {
    if (!formId || isClosed) return;
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormTakeItemConfig(formId, {
        takeItemListId: next.listId,
        takeItemListTitle: next.listTitle,
      });
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui daftar item formulir.',
      );
    }
  };

  const handleCreateAndLinkTakeItem = async () => {
    if (!formId || !profile || isClosed) return;
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && takeItemLists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setActiveSettingModal(null);
      setUpgradeInitialTier(nextTier);
      setUpgradeInitialTab('payg');
      setUpgradeInitialPaygItem('extra_take_items_3');
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Tambah +3 Daftar Item lewat Ketengan atau aktifkan ${PLAN_DEFINITIONS[nextTier].name}.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setActionBusy(true);
    setSaveState('saving');
    setActionError(null);
    try {
      const currentTitle = titleRef.current.trim();
      const defaultTitle = currentTitle
        ? `${currentTitle.slice(0, 170)} - Item`
        : 'Daftar Item';
      const newListId = await createTakeItemList(
        profile.uid,
        profile.name,
        defaultTitle,
      );
      await updateFormTakeItemConfig(formId, {
        takeItemListId: newListId,
        takeItemListTitle: defaultTitle,
      });
      setSaveState('saved');
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal membuat dan menautkan daftar item.',
      );
    } finally {
      setActionBusy(false);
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

  const handleOpenScheduleModal = () => {
    setScheduleOpenInput(toLocalDateTimeInput(form?.submissionOpenAt));
    setScheduleCloseInput(toLocalDateTimeInput(form?.submissionCloseAt));
    setScheduleError(null);
    setActiveSettingModal('schedule');
  };

  const handleOpenApprovementModal = () => {
    const enabled = Boolean(form?.approvementEnabled);
    const roles =
      form?.approvementRoles && form.approvementRoles.length > 0
        ? form.approvementRoles
        : (['owner', 'partner', 'client'] as ApprovementRole[]);
    setApprovementEnabledDraft(enabled);
    setApprovementRolesDraft(roles);
    setApprovementError(null);
    setActiveSettingModal('approvement');
  };

  const handleToggleApprovementRole = (role: ApprovementRole) => {
    setApprovementError(null);
    setApprovementRolesDraft((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleSaveApprovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId || isClosed || savingApprovement) return;
    if (approvementEnabledDraft && approvementRolesDraft.length === 0) {
      setApprovementError('Pilih minimal satu peran yang berhak melakukan Review & Approval.');
      return;
    }

    setSavingApprovement(true);
    setApprovementError(null);
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormApprovement(formId, {
        approvementEnabled: approvementEnabledDraft,
        approvementRoles: approvementRolesDraft,
      });
      setSaveState('saved');
      setActiveSettingModal(null);
    } catch (error) {
      setSaveState('idle');
      setApprovementError(
        error instanceof Error
          ? error.message
          : 'Gagal menyimpan pengaturan Review & Approval.',
      );
    } finally {
      setSavingApprovement(false);
    }
  };

  const handleOpenEditAnswersModal = () => {
    setAllowEditAnswersDraft(Boolean(form?.allowEditAnswers));
    setEditAnswersError(null);
    setConfirmEditAnswersSave(false);
    setActiveSettingModal('edit-answers');
  };

  const handleSaveEditAnswers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId || isClosed || savingEditAnswers) return;
    if (!confirmEditAnswersSave) {
      setConfirmEditAnswersSave(true);
      return;
    }
    setSavingEditAnswers(true);
    setEditAnswersError(null);
    try {
      await updateFormEditAnswers(formId, allowEditAnswersDraft);
      setActiveSettingModal(null);
      setConfirmEditAnswersSave(false);
    } catch (err: any) {
      setEditAnswersError(err?.message || 'Gagal menyimpan pengaturan edit jawaban.');
    } finally {
      setSavingEditAnswers(false);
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

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId || isClosed || savingSchedule) return;

    const openIso = scheduleOpenInput ? new Date(scheduleOpenInput).toISOString() : null;
    const closeIso = scheduleCloseInput ? new Date(scheduleCloseInput).toISOString() : null;

    if (openIso && closeIso && new Date(closeIso).getTime() <= new Date(openIso).getTime()) {
      setScheduleError('Waktu selesai harus lebih lambat dari waktu mulai.');
      return;
    }

    setSavingSchedule(true);
    setScheduleError(null);
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormSchedule(formId, {
        submissionOpenAt: openIso,
        submissionCloseAt: closeIso,
      });
      setSaveState('saved');
      setActiveSettingModal(null);
    } catch (error) {
      setSaveState('idle');
      setScheduleError(
        error instanceof Error ? error.message : 'Gagal menyimpan jadwal pengisian.',
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleClearSchedule = async () => {
    if (!formId || isClosed || savingSchedule) return;
    setSavingSchedule(true);
    setScheduleError(null);
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormSchedule(formId, {
        submissionOpenAt: null,
        submissionCloseAt: null,
      });
      setScheduleOpenInput('');
      setScheduleCloseInput('');
      setSaveState('saved');
      setActiveSettingModal(null);
    } catch (error) {
      setSaveState('idle');
      setScheduleError(
        error instanceof Error ? error.message : 'Gagal menghapus jadwal pengisian.',
      );
    } finally {
      setSavingSchedule(false);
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

      <div className="max-w-3xl mx-auto relative z-10 space-y-6 fb-panel-enter">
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

      {/* Form Title & Description */}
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
            const hasItem = Boolean(form.takeItemListId);
            const hasSchedule = Boolean(
              form.submissionOpenAt || form.submissionCloseAt,
            );
            const scheduleChip = hasSchedule
              ? formatScheduleChip(form.submissionOpenAt, form.submissionCloseAt)
              : '';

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

                <button
                  type="button"
                  onClick={() => setActiveSettingModal('item')}
                  aria-label="Item"
                  title={
                    hasItem
                      ? `Item: ${form.takeItemListTitle || 'Item aktif'}`
                      : 'Item'
                  }
                  className={
                    hasItem
                      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[200px]'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                  }
                >
                  <Layers
                    className={`w-4 h-4 shrink-0 ${
                      hasItem ? 'text-brand-600' : ''
                    }`}
                  />
                  {hasItem && (
                    <span className="truncate">
                      {form.takeItemListTitle || 'Item aktif'}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleOpenScheduleModal}
                  aria-label="Jadwal pengisian"
                  title={hasSchedule ? `Jadwal: ${scheduleChip}` : 'Jadwal pengisian'}
                  className={
                    hasSchedule
                      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[280px]'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                  }
                >
                  <Calendar
                    className={`w-4 h-4 shrink-0 ${
                      hasSchedule ? 'text-brand-600' : ''
                    }`}
                  />
                  {hasSchedule && (
                    <span className="truncate font-mono tabular-nums">
                      {scheduleChip}
                    </span>
                  )}
                </button>

                {(() => {
                  const hasApprovement = Boolean(form.approvementEnabled);
                  const roleLabels = (form.approvementRoles ?? [])
                    .map((r) => APPROVEMENT_ROLE_LABELS[r])
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <button
                      type="button"
                      onClick={handleOpenApprovementModal}
                      aria-label="Review & Approval"
                      title={
                        hasApprovement
                          ? `Review & Approval: ${roleLabels || 'Aktif'}`
                          : 'Review & Approval'
                      }
                      className={
                        hasApprovement
                          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer max-w-[240px]'
                          : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                      }
                    >
                      <ClipboardCheck
                        className={`w-4 h-4 shrink-0 ${
                          hasApprovement ? 'text-brand-600' : ''
                        }`}
                      />
                      {hasApprovement && (
                        <span className="truncate">{roleLabels || 'Review & Approval'}</span>
                      )}
                    </button>
                  );
                })()}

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
                  const hasEditAnswers = Boolean(form.allowEditAnswers);
                  return (
                    <button
                      type="button"
                      onClick={handleOpenEditAnswersModal}
                      aria-label="Edit Jawaban"
                      title={hasEditAnswers ? 'Edit Jawaban: Diizinkan' : 'Edit Jawaban'}
                      className={
                        hasEditAnswers
                          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer'
                          : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-xl transition-colors cursor-pointer'
                      }
                    >
                      <FileEdit
                        className={`w-4 h-4 shrink-0 ${
                          hasEditAnswers ? 'text-brand-600' : ''
                        }`}
                      />
                      {hasEditAnswers && (
                        <span className="whitespace-nowrap">Edit Jawaban</span>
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

      {/* Questions List */}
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
                  {lockedInForm.map((t) => PREMIUM_COMPONENT_LABELS[t]).join(', ')}
                </strong>{' '}
                dapat dicoba dan dilihat di Preview. Untuk menerbitkan formulir, aktifkan Paket atau Ketengan saat klik Publikasikan.
              </div>
            );
          })()}
        {questions.some((q) => q.type === 'page_break') && (() => {
          const breakQuestions = questions.filter((q) => q.type === 'page_break');
          const stageCount = breakQuestions.filter(
            (q) => q.pageBreakSettings?.mode === 'stage',
          ).length;
          const totalPages = breakQuestions.length + 1;
          return (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
              <span>
                <strong className="font-semibold text-slate-700">
                  Halaman 1 (Awal Formulir)
                </strong>
                {' · '}
                <span>Komponen sebelum Halaman Baru pertama</span>
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {totalPages} halaman{stageCount > 0 ? ` · ${stageCount + 1} halaman submit` : ''}
              </span>
            </div>
          );
        })()}
        {questions.length === 0 ? (
          <div className="fb-finance-surface border border-dashed border-slate-300 rounded-3xl p-8 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada komponen pertanyaan
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Pilih kategori komponen di toolbar bawah untuk mulai menyusun formulir.
            </p>
          </div>
        ) : (
          questions.map((question, index) => (
            <QuestionEditorCard
              key={question.id}
              question={question}
              formId={form.id}
              disabled={isClosed}
              ownerTeam={
                profile ? { uid: profile.uid, name: profile.name } : undefined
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
              canMoveUp={index > 0}
              canMoveDown={index < questions.length - 1}
              onChange={handleQuestionChange}
              onDuplicate={() => void handleDuplicateQuestion(question, index)}
              onDelete={() => void handleDeleteQuestion(question.id)}
              onMoveUp={() => void handleMoveQuestion(index, 'up')}
              onMoveDown={() => void handleMoveQuestion(index, 'down')}
            />
          ))
        )}
      </section>
      </div>

      {/* Sticky Bottom Component Category Toolbar + Floating Picker */}
      {!isClosed && (
        <div className="max-w-3xl mx-auto relative z-30 mt-6">
          <ComponentCategoryDock
            activeCategory={activeComponentModal}
            disabled={isClosed}
            busy={actionBusy}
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
        </div>
      )}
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

      {activeSettingModal === 'item' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Item</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan item"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <select
                disabled={isClosed || actionBusy}
                value={form.takeItemListId ?? ''}
                aria-label="Pilih daftar item"
                onChange={(e) => {
                  const selectedId = e.target.value || null;
                  const matched = takeItemLists.find((l) => l.id === selectedId);
                  void handleUpdateTakeItem({
                    listId: selectedId,
                    listTitle: matched?.title ?? null,
                  });
                }}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-brand-600 cursor-pointer disabled:opacity-70"
              >
                <option value="">Tidak menggunakan Item</option>
                {takeItemLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.title}
                  </option>
                ))}
              </select>

              {!isClosed && !form.takeItemListId && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleCreateAndLinkTakeItem()}
                  className="w-full inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Buat Item Baru
                </button>
              )}

              {form.takeItemListId && (
                <Link
                  to={`/take-items/${form.takeItemListId}/edit`}
                  onClick={() => setActiveSettingModal(null)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  Kelola Daftar Item
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="min-h-10 px-5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSettingModal === 'schedule' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => void handleSaveSchedule(e)}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Jadwal Pengisian</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup jadwal pengisian"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="form-schedule-open-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Waktu Mulai
                </label>
                <input
                  id="form-schedule-open-input"
                  type="datetime-local"
                  disabled={isClosed || savingSchedule}
                  value={scheduleOpenInput}
                  onChange={(e) => {
                    setScheduleOpenInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 disabled:opacity-70"
                />
              </div>

              <div>
                <label
                  htmlFor="form-schedule-close-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Waktu Selesai
                </label>
                <input
                  id="form-schedule-close-input"
                  type="datetime-local"
                  disabled={isClosed || savingSchedule}
                  value={scheduleCloseInput}
                  onChange={(e) => {
                    setScheduleCloseInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 disabled:opacity-70"
                />
              </div>

              {scheduleError && (
                <p role="alert" className="text-xs text-red-600">
                  {scheduleError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {(form.submissionOpenAt || form.submissionCloseAt) && !isClosed ? (
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => void handleClearSchedule()}
                  className="min-h-9 px-3.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer"
                >
                  Hapus Jadwal
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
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
                    disabled={savingSchedule}
                    className="inline-flex items-center gap-1.5 min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                  >
                    {savingSchedule && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Simpan</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {activeSettingModal === 'approvement' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => void handleSaveApprovement(e)}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Review &amp; Approval</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan review & approval"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
                <span className="text-sm font-medium text-slate-900">
                  Aktifkan Review &amp; Approval
                </span>
                <input
                  type="checkbox"
                  disabled={isClosed || savingApprovement}
                  checked={approvementEnabledDraft}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setApprovementEnabledDraft(checked);
                    setApprovementError(null);
                    if (checked && approvementRolesDraft.length === 0) {
                      setApprovementRolesDraft(['owner', 'partner', 'client']);
                    }
                  }}
                  className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                />
              </label>

              {approvementEnabledDraft && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-700">
                    Peran yang boleh review
                  </p>
                  <div className="space-y-1.5">
                    {(['owner', 'partner', 'client'] as ApprovementRole[]).map((role) => (
                      <label
                        key={role}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50"
                      >
                        <span className="text-sm text-slate-800">
                          {APPROVEMENT_ROLE_LABELS[role]}
                        </span>
                        <input
                          type="checkbox"
                          disabled={isClosed || savingApprovement}
                          checked={approvementRolesDraft.includes(role)}
                          onChange={() => handleToggleApprovementRole(role)}
                          className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {approvementError && (
                <p role="alert" className="text-xs text-red-600">
                  {approvementError}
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
                  disabled={savingApprovement}
                  className="inline-flex items-center gap-1.5 min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  {savingApprovement && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Simpan</span>
                </button>
              )}
            </div>
          </form>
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

      {activeSettingModal === 'edit-answers' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => void handleSaveEditAnswers(e)}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-3xl shadow-[0_16px_48px_rgba(20,35,65,0.16)] max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Pengaturan Edit Jawaban</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan edit jawaban"
                className="min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl cursor-pointer">
                <div>
                  <span className="block text-sm font-medium text-slate-900">
                    Izinkan Responden Mengedit Jawaban
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Responden dapat mengubah atau memperbarui jawaban mereka setelah dikirim.
                  </span>
                </div>
                <input
                  type="checkbox"
                  disabled={isClosed || savingEditAnswers}
                  checked={allowEditAnswersDraft}
                  onChange={(e) => {
                    setAllowEditAnswersDraft(e.target.checked);
                    setEditAnswersError(null);
                    setConfirmEditAnswersSave(false);
                  }}
                  className="w-4 h-4 accent-brand-600 rounded cursor-pointer shrink-0"
                />
              </label>

              {confirmEditAnswersSave && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
                  <p className="text-xs font-semibold text-amber-900">
                    Konfirmasi Eksekusi Perubahan
                  </p>
                  <p className="text-xs text-amber-800">
                    Apakah Anda yakin ingin menyimpan pengaturan edit jawaban ini? Perubahan akan langsung diterapkan pada formulir.
                  </p>
                </div>
              )}

              {editAnswersError && (
                <p role="alert" className="text-xs text-red-600">
                  {editAnswersError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveSettingModal(null);
                  setConfirmEditAnswersSave(false);
                }}
                className="min-h-10 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                Batal
              </button>
              {!isClosed && (
                <button
                  type="submit"
                  disabled={savingEditAnswers}
                  className="inline-flex items-center gap-1.5 min-h-10 px-5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer"
                >
                  {savingEditAnswers && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{confirmEditAnswersSave ? 'Ya, Simpan & Eksekusi' : 'Simpan'}</span>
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
