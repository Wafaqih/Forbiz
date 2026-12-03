import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  BarChart2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Layers,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  ScrollText,
  Search,
  Table2,
  Trash2,
  User,
  Users,
  Share2,
} from 'lucide-react';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import {
  SYSTEM_FORM_PRESETS,
  type SystemFormPreset,
} from '@/src/config/formPresets';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { FormBriefModal } from '@/src/features/forms/FormBriefModal';
import {
  FormTemplateModal,
  type FormTemplateModalState,
} from '@/src/features/forms/FormTemplateModal';
import { PresetPreviewModal } from '@/src/features/forms/PresetPreviewModal';
import { ShareFormModal } from '@/src/features/forms/ShareFormModal';
import { checkAndIncrementFormQuotaOnServer } from '@/src/services/billingService';
import { subscribeUserForms } from '@/src/services/dashboardService';
import {
  closeForm,
  createDraftForm,
  createFormBatch,
  createFormFromSystemPreset,
  createFormFromTemplate,
  deleteFormTemplate,
  deleteFormWithQuestions,
  publishForm,
  setBatchGroupArchived,
  setFormArchived,
  subscribeBatchGroup,
  subscribeUserFormTemplates,
  updateBatchGroupTitle,
} from '@/src/services/formBuilderService';
import {
  createRecap,
  getRecapIncludeAlreadyRecapped,
  setRecapIncludeAlreadyRecapped,
  subscribeUserRecaps,
} from '@/src/services/recapService';
import type { FormSummary, FormTemplateSummary } from '@/src/types/form';
import type { RecapRecord } from '@/src/types/recap';
import type { UserProfile } from '@/src/types/user';
import { ApiError, apiFetch } from '@/src/utils/apiClient';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';

interface TableSegment {
  key: string;
  isBatchGroup: boolean;
  forms: FormSummary[];
}

interface GroupSheetProgress {
  percent: number;
  summaryText: string;
}

function getGroupSheetProgress(forms: FormSummary[]): GroupSheetProgress {
  if (forms.length === 0) {
    return { percent: 0, summaryText: '0 respons' };
  }

  const allHaveLimit = forms.every(
    (f) => typeof f.responseLimit === 'number' && f.responseLimit >= 1,
  );

  if (allHaveLimit) {
    let totalLimit = 0;
    let totalCappedResponses = 0;
    for (const f of forms) {
      const limit = f.responseLimit as number;
      const count = Math.max(0, f.responseCount ?? 0);
      totalLimit += limit;
      totalCappedResponses += Math.min(count, limit);
    }
    const percent =
      totalLimit > 0
        ? Math.min(100, Math.round((totalCappedResponses / totalLimit) * 100))
        : 0;
    return {
      percent,
      summaryText: `${totalCappedResponses}/${totalLimit} respons`,
    };
  }

  let progressSum = 0;
  let totalRawResponses = 0;
  for (const f of forms) {
    const count = Math.max(0, f.responseCount ?? 0);
    totalRawResponses += count;
    if (typeof f.responseLimit === 'number' && f.responseLimit >= 1) {
      progressSum += Math.min(1, count / f.responseLimit);
    } else {
      progressSum += count > 0 ? 1 : 0;
    }
  }
  const percent = Math.min(
    100,
    Math.round((progressSum / forms.length) * 100),
  );
  return {
    percent,
    summaryText: `${totalRawResponses} respons`,
  };
}

function buildFormTableSegments(list: FormSummary[]): TableSegment[] {
  const batchBuckets = new Map<string, FormSummary[]>();
  const entries: Array<{
    key: string;
    isBatch: boolean;
    forms: FormSummary[];
    latestMs: number;
  }> = [];

  for (const form of list) {
    if (form.batchGroupId) {
      const existing = batchBuckets.get(form.batchGroupId);
      if (existing) {
        existing.push(form);
      } else {
        batchBuckets.set(form.batchGroupId, [form]);
      }
    } else {
      entries.push({
        key: form.id,
        isBatch: false,
        forms: [form],
        latestMs: form.updatedAt?.toMillis?.() ?? 0,
      });
    }
  }

  for (const [groupId, groupForms] of batchBuckets.entries()) {
    const sorted = [...groupForms].sort((a, b) => {
      const aNum = a.batchNumber ?? 0;
      const bNum = b.batchNumber ?? 0;
      if (bNum !== aNum) return bNum - aNum;
      return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
    });
    const latestMs = sorted.reduce(
      (max, item) => Math.max(max, item.updatedAt?.toMillis?.() ?? 0),
      0,
    );
    entries.push({
      key: `batch-${groupId}`,
      isBatch: sorted.length > 1,
      forms: sorted,
      latestMs,
    });
  }

  entries.sort((a, b) => b.latestMs - a.latestMs);

  const segments: TableSegment[] = [];
  for (const entry of entries) {
    if (entry.isBatch) {
      segments.push({
        key: entry.key,
        isBatchGroup: true,
        forms: entry.forms,
      });
    } else {
      const last = segments[segments.length - 1];
      if (last && !last.isBatchGroup) {
        last.forms.push(...entry.forms);
      } else {
        segments.push({
          key: `single-${entry.key}`,
          isBatchGroup: false,
          forms: [...entry.forms],
        });
      }
    }
  }

  return segments;
}

