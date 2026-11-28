import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlignLeft,
  ArchiveRestore,
  ArrowLeft,
  Banknote,
  Check,
  CopyPlus,
  ExternalLink,
  Eye,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  ScrollText,
  Send,
  Share2,
  Table2,
  Type,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { QuestionEditorCard } from '@/src/features/form-builder/QuestionEditorCard';
import { FormBriefModal } from '@/src/features/forms/FormBriefModal';
import { checkAndIncrementFormQuotaOnServer } from '@/src/services/billingService';
import {
  addFormQuestion,
  closeForm,
  createFormBatch,
  deleteFormQuestion,
  duplicateFormQuestion,
  FORM_DESC_MAX_LENGTH,
  FORM_FEE_MAX,
  FORM_RESPONSE_LIMIT_MAX,
  FORM_TITLE_MAX_LENGTH,
  publishForm,
  reorderFormQuestions,
  saveFormQuestion,
  setFormArchived,
  subscribeBatchGroup,
  subscribeForm,
  subscribeFormPrivateFee,
  subscribeFormQuestions,
  updateFormMetadata,
  updateFormPrivateFee,
  updateFormResponseLimit,
  updateFormTakeItemConfig,
} from '@/src/services/formBuilderService';
import {
  createTakeItemList,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import type {
  BatchGroup,
  FormQuestion,
  FormSummary,
  QuestionType,
  TakeItemList,
} from '@/src/types/form';
import type { TeamConnection } from '@/src/types/user';
import { buildShareUrl } from '@/src/utils/shareUrl';

const ADD_COMPONENT_OPTIONS: {
  type: QuestionType;
  label: string;
  icon: typeof Type;
}[] = [
  { type: 'short_text', label: 'Teks Singkat', icon: Type },
  { type: 'long_text', label: 'Teks Panjang', icon: AlignLeft },
  { type: 'choice', label: 'Pilihan', icon: ListChecks },
  { type: 'choice_team', label: 'Pilih Tim', icon: Users },
  { type: 'upload_file', label: 'Unggah File', icon: Upload },
  { type: 'social_media', label: 'Media Sosial', icon: Share2 },
];

export function FormBuilderPage() {
  const { formId } = useParams<{ formId: string }>();
  const { profile, entitlement, refreshEntitlement } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState<FormSummary | null>(null);
  const [formLoaded, setFormLoaded] = useState(false);
  const [batchGroup, setBatchGroup] = useState<BatchGroup | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [partnerTeams, setPartnerTeams] = useState<TeamConnection[]>([]);
  const [responseLimitEnabled, setResponseLimitEnabled] = useState(false);
  const [responseLimitInput, setResponseLimitInput] = useState('10');
  const [privateFee, setPrivateFee] = useState(0);
  const [activeSettingModal, setActiveSettingModal] = useState<
    'quota' | 'item' | 'fee' | null
  >(null);
  const [feeInput, setFeeInput] = useState('');
  const [savingFee, setSavingFee] = useState(false);

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);

  const metaTimerRef = useRef<number | null>(null);
  const limitTimerRef = useRef<number | null>(null);
  const questionTimersRef = useRef<Record<string, number>>({});
  const isLocalMetaDirtyRef = useRef(false);
  const isLocalLimitDirtyRef = useRef(false);
  const dirtyQuestionIdsRef = useRef<Set<string>>(new Set());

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

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!formId || !profileUid) {
      setForm(null);
      setQuestions([]);
      setPrivateFee(0);
      setFormLoaded(false);
      setQuestionsLoaded(false);
      return;
    }

    const unsubForm = subscribeForm(formId, (nextForm) => {
      setForm(nextForm);
      setFormLoaded(true);
      if (nextForm && !isLocalMetaDirtyRef.current) {
        setTitle(nextForm.title);
        setDescription(nextForm.description);
      }
      if (nextForm && !isLocalLimitDirtyRef.current) {
        const hasLimit =
          typeof nextForm.responseLimit === 'number' && nextForm.responseLimit >= 1;
        setResponseLimitEnabled(hasLimit);
        if (hasLimit) {
          setResponseLimitInput(String(nextForm.responseLimit));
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

    const unsubPrivateFee = subscribeFormPrivateFee(
      formId,
      setPrivateFee,
      () => setPrivateFee(0),
    );

    return () => {
      unsubForm();
      unsubQuestions();
      unsubPrivateFee();
      if (metaTimerRef.current) window.clearTimeout(metaTimerRef.current);
      if (limitTimerRef.current) window.clearTimeout(limitTimerRef.current);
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
  const allowUnlimitedResponses = entitlement.effectiveTier !== 'starter';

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
        setActionError(
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan perubahan pertanyaan.',
        );
      }
    }, 700);
  };

  const handleAddQuestion = async (type: QuestionType) => {
    if (!formId || isClosed) return;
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
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal menambahkan pertanyaan baru.',
      );
    } finally {
      setActionBusy(false);
    }
  };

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
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Aktifkan ${PLAN_DEFINITIONS[nextTier].name} untuk menambah daftar item.`,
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

  const handleLimitModeChange = async (enabled: boolean) => {
    if (!formId || isClosed) return;
    if (!enabled && !allowUnlimitedResponses) {
      setActiveSettingModal(null);
      setUpgradeInitialTier('pic');
      setUpgradeReason(
        'Paket Starter mendukung maksimal 100 respons per formulir. Aktifkan PIC Pass atau lebih tinggi untuk kuota lebih tinggi.',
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

  const handlePublish = async () => {
    if (!formId || isClosed) return;
    setActionError(null);
    setActionBusy(true);
    try {
      await flushPendingSaves();
      await publishForm(formId);
    } catch (error) {
      setSaveState('idle');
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
        `Duplikasi sheet formulir tersedia mulai PIC Pass (hingga ${PLAN_DEFINITIONS.pic.limits.maxBatchesPerGroup} sheet/grup).`,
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
      const check = await checkAndIncrementFormQuotaOnServer();
      if (!check.allowed) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          check.message || 'Kuota formulir Anda telah tercapai untuk membuat sheet baru.',
        );
        setUpgradeModalOpen(true);
        return;
      }

      await flushPendingSaves();
      const newFormId = await createFormBatch(
        form,
        profile.uid,
        profile.name,
        maxBatches,
      );
      void refreshEntitlement();
      navigate(`/forms/${newFormId}/edit`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuat sheet baru.',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenFeeModal = () => {
    setFeeInput(privateFee > 0 ? String(privateFee) : '');
    setActiveSettingModal('fee');
  };

  const handleSaveFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId || !profile || savingFee) return;
    const digitsOnly = feeInput.replace(/[^0-9]/g, '');
    const parsed = Number.parseInt(digitsOnly, 10);
    const nextFee =
      Number.isFinite(parsed) && parsed > 0
        ? Math.min(FORM_FEE_MAX, parsed)
        : 0;
    setSavingFee(true);
    setSaveState('saving');
    setActionError(null);
    try {
      await updateFormPrivateFee(formId, profile.uid, nextFee);
      setSaveState('saved');
      setActiveSettingModal(null);
    } catch (error) {
      setSaveState('idle');
      setActionError(
        error instanceof Error ? error.message : 'Gagal menyimpan nominal fee.',
      );
    } finally {
      setSavingFee(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke Forbiz untuk mengedit formulir." />
      </div>
    );
  }

  if (!formLoaded || !questionsLoaded) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat editor formulir...</p>
      </div>
    );
  }

  if (!form || !isOwner) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto">
        <p className="text-base font-semibold text-slate-900">
          Formulir tidak ditemukan
        </p>
        <p className="mt-1 text-sm text-slate-600 mb-5">
          Formulir mungkin telah dihapus atau Anda tidak memiliki izin mengeditnya.
        </p>
        <button
          type="button"
          onClick={() => navigate('/forms')}
          className="px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
        >
          Kembali ke Formulir Saya
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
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

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleOpenPreview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>

          <Link
            to={`/forms/${form.id}/sheet`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Table2 className="w-3.5 h-3.5" />
            Live Sheet
          </Link>

          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleOpenBrief()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ScrollText className="w-3.5 h-3.5" />
            Brief
          </button>

          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleCreateBatch()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            Buat Sheet
          </button>

          {form.status === 'Published' && (
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
          )}

          {!isArchived && form.status === 'Draft' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LockOpen className="w-3.5 h-3.5" />
              Buka Kembali
            </button>
          )}
        </div>
      </div>

      {confirmClose && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-amber-900">
            Menutup formulir akan menghentikan pengiriman baru sementara hingga Anda membukanya kembali.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClose(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleCloseForm()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              Ya, Tutup Formulir
            </button>
          </div>
        </div>
      )}

      {isArchived ? (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-slate-700">
          <span>
            Formulir ini sedang berada di <strong>Arsip</strong> dan bersifat hanya-baca.
          </span>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void handleRestoreArchivedForm()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            <ArchiveRestore className="w-3.5 h-3.5" />
            Pulihkan
          </button>
        </div>
      ) : isClosed ? (
        <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 text-sm text-slate-700">
          Formulir ini berstatus <strong>Closed</strong> dan sementara tidak menerima jawaban.
        </div>
      ) : null}

      {actionError && (
        <div
          role="alert"
          className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl"
        >
          {actionError}
        </div>
      )}

      {/* Form Title & Description */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
          {(() => {
            const hasLimit =
              typeof form.responseLimit === 'number' && form.responseLimit >= 1;
            const hasItem = Boolean(form.takeItemListId);
            const hasFee = privateFee > 0;

            return (
              <>
                <button
                  type="button"
                  onClick={() => setActiveSettingModal('quota')}
                  aria-label="Kuota pengisian"
                  title={
                    hasLimit
                      ? `Kuota pengisian: ${form.responseCount}/${form.responseLimit}`
                      : 'Kuota pengisian'
                  }
                  className={
                    hasLimit
                      ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
                  }
                >
                  <Users
                    className={`w-4 h-4 shrink-0 ${
                      hasLimit ? 'text-brand-600' : ''
                    }`}
                  />
                  {hasLimit && (
                    <span className="font-mono tabular-nums">
                      {form.responseCount}/{form.responseLimit}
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
                      ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer max-w-[200px]'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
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
                  onClick={handleOpenFeeModal}
                  aria-label="Fee"
                  title={
                    hasFee
                      ? `Fee: Rp ${new Intl.NumberFormat('id-ID').format(privateFee)}`
                      : 'Fee'
                  }
                  className={
                    hasFee
                      ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer'
                      : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
                  }
                >
                  <Banknote
                    className={`w-4 h-4 shrink-0 ${
                      hasFee ? 'text-brand-600' : ''
                    }`}
                  />
                  {hasFee && (
                    <span className="font-mono tabular-nums">
                      Rp {new Intl.NumberFormat('id-ID').format(privateFee)}
                    </span>
                  )}
                </button>
              </>
            );
          })()}
        </div>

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
            className="w-full text-xl font-bold text-slate-900 bg-transparent border-b border-slate-200 pb-2 focus:outline-none focus:border-brand-600 disabled:opacity-70"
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
            id="form-builder-description"
            disabled={isClosed}
            rows={2}
            maxLength={FORM_DESC_MAX_LENGTH}
            value={description}
            onChange={(e) => handleDescriptionChange(e.target.value)}
            placeholder="Tambahkan keterangan atau petunjuk untuk pengisi formulir"
            className="w-full text-sm text-slate-700 bg-transparent border-b border-slate-200 pb-2 resize-none focus:outline-none focus:border-brand-600 disabled:opacity-70"
          />
        </div>
      </section>

      {/* Questions List */}
      <section className="space-y-4">
        {questions.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              Belum ada komponen pertanyaan
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Pilih salah satu jenis input di bawah untuk mulai menyusun formulir.
            </p>
          </div>
        ) : (
          questions.map((question, index) => (
            <QuestionEditorCard
              key={question.id}
              question={question}
              disabled={isClosed}
              ownerTeam={
                profile ? { uid: profile.uid, name: profile.name } : undefined
              }
              partnerTeams={partnerTeams}
              maxUploadSizeMB={entitlement.limits.maxUploadSizeMB}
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

      {/* Add Input Bar */}
      {!isClosed && (
        <section className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500 mb-3">
            Tambah Komponen Input
          </p>
          <div className="flex flex-wrap gap-2">
            {ADD_COMPONENT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.type}
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleAddQuestion(opt.type)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-50 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 hover:border-brand-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Icon className="w-4 h-4" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Form Settings Modals (Quota, Item, Private Fee) */}
      {activeSettingModal === 'quota' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Kuota Pengisian
                </h2>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                  {typeof form.responseLimit === 'number' && form.responseLimit >= 1
                    ? `${form.responseCount}/${form.responseLimit} terisi`
                    : `${form.responseCount} terisi · Tanpa batas`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup kuota pengisian"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <select
                disabled={isClosed || actionBusy}
                value={responseLimitEnabled ? 'limited' : 'unlimited'}
                aria-label="Mode kuota pengisian"
                onChange={(e) =>
                  void handleLimitModeChange(e.target.value === 'limited')
                }
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-brand-600 cursor-pointer disabled:opacity-70"
              >
                <option value="unlimited" disabled={!allowUnlimitedResponses}>
                  Tanpa batas
                  {!allowUnlimitedResponses ? ' (PIC / Kreator / Agensi Pass)' : ''}
                </option>
                <option value="limited">Batasi kuota pengisian</option>
              </select>

              {responseLimitEnabled && (
                <div>
                  <input
                    type="number"
                    min={1}
                    max={maxAllowedResponses}
                    disabled={isClosed || actionBusy}
                    value={responseLimitInput}
                    aria-label="Maksimal pengisian"
                    placeholder="Maksimal pengisian"
                    onChange={(e) => handleLimitValueChange(e.target.value)}
                    onBlur={() => void handleLimitBlur()}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-brand-600 disabled:opacity-70"
                  />
                  {maxAllowedResponses < 100000 && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Maks. {maxAllowedResponses.toLocaleString('id-ID')} respons untuk paket saat ini.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSettingModal === 'item' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Item</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan item"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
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
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-brand-600 cursor-pointer disabled:opacity-70"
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
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer"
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
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSettingModal === 'fee' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={(e) => void handleSaveFee(e)}
            className="relative z-10 bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Fee</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan fee"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Tersembunyi dari publik dan otomatis terisi di Rekap.
            </p>

            <div>
              <label
                htmlFor="form-private-fee-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nominal Fee (Rp)
              </label>
              <input
                id="form-private-fee-input"
                type="number"
                min={0}
                max={FORM_FEE_MAX}
                autoFocus
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingFee}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {savingFee && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <FormBriefModal
        form={briefOpen ? form : null}
        ownerId={profile?.uid ?? ''}
        onClose={() => setBriefOpen(false)}
      />

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />
    </div>
  );
}
