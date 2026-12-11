import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ClipboardCheck,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Save,
  Target,
  Users,
  X,
} from 'lucide-react';
import { QuotaSettingsModal } from '@/src/components/QuotaSettingsModal';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  ComponentCategoryDock,
  type ComponentCategory,
} from '@/src/features/form-builder/ComponentPickerModal';
import {
  getQuestionPreviewLabel,
  QuestionEditorCard,
} from '@/src/features/form-builder/QuestionEditorCard';
import {
  createCustomFormTemplate,
  FORM_DESC_MAX_LENGTH,
  FORM_RESPONSE_LIMIT_MAX,
  FORM_TITLE_MAX_LENGTH,
  getFormTemplate,
  updateFormTemplate,
} from '@/src/services/formBuilderService';
import {
  createTakeItemList,
  subscribeUserTakeItemLists,
} from '@/src/services/takeItemService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import {
  isNonInputQuestionType,
  type ApprovementRole,
  type ContentBlockVariant,
  type FormQuestion,
  type FormTemplateQuestionSnapshot,
  type FormTemplateSettingsSnapshot,
  type ImageAlignment,
  type ImageDisplaySize,
  type LinkCardIconKind,
  type PageBreakMode,
  type PageBreakSettings,
  type QuestionType,
  type SectionSettings,
  type TakeItemList,
  type TextDisplaySize,
  type TextDisplayStyle,
  type UploadSettings,
  type VideoAspectRatio,
} from '@/src/types/form';
import type { SocialPlatform } from '@/src/types/socialMedia';
import type { TeamConnection } from '@/src/types/user';
import { APPROVEMENT_ROLE_LABELS } from '@/src/utils/approvement';
import { formatIndonesianDateTime } from '@/src/utils/date';
import { compressImageFileToDataUrl } from '@/src/utils/imageCompression';

function createLocalQuestionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tpl_q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isoToLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatScheduleChipFromIso(
  openAt?: string | null,
  closeAt?: string | null,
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

function buildDefaultTemplateQuestion(
  type: QuestionType,
  order: number,
  maxUploadSizeMB = 5,
): FormQuestion {
  const id = createLocalQuestionId();
  const base: FormQuestion = {
    id,
    type,
    title: '',
    description: '',
    required: false,
    order,
  };

  switch (type) {
    case 'short_text':
      return { ...base, title: 'Pertanyaan Teks Singkat' };
    case 'long_text':
      return { ...base, title: 'Pertanyaan Teks Panjang' };
    case 'number':
      return {
        ...base,
        title: 'Angka / Nominal',
        numberSettings: { mode: 'number', allowDecimal: false, unit: '' },
      };
    case 'date':
      return {
        ...base,
        title: 'Tanggal',
        dateSettings: { includeTime: false },
      };
    case 'choice':
      return {
        ...base,
        title: 'Pertanyaan Pilihan',
        choiceSettings: {
          allowMultiple: false,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: true,
        },
      };
    case 'dropdown':
      return {
        ...base,
        title: 'Pertanyaan Dropdown',
        choiceSettings: {
          allowMultiple: false,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: false,
        },
      };
    case 'checkbox':
      return {
        ...base,
        title: 'Pertanyaan Checkbox',
        choiceSettings: {
          allowMultiple: true,
          options: ['Pilihan 1', 'Pilihan 2'],
          allowOther: false,
        },
      };
    case 'upload_file':
      return {
        ...base,
        title: 'Unggah File',
        uploadSettings: {
          acceptedTypes: ['any'] as UploadSettings['acceptedTypes'],
          maxSizeMB: Math.min(25, Math.max(1, Math.round(maxUploadSizeMB) || 5)),
          allowMultiple: false,
          maxFiles: 5,
        },
      };
    case 'choice_team':
      return {
        ...base,
        title: 'Pilih Tim',
        teamChoiceSettings: { teams: [], allowOther: true },
      };
    case 'metrics_row':
      return {
        ...base,
        title: 'Baris Metrik',
        metricsSettings: {
          fields: [
            { id: 'metric_1', label: 'Metrik 1', type: 'number', unit: '', required: false },
            { id: 'metric_2', label: 'Metrik 2', type: 'currency', required: false },
          ],
        },
      };
    case 'consent':
      return {
        ...base,
        title: 'Konfirmasi Persetujuan',
        required: true,
        consentSettings: {
          statement: 'Saya menyatakan bahwa data yang saya kirimkan adalah benar dan sah.',
          checkboxLabel: 'Saya menyetujui pernyataan di atas',
        },
      };
    case 'whatsapp':
      return {
        ...base,
        title: 'Nomor WhatsApp',
        whatsappSettings: { defaultCountryCode: '+62' },
      };
    case 'social_media':
      return {
        ...base,
        title: 'Media Sosial',
        socialMediaSettings: {
          platforms: [] as SocialPlatform[],
          allowManual: false,
        },
      };
    case 'read_only_text':
      return {
        ...base,
        title: '',
        readOnlyTextSettings: {
          text: '',
          html: '',
          fontSize: 'base' as TextDisplaySize,
          isBold: false,
          isItalic: false,
          displayStyle: 'paragraph' as TextDisplayStyle,
        },
      };
    case 'content_block':
      return {
        ...base,
        title: 'Content Block',
        contentBlockSettings: {
          title: 'Informasi Penting',
          html: '',
          text: 'Berikan panduan atau informasi kepada pengisi formulir di sini.',
          variant: 'info' as ContentBlockVariant,
          stepsEnabled: false,
          steps: [],
        },
      };
    case 'image':
      return {
        ...base,
        title: 'Gambar',
        imageSettings: {
          imageUrl: '',
          caption: '',
          altText: '',
          size: 'md' as ImageDisplaySize,
          alignment: 'center' as ImageAlignment,
          allowZoom: true,
        },
      };
    case 'copy_snippet':
      return {
        ...base,
        title: 'Teks Salin Cepat',
        copySnippetSettings: {
          title: 'Teks untuk Disalin',
          content: '',
          buttonLabel: 'Salin Teks',
          helperText: '',
          monospace: false,
        },
      };
    case 'file_attachment':
      return {
        ...base,
        title: 'File Unduhan',
        fileAttachmentSettings: {
          title: 'Materi / Template Unduhan',
          description: '',
          fileName: '',
          fileUrl: '',
          files: [],
          buttonLabel: 'Unduh File',
        },
      };
    case 'video_embed':
      return {
        ...base,
        title: 'Video Panduan',
        videoEmbedSettings: {
          title: 'Video Panduan',
          caption: '',
          videoUrl: '',
          aspectRatio: '16:9' as VideoAspectRatio,
        },
      };
    case 'link_card':
      return {
        ...base,
        title: 'Kartu Tautan',
        linkCardSettings: {
          title: 'Tautan Referensi',
          description: '',
          url: '',
          buttonLabel: 'Buka Tautan',
          iconKind: 'link' as LinkCardIconKind,
        },
      };
    case 'section':
      return {
        ...base,
        title: 'Bagian Baru',
        sectionSettings: {
          collapsible: false,
          defaultOpen: true,
          showDivider: true,
        } satisfies SectionSettings,
      };
    case 'separator':
      return { ...base, title: 'Separator' };
    case 'page_break':
      return {
        ...base,
        title: 'Halaman Baru',
        pageBreakSettings: {
          mode: 'pagination' as PageBreakMode,
          nextButtonLabel: 'Berikutnya',
        } satisfies PageBreakSettings,
      };
  }
}

function toTemplateSnapshots(
  items: FormQuestion[],
): FormTemplateQuestionSnapshot[] {
  return items.map((q, idx) => ({
    type: q.type,
    title: isNonInputQuestionType(q.type)
      ? (q.title || '').trim()
      : (q.title || '').trim() || 'Pertanyaan Tanpa Judul',
    description: q.description || '',
    required: isNonInputQuestionType(q.type) ? false : Boolean(q.required),
    order: idx,
    ...(q.choiceSettings ? { choiceSettings: q.choiceSettings } : {}),
    ...(q.uploadSettings ? { uploadSettings: q.uploadSettings } : {}),
    ...(q.teamChoiceSettings ? { teamChoiceSettings: q.teamChoiceSettings } : {}),
    ...(q.socialMediaSettings ? { socialMediaSettings: q.socialMediaSettings } : {}),
    ...(q.readOnlyTextSettings ? { readOnlyTextSettings: q.readOnlyTextSettings } : {}),
    ...(q.contentBlockSettings ? { contentBlockSettings: q.contentBlockSettings } : {}),
    ...(q.imageSettings ? { imageSettings: q.imageSettings } : {}),
    ...(q.copySnippetSettings ? { copySnippetSettings: q.copySnippetSettings } : {}),
    ...(q.fileAttachmentSettings ? { fileAttachmentSettings: q.fileAttachmentSettings } : {}),
    ...(q.videoEmbedSettings ? { videoEmbedSettings: q.videoEmbedSettings } : {}),
    ...(q.linkCardSettings ? { linkCardSettings: q.linkCardSettings } : {}),
    ...(q.sectionSettings ? { sectionSettings: q.sectionSettings } : {}),
    ...(q.pageBreakSettings ? { pageBreakSettings: q.pageBreakSettings } : {}),
    ...(q.numberSettings ? { numberSettings: q.numberSettings } : {}),
    ...(q.dateSettings ? { dateSettings: q.dateSettings } : {}),
    ...(q.metricsSettings ? { metricsSettings: q.metricsSettings } : {}),
    ...(q.consentSettings ? { consentSettings: q.consentSettings } : {}),
    ...(q.whatsappSettings ? { whatsappSettings: q.whatsappSettings } : {}),
  }));
}

function fromTemplateSnapshots(
  items: FormTemplateQuestionSnapshot[],
): FormQuestion[] {
  return items.map((q, idx) => ({
    id: createLocalQuestionId(),
    type: q.type,
    title: q.title ?? '',
    description: q.description ?? '',
    required: Boolean(q.required),
    order: idx,
    ...(q.choiceSettings ? { choiceSettings: q.choiceSettings } : {}),
    ...(q.uploadSettings ? { uploadSettings: q.uploadSettings } : {}),
    ...(q.teamChoiceSettings ? { teamChoiceSettings: q.teamChoiceSettings } : {}),
    ...(q.socialMediaSettings ? { socialMediaSettings: q.socialMediaSettings } : {}),
    ...(q.readOnlyTextSettings ? { readOnlyTextSettings: q.readOnlyTextSettings } : {}),
    ...(q.contentBlockSettings ? { contentBlockSettings: q.contentBlockSettings } : {}),
    ...(q.imageSettings ? { imageSettings: q.imageSettings } : {}),
    ...(q.copySnippetSettings ? { copySnippetSettings: q.copySnippetSettings } : {}),
    ...(q.fileAttachmentSettings ? { fileAttachmentSettings: q.fileAttachmentSettings } : {}),
    ...(q.videoEmbedSettings ? { videoEmbedSettings: q.videoEmbedSettings } : {}),
    ...(q.linkCardSettings ? { linkCardSettings: q.linkCardSettings } : {}),
    ...(q.sectionSettings ? { sectionSettings: q.sectionSettings } : {}),
    ...(q.pageBreakSettings ? { pageBreakSettings: q.pageBreakSettings } : {}),
    ...(q.numberSettings ? { numberSettings: q.numberSettings } : {}),
    ...(q.dateSettings ? { dateSettings: q.dateSettings } : {}),
    ...(q.metricsSettings ? { metricsSettings: q.metricsSettings } : {}),
    ...(q.consentSettings ? { consentSettings: q.consentSettings } : {}),
    ...(q.whatsappSettings ? { whatsappSettings: q.whatsappSettings } : {}),
  }));
}

export function TemplateBuilderPage() {
  const { templateId } = useParams<{ templateId?: string }>();
  const navigate = useNavigate();
  const { profile, entitlement } = useAuth();
  const isEditMode = Boolean(templateId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [showBannerBox, setShowBannerBox] = useState(false);
  const [baseSettings, setBaseSettings] = useState<FormTemplateSettingsSnapshot>(
    {},
  );
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [partnerTeams, setPartnerTeams] = useState<TeamConnection[]>([]);

  // Template Form Builder Settings State
  const [responseLimitEnabled, setResponseLimitEnabled] = useState<boolean>(
    () =>
      entitlement.effectiveTier === 'starter' &&
      entitlement.limits.maxResponsesPerForm < 100000,
  );
  const [responseLimitInput, setResponseLimitInput] = useState<string>(() =>
    entitlement.limits.maxResponsesPerForm < 100000
      ? String(entitlement.limits.maxResponsesPerForm)
      : '10',
  );
  const [perUserResponseLimitEnabled, setPerUserResponseLimitEnabled] =
    useState(false);
  const [perUserResponseLimitInput, setPerUserResponseLimitInput] =
    useState('5');
  const [takeItemListId, setTakeItemListId] = useState<string | null>(null);
  const [takeItemListTitle, setTakeItemListTitle] = useState<string | null>(null);
  const [submissionOpenAt, setSubmissionOpenAt] = useState<string | null>(null);
  const [submissionCloseAt, setSubmissionCloseAt] = useState<string | null>(null);
  const [approvementEnabled, setApprovementEnabled] = useState(false);
  const [approvementRoles, setApprovementRoles] = useState<ApprovementRole[]>([
    'owner',
    'partner',
    'client',
  ]);
  const [submissionTargetEnabled, setSubmissionTargetEnabled] = useState(false);
  const [submissionTargetDescription, setSubmissionTargetDescription] =
    useState('');
  const [submissionTargetFixedDeadlineAt, setSubmissionTargetFixedDeadlineAt] =
    useState<string | null>(null);

  // Settings Modal Draft States
  const [activeSettingModal, setActiveSettingModal] = useState<
    'quota' | 'item' | 'schedule' | 'approvement' | 'target' | null
  >(null);
  const [scheduleOpenInput, setScheduleOpenInput] = useState('');
  const [scheduleCloseInput, setScheduleCloseInput] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [approvementEnabledDraft, setApprovementEnabledDraft] = useState(false);
  const [approvementRolesDraft, setApprovementRolesDraft] = useState<
    ApprovementRole[]
  >(['owner', 'partner', 'client']);
  const [approvementError, setApprovementError] = useState<string | null>(null);
  const [targetEnabledDraft, setTargetEnabledDraft] = useState(false);
  const [targetDescriptionDraft, setTargetDescriptionDraft] = useState('');
  const [targetFixedDeadlineDraft, setTargetFixedDeadlineDraft] = useState('');
  const [targetConfigError, setTargetConfigError] = useState<string | null>(
    null,
  );

  // Upgrade Modal State
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('pic');

  const [loading, setLoading] = useState(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeComponentModal, setActiveComponentModal] =
    useState<ComponentCategory | null>(null);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);

  const bannerFileInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionTextAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeQuestionIdRef = useRef<string | null>(null);
  activeQuestionIdRef.current = activeQuestionId;
  const pendingFocusQuestionIdRef = useRef<string | null>(null);
  const questionCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const maxAllowedResponses = Math.min(
    FORM_RESPONSE_LIMIT_MAX,
    entitlement.limits.maxResponsesPerForm,
  );
  const allowUnlimitedResponses =
    entitlement.limits.maxResponsesPerForm >= FORM_RESPONSE_LIMIT_MAX;

  useEffect(() => {
    const el = descriptionTextAreaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }
  }, [description]);

  useEffect(() => {
    if (!profile?.uid) {
      setTakeItemLists([]);
      setPartnerTeams([]);
      return;
    }
    const unsubTakeItems = subscribeUserTakeItemLists(
      profile.uid,
      setTakeItemLists,
    );
    const unsubTeams = subscribeMyTeamConnections(profile.uid, (conns) => {
      setPartnerTeams(conns.filter((c) => c.relationType === 'partner'));
    });
    return () => {
      unsubTakeItems();
      unsubTeams();
    };
  }, [profile?.uid]);

  useEffect(() => {
    if (!isEditMode || !templateId || !profile?.uid) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    getFormTemplate(templateId)
      .then((tpl) => {
        if (cancelled) return;
        const s = tpl.settings ?? {};
        setName(tpl.name || '');
        setDescription(tpl.description || '');
        const initialBanner = s.bannerUrl || '';
        setBannerUrl(initialBanner);
        setShowBannerBox(Boolean(initialBanner));
        setBaseSettings(s);

        const hasLimit =
          typeof s.responseLimit === 'number' && s.responseLimit >= 1;
        setResponseLimitEnabled(hasLimit);
        if (hasLimit) {
          setResponseLimitInput(String(s.responseLimit));
        }

        const hasPerUserLimit =
          typeof s.perUserResponseLimit === 'number' &&
          s.perUserResponseLimit >= 1;
        setPerUserResponseLimitEnabled(hasPerUserLimit);
        if (hasPerUserLimit) {
          setPerUserResponseLimitInput(String(s.perUserResponseLimit));
        }

        setTakeItemListId(s.takeItemListId ?? null);
        setTakeItemListTitle(s.takeItemListTitle ?? null);
        setSubmissionOpenAt(s.submissionOpenAt ?? null);
        setSubmissionCloseAt(s.submissionCloseAt ?? null);

        setApprovementEnabled(Boolean(s.approvementEnabled));
        setApprovementRoles(
          s.approvementRoles && s.approvementRoles.length > 0
            ? s.approvementRoles
            : ['owner', 'partner', 'client'],
        );

        setSubmissionTargetEnabled(Boolean(s.submissionTargetEnabled));
        setSubmissionTargetDescription(s.submissionTargetDescription ?? '');
        setSubmissionTargetFixedDeadlineAt(
          s.submissionTargetDeadlineEnabled
            ? s.submissionTargetFixedDeadlineAt ?? null
            : null,
        );

        setActiveQuestionId(null);
        activeQuestionIdRef.current = null;
        pendingFocusQuestionIdRef.current = null;
        setQuestions(fromTemplateSnapshots(tpl.questions ?? []));
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data template formulir.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEditMode, profile?.uid, templateId]);

  useEffect(() => {
    setActiveQuestionId(null);
    activeQuestionIdRef.current = null;
    pendingFocusQuestionIdRef.current = null;
  }, [templateId]);

  useEffect(() => {
    if (!activeQuestionId) return;
    if (pendingFocusQuestionIdRef.current === activeQuestionId) return;
    if (!loading && !questions.some((q) => q.id === activeQuestionId)) {
      setActiveQuestionId(null);
      activeQuestionIdRef.current = null;
    }
  }, [activeQuestionId, questions, loading]);

  useEffect(() => {
    const pendingId = pendingFocusQuestionIdRef.current;
    if (!pendingId) return;
    if (!questions.some((q) => q.id === pendingId)) return;
    pendingFocusQuestionIdRef.current = null;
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

  const handleAddQuestion = useCallback(
    async (type: QuestionType): Promise<boolean> => {
      const defaultUploadSize = Math.min(5, entitlement.limits.maxUploadSizeMB);
      const newQuestion = buildDefaultTemplateQuestion(
        type,
        0,
        defaultUploadSize,
      );
      const targetActiveId = activeQuestionIdRef.current;

      setQuestions((prev) => {
        const activeIdx = targetActiveId
          ? prev.findIndex((q) => q.id === targetActiveId)
          : -1;
        const insertIdx = activeIdx !== -1 ? activeIdx + 1 : prev.length;
        const next = [...prev];
        next.splice(insertIdx, 0, newQuestion);
        return next.map((item, idx) => ({ ...item, order: idx }));
      });

      activeQuestionIdRef.current = newQuestion.id;
      setActiveQuestionId(newQuestion.id);
      pendingFocusQuestionIdRef.current = newQuestion.id;
      return true;
    },
    [entitlement.limits.maxUploadSizeMB],
  );

  const handleQuestionChange = (updated: FormQuestion) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q)),
    );
  };

  const handleDuplicateQuestion = (question: FormQuestion, index: number) => {
    const clonedSettings = structuredClone(question);
    const nonInput = isNonInputQuestionType(question.type);
    const clonedTitle = nonInput
      ? question.title
        ? `${question.title} (Salinan)`
        : ''
      : `${question.title || 'Pertanyaan'} (Salinan)`;

    const duplicated: FormQuestion = {
      ...clonedSettings,
      id: createLocalQuestionId(),
      title: clonedTitle.slice(0, 200),
    };

    setQuestions((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, duplicated);
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
    activeQuestionIdRef.current = duplicated.id;
    setActiveQuestionId(duplicated.id);
    pendingFocusQuestionIdRef.current = duplicated.id;
  };

  const handleDeleteQuestion = (questionId: string) => {
    if (activeQuestionIdRef.current === questionId) {
      activeQuestionIdRef.current = null;
      setActiveQuestionId(null);
    }
    if (pendingFocusQuestionIdRef.current === questionId) {
      pendingFocusQuestionIdRef.current = null;
    }
    setQuestions((prev) =>
      prev
        .filter((q) => q.id !== questionId)
        .map((item, idx) => ({ ...item, order: idx })),
    );
  };

  const handleMoveQuestion = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    setQuestions((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next.map((item, idx) => ({ ...item, order: idx }));
    });
  };

  // Quota handlers
  const handleLimitModeChange = (enabled: boolean) => {
    if (!enabled && !allowUnlimitedResponses) {
      setActiveSettingModal(null);
      setUpgradeInitialTier('agency');
      setUpgradeReason(
        `Paket ${PLAN_DEFINITIONS[entitlement.effectiveTier].name} mendukung maksimal ${maxAllowedResponses.toLocaleString('id-ID')} respons per formulir. Aktifkan paket Business untuk mode tanpa batas.`,
      );
      setUpgradeModalOpen(true);
      return;
    }

    setResponseLimitEnabled(enabled);
    if (enabled) {
      const parsed = Number.parseInt(responseLimitInput, 10);
      const nextLimit =
        Number.isFinite(parsed) && parsed >= 1
          ? Math.min(maxAllowedResponses, parsed)
          : Math.min(maxAllowedResponses, 10);
      setResponseLimitInput(String(nextLimit));
    }
  };

  const handleLimitValueChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '');
    setResponseLimitInput(digitsOnly);
  };

  const handleLimitBlur = () => {
    if (!responseLimitEnabled) return;
    const parsed = Number.parseInt(responseLimitInput, 10);
    const clamped =
      Number.isFinite(parsed) && parsed >= 1
        ? Math.min(maxAllowedResponses, parsed)
        : 1;
    setResponseLimitInput(String(clamped));
  };

  const handlePerUserLimitModeChange = (enabled: boolean) => {
    setPerUserResponseLimitEnabled(enabled);
    if (enabled) {
      const parsed = Number.parseInt(perUserResponseLimitInput, 10);
      const nextLimit =
        Number.isFinite(parsed) && parsed >= 1
          ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsed)
          : 5;
      setPerUserResponseLimitInput(String(nextLimit));
    }
  };

  const handlePerUserLimitValueChange = (raw: string) => {
    setPerUserResponseLimitInput(raw.replace(/[^0-9]/g, ''));
  };

  const handlePerUserLimitBlur = () => {
    if (!perUserResponseLimitEnabled) return;
    const parsed = Number.parseInt(perUserResponseLimitInput, 10);
    const clamped =
      Number.isFinite(parsed) && parsed >= 1
        ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsed)
        : 1;
    setPerUserResponseLimitInput(String(clamped));
  };

  // Take Item handlers
  const handleCreateAndLinkTakeItem = async () => {
    if (!profile || actionBusy) return;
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
    setActionError(null);
    try {
      const currentName = name.trim();
      const defaultTitle = currentName
        ? `${currentName.slice(0, 170)} - Item`
        : 'Daftar Item';
      const newListId = await createTakeItemList(
        profile.uid,
        profile.name,
        defaultTitle,
      );
      setTakeItemListId(newListId);
      setTakeItemListTitle(defaultTitle);
    } catch (error) {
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
    if (!profile || saving) return null;
    const maxLists = entitlement.limits.maxTakeItemLists;
    if (maxLists !== null && takeItemLists.length >= maxLists) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      setUpgradeInitialTier(nextTier);
      setUpgradeReason(
        `Paket Anda mendukung maksimal ${maxLists} daftar item. Aktifkan ${PLAN_DEFINITIONS[nextTier].name} untuk menambah daftar item.`,
      );
      setUpgradeModalOpen(true);
      return null;
    }

    const baseTitle = stageTitle.trim() || name.trim() || 'Halaman';
    const defaultTitle = `${baseTitle.slice(0, 170)} - Item`;
    const newListId = await createTakeItemList(
      profile.uid,
      profile.name,
      defaultTitle,
    );
    return { listId: newListId, listTitle: defaultTitle };
  };

  // Schedule handlers
  const handleOpenScheduleModal = () => {
    setScheduleOpenInput(isoToLocalDateTimeInput(submissionOpenAt));
    setScheduleCloseInput(isoToLocalDateTimeInput(submissionCloseAt));
    setScheduleError(null);
    setActiveSettingModal('schedule');
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const openIso = scheduleOpenInput
      ? new Date(scheduleOpenInput).toISOString()
      : null;
    const closeIso = scheduleCloseInput
      ? new Date(scheduleCloseInput).toISOString()
      : null;

    if (
      openIso &&
      closeIso &&
      new Date(closeIso).getTime() <= new Date(openIso).getTime()
    ) {
      setScheduleError('Waktu selesai harus lebih lambat dari waktu mulai.');
      return;
    }

    setSubmissionOpenAt(openIso);
    setSubmissionCloseAt(closeIso);
    setScheduleError(null);
    setActiveSettingModal(null);
  };

  const handleClearSchedule = () => {
    setSubmissionOpenAt(null);
    setSubmissionCloseAt(null);
    setScheduleOpenInput('');
    setScheduleCloseInput('');
    setScheduleError(null);
    setActiveSettingModal(null);
  };

  // Review & Approval handlers
  const handleOpenApprovementModal = () => {
    setApprovementEnabledDraft(approvementEnabled);
    setApprovementRolesDraft(
      approvementRoles.length > 0
        ? approvementRoles
        : (['owner', 'partner', 'client'] as ApprovementRole[]),
    );
    setApprovementError(null);
    setActiveSettingModal('approvement');
  };

  const handleToggleApprovementRole = (role: ApprovementRole) => {
    setApprovementError(null);
    setApprovementRolesDraft((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const handleSaveApprovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (approvementEnabledDraft && approvementRolesDraft.length === 0) {
      setApprovementError(
        'Pilih minimal satu peran yang berhak melakukan Review & Approval.',
      );
      return;
    }
    setApprovementEnabled(approvementEnabledDraft);
    setApprovementRoles(approvementRolesDraft);
    setApprovementError(null);
    setActiveSettingModal(null);
  };

  // Submission Target handlers
  const handleOpenTargetModal = () => {
    setTargetEnabledDraft(submissionTargetEnabled);
    setTargetDescriptionDraft(submissionTargetDescription);
    setTargetFixedDeadlineDraft(
      isoToLocalDateTimeInput(submissionTargetFixedDeadlineAt),
    );
    setTargetConfigError(null);
    setActiveSettingModal('target');
  };

  const handleSaveTargetConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDeadline = targetFixedDeadlineDraft.trim();
    const effectiveDeadlineEnabled =
      targetEnabledDraft && trimmedDeadline.length > 0;

    let fixedDeadlineIso: string | null = null;
    if (effectiveDeadlineEnabled) {
      const parsed = new Date(trimmedDeadline);
      if (Number.isNaN(parsed.getTime())) {
        setTargetConfigError('Format deadline tidak valid.');
        return;
      }
      fixedDeadlineIso = parsed.toISOString();
    }

    setSubmissionTargetEnabled(targetEnabledDraft);
    setSubmissionTargetDescription(targetDescriptionDraft);
    setSubmissionTargetFixedDeadlineAt(fixedDeadlineIso);
    setTargetConfigError(null);
    setActiveSettingModal(null);
  };

  const handleSaveTemplate = async () => {
    if (!profile || saving || actionBusy) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setActionError('Nama template wajib diisi.');
      return;
    }

    const parsedLimit = Number.parseInt(responseLimitInput, 10);
    const resolvedResponseLimit = responseLimitEnabled
      ? Math.min(
          maxAllowedResponses,
          Number.isFinite(parsedLimit) && parsedLimit >= 1 ? parsedLimit : 10,
        )
      : null;
    const parsedPerUserLimit = Number.parseInt(perUserResponseLimitInput, 10);
    const resolvedPerUserResponseLimit = perUserResponseLimitEnabled
      ? Math.min(
          FORM_RESPONSE_LIMIT_MAX,
          Number.isFinite(parsedPerUserLimit) && parsedPerUserLimit >= 1
            ? parsedPerUserLimit
            : 5,
        )
      : null;

    setSaving(true);
    setActionError(null);
    try {
      const nextSettings: FormTemplateSettingsSnapshot = {
        ...baseSettings,
        bannerUrl: bannerUrl.trim(),
        responseLimit: resolvedResponseLimit,
        perUserResponseLimit: resolvedPerUserResponseLimit,
        takeItemListId: takeItemListId ?? null,
        takeItemListTitle: takeItemListId ? takeItemListTitle ?? null : null,
        submissionOpenAt: submissionOpenAt ?? null,
        submissionCloseAt: submissionCloseAt ?? null,
        approvementEnabled,
        approvementRoles:
          approvementRoles.length > 0
            ? approvementRoles
            : ['owner', 'partner', 'client'],
        submissionTargetEnabled,
        submissionTargetDescription: submissionTargetDescription.trim(),
        submissionTargetDeadlineEnabled:
          submissionTargetEnabled && Boolean(submissionTargetFixedDeadlineAt),
        submissionTargetDeadlineMode: 'owner',
        submissionTargetFixedDeadlineAt:
          submissionTargetEnabled && submissionTargetFixedDeadlineAt
            ? submissionTargetFixedDeadlineAt
            : null,
      };
      const snapshots = toTemplateSnapshots(questions);

      if (isEditMode && templateId) {
        await updateFormTemplate(templateId, profile.uid, {
          name: trimmedName,
          description,
          questions: snapshots,
          settings: nextSettings,
        });
      } else {
        await createCustomFormTemplate(profile.uid, profile.name, {
          name: trimmedName,
          description,
          questions: snapshots,
          settings: nextSettings,
        });
      }

      navigate('/forms?tab=template&section=custom');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menyimpan template formulir.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk ke akun Forbuz Anda untuk membuat atau mengedit template formulir." />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat template...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto py-10 space-y-4">
        <div className="p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {loadError}
        </div>
        <Link
          to="/forms?tab=template&section=custom"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Template
        </Link>
      </div>
    );
  }

  const parsedQuotaValue = Number.parseInt(responseLimitInput, 10);
  const activeQuotaLabel =
    responseLimitEnabled && Number.isFinite(parsedQuotaValue) && parsedQuotaValue >= 1
      ? Math.min(maxAllowedResponses, parsedQuotaValue)
      : null;
  const parsedPerUserQuotaValue = Number.parseInt(perUserResponseLimitInput, 10);
  const activePerUserQuotaLabel =
    perUserResponseLimitEnabled &&
    Number.isFinite(parsedPerUserQuotaValue) &&
    parsedPerUserQuotaValue >= 1
      ? Math.min(FORM_RESPONSE_LIMIT_MAX, parsedPerUserQuotaValue)
      : null;
  const hasAnyQuotaLabel =
    activeQuotaLabel !== null || activePerUserQuotaLabel !== null;
  const hasSchedule = Boolean(submissionOpenAt || submissionCloseAt);
  const scheduleChip = hasSchedule
    ? formatScheduleChipFromIso(submissionOpenAt, submissionCloseAt)
    : '';
  const approvementRoleLabels = approvementRoles
    .map((r) => APPROVEMENT_ROLE_LABELS[r])
    .filter(Boolean)
    .join(', ');
  const hasTargetDeadline = Boolean(
    submissionTargetEnabled && submissionTargetFixedDeadlineAt,
  );

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <Link
          to="/forms?tab=template&section=custom"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </Link>

        <span className="text-sm font-semibold text-slate-900 hidden sm:inline">
          {isEditMode ? 'Edit Template' : 'Buat Template Baru'}
        </span>

        <button
          type="button"
          disabled={saving || actionBusy}
          onClick={() => void handleSaveTemplate()}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          Simpan Template
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl"
        >
          {actionError}
        </div>
      )}

      {/* Template Settings Toolbar, Banner, Name & Description */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setActiveSettingModal('quota')}
            aria-label="Kuota pengisian"
            title={
              hasAnyQuotaLabel
                ? [
                    activeQuotaLabel !== null
                      ? `Kuota total: Maks. ${activeQuotaLabel}`
                      : null,
                    activePerUserQuotaLabel !== null
                      ? `Maks. ${activePerUserQuotaLabel}x per responden`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Kuota pengisian'
            }
            className={
              hasAnyQuotaLabel
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer'
                : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
            }
          >
            <Users
              className={`w-4 h-4 shrink-0 ${
                hasAnyQuotaLabel ? 'text-brand-600' : ''
              }`}
            />
            {hasAnyQuotaLabel && (
              <span className="font-mono tabular-nums">
                {activeQuotaLabel !== null && activePerUserQuotaLabel !== null
                  ? `Maks. ${activeQuotaLabel.toLocaleString('id-ID')} · ${activePerUserQuotaLabel}/user`
                  : activeQuotaLabel !== null
                    ? `Maks. ${activeQuotaLabel.toLocaleString('id-ID')}`
                    : `Maks. ${activePerUserQuotaLabel}/user`}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSettingModal('item')}
            aria-label="Item"
            title={
              takeItemListId
                ? `Item: ${takeItemListTitle || 'Item aktif'}`
                : 'Item'
            }
            className={
              takeItemListId
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer max-w-[200px]'
                : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
            }
          >
            <Layers
              className={`w-4 h-4 shrink-0 ${
                takeItemListId ? 'text-brand-600' : ''
              }`}
            />
            {takeItemListId && (
              <span className="truncate">
                {takeItemListTitle || 'Item aktif'}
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
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer max-w-[280px]'
                : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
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

          <button
            type="button"
            onClick={handleOpenApprovementModal}
            aria-label="Review & Approval"
            title={
              approvementEnabled
                ? `Review & Approval: ${approvementRoleLabels || 'Aktif'}`
                : 'Review & Approval'
            }
            className={
              approvementEnabled
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer max-w-[240px]'
                : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
            }
          >
            <ClipboardCheck
              className={`w-4 h-4 shrink-0 ${
                approvementEnabled ? 'text-brand-600' : ''
              }`}
            />
            {approvementEnabled && (
              <span className="truncate">
                {approvementRoleLabels || 'Review & Approval'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenTargetModal}
            aria-label="Submission Target"
            title={
              submissionTargetEnabled
                ? hasTargetDeadline
                  ? 'Submission Target aktif (deadline aktif)'
                  : 'Submission Target aktif (tanpa deadline)'
                : 'Submission Target'
            }
            className={
              submissionTargetEnabled
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer'
                : 'inline-flex items-center justify-center p-2 text-slate-500 bg-slate-50 hover:bg-slate-100 hover:text-slate-700 border border-slate-200 rounded-lg transition-colors cursor-pointer'
            }
          >
            <Target
              className={`w-4 h-4 shrink-0 ${
                submissionTargetEnabled ? 'text-brand-600' : ''
              }`}
            />
            {submissionTargetEnabled && (
              <span className="whitespace-nowrap">
                {hasTargetDeadline
                  ? 'Target · Deadline Aktif'
                  : 'Target · Tanpa Deadline'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowBannerBox((prev) => !prev)}
            aria-label="Aktifkan atau Sembunyikan Banner Template"
            title={showBannerBox ? 'Sembunyikan Banner' : 'Tambahkan Banner'}
            className={`inline-flex items-center justify-center p-2 rounded-lg border transition-colors cursor-pointer ${
              showBannerBox || bannerUrl
                ? 'bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100'
                : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </button>
        </div>

        {(showBannerBox || bannerUrl) && (
          <div>
            <input
              ref={bannerFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  setActionBusy(true);
                  const compressed = await compressImageFileToDataUrl(file);
                  setBannerUrl(compressed);
                } catch (err) {
                  setActionError(
                    err instanceof Error
                      ? err.message
                      : 'Gagal mengunggah banner.',
                  );
                } finally {
                  setActionBusy(false);
                  if (bannerFileInputRef.current) {
                    bannerFileInputRef.current.value = '';
                  }
                }
              }}
              className="hidden"
            />
            {bannerUrl ? (
              <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-40 sm:h-48">
                <img
                  src={bannerUrl}
                  alt="Template Banner"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => bannerFileInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-white/25 hover:bg-white/40 backdrop-blur-md rounded-lg transition-colors cursor-pointer"
                  >
                    Ubah Banner
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerUrl('');
                      setShowBannerBox(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-600/80 hover:bg-red-600 rounded-lg transition-colors cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-xl bg-slate-50 hover:bg-brand-50/30 transition-colors p-6 text-center">
                <button
                  type="button"
                  onClick={() => setShowBannerBox(false)}
                  aria-label="Tutup Banner"
                  className="absolute top-2 right-2 p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => bannerFileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 mx-auto cursor-pointer text-slate-600 w-full"
                >
                  <ImageIcon className="w-7 h-7 text-slate-400" />
                  <span className="text-sm font-semibold text-slate-800">
                    Tambahkan Banner Template
                  </span>
                  <span className="text-xs text-brand-600 font-medium">
                    Klik untuk unggah gambar
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="template-builder-name"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Nama Template
          </label>
          <input
            id="template-builder-name"
            type="text"
            maxLength={FORM_TITLE_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Masukkan nama template"
            className="w-full text-xl font-bold text-slate-900 bg-transparent border-b border-slate-200 pb-2 focus:outline-none focus:border-brand-600"
          />
        </div>

        <div>
          <label
            htmlFor="template-builder-description"
            className="block text-xs font-medium text-slate-500 mb-1"
          >
            Deskripsi (Opsional)
          </label>
          <textarea
            ref={descriptionTextAreaRef}
            id="template-builder-description"
            rows={2}
            maxLength={FORM_DESC_MAX_LENGTH}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              const target = e.target;
              target.style.height = 'auto';
              target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
            }}
            placeholder="Tambahkan keterangan formulir untuk template ini"
            className="w-full text-sm text-slate-700 bg-transparent border-b border-slate-200 pb-2 resize-none focus:outline-none focus:border-brand-600 overflow-y-auto"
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
              Pilih kategori komponen di toolbar bawah untuk menyusun template.
            </p>
          </div>
        ) : (
          questions.map((question, index) => (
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
                if (!saving && activeQuestionIdRef.current !== question.id) {
                  activeQuestionIdRef.current = question.id;
                  setActiveQuestionId(question.id);
                }
              }}
              onFocusCapture={() => {
                if (!saving && activeQuestionIdRef.current !== question.id) {
                  activeQuestionIdRef.current = question.id;
                  setActiveQuestionId(question.id);
                }
              }}
              className="scroll-mt-6 scroll-mb-24"
            >
              <QuestionEditorCard
                question={question}
                disabled={saving}
                isActive={!saving && activeQuestionId === question.id}
                ownerTeam={{ uid: profile.uid, name: profile.name }}
                partnerTeams={partnerTeams}
                maxUploadSizeMB={entitlement.limits.maxUploadSizeMB}
                hasVaultPassword={false}
                takeItemLists={takeItemLists}
                onCreateTakeItemList={handleCreateStageTakeItem}
                canMoveUp={index > 0}
                canMoveDown={index < questions.length - 1}
                onChange={handleQuestionChange}
                onDuplicate={() => handleDuplicateQuestion(question, index)}
                onDelete={() => handleDeleteQuestion(question.id)}
                onMoveUp={() => handleMoveQuestion(index, 'up')}
                onMoveDown={() => handleMoveQuestion(index, 'down')}
              />
            </div>
          ))
        )}
      </section>

      {/* Sticky Bottom Component Category Toolbar + Floating Picker */}
      {(() => {
        const activeIndex = activeQuestionId
          ? questions.findIndex((q) => q.id === activeQuestionId)
          : -1;
        const activeQuestion = activeIndex !== -1 ? questions[activeIndex] : null;
        return (
          <ComponentCategoryDock
            activeCategory={activeComponentModal}
            disabled={saving}
            busy={saving || actionBusy}
            insertTarget={
              activeQuestion
                ? {
                    position: activeIndex + 1,
                    label: getQuestionPreviewLabel(activeQuestion),
                  }
                : null
            }
            onClearInsertTarget={() => {
              activeQuestionIdRef.current = null;
              setActiveQuestionId(null);
            }}
            sectionAriaLabel="Tambah komponen template"
            toolbarAriaLabel="Kategori komponen template"
            onChangeCategory={setActiveComponentModal}
            onConfirmAdd={handleAddQuestion}
          />
        );
      })()}

      {/* Settings Modals */}
      {activeSettingModal === 'quota' && (
        <QuotaSettingsModal
          onClose={() => {
            handleLimitBlur();
            handlePerUserLimitBlur();
            setActiveSettingModal(null);
          }}
          disabled={saving}
          modeLabel="Diterapkan saat template disimpan"
          responseLimitEnabled={responseLimitEnabled}
          responseLimitInput={responseLimitInput}
          allowUnlimitedResponses={allowUnlimitedResponses}
          maxAllowedResponses={maxAllowedResponses}
          onLimitModeChange={handleLimitModeChange}
          onLimitValueChange={handleLimitValueChange}
          onLimitBlur={handleLimitBlur}
          perUserResponseLimitEnabled={perUserResponseLimitEnabled}
          perUserResponseLimitInput={perUserResponseLimitInput}
          maxPerUserResponses={FORM_RESPONSE_LIMIT_MAX}
          onPerUserLimitModeChange={handlePerUserLimitModeChange}
          onPerUserLimitValueChange={handlePerUserLimitValueChange}
          onPerUserLimitBlur={handlePerUserLimitBlur}
        />
      )}

      {activeSettingModal === 'item' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-[20px] sm:rounded-2xl shadow-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel">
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
                disabled={saving || actionBusy}
                value={takeItemListId ?? ''}
                aria-label="Pilih daftar item"
                onChange={(e) => {
                  const selectedId = e.target.value || null;
                  const matched = takeItemLists.find((l) => l.id === selectedId);
                  setTakeItemListId(selectedId);
                  setTakeItemListTitle(matched?.title ?? null);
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

              {!takeItemListId && (
                <button
                  type="button"
                  disabled={saving || actionBusy}
                  onClick={() => void handleCreateAndLinkTakeItem()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Buat Item Baru
                </button>
              )}

              {takeItemListId && (
                <Link
                  to={`/take-items/${takeItemListId}/edit`}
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

      {activeSettingModal === 'schedule' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/45 backdrop-blur-[2px] fb-modal-backdrop">
          <div
            className="fixed inset-0"
            onClick={() => setActiveSettingModal(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveSchedule}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-2xl shadow-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Jadwal Pengisian</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup jadwal pengisian"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="template-schedule-open-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Waktu Mulai
                </label>
                <input
                  id="template-schedule-open-input"
                  type="datetime-local"
                  value={scheduleOpenInput}
                  onChange={(e) => {
                    setScheduleOpenInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div>
                <label
                  htmlFor="template-schedule-close-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Waktu Selesai
                </label>
                <input
                  id="template-schedule-close-input"
                  type="datetime-local"
                  value={scheduleCloseInput}
                  onChange={(e) => {
                    setScheduleCloseInput(e.target.value);
                    setScheduleError(null);
                  }}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600"
                />
              </div>

              {scheduleError && (
                <p role="alert" className="text-xs text-red-600">
                  {scheduleError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {hasSchedule ? (
                <button
                  type="button"
                  onClick={handleClearSchedule}
                  className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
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
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                >
                  Simpan
                </button>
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
            onSubmit={handleSaveApprovement}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-2xl shadow-xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Review &amp; Approval</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan review & approval"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <span className="text-sm font-medium text-slate-900">
                  Aktifkan Review &amp; Approval
                </span>
                <input
                  type="checkbox"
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
                    {(['owner', 'partner', 'client'] as ApprovementRole[]).map(
                      (role) => (
                        <label
                          key={role}
                          className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"
                        >
                          <span className="text-sm text-slate-800">
                            {APPROVEMENT_ROLE_LABELS[role]}
                          </span>
                          <input
                            type="checkbox"
                            checked={approvementRolesDraft.includes(role)}
                            onChange={() => handleToggleApprovementRole(role)}
                            className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                          />
                        </label>
                      ),
                    )}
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
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
              >
                Simpan
              </button>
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
            onSubmit={handleSaveTargetConfig}
            className="relative z-10 bg-white rounded-t-[20px] sm:rounded-2xl shadow-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6 border border-slate-200 space-y-4 fb-modal-panel"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">Submission Target</h2>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                aria-label="Tutup pengaturan submission target"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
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
                  onClick={() => {
                    setTargetEnabledDraft((prev) => !prev);
                    setTargetConfigError(null);
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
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
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="template-target-fixed-deadline-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Batas Waktu / Deadline (Opsional)
                    </label>
                    {targetFixedDeadlineDraft && (
                      <button
                        type="button"
                        disabled={!targetEnabledDraft}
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
                    id="template-target-fixed-deadline-input"
                    type="datetime-local"
                    disabled={!targetEnabledDraft}
                    value={targetFixedDeadlineDraft}
                    onChange={(e) => {
                      setTargetFixedDeadlineDraft(e.target.value);
                      setTargetConfigError(null);
                    }}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 font-mono tabular-nums disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                  />
                </div>

                <div>
                  <label
                    htmlFor="template-target-description-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Panduan / Keterangan untuk Responden (Opsional)
                  </label>
                  <textarea
                    id="template-target-description-input"
                    rows={3}
                    maxLength={1000}
                    disabled={!targetEnabledDraft}
                    value={targetDescriptionDraft}
                    onChange={(e) => {
                      setTargetDescriptionDraft(e.target.value);
                      setTargetConfigError(null);
                    }}
                    placeholder="Contoh: Ambil item terlebih dahulu lalu selesaikan sebelum batas waktu."
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-brand-600 resize-none disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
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
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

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