export function MyFormsPage() {
  const { profile, entitlement, refreshEntitlement, openAuthPrompt } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');

  const [forms, setForms] = useState<FormSummary[]>([]);
  const [templates, setTemplates] = useState<FormTemplateSummary[]>([]);
  const [recaps, setRecaps] = useState<RecapRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'Draft' | 'Published' | 'Closed'>('semua');
  const [viewTab, setViewTab] = useState<'active' | 'template' | 'archive'>(() =>
    tabParam === 'template' ? 'template' : tabParam === 'archive' ? 'archive' : 'active',
  );
  const [sortBy, setSortBy] = useState<'newest' | 'most_responses' | 'title_asc'>('newest');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  // Group accordion and limit states
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedGroupRows, setExpandedGroupRows] = useState<Record<string, boolean>>({});
  const [openMenuFormId, setOpenMenuFormId] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<string | null>(null);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [busyFormId, setBusyFormId] = useState<string | null>(null);
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [busyPresetKey, setBusyPresetKey] = useState<string | null>(null);
  const [previewPreset, setPreviewPreset] = useState<SystemFormPreset | null>(null);
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [quickRecapGroupKey, setQuickRecapGroupKey] = useState<string | null>(null);
  const [briefForm, setBriefForm] = useState<FormSummary | null>(null);
  const [shareFormTarget, setShareFormTarget] = useState<FormSummary | null>(null);
  const [templateModalTarget, setTemplateModalTarget] =
    useState<FormTemplateModalState>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] =
    useState<PaidPlanTier>('creator');

  const profileUid = profile?.uid ?? null;
  const [includeAlreadyRecapped, setIncludeAlreadyRecapped] = useState<boolean>(
    () => getRecapIncludeAlreadyRecapped(profileUid),
  );

  const [batchGroupTitles, setBatchGroupTitles] = useState<Record<string, string>>({});
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const handleSaveGroupTitle = async (groupId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!groupId) return;
    if (trimmed && trimmed !== batchGroupTitles[groupId]) {
      try {
        await updateBatchGroupTitle(groupId, trimmed);
        setBatchGroupTitles((prev) => ({ ...prev, [groupId]: trimmed }));
      } catch (err) {
        console.error('Gagal menyimpan judul grup formulir:', err);
      }
    }
    setEditingGroupId(null);
  };

  useEffect(() => {
    if (!profileUid) return;
    const groupIds = Array.from(new Set(forms.map((f) => f.batchGroupId).filter(Boolean))) as string[];
    if (groupIds.length === 0) return;
    const unsubs = groupIds.map((groupId) =>
      subscribeBatchGroup(groupId, (group) => {
        if (group?.title) {
          setBatchGroupTitles((prev) => ({ ...prev, [groupId]: group.title }));
        }
      })
    );
    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [forms, profileUid]);

  useEffect(() => {
    setIncludeAlreadyRecapped(getRecapIncludeAlreadyRecapped(profileUid));
  }, [profileUid]);

  useEffect(() => {
    if (tabParam === 'template') {
      setViewTab('template');
    } else if (tabParam === 'archive') {
      setViewTab('archive');
    } else if (!tabParam) {
      setViewTab((prev) => (prev === 'active' ? prev : 'active'));
    }
  }, [tabParam]);

  const selectViewTab = (nextTab: 'active' | 'template' | 'archive') => {
    setViewTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'active') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', nextTab);
    }
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    if (!profileUid) {
      setForms([]);
      setTemplates([]);
      setRecaps([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribeForms = subscribeUserForms(profileUid, (items) => {
      setForms(items);
      setLoading(false);
    });
    const unsubscribeTemplates = subscribeUserFormTemplates(
      profileUid,
      setTemplates,
    );
    const unsubscribeRecaps = subscribeUserRecaps(profileUid, setRecaps);

    return () => {
      unsubscribeForms();
      unsubscribeTemplates();
      unsubscribeRecaps();
    };
  }, [profileUid]);

  // Overall metric counts
  const totalFormsCount = useMemo(
    () => forms.filter((f) => !f.isArchived).length,
    [forms],
  );
  const publishedFormsCount = useMemo(
    () => forms.filter((f) => !f.isArchived && f.status === 'Published').length,
    [forms],
  );
  const totalResponsesCount = useMemo(
    () =>
      forms
        .filter((f) => !f.isArchived)
        .reduce((sum, f) => sum + (f.responseCount || 0), 0),
    [forms],
  );

  const activeForms = useMemo(
    () => forms.filter((f) => !f.isArchived),
    [forms],
  );
  const archivedForms = useMemo(
    () => forms.filter((f) => Boolean(f.isArchived)),
    [forms],
  );

  // Filter and sort helper
  const processFormsList = (list: FormSummary[]) => {
    let result = list;

    // Status filter (when active view)
    if (viewTab === 'active' && statusFilter !== 'semua') {
      result = result.filter((f) => f.status === statusFilter);
    }

    // Search query filter
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter((f) => {
        const matchesTitle = f.title.toLowerCase().includes(query);
        const groupTitle = f.batchGroupId ? batchGroupTitles[f.batchGroupId]?.toLowerCase() : '';
        return matchesTitle || (groupTitle && groupTitle.includes(query));
      });
    }

    // Sort order
    if (sortBy === 'most_responses') {
      result = [...result].sort((a, b) => (b.responseCount || 0) - (a.responseCount || 0));
    } else if (sortBy === 'title_asc') {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title, 'id'));
    }

    return result;
  };

  const displayedActiveForms = useMemo(
    () => processFormsList(activeForms),
    [activeForms, batchGroupTitles, searchQuery, sortBy, statusFilter, viewTab],
  );

  const displayedArchivedForms = useMemo(
    () => processFormsList(archivedForms),
    [archivedForms, batchGroupTitles, searchQuery, sortBy, statusFilter, viewTab],
  );

  const activeSegments = useMemo(
    () => buildFormTableSegments(displayedActiveForms),
    [displayedActiveForms],
  );
  const archivedSegments = useMemo(
    () => buildFormTableSegments(displayedArchivedForms),
    [displayedArchivedForms],
  );

  const displayedTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let result = query
      ? templates.filter(
          (t) =>
            t.name.toLowerCase().includes(query) ||
            t.description.toLowerCase().includes(query),
        )
      : [...templates];

    if (sortBy === 'title_asc') {
      result.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    } else {
      result.sort(
        (a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0),
      );
    }
    return result;
  }, [searchQuery, sortBy, templates]);

  const displayedSystemPresets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let result = query
      ? SYSTEM_FORM_PRESETS.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.category.toLowerCase().includes(query) ||
            p.description.toLowerCase().includes(query),
        )
      : [...SYSTEM_FORM_PRESETS];

    if (sortBy === 'title_asc') {
      result.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }
    return result;
  }, [searchQuery, sortBy]);

  const executeCreateForm = async (creator: UserProfile) => {
    if (creating) return;
    setActionError(null);
    setCreating(true);
    try {
      const check = await checkAndIncrementFormQuotaOnServer(forms.length);
      if (!check.allowed) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          check.message || 'Kuota pembuatan formulir Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }

      const activeEntitlement =
        profile?.uid === creator.uid
          ? entitlement
          : (await refreshEntitlement(forms.length)) ?? entitlement;
      const initialLimit =
        activeEntitlement.limits.maxResponsesPerForm < 100000
          ? activeEntitlement.limits.maxResponsesPerForm
          : null;
      const formId = await createDraftForm(creator.uid, creator.name, initialLimit);
      void refreshEntitlement();
      navigate(`/forms/${formId}/edit`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuat formulir baru.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCreateForm = async () => {
    if (creating) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk membuat formulir baru.',
        (freshProfile) => {
          void executeCreateForm(freshProfile);
        },
      );
      return;
    }
    await executeCreateForm(profile);
  };

  const handleCreateTemplate = () => {
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk membuat template formulir.',
        () => {
          navigate('/forms/templates/new');
        },
      );
      return;
    }
    navigate('/forms/templates/new');
  };

  const handleCopyLink = async (formId: string) => {
    setActionError(null);
    const shareUrl = buildShareUrl(`/f/${formId}`);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(formId);
      window.setTimeout(() => setCopiedId((prev) => (prev === formId ? null : prev)), 2000);
    } catch {
      setActionError('Gagal menyalin tautan formulir ke clipboard.');
    }
  };

  const handleCloseForm = async (formId: string) => {
    setActionError(null);
    setBusyFormId(formId);
    try {
      await closeForm(formId);
      setConfirmCloseId(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal menutup formulir.',
      );
    } finally {
      setBusyFormId(null);
    }
  };

  const handleReopenForm = async (formId: string) => {
    setActionError(null);
    setBusyFormId(formId);
    try {
      await publishForm(formId);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuka kembali formulir.',
      );
    } finally {
      setBusyFormId(null);
    }
  };

  const handleDeleteForm = async (formId: string) => {
    setActionError(null);
    setBusyFormId(formId);
    try {
      await deleteFormWithQuestions(formId);
      setConfirmDeleteId(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal menghapus formulir.',
      );
    } finally {
      setBusyFormId(null);
    }
  };

  const handleUseTemplate = async (template: FormTemplateSummary) => {
    if (!profile || busyTemplateId) return;
    setActionError(null);
    setActionNotice(null);
    setBusyTemplateId(template.id);
    try {
      const check = await checkAndIncrementFormQuotaOnServer(forms.length);
      if (!check.allowed) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          check.message || 'Kuota pembuatan formulir Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }

      const activeEntitlement =
        (await refreshEntitlement(forms.length)) ?? entitlement;
      const initialLimit =
        activeEntitlement.limits.maxResponsesPerForm < 100000
          ? activeEntitlement.limits.maxResponsesPerForm
          : null;

      const newFormId = await createFormFromTemplate(
        template.id,
        profile.uid,
        profile.name,
        initialLimit,
      );
      void refreshEntitlement();
      navigate(`/forms/${newFormId}/edit`);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal membuat formulir dari template.',
      );
    } finally {
      setBusyTemplateId(null);
    }
  };

  const executeUseSystemPreset = async (
    preset: SystemFormPreset,
    creator: UserProfile,
  ) => {
    if (busyPresetKey || busyTemplateId) return;
    setActionError(null);
    setActionNotice(null);
    setBusyPresetKey(preset.key);
    try {
      const newFormId = await createFormFromSystemPreset(
        preset.key,
        creator.uid,
        creator.name,
      );
      setPreviewPreset(null);
      void refreshEntitlement();
      navigate(`/forms/${newFormId}/edit`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        setPreviewPreset(null);
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          error.message || 'Kuota pembuatan formulir Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal membuat formulir dari template bawaan.',
      );
    } finally {
      setBusyPresetKey(null);
    }
  };

  const handleUseSystemPreset = (preset: SystemFormPreset) => {
    if (busyPresetKey || busyTemplateId) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk untuk menggunakan template formulir.',
        (freshProfile) => {
          void executeUseSystemPreset(preset, freshProfile);
        },
      );
      return;
    }
    void executeUseSystemPreset(preset, profile);
  };

  const handleDeleteTemplate = async (templateId: string) => {
    if (!profile) return;
    setActionError(null);
    setBusyTemplateId(templateId);
    try {
      await deleteFormTemplate(templateId, profile.uid);
      setConfirmDeleteTemplateId(null);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal menghapus template.',
      );
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleToggleArchiveForm = async (formId: string, archived: boolean) => {
    setActionError(null);
    setBusyFormId(formId);
    try {
      await setFormArchived(formId, archived);
      setConfirmArchiveId(null);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : archived
            ? 'Gagal mengarsipkan formulir.'
            : 'Gagal memulihkan formulir dari arsip.',
      );
    } finally {
      setBusyFormId(null);
    }
  };

  const handleToggleArchiveGroup = async (groupId: string, archived: boolean) => {
    if (!groupId || busyGroupId) return;
    setActionError(null);
    setBusyGroupId(groupId);
    try {
      await setBatchGroupArchived(groupId, archived);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : archived
            ? 'Gagal mengarsipkan grup sheet.'
            : 'Gagal memulihkan grup sheet.',
      );
    } finally {
      setBusyGroupId(null);
    }
  };

  const handleCreateBatch = async (form: FormSummary) => {
    if (!profile || busyFormId) return;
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

    const groupId = form.batchGroupId || form.id;
    const currentBatchCount = forms.filter(
      (f) => f.batchGroupId === groupId || f.id === groupId,
    ).length;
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

    setBusyFormId(form.id);
    try {
      const check = await checkAndIncrementFormQuotaOnServer(forms.length);
      if (!check.allowed) {
        setUpgradeInitialTier(getNextUpgradeTier(entitlement.effectiveTier));
        setUpgradeReason(
          check.message || 'Kuota formulir Anda telah tercapai untuk membuat sheet baru.',
        );
        setUpgradeModalOpen(true);
        return;
      }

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
        error instanceof Error ? error.message : 'Gagal membuat sheet formulir.',
      );
    } finally {
      setBusyFormId(null);
    }
  };

  const handleQuickRecapBatchGroup = async (segment: TableSegment) => {
    if (!profile || quickRecapGroupKey) return;
    setActionError(null);

    const maxRecaps = entitlement.limits.maxRecaps;
    if (maxRecaps === 0) {
      setUpgradeInitialTier('pic');
      setUpgradeReason(
        'Fitur Rekapitulasi tersedia mulai PIC Pass.',
      );
      setUpgradeModalOpen(true);
      return;
    }

    const maxFormsPerRecap = Math.max(1, entitlement.limits.maxFormsPerRecap || 15);

    setQuickRecapGroupKey(segment.key);
    try {
      const res = await apiFetch<{ recaps: RecapRecord[] }>('/api/recaps/mine');
      const existingRecaps = res.recaps ?? [];

      if (maxRecaps !== null && existingRecaps.length >= maxRecaps) {
        const currentPlan = PLAN_DEFINITIONS[entitlement.effectiveTier];
        const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
        const nextPlan = PLAN_DEFINITIONS[nextTier];
        setUpgradeInitialTier(nextTier);
        setUpgradeReason(
          `Batas maksimal ${maxRecaps} rekap pada ${currentPlan.name} telah tercapai. Aktifkan ${nextPlan.name} untuk kapasitas rekap lebih besar.`,
        );
        setUpgradeModalOpen(true);
        return;
      }

      const freshRecappedIds = new Set<string>();
      for (const r of existingRecaps) {
        for (const fId of r.selectedFormIds ?? []) {
          freshRecappedIds.add(fId);
        }
      }

      const eligibleForms = segment.forms.filter(
        (f) => f.status === 'Published' || f.status === 'Closed',
      );

      if (eligibleForms.length === 0) {
        setActionError(
          'Belum ada formulir berstatus Published atau Closed pada grup sheet ini untuk direkap.',
        );
        return;
      }

      const targetForms = includeAlreadyRecapped
        ? eligibleForms
        : eligibleForms.filter((f) => !freshRecappedIds.has(f.id));

      if (targetForms.length === 0) {
        setActionError(
          'Semua formulir pada grup sheet ini sudah pernah direkap. Ubah pengaturan opsi rekap ke "Tetap sertakan yang sudah direkap" jika ingin memasukkannya kembali.',
        );
        return;
      }

      const selectedFormIds = targetForms.map((f) => f.id);
      if (selectedFormIds.length > maxFormsPerRecap) {
        const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
        const nextPlan = PLAN_DEFINITIONS[nextTier];
        setUpgradeInitialTier(nextTier);
        setUpgradeReason(
          `Maksimal ${maxFormsPerRecap} formulir per rekap pada paket saat ini. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        );
        setUpgradeModalOpen(true);
        return;
      }

      const baseTitle = (targetForms[0]?.title || 'Rekap Sheet').trim();
      const batchNums = targetForms
        .map((f) => f.batchNumber)
        .filter((n): n is number => typeof n === 'number' && n >= 1)
        .sort((a, b) => a - b);
      const batchLabel =
        batchNums.length > 1
          ? ` (Sheet ${batchNums[0]}-${batchNums[batchNums.length - 1]})`
          : batchNums.length === 1
            ? ` (Sheet ${batchNums[0]})`
            : '';
      const recapTitle = `${baseTitle}${batchLabel}`.slice(0, 150);

      const recapId = await createRecap({
        ownerId: profile.uid,
        ownerName: profile.name,
        title: recapTitle,
        selectedFormIds,
      });
      navigate(`/recap?recapId=${encodeURIComponent(recapId)}`);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Gagal membuat quick rekap.',
      );
    } finally {
      setQuickRecapGroupKey(null);
    }
  };

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleGroupRowLimit = (key: string) => {
    setExpandedGroupRows((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Render individual form row inside group or standalone list
  const renderModernFormRow = (
    form: FormSummary,
    isArchiveView = false,
  ) => {
    const hasLimit = typeof form.responseLimit === 'number' && form.responseLimit >= 1;
    const count = Math.max(0, form.responseCount ?? 0);
    const limit = form.responseLimit ?? 0;
    const isQuotaMet = hasLimit && count >= limit;

    const isMenuOpen = openMenuFormId === form.id;

    // Status styling
    const statusBadgeClass =
      form.status === 'Published'
        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
        : form.status === 'Draft'
          ? 'bg-blue-50 text-brand-700 border border-blue-200/60'
          : 'bg-amber-50 text-amber-700 border border-amber-200/60';

    return (
      <div
        key={form.id}
        className="px-3.5 py-3 hover:bg-slate-50/60 transition-colors flex items-center justify-between gap-2 text-xs"
      >
        {/* Left: Title + Status badge */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Link
            to={isArchiveView ? `/forms/${form.id}/sheet` : `/forms/${form.id}/edit`}
            className="font-medium text-slate-900 hover:text-brand-600 transition-colors truncate"
          >
            {form.title}
          </Link>

          <span
            className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full font-medium ${statusBadgeClass}`}
          >
            {form.status}
          </span>
        </div>

        {/* Center: Response Count + Date info */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Response text: numbers only, e.g. 2/10 */}
          <div
            className={`flex items-center gap-1 text-[11px] font-mono font-medium tabular-nums ${
              isQuotaMet ? 'text-emerald-600' : 'text-slate-600'
            }`}
          >
            <User
              className={`w-3 h-3 shrink-0 ${
                isQuotaMet ? 'text-emerald-600' : 'text-slate-400'
              }`}
            />
            <span>
              {hasLimit ? `${count}/${limit}` : `${count}`}
            </span>
          </div>

          {/* Date info with Calendar icon */}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500">
            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
            <div>
              <span className="text-[9px] text-slate-400 block leading-none">Terakhir diedit</span>
              <span className="font-sans text-[11px] text-slate-700 font-medium leading-tight">
                {formatIndonesianDate(
                  isArchiveView && form.archivedAt ? form.archivedAt : form.updatedAt,
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1 shrink-0 justify-end relative">
          {confirmDeleteId === form.id ? (
            <div className="inline-flex items-center gap-1.5 bg-red-50 p-1 rounded-lg border border-red-200">
              <span className="text-xs text-red-700 font-medium px-1">Hapus?</span>
              <button
                type="button"
                disabled={busyFormId === form.id}
                onClick={() => void handleDeleteForm(form.id)}
                className="px-2 py-0.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : confirmCloseId === form.id ? (
            <div className="inline-flex items-center gap-1.5 bg-amber-50 p-1 rounded-lg border border-amber-200">
              <span className="text-xs text-amber-800 font-medium px-1">Tutup?</span>
              <button
                type="button"
                disabled={busyFormId === form.id}
                onClick={() => void handleCloseForm(form.id)}
                className="px-2 py-0.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmCloseId(null)}
                className="px-2 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : confirmArchiveId === form.id ? (
            <div className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-300">
              <span className="text-xs text-slate-700 font-medium px-1">Arsipkan?</span>
              <button
                type="button"
                disabled={busyFormId === form.id}
                onClick={() => void handleToggleArchiveForm(form.id, true)}
                className="px-2 py-0.5 text-xs font-medium text-white bg-slate-800 hover:bg-slate-900 rounded cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmArchiveId(null)}
                className="px-2 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : (
            <>
              {/* Quick Action: Live Sheet */}
              <Link
                to={`/forms/${form.id}/sheet`}
                title="Live Sheet"
                aria-label={`Live Sheet ${form.title}`}
                className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-blue-50/60 rounded-lg transition-colors cursor-pointer"
              >
                <Table2 className="w-4 h-4" />
              </Link>

              {/* Quick Action: Duplikat */}
              {!isArchiveView && (
                <button
                  type="button"
                  disabled={busyFormId === form.id}
                  onClick={() => void handleCreateBatch(form)}
                  title="Duplikat"
                  aria-label={`Duplikat ${form.title}`}
                  className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-blue-50/60 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {busyFormId === form.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CopyPlus className="w-4 h-4" />
                  )}
                </button>
              )}

              {/* Quick Action: Salin Link */}
              <button
                type="button"
                onClick={() => void handleCopyLink(form.id)}
                title={copiedId === form.id ? 'Tautan tersalin!' : 'Salin Link'}
                aria-label={`Salin tautan ${form.title}`}
                className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-blue-50/60 rounded-lg transition-colors cursor-pointer"
              >
                {copiedId === form.id ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
              </button>

              {/* Quick Action: Restore from archive (archive view only) */}
              {isArchiveView && (
                <button
                  type="button"
                  disabled={busyFormId === form.id}
                  onClick={() => void handleToggleArchiveForm(form.id, false)}
                  title="Pulihkan dari arsip"
                  aria-label={`Pulihkan ${form.title}`}
                  className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-blue-50/60 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <ArchiveRestore className="w-4 h-4" />
                </button>
              )}

              {/* More Actions Dropdown Toggle */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenuFormId(isMenuOpen ? null : form.id)}
                  title="Aksi lainnya"
                  aria-label={`Aksi lainnya untuk ${form.title}`}
                  className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {isMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setOpenMenuFormId(null)}
                    />
                    <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1.5 text-xs divide-y divide-slate-100">
                      {/* Group 1: Navigation & Viewing */}
                      <div className="py-1">
                        {!isArchiveView && (
                          <Link
                            to={`/forms/${form.id}/edit`}
                            onClick={() => setOpenMenuFormId(null)}
                            className="flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Edit Formulir</span>
                          </Link>
                        )}
                        <Link
                          to={`/forms/${form.id}/preview`}
                          onClick={() => setOpenMenuFormId(null)}
                          className="flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Preview</span>
                        </Link>
                        {!isArchiveView && form.status === 'Published' && (
                          <Link
                            to={`/f/${form.id}`}
                            onClick={() => setOpenMenuFormId(null)}
                            className="flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Isi Formulir</span>
                          </Link>
                        )}
                        <Link
                          to={`/forms/${form.id}/sheet`}
                          onClick={() => setOpenMenuFormId(null)}
                          className="flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors"
                        >
                          <Table2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Live Sheet</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyLink(form.id);
                            setOpenMenuFormId(null);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors cursor-pointer text-left"
                        >
                          <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Salin Link</span>
                        </button>
                        {!isArchiveView && form.status === 'Published' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShareFormTarget(form);
                              setOpenMenuFormId(null);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors cursor-pointer text-left"
                          >
                            <Share2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Bagikan ke Tim</span>
                          </button>
                        )}
                        {!isArchiveView && (
                          <button
                            type="button"
                            onClick={() => {
                              setBriefForm(form);
                              setOpenMenuFormId(null);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors cursor-pointer text-left"
                          >
                            <ScrollText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Generate Brief</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setTemplateModalTarget({ mode: 'save', form });
                            setOpenMenuFormId(null);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors cursor-pointer text-left"
                        >
                          <LayoutTemplate className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Jadikan Template</span>
                        </button>
                      </div>

                      {/* Group 2: Status & Lifecycle */}
                      <div className="py-1">
                        {!isArchiveView ? (
                          <>
                            {form.status === 'Closed' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void handleReopenForm(form.id);
                                  setOpenMenuFormId(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer text-left"
                              >
                                <LockOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Buka Kembali</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  setConfirmArchiveId(null);
                                  setConfirmCloseId(form.id);
                                  setOpenMenuFormId(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer text-left"
                              >
                                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Tutup Formulir</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmCloseId(null);
                                setConfirmDeleteId(null);
                                if (form.status === 'Published') {
                                  setConfirmArchiveId(form.id);
                                } else {
                                  void handleToggleArchiveForm(form.id, true);
                                }
                                setOpenMenuFormId(null);
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                            >
                              <Archive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>Arsipkan Formulir</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              void handleToggleArchiveForm(form.id, false);
                              setOpenMenuFormId(null);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-left"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Pulihkan dari Arsip</span>
                          </button>
                        )}
                      </div>

                      {/* Group 3: Destructive */}
                      <div className="py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmCloseId(null);
                            setConfirmArchiveId(null);
                            setConfirmDeleteId(form.id);
                            setOpenMenuFormId(null);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-1.5 text-red-600 hover:bg-red-50 transition-colors cursor-pointer text-left"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span>Hapus Formulir</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const segmentsToRender = viewTab === 'archive' ? archivedSegments : activeSegments;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Formulir Saya
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola formulir dan kumpulkan respons tim Anda.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() =>
              selectViewTab(viewTab === 'template' ? 'active' : 'template')
            }
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shadow-xs ${
              viewTab === 'template'
                ? 'bg-brand-50 border-brand-300 text-brand-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <LayoutTemplate className="w-4 h-4" />
            <span>Template ({templates.length + SYSTEM_FORM_PRESETS.length})</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCreateForm()}
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-sm"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Buat Formulir
          </button>
        </div>
      </div>

      {/* Top Summary Metrics Cards (3 Cards) */}
      <div className="grid grid-cols-3 gap-2 md:gap-4">
        {/* Total Formulir */}
        <div className="bg-white border border-slate-200/80 rounded-xl md:rounded-2xl px-3 py-2.5 md:p-5 shadow-xs flex items-center gap-4 min-w-0">
          <div className="hidden md:flex w-12 h-12 rounded-2xl bg-blue-50 text-brand-600 items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] md:text-xs font-medium text-slate-500 truncate">
              Total Formulir
            </span>
            <div className="text-base md:text-2xl font-bold tracking-tight text-slate-900 md:mt-0.5 font-mono tabular-nums">
              {totalFormsCount}
            </div>
          </div>
        </div>

        {/* Published */}
        <div className="bg-white border border-slate-200/80 rounded-xl md:rounded-2xl px-3 py-2.5 md:p-5 shadow-xs flex items-center gap-4 min-w-0">
          <div className="hidden md:flex w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] md:text-xs font-medium text-slate-500 truncate">
              Published
            </span>
            <div className="text-base md:text-2xl font-bold tracking-tight text-slate-900 md:mt-0.5 font-mono tabular-nums">
              {publishedFormsCount}
            </div>
          </div>
        </div>

        {/* Total Respons */}
        <div className="bg-white border border-slate-200/80 rounded-xl md:rounded-2xl px-3 py-2.5 md:p-5 shadow-xs flex items-center gap-4 min-w-0">
          <div className="hidden md:flex w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] md:text-xs font-medium text-slate-500 truncate">
              Total Respons
            </span>
            <div className="text-base md:text-2xl font-bold tracking-tight text-slate-900 md:mt-0.5 font-mono tabular-nums">
              {totalResponsesCount.toLocaleString('id-ID')}
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              viewTab === 'template'
                ? 'Cari nama template...'
                : 'Cari nama formulir...'
            }
            className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs transition-all"
          />
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setFilterMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Filter className="w-4 h-4 text-slate-500" />
            <span>
              {sortBy === 'newest'
                ? 'Terakhir Diedit'
                : sortBy === 'most_responses'
                  ? 'Respons Terbanyak'
                  : 'Nama (A-Z)'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {filterMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setFilterMenuOpen(false)}
              />
              <div className="absolute right-0 mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('newest');
                    setFilterMenuOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2 hover:bg-slate-50 transition-colors ${
                    sortBy === 'newest' ? 'font-semibold text-brand-600' : 'text-slate-700'
                  }`}
                >
                  Terakhir Diedit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('most_responses');
                    setFilterMenuOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2 hover:bg-slate-50 transition-colors ${
                    sortBy === 'most_responses' ? 'font-semibold text-brand-600' : 'text-slate-700'
                  }`}
                >
                  Respons Terbanyak
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortBy('title_asc');
                    setFilterMenuOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2 hover:bg-slate-50 transition-colors ${
                    sortBy === 'title_asc' ? 'font-semibold text-brand-600' : 'text-slate-700'
                  }`}
                >
                  Nama (A - Z)
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Status Tabs and Archive Button */}
      <div className="flex items-center justify-between border-b border-slate-200 text-sm gap-4 overflow-x-auto">
        <div className="flex items-center gap-4">
          {(['semua', 'Draft', 'Published', 'Closed'] as const).map((tab) => {
            const isActive = viewTab === 'active' && statusFilter === tab;
            const label = tab === 'semua' ? 'Semua' : tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  selectViewTab('active');
                  setStatusFilter(tab);
                }}
                className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'border-brand-600 text-brand-700 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            selectViewTab(viewTab === 'archive' ? 'active' : 'archive')
          }
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 mb-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            viewTab === 'archive'
              ? 'bg-brand-50 border-brand-200 text-brand-700 font-semibold'
              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Archive className="w-3.5 h-3.5 text-slate-500" />
          <span>Arsip ({archivedForms.length})</span>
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

      {actionNotice && (
        <div className="p-3.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
          <span>{actionNotice}</span>
          {viewTab !== 'template' && (
            <button
              type="button"
              onClick={() => {
                selectViewTab('template');
                setActionNotice(null);
              }}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
            >
              Lihat Template
            </button>
          )}
        </div>
      )}

      {/* Main Content Area */}
      {loading ? (
        <div className="space-y-4">
          <div className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        </div>
      ) : viewTab === 'template' ? (
        <div className="space-y-6">
          {/* Template Bawaan Sistem */}
          {displayedSystemPresets.length > 0 && (
            <section className="space-y-2.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Template Bawaan Sistem
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih template siap pakai sesuai kebutuhan operasional tim Anda.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs divide-y divide-slate-100">
                {displayedSystemPresets.map((preset) => (
                  <div
                    key={preset.key}
                    className="px-4 py-3 hover:bg-slate-50/60 transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-medium text-slate-900">
                          {preset.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {preset.category} · {preset.questions.length} komponen
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-1">
                        {preset.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 justify-end">
                      <button
                        type="button"
                        disabled={busyPresetKey !== null || busyTemplateId !== null}
                        onClick={() => setPreviewPreset(preset)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <span>Pratinjau</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyPresetKey !== null || busyTemplateId !== null}
                        onClick={() => handleUseSystemPreset(preset)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {busyPresetKey === preset.key && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Pakai Template</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Template Saya */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Template Saya
                </h2>
                <p className="text-xs text-slate-500">
                  Template kustom yang Anda buat atau simpan dari formulir.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreateTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat Template
              </button>
            </div>

            {displayedTemplates.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
                <p className="text-sm font-semibold text-slate-900">
                  {searchQuery
                    ? 'Tidak ada template pribadi yang cocok'
                    : 'Belum ada template pribadi'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {searchQuery
                    ? `Tidak ditemukan template pribadi dengan kata kunci "${searchQuery}".`
                    : 'Klik Buat Template di atas atau simpan formulir yang sudah ada menjadi template.'}
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs divide-y divide-slate-100">
                {displayedTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="px-3.5 py-3 hover:bg-slate-50/60 transition-colors flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="font-medium text-slate-900 truncate">
                        {tpl.name}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500">
                        {tpl.questionCount} pertanyaan
                      </span>
                    </div>

                    <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0">
                      <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="font-sans text-[11px] text-slate-700 font-medium">
                        {formatIndonesianDate(tpl.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 justify-end">
                      {confirmDeleteTemplateId === tpl.id ? (
                        <div className="inline-flex items-center gap-1.5 bg-red-50 p-1 rounded-lg border border-red-200">
                          <span className="text-xs text-red-700 font-medium px-1">
                            Hapus?
                          </span>
                          <button
                            type="button"
                            disabled={busyTemplateId === tpl.id}
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            className="px-2 py-0.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTemplateId(null)}
                            className="px-2 py-0.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyTemplateId !== null || busyPresetKey !== null}
                            onClick={() => void handleUseTemplate(tpl)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {busyTemplateId === tpl.id && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>Pakai Template</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/forms/templates/${tpl.id}/edit`)
                            }
                            title="Edit Template"
                            aria-label={`Edit template ${tpl.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-500" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTemplateId(tpl.id)}
                            title="Hapus Template"
                            aria-label={`Hapus template ${tpl.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : segmentsToRender.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center max-w-md mx-auto shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
            {viewTab === 'archive' ? <Archive className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
          </div>
          <p className="text-base font-semibold text-slate-900">
            {viewTab === 'archive'
              ? 'Arsip formulir kosong'
              : searchQuery
                ? 'Tidak ada formulir yang cocok'
                : 'Belum ada formulir'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {viewTab === 'archive'
              ? 'Formulir yang selesai digunakan dapat diarsipkan untuk merapikan daftar aktif Anda.'
              : searchQuery
                ? `Tidak ditemukan formulir dengan kata kunci "${searchQuery}".`
                : 'Mulai dengan membuat formulir pertama Anda untuk mengumpulkan data.'}
          </p>
          {viewTab === 'active' && !searchQuery && (
            <button
              type="button"
              onClick={() => void handleCreateForm()}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer"
            >
              Buat Formulir Baru
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {segmentsToRender.map((segment) => {
            if (segment.isBatchGroup) {
              const groupId = segment.forms[0]?.batchGroupId || '';
              const groupTitle =
                (groupId && batchGroupTitles[groupId]) ||
                segment.forms[0]?.title ||
                'Grup Sheet';
              const progress = getGroupSheetProgress(segment.forms);
              const isCollapsed = Boolean(collapsedGroups[segment.key]);
              const isExpandedRows = Boolean(expandedGroupRows[segment.key]);
              const isEditing = groupId && editingGroupId === groupId;

              // Row limitation: default show first 3, or all if expanded
              const visibleForms = isExpandedRows ? segment.forms : segment.forms.slice(0, 3);
              const hasHiddenRows = segment.forms.length > 3;

              return (
                <div
                  key={segment.key}
                  className="bg-white border border-slate-200 rounded-2xl shadow-xs"
                >
                  {/* Groupsheet Header Bar */}
                  <div className="bg-blue-50/40 px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    {/* Left: Icon, Title, Pill Badge, Inline Edit */}
                    <div className="flex items-center gap-2.5 min-w-[200px] flex-1">
                      <div className="w-8 h-8 rounded-lg bg-blue-100/70 text-brand-600 flex items-center justify-center shrink-0">
                        <Layers className="w-4 h-4" />
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-2 max-w-sm">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onBlur={() => void handleSaveGroupTitle(groupId, editingTitle)}
                            className="px-2 py-0.5 text-sm font-bold text-slate-900 bg-white border border-brand-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setEditingGroupId(null);
                              }
                            }}
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            onClick={() => {
                              if (groupId) {
                                setEditingGroupId(groupId);
                                setEditingTitle(groupTitle);
                              }
                            }}
                            title={groupId ? 'Klik untuk mengubah nama' : undefined}
                            className={`text-sm font-bold text-slate-900 ${
                              groupId
                                ? 'cursor-pointer hover:text-brand-600 transition-colors hover:underline decoration-dotted underline-offset-4'
                                : ''
                            }`}
                          >
                            {groupTitle}
                          </span>
                          <span className="text-xs font-medium text-brand-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full shrink-0">
                            {segment.forms.length} Formulir
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right: Progress info, Quick Rekap, Accordion Chevron */}
                    <div className="flex items-center gap-2 shrink-0">
                      {/* Progress with mini bar */}
                      <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-600">
                        <span>{progress.percent}% progres</span>
                        <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand-600 rounded-full transition-all duration-300"
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                      </div>

                      {/* Quick Rekap button */}
                      {viewTab === 'active' &&
                        segment.forms.some((f) => f.status === 'Published' || f.status === 'Closed') && (
                          <button
                            type="button"
                            disabled={quickRecapGroupKey !== null}
                            onClick={() => void handleQuickRecapBatchGroup(segment)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-600 bg-white border border-brand-200 hover:bg-brand-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
                          >
                            {quickRecapGroupKey === segment.key ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <BarChart2 className="w-3.5 h-3.5" />
                            )}
                            Quick Rekap
                          </button>
                        )}

                      {/* Group Archive / Restore action */}
                      {viewTab === 'active' && groupId && (
                        <button
                          type="button"
                          disabled={busyGroupId === groupId}
                          onClick={() => void handleToggleArchiveGroup(groupId, true)}
                          title="Arsipkan seluruh grup"
                          className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}

                      {viewTab === 'archive' && groupId && (
                        <button
                          type="button"
                          disabled={busyGroupId === groupId}
                          onClick={() => void handleToggleArchiveGroup(groupId, false)}
                          title="Pulihkan seluruh grup"
                          className="p-1 text-slate-400 hover:text-brand-600 rounded-md transition-colors cursor-pointer"
                        >
                          <ArchiveRestore className="w-4 h-4" />
                        </button>
                      )}

                      {/* Collapse toggle chevron */}
                      <button
                        type="button"
                        onClick={() => toggleGroupCollapse(segment.key)}
                        aria-label={isCollapsed ? 'Buka grup' : 'Tutup grup'}
                        className="p-1 text-slate-400 hover:text-slate-800 rounded-md transition-colors cursor-pointer"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronUp className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Group Sheet Rows */}
                  {!isCollapsed && (
                    <div>
                      <div className="divide-y divide-slate-100">
                        {visibleForms.map((form) =>
                          renderModernFormRow(form, viewTab === 'archive'),
                        )}
                      </div>

                      {hasHiddenRows && (
                        <button
                          type="button"
                          onClick={() => toggleGroupRowLimit(segment.key)}
                          className="w-full py-2.5 text-xs font-semibold text-brand-600 hover:text-brand-700 hover:bg-slate-50/50 flex items-center justify-center gap-1 border-t border-slate-100 transition-colors cursor-pointer"
                        >
                          {isExpandedRows ? (
                            <>
                              <span>- Ciutkan</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              <span>+ Lihat {segment.forms.length - 3} formulir lainnya</span>
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // Standalone Forms (Single Segment)
            return (
              <div
                key={segment.key}
                className="bg-white border border-slate-200 rounded-2xl shadow-xs divide-y divide-slate-100"
              >
                {segment.forms.map((form) =>
                  renderModernFormRow(form, viewTab === 'archive'),
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <FormBriefModal
        form={briefForm}
        ownerId={profile?.uid ?? ''}
        onClose={() => setBriefForm(null)}
      />

      <FormTemplateModal
        target={templateModalTarget}
        ownerId={profile?.uid ?? ''}
        ownerName={profile?.name ?? 'Pengguna'}
        onClose={() => setTemplateModalTarget(null)}
        onSaved={(saved, mode) => {
          setActionError(null);
          setActionNotice(
            mode === 'save'
              ? `Template "${saved.name}" berhasil disimpan.`
              : `Template "${saved.name}" berhasil diperbarui.`,
          );
          window.setTimeout(() => {
            setActionNotice((prev) =>
              prev && prev.includes(saved.name) ? null : prev,
            );
          }, 5000);
        }}
      />

      {shareFormTarget && profile && (
        <ShareFormModal
          formId={shareFormTarget.id}
          formTitle={shareFormTarget.title}
          ownerId={profile.uid}
          ownerName={profile.name}
          onClose={() => setShareFormTarget(null)}
        />
      )}

      <PresetPreviewModal
        preset={previewPreset}
        busy={
          previewPreset !== null && busyPresetKey === previewPreset.key
        }
        onClose={() => setPreviewPreset(null)}
        onUsePreset={handleUseSystemPreset}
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
