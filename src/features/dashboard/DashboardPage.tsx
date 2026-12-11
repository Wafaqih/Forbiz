import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Plus,
  Share2,
  Sparkles,
  Target,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { getNextUpgradeTier } from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import { ShareFormModal } from '@/src/features/forms/ShareFormModal';
import { PerformanceSummaryCard } from '@/src/features/dashboard/PerformanceSummaryCard';
import { formatRupiah } from '@/src/features/finance/financePaymentShared';
import {
  subscribeDashboardPerformanceSummary,
  subscribeUserForms,
  subscribeUserSubmissions,
} from '@/src/services/dashboardService';
import {
  createDraftForm,
  subscribeBatchGroup,
  subscribeSharedFormsToMe,
} from '@/src/services/formBuilderService';
import { subscribeUserEarningsSummary } from '@/src/services/recapService';
import {
  SUBMISSION_TARGET_STATUS_META,
  subscribeMySubmissionTargets,
} from '@/src/services/submissionTargetService';
import { subscribeUserTakeItemLists } from '@/src/services/takeItemService';
import { subscribeMyTeamConnections } from '@/src/services/teamService';
import type {
  FormSummary,
  SharedFormRecord,
  SubmissionSummary,
  SubmissionTargetRecord,
  SubmissionTargetStatus,
  TakeItemList,
} from '@/src/types/form';
import type {
  DashboardPerformanceContext,
  DashboardPerformanceSummary,
} from '@/src/types/dashboard';
import type { EarningsLedgerItem } from '@/src/types/recap';
import type { TeamConnection, UserProfile } from '@/src/types/user';
import { ApiError } from '@/src/utils/apiClient';
import {
  setDashboardEarningsWidgetEnabled,
  subscribeDashboardEarningsWidgetEnabled,
} from '@/src/utils/dashboardWidgets';
import { formatIndonesianDate, formatIndonesianDateTime } from '@/src/utils/date';

const RECENT_LIMIT = 5;

interface ProgressSummary {
  percent: number;
  responseLabel: string;
  compactLabel: string;
  remainingLabel: string | null;
}

interface ProgressEntry {
  key: string;
  isBatch: boolean;
  groupId: string | null;
  forms: FormSummary[];
  latestMs: number;
}

function getFormProgress(form: FormSummary): ProgressSummary {
  const count = Math.max(0, form.responseCount ?? 0);
  if (typeof form.responseLimit === 'number' && form.responseLimit >= 1) {
    const limit = form.responseLimit;
    const percent = Math.min(100, Math.round((Math.min(count, limit) / limit) * 100));
    const remaining = Math.max(0, limit - count);
    return {
      percent,
      responseLabel: `${count.toLocaleString('id-ID')} / ${limit.toLocaleString('id-ID')} Respons`,
      compactLabel: `${count.toLocaleString('id-ID')}/${limit.toLocaleString('id-ID')}`,
      remainingLabel:
        remaining > 0
          ? `${remaining.toLocaleString('id-ID')} respons lagi untuk mencapai target.`
          : 'Target respons tercapai.',
    };
  }
  return {
    percent: count > 0 ? 100 : 0,
    responseLabel: `${count.toLocaleString('id-ID')} Respons`,
    compactLabel: `${count.toLocaleString('id-ID')} resp`,
    remainingLabel: null,
  };
}

function getGroupSheetProgress(forms: FormSummary[]): ProgressSummary {
  if (forms.length === 0) {
    return {
      percent: 0,
      responseLabel: '0 Respons',
      compactLabel: '0',
      remainingLabel: null,
    };
  }

  const allHaveLimit = forms.every(
    (f) => typeof f.responseLimit === 'number' && f.responseLimit >= 1,
  );

  if (allHaveLimit) {
    let totalLimit = 0;
    let totalCapped = 0;
    let totalRaw = 0;
    for (const f of forms) {
      const limit = f.responseLimit as number;
      const count = Math.max(0, f.responseCount ?? 0);
      totalLimit += limit;
      totalRaw += count;
      totalCapped += Math.min(count, limit);
    }
    const percent =
      totalLimit > 0 ? Math.min(100, Math.round((totalCapped / totalLimit) * 100)) : 0;
    const remaining = Math.max(0, totalLimit - totalCapped);
    return {
      percent,
      responseLabel: `${totalRaw.toLocaleString('id-ID')} / ${totalLimit.toLocaleString('id-ID')} Respons`,
      compactLabel: `${totalRaw.toLocaleString('id-ID')}/${totalLimit.toLocaleString('id-ID')}`,
      remainingLabel:
        remaining > 0
          ? `${remaining.toLocaleString('id-ID')} respons lagi untuk mencapai target.`
          : 'Target respons tercapai.',
    };
  }

  let progressSum = 0;
  let totalRaw = 0;
  for (const f of forms) {
    const count = Math.max(0, f.responseCount ?? 0);
    totalRaw += count;
    if (typeof f.responseLimit === 'number' && f.responseLimit >= 1) {
      progressSum += Math.min(1, count / f.responseLimit);
    } else {
      progressSum += count > 0 ? 1 : 0;
    }
  }
  return {
    percent: Math.min(100, Math.round((progressSum / forms.length) * 100)),
    responseLabel: `${totalRaw.toLocaleString('id-ID')} Respons`,
    compactLabel: `${totalRaw.toLocaleString('id-ID')} resp`,
    remainingLabel: null,
  };
}

interface CircularProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  subtitle?: string;
}

function CircularProgressRing({
  percent,
  size = 76,
  strokeWidth = 7,
  subtitle,
}: CircularProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const strokeColorClass =
    clamped >= 75 ? 'stroke-emerald-500' : 'stroke-brand-600';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-100"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          className={`transition-[stroke-dashoffset] duration-300 ${strokeColorClass}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span
          className={`font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums font-bold text-slate-900 leading-none ${
            size >= 100 ? 'text-xl' : 'text-sm'
          }`}
        >
          {clamped}%
        </span>
        {subtitle && (
          <span className="mt-1 text-[10px] leading-tight text-slate-500 max-w-[74px]">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}

function buildActiveProgressEntries(forms: FormSummary[]): ProgressEntry[] {
  const publishedForms = forms.filter(
    (f) => !f.isArchived && f.status === 'Published',
  );
  const batchBuckets = new Map<string, FormSummary[]>();
  const entries: ProgressEntry[] = [];

  for (const form of publishedForms) {
    if (form.batchGroupId) {
      const bucket = batchBuckets.get(form.batchGroupId);
      if (bucket) {
        bucket.push(form);
      } else {
        batchBuckets.set(form.batchGroupId, [form]);
      }
    } else {
      entries.push({
        key: form.id,
        isBatch: false,
        groupId: null,
        forms: [form],
        latestMs: form.updatedAt?.toMillis?.() ?? 0,
      });
    }
  }

  for (const [groupId, groupForms] of batchBuckets.entries()) {
    if (groupForms.length === 0) continue;

    const sorted = [...groupForms].sort((a, b) => {
      const aNum = a.batchNumber ?? 0;
      const bNum = b.batchNumber ?? 0;
      if (aNum !== bNum) return aNum - bNum;
      return (a.updatedAt?.toMillis?.() ?? 0) - (b.updatedAt?.toMillis?.() ?? 0);
    });
    const latestMs = sorted.reduce(
      (max, item) => Math.max(max, item.updatedAt?.toMillis?.() ?? 0),
      0,
    );
    entries.push({
      key: `batch-${groupId}`,
      isBatch: sorted.length > 1,
      groupId: sorted.length > 1 ? groupId : null,
      forms: sorted,
      latestMs,
    });
  }

  entries.sort((a, b) => b.latestMs - a.latestMs);
  return entries;
}

export function DashboardPage() {
  const { profile, entitlement, refreshEntitlement, openAuthPrompt } = useAuth();
  const navigate = useNavigate();

  const [userForms, setUserForms] = useState<FormSummary[]>([]);
  const [batchGroupTitles, setBatchGroupTitles] = useState<Record<string, string>>({});
  const [formsLoading, setFormsLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [recentSubmissions, setRecentSubmissions] = useState<SubmissionSummary[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(true);

  // Additional data for dashboard widgets
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [mySubmissionTargets, setMySubmissionTargets] = useState<SubmissionTargetRecord[]>([]);
  const [sharedForms, setSharedForms] = useState<SharedFormRecord[]>([]);
  const [myConnections, setMyConnections] = useState<TeamConnection[]>([]);
  const [forwardShareTarget, setForwardShareTarget] = useState<SharedFormRecord | null>(null);
  const [performanceSummary, setPerformanceSummary] =
    useState<DashboardPerformanceSummary | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(true);
  const [performanceError, setPerformanceError] = useState<string | null>(null);
  const [performanceIncludeArchived, setPerformanceIncludeArchived] = useState(false);
  const [performanceContext, setPerformanceContext] =
    useState<DashboardPerformanceContext>('managed');
  const hasManualContextChoiceRef = useRef(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'granted',
  );

  const profileUid = profile?.uid ?? null;

  const [earningsWidgetEnabled, setEarningsWidgetEnabled] = useState(false);
  const [totalEarnings, setTotalEarnings] = useState(0);
  const [earningsItems, setEarningsItems] = useState<EarningsLedgerItem[]>([]);
  const [earningsLoaded, setEarningsLoaded] = useState(false);

  const [completenessBannerDismissed, setCompletenessBannerDismissed] =
    useState<boolean>(() => {
      if (typeof window === 'undefined' || !profile?.uid) return false;
      try {
        return (
          window.localStorage.getItem(
            `forbiz:dismissed-account-completeness:${profile.uid}`,
          ) === '1'
        );
      } catch {
        return false;
      }
    });

  useEffect(() => {
    if (typeof window === 'undefined' || !profileUid) {
      setCompletenessBannerDismissed(false);
      return;
    }
    try {
      setCompletenessBannerDismissed(
        window.localStorage.getItem(
          `forbiz:dismissed-account-completeness:${profileUid}`,
        ) === '1',
      );
    } catch {
      setCompletenessBannerDismissed(false);
    }
  }, [profileUid]);

  const handleDismissCompletenessBanner = () => {
    setCompletenessBannerDismissed(true);
    if (typeof window === 'undefined' || !profileUid) return;
    try {
      window.localStorage.setItem(
        `forbiz:dismissed-account-completeness:${profileUid}`,
        '1',
      );
    } catch {
      // ignore storage errors
    }
  };

  const activeProgressEntries = useMemo(
    () => buildActiveProgressEntries(userForms),
    [userForms],
  );

  const activeGroupIdsKey = useMemo(
    () =>
      activeProgressEntries
        .map((e) => e.groupId)
        .filter((id): id is string => Boolean(id))
        .sort()
        .join(','),
    [activeProgressEntries],
  );

  useEffect(() => {
    if (!profileUid) {
      setUserForms([]);
      setBatchGroupTitles({});
      setRecentSubmissions([]);
      setTakeItemLists([]);
      setMySubmissionTargets([]);
      setSharedForms([]);
      setMyConnections([]);
      setForwardShareTarget(null);
      setFormsLoading(false);
      setSubmissionsLoading(false);
      return;
    }

    setFormsLoading(true);
    setSubmissionsLoading(true);

    const unsubForms = subscribeUserForms(
      profileUid,
      (forms) => {
        setUserForms(forms);
        setFormsLoading(false);
      },
    );

    const unsubSubmissions = subscribeUserSubmissions(
      profileUid,
      (submissions) => {
        setRecentSubmissions(submissions);
        setSubmissionsLoading(false);
      },
      RECENT_LIMIT,
    );

    const unsubTakeLists = subscribeUserTakeItemLists(profileUid, (lists) => {
      setTakeItemLists(lists);
    });

    const unsubTargets = subscribeMySubmissionTargets(profileUid, (targets) => {
      setMySubmissionTargets(targets);
    });

    const unsubSharedForms = subscribeSharedFormsToMe(profileUid, (items) => {
      setSharedForms(items);
    });

    const unsubConnections = subscribeMyTeamConnections(profileUid, (conns) => {
      setMyConnections(conns);
    });

    return () => {
      unsubForms();
      unsubSubmissions();
      unsubTakeLists();
      unsubTargets();
      unsubSharedForms();
      unsubConnections();
    };
  }, [profileUid]);

  useEffect(() => {
    if (!profileUid) {
      setPerformanceSummary(null);
      setPerformanceLoading(false);
      setPerformanceError(null);
      setPerformanceIncludeArchived(false);
      setPerformanceContext('managed');
      hasManualContextChoiceRef.current = false;
      return;
    }

    setPerformanceLoading(true);
    setPerformanceError(null);

    const unsubPerformance = subscribeDashboardPerformanceSummary(
      profileUid,
      (summary) => {
        setPerformanceSummary(summary);
        setPerformanceLoading(false);
        setPerformanceError(null);
        if (
          !hasManualContextChoiceRef.current &&
          summary.managed.formsTotal === 0 &&
          (summary.assigned.submissionsTotal > 0 ||
            summary.assigned.targets.totalTargets > 0)
        ) {
          setPerformanceContext('assigned');
        }
      },
      {
        includeArchived: performanceIncludeArchived,
        onError: () => {
          setPerformanceLoading(false);
          setPerformanceError('Gagal memuat ringkasan kinerja.');
        },
      },
    );

    return () => {
      unsubPerformance();
    };
  }, [performanceIncludeArchived, profileUid]);

  useEffect(() => {
    return subscribeDashboardEarningsWidgetEnabled(
      profileUid,
      setEarningsWidgetEnabled,
    );
  }, [profileUid]);

  useEffect(() => {
    if (!profileUid || !earningsWidgetEnabled) {
      setTotalEarnings(0);
      setEarningsItems([]);
      setEarningsLoaded(false);
      return;
    }

    setEarningsLoaded(false);
    const unsubEarnings = subscribeUserEarningsSummary(profileUid, (summary) => {
      setTotalEarnings(summary.totalEarnings);
      setEarningsItems(summary.items);
      setEarningsLoaded(true);
    });

    return () => {
      unsubEarnings();
    };
  }, [earningsWidgetEnabled, profileUid]);

  useEffect(() => {
    if (!profileUid || !activeGroupIdsKey) return;
    const groupIds = activeGroupIdsKey.split(',').filter(Boolean);
    const unsubs = groupIds.map((groupId) =>
      subscribeBatchGroup(groupId, (group) => {
        if (group?.title) {
          setBatchGroupTitles((prev) =>
            prev[groupId] === group.title
              ? prev
              : { ...prev, [groupId]: group.title },
          );
        }
      }),
    );
    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [activeGroupIdsKey, profileUid]);

  const handleRequestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // ignore
    }
  };

  const executeCreateForm = async (creator: UserProfile) => {
    if (creating) return;
    setActionError(null);
    setCreating(true);
    try {
      const activeEntitlement =
        profile?.uid === creator.uid
          ? entitlement
          : (await refreshEntitlement(userForms.length)) ?? entitlement;
      const initialLimit =
        activeEntitlement.limits.maxResponsesPerForm < 100000
          ? activeEntitlement.limits.maxResponsesPerForm
          : null;
      const formId = await createDraftForm(creator.uid, creator.name, initialLimit);
      void refreshEntitlement();
      navigate(`/forms/${formId}/edit`);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'QUOTA_EXCEEDED' || error.status === 403)
      ) {
        setUpgradeReason(
          error.message || 'Kuota pembuatan formulir Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Gagal membuat formulir baru.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCreateForm = async () => {
    if (creating) return;
    if (!profile) {
      openAuthPrompt('Daftar atau masuk untuk membuat formulir.', (freshProfile) => {
        void executeCreateForm(freshProfile);
      });
      return;
    }
    await executeCreateForm(profile);
  };

  const isIdentityComplete = Boolean(
    profile?.name?.trim() && profile?.username?.trim(),
  );
  const isSecurityComplete = Boolean(
    profile?.hasPassword || profile?.hasGoogleLinked,
  );
  const isEmailComplete = Boolean(profile?.email?.trim());

  const completenessSteps = useMemo(() => {
    if (!profile) return [];

    const securityDetail =
      profile.hasPassword && profile.hasGoogleLinked
        ? 'Password & Google aktif'
        : profile.hasGoogleLinked
          ? 'Google terhubung'
          : profile.hasPassword
            ? 'Password aktif'
            : 'Belum diamankan';

    return [
      {
        key: 'identity',
        label: 'Profil & Username',
        detail: `@${profile.username}`,
        completed: isIdentityComplete,
        priorityWarning: false,
      },
      {
        key: 'security',
        label: 'Keamanan Akun',
        detail: securityDetail,
        completed: isSecurityComplete,
        priorityWarning: !isSecurityComplete,
      },
      {
        key: 'email',
        label: 'Email Aktif',
        detail: isEmailComplete ? profile.email : 'Belum diisi',
        completed: isEmailComplete,
        priorityWarning: false,
      },
    ];
  }, [
    isEmailComplete,
    isIdentityComplete,
    isSecurityComplete,
    profile,
  ]);

  const completedStepsCount = completenessSteps.filter((s) => s.completed).length;
  const totalStepsCount = completenessSteps.length;
  const accountCompletionPercent =
    totalStepsCount > 0
      ? Math.round((completedStepsCount / totalStepsCount) * 100)
      : 0;
  const isAccountComplete =
    totalStepsCount > 0 && completedStepsCount === totalStepsCount;

  const nextIncompletePath = !isSecurityComplete
    ? '/account#keamanan'
    : '/account';

  const isNotifPromptNeeded = Boolean(profile) && notifPermission === 'default';
  const isUpgradeNeeded = Boolean(profile) && !entitlement.isActivePass;
  const showSetupBanners = isNotifPromptNeeded || isUpgradeNeeded;

  const visibleSubmissionTargets = useMemo(() => {
    const openTargets = mySubmissionTargets.filter(
      (t) =>
        t.status !== 'cancelled' &&
        !t.formIsArchived &&
        t.formStatus !== 'Closed' &&
        t.formStatus !== 'Draft',
    );
    const active = openTargets
      .filter((t) => t.status === 'overdue' || t.status === 'in_progress')
      .sort((a, b) => (a.status === 'overdue' ? -1 : b.status === 'overdue' ? 1 : 0));
    const finished = openTargets
      .filter((t) => t.status === 'completed' || t.status === 'completed_late')
      .slice(0, 3);
    return [...active, ...finished];
  }, [mySubmissionTargets]);

  const getTargetBarClass = (status: SubmissionTargetStatus) => {
    switch (status) {
      case 'completed':
        return 'bg-emerald-500';
      case 'overdue':
        return 'bg-red-500';
      case 'completed_late':
        return 'bg-amber-500';
      default:
        return 'bg-brand-600';
    }
  };

  if (!profile) {
    return (
      <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-8 sm:py-12 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip flex items-center">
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

        <div className="max-w-5xl mx-auto w-full relative z-10 fb-panel-enter">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight">
                  Kelola formulir, progres kerja, dan keuangan tim dalam satu alur.
                </h1>
                <p className="mt-3 text-base text-slate-600 leading-relaxed">
                  Buat formulir tugas, pantau pengisian secara langsung, susun rekapitulasi kerja tim, hingga kelola pembayaran dan pendapatan di satu tempat.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 space-y-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    Formulir &amp; Live Sheet
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Bagikan tautan formulir, tinjau review &amp; approval, dan pantau respons secara real-time.
                  </p>
                </div>
                <div className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 space-y-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    Rekapitulasi &amp; Keuangan
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Konsolidasikan hasil kerja di Rekapitulasi dan kelola fee maupun pencairan di Keuangan.
                  </p>
                </div>
              </div>
              <div className="pt-1">
                <Link
                  to="/about"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:text-brand-700 transition-colors"
                >
                  <span>Pelajari tentang Forbuz &amp; komitmen kami</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <AuthFormCard />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-7 sm:py-9 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      {/* Ambient soft-blue decorative curves behind content */}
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

      <div className="max-w-5xl mx-auto relative z-10 space-y-6 sm:space-y-7 fb-panel-enter">
        {/* Hero Intro & Primary Action */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
                Halo, {profile.name}
              </h1>
              <AccountRoleBadge
                accountType={profile.accountType}
                planTier={entitlement.effectiveTier}
              />
            </div>
            <p className="mt-1.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Ringkasan formulir, progres pekerjaan, dan aktivitas tim Anda.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCreateForm()}
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 w-full sm:w-auto"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>Buat Formulir</span>
          </button>
        </header>

        {actionError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3.5 text-xs sm:text-sm text-red-700 bg-red-50 border border-red-200 rounded-2xl"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Status Kelengkapan Akun */}
        {!completenessBannerDismissed &&
          (isAccountComplete ? (
            <section
              aria-label="Status Kelengkapan Akun"
              className="relative fb-finance-surface border border-slate-200/80 rounded-3xl px-5 sm:px-6 py-4 pr-14 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <button
                type="button"
                onClick={handleDismissCompletenessBanner}
                aria-label="Tutup banner kelengkapan akun"
                title="Tutup"
                className="absolute top-3.5 right-3.5 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-3 min-w-0 flex-wrap">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4.5 h-4.5" />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                    Status Kelengkapan Akun
                  </h2>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-sm font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums font-bold text-emerald-700">
                    {completedStepsCount}/{totalStepsCount} ({accountCompletionPercent}%)
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600">
                Profil, keamanan, dan email sudah lengkap.
              </p>
            </section>
          ) : (
            <section
              aria-label="Status Kelengkapan Akun"
              className="relative fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5"
            >
              <button
                type="button"
                onClick={handleDismissCompletenessBanner}
                aria-label="Tutup banner kelengkapan akun"
                title="Tutup"
                className="absolute top-4 right-4 min-w-9 min-h-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-10">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                      Status Kelengkapan Akun
                    </h2>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-sm font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums font-bold text-brand-700">
                      {completedStepsCount}/{totalStepsCount} ({accountCompletionPercent}%)
                    </span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {!isSecurityComplete
                      ? 'Tambahkan password atau kaitkan Google agar akun aman dan bisa dibuka di perangkat lain.'
                      : 'Lengkapi data dasar akun Anda. Media sosial di Akun serta rekening di Keuangan bersifat opsional.'}
                  </p>
                </div>

                <Link
                  to={nextIncompletePath}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs sm:text-sm font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <span>Lengkapi Akun</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div
                role="progressbar"
                aria-label="Persentase kelengkapan akun"
                aria-valuenow={accountCompletionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-brand-600 rounded-full transition-all duration-300"
                  style={{ width: `${accountCompletionPercent}%` }}
                />
              </div>

              <ul className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-3 pt-4 border-t border-slate-100">
                {completenessSteps.map((step) => (
                  <li key={step.key} className="flex items-start gap-2.5 min-w-0">
                    {step.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : step.priorityWarning ? (
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium leading-snug ${
                          step.completed || step.priorityWarning
                            ? 'text-slate-900'
                            : 'text-slate-700'
                        }`}
                      >
                        {step.label}
                      </div>
                      <div
                        className={`text-xs mt-0.5 truncate ${
                          step.priorityWarning
                            ? 'text-amber-700 font-medium'
                            : step.completed
                              ? 'text-slate-500'
                              : 'text-slate-400'
                        }`}
                        title={step.detail}
                      >
                        {step.detail}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}

        {/* Ajakan Setup / Peningkatan (Notif & Upgrade) */}
        {showSetupBanners && (
          <div
            className={`grid grid-cols-1 ${
              isNotifPromptNeeded && isUpgradeNeeded ? 'md:grid-cols-2' : ''
            } gap-4`}
          >
            {/* Notification Prompt */}
            {isNotifPromptNeeded && (
              <div className="bg-blue-50 border border-blue-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-white border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                    <Bell className="w-4.5 h-4.5" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-blue-900 font-semibold text-sm">
                      Aktifkan Notifikasi
                    </p>
                    <p className="text-xs sm:text-sm text-blue-700 leading-relaxed">
                      Jangan lewatkan tugas atau pembaruan rekap penting dari tim.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRequestNotification()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-blue-900 bg-white hover:bg-slate-50 border border-blue-200 rounded-full shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <span>Izinkan Notifikasi</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Upgrade Tier Prompt */}
            {isUpgradeNeeded && (
              <div className="bg-purple-50 border border-purple-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-white border border-purple-200 text-purple-600 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4.5 h-4.5" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-purple-900 font-semibold text-sm">
                      Upgrade Tier Akun
                    </p>
                    <p className="text-xs sm:text-sm text-purple-700 leading-relaxed">
                      Nikmati kuota tak terbatas dan fitur premium dengan Upgrade Paket.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUpgradeReason('Tingkatkan produktivitas dengan fitur premium lengkap.');
                    setUpgradeModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-purple-900 bg-white hover:bg-slate-50 border border-purple-200 rounded-full shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <span>Lihat Pilihan Paket</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Widget Banner: Ringkasan Pendapatan (diatur di Keuangan) */}
        {earningsWidgetEnabled && (
          <section
            aria-label="Ringkasan Pendapatan"
            className="fb-finance-highlight rounded-[26px] p-5 sm:p-7 text-white relative overflow-hidden"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              fill="none"
              className="pointer-events-none select-none absolute -right-8 -bottom-10 w-64 sm:w-80 h-auto opacity-[0.14]"
            >
              <circle cx="230" cy="145" r="104" stroke="white" strokeWidth="26" />
              <circle cx="145" cy="190" r="68" stroke="white" strokeWidth="18" />
            </svg>

            <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="min-w-0 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-2xl bg-white/18 border border-white/25 text-white flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-blue-50">
                    Ringkasan Pendapatan
                  </span>
                </div>

                {!earningsLoaded ? (
                  <div className="h-10 w-44 bg-white/20 rounded-2xl animate-pulse" />
                ) : (
                  <p className="text-3xl sm:text-[38px] leading-tight font-['Inter',ui-sans-serif,system-ui,sans-serif] font-bold tabular-nums tracking-tight text-white truncate">
                    {formatRupiah(totalEarnings)}
                  </p>
                )}

                <p className="text-xs sm:text-sm text-blue-50/90 leading-relaxed truncate">
                  {!earningsLoaded
                    ? 'Memuat ringkasan pendapatan...'
                    : earningsItems.length > 0
                      ? `${earningsItems.length} sumber tercatat · Diperbarui ${formatIndonesianDate(earningsItems[0].updatedAt)}`
                      : 'Belum ada pendapatan tercatat'}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                <Link
                  to="/finance?tab=pendapatan"
                  className="fb-highlight-pill-cta inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-full transition-all active:scale-[0.98] whitespace-nowrap"
                >
                  <span>Kelola di Keuangan</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setDashboardEarningsWidgetEnabled(profileUid, false)}
                  aria-label="Sembunyikan widget ringkasan pendapatan"
                  title="Sembunyikan dari Dashboard"
                  className="fb-highlight-pill-ghost min-w-11 min-h-11 sm:min-w-10 sm:min-h-10 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Widget: Formulir Dibagikan (Relation Form) */}
        {sharedForms.length > 0 && (
          <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                  Formulir Dibagikan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {sharedForms.length} formulir yang dibagikan kepada Anda.
                </p>
              </div>
            </div>

            <ul className="divide-y divide-slate-100">
              {sharedForms.map((item) => {
                const fillUrl = `/f/${item.formId}?sharedBy=${encodeURIComponent(item.ownerId)}${
                  item.connectionId ? `&conn=${encodeURIComponent(item.connectionId)}` : ''
                }`;
                const subCount = item.mySubmissionCount ?? 0;
                const canForward = myConnections.length > 0;

                return (
                  <li
                    key={item.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-900 truncate">
                        {item.formTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">
                        oleh {item.ownerName}
                        {subCount > 0 ? ` · Sudah diisi ${subCount} kali` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canForward && (
                        <button
                          type="button"
                          onClick={() => setForwardShareTarget(item)}
                          title="Bagikan ke Tim"
                          aria-label={`Bagikan ${item.formTitle} ke tim`}
                          className="min-w-10 min-h-10 inline-flex items-center justify-center text-slate-500 hover:text-brand-600 hover:bg-brand-50 border border-slate-200 rounded-full transition-colors cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      )}
                      <Link
                        to={fillUrl}
                        className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98]"
                      >
                        <span>{subCount > 0 ? 'Isi Lagi' : 'Isi Formulir'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Ringkasan Kinerja */}
        <PerformanceSummaryCard
          summary={performanceSummary}
          loading={performanceLoading}
          error={performanceError}
          context={performanceContext}
          onContextChange={(next) => {
            hasManualContextChoiceRef.current = true;
            setPerformanceContext(next);
          }}
          includeArchived={performanceIncludeArchived}
          onIncludeArchivedChange={setPerformanceIncludeArchived}
        />

        {/* Two concise sections */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Active Forms & Group Sheet Progress */}
          <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
            {formsLoading ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-slate-100 animate-pulse" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-4 w-36 bg-slate-100 rounded-lg animate-pulse" />
                    <div className="h-3 w-52 bg-slate-100 rounded-lg animate-pulse" />
                  </div>
                </div>
                <div className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
                <div className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
              </div>
            ) : activeProgressEntries.length === 0 ? (
              <div>
                <div className="flex items-center gap-3.5 mb-4">
                  <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                      Progress Formulir
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Lihat progres setiap formulir yang sedang berjalan
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-500 py-4">
                  Belum ada formulir yang berstatus Published.
                </p>
              </div>
            ) : (
              (() => {
                const standaloneEntries = activeProgressEntries.filter(
                  (entry) => !entry.isBatch,
                );
                const groupEntries = activeProgressEntries.filter(
                  (entry) => entry.isBatch,
                );

                return (
                  <div>
                    {standaloneEntries.length > 0 && (
                      <div>
                        <div className="flex items-center gap-3.5 mb-5">
                          <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                              Progress Formulir
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Lihat progres setiap formulir yang sedang berjalan
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {standaloneEntries.map((entry) => {
                            const form = entry.forms[0];
                            const formProgress = getFormProgress(form);
                            const formTarget = `/forms/${form.id}/sheet`;
                            const barColorClass =
                              formProgress.percent >= 75
                                ? 'bg-emerald-500'
                                : 'bg-brand-600';

                            return (
                              <div
                                key={entry.key}
                                className="py-4 first:pt-1 last:pb-1"
                              >
                                <Link
                                  to={formTarget}
                                  className="group flex items-center justify-between gap-2"
                                >
                                  <span className="font-semibold text-sm text-slate-900 group-hover:text-brand-600 truncate transition-colors">
                                    {form.title}
                                  </span>
                                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 shrink-0 transition-colors" />
                                </Link>

                                <div className="mt-3 flex items-center gap-4">
                                  <CircularProgressRing
                                    percent={formProgress.percent}
                                    size={74}
                                    strokeWidth={7}
                                  />

                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-bold text-slate-900 font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums">
                                      {formProgress.responseLabel}
                                    </div>

                                    <div
                                      role="progressbar"
                                      aria-label={`Progress ${form.title}`}
                                      aria-valuenow={formProgress.percent}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                      className="mt-2 h-2 w-full bg-slate-100 rounded-full overflow-hidden"
                                    >
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                                        style={{ width: `${formProgress.percent}%` }}
                                      />
                                    </div>

                                    {formProgress.remainingLabel && (
                                      <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span className="truncate">
                                          {formProgress.remainingLabel}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {groupEntries.length > 0 && (
                      <div
                        className={
                          standaloneEntries.length > 0
                            ? 'border-t border-slate-100 pt-6 mt-6'
                            : ''
                        }
                      >
                        <div className="flex items-center gap-3.5 mb-5">
                          <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                            <Users className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                              Progress Groupsheet
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Ringkasan progres dari grup formulir
                            </p>
                          </div>
                        </div>

                        <div className="divide-y divide-slate-100">
                          {groupEntries.map((entry) => {
                            const groupId = entry.groupId;
                            const groupTitle =
                              (groupId && batchGroupTitles[groupId]) ||
                              entry.forms[0]?.title ||
                              'Grup Sheet';
                            const groupProgress = getGroupSheetProgress(entry.forms);

                            return (
                              <div
                                key={entry.key}
                                className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center gap-5"
                              >
                                <div className="flex flex-col items-center shrink-0 sm:pr-2">
                                  <CircularProgressRing
                                    percent={groupProgress.percent}
                                    size={112}
                                    strokeWidth={9}
                                    subtitle="Progres Keseluruhan"
                                  />
                                  <span className="mt-2 text-xs font-semibold font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums text-slate-600">
                                    {groupProgress.responseLabel}
                                  </span>
                                </div>

                                <div className="flex-1 min-w-0 border-t sm:border-t-0 sm:border-l border-slate-100 pt-4 sm:pt-0 sm:pl-5">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <Link
                                      to={`/forms/${entry.forms[0].id}/sheet`}
                                      className="text-sm font-semibold text-slate-900 hover:text-brand-600 truncate transition-colors"
                                    >
                                      {groupTitle}
                                    </Link>
                                    <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                                      {entry.forms.length} Formulir
                                    </span>
                                  </div>

                                  <ul className="mt-3 space-y-2.5">
                                    {entry.forms.map((sheet) => {
                                      const sheetProgress = getFormProgress(sheet);
                                      const sheetTarget = `/forms/${sheet.id}/sheet`;
                                      const sheetName =
                                        sheet.batchNumber &&
                                        sheet.title.trim() === groupTitle.trim()
                                          ? `Sheet ${sheet.batchNumber}`
                                          : sheet.batchNumber
                                            ? `${sheet.title} (Sheet ${sheet.batchNumber})`
                                            : sheet.title;
                                      const sheetBarColorClass =
                                        sheetProgress.percent >= 75
                                          ? 'bg-emerald-500'
                                          : 'bg-brand-600';

                                      return (
                                        <li key={sheet.id}>
                                          <div className="flex items-center justify-between gap-2 text-xs">
                                            <Link
                                              to={sheetTarget}
                                              className="font-medium text-slate-700 hover:text-brand-600 truncate transition-colors"
                                            >
                                              {sheetName}
                                            </Link>
                                            <div className="flex items-center gap-2 shrink-0 font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums">
                                              <span className="text-slate-500">
                                                {sheetProgress.compactLabel}
                                              </span>
                                              <span className="font-bold text-slate-900 w-9 text-right">
                                                {sheetProgress.percent}%
                                              </span>
                                            </div>
                                          </div>
                                          <div
                                            role="progressbar"
                                            aria-label={`Progress ${sheetName}`}
                                            aria-valuenow={sheetProgress.percent}
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            className="mt-1.5 h-2 w-full bg-slate-100 rounded-full overflow-hidden"
                                          >
                                            <div
                                              className={`h-full rounded-full transition-all duration-300 ${sheetBarColorClass}`}
                                              style={{
                                                width: `${sheetProgress.percent}%`,
                                              }}
                                            />
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </section>

          {/* Recent Submitted Forms + Quick Action "Isi Lagi" */}
          <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
            <div className="flex items-start sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 truncate">
                    Formulir Terakhir Diisi
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Riwayat pengisian terbaru dan akses kirim ulang cepat.
                  </p>
                </div>
              </div>
              <Link
                to="/submitted"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                <span>Semua Riwayat</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            {submissionsLoading ? (
              <div className="space-y-3">
                <div className="h-14 bg-slate-100 rounded-2xl animate-pulse" />
                <div className="h-14 bg-slate-100 rounded-2xl animate-pulse" />
              </div>
            ) : recentSubmissions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                Belum ada formulir yang pernah Anda isi.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentSubmissions.map((item) => (
                  <li key={item.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/submitted/${item.id}`}
                        className="block font-semibold text-sm text-slate-900 hover:text-brand-600 truncate transition-colors"
                      >
                        {item.formTitle}
                      </Link>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span>Oleh {item.formOwnerName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatIndonesianDate(item.submittedAt)}</span>
                      </div>
                    </div>
                    <Link
                      to={`/f/${item.formId}`}
                      className="inline-flex items-center gap-1.5 min-h-9 px-3.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-full transition-colors shrink-0"
                      title="Kirim jawaban lain untuk formulir ini"
                    >
                      <span>Isi Lagi</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Target Pengisian Saya (Hanya tampil jika pengguna memiliki target) */}
        {visibleSubmissionTargets.length > 0 && (
          <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center gap-3.5 mb-5">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Target className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                  Target Pengisian Saya
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pantau target pengisian formulir yang sedang berjalan maupun selesai.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {visibleSubmissionTargets.map((target) => {
                const statusMeta = SUBMISSION_TARGET_STATUS_META[target.status];
                return (
                  <div key={target.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
                    <Link
                      to={`/f/${target.formId}`}
                      className="group flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-sm text-slate-900 group-hover:text-brand-600 truncate transition-colors">
                        {target.formTitle || 'Formulir'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand-600 shrink-0 transition-colors" />
                    </Link>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-['Inter',ui-sans-serif,system-ui,sans-serif] tabular-nums text-slate-600">
                        <span className="font-bold text-slate-900">
                          {target.completedQuantity}/{target.targetQuantity}
                        </span>
                        {target.remainingQuantity > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">
                              Sisa {target.remainingQuantity}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className={`font-sans font-semibold ${statusMeta.textClass}`}>
                          {statusMeta.label}
                        </span>
                      </div>

                      {target.deadlineAt && (
                        <span className="text-slate-500 tabular-nums">
                          Deadline {formatIndonesianDateTime(target.deadlineAt)}
                        </span>
                      )}
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`Progress target ${target.formTitle || 'formulir'}`}
                      aria-valuenow={target.progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getTargetBarClass(target.status)}`}
                        style={{ width: `${target.progressPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Ringkasan Item */}
        <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                  Ringkasan Item
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kelola daftar pembagian item dan penugasan tim Anda.
                </p>
              </div>
            </div>
            <Link
              to="/take-items"
              className="inline-flex items-center justify-center gap-1.5 min-h-10 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full shadow-xs transition-all active:scale-[0.98] self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              <span>Kelola Item</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {takeItemLists.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">
              Belum ada daftar ambil item yang aktif atau dibuat.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {takeItemLists.slice(0, 3).map((list) => (
                <div
                  key={list.id}
                  className="border border-slate-200/80 rounded-2xl p-4 bg-slate-50/70 hover:border-brand-300 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <h3 className="font-semibold text-sm text-slate-900 truncate">
                      {list.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Oleh {list.ownerName}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-200/60 text-xs">
                    <span className="text-slate-500 tabular-nums">
                      Diubah {formatIndonesianDate(list.updatedAt ?? list.createdAt)}
                    </span>
                    <Link
                      to={`/take-items/${list.id}/edit`}
                      className="font-semibold text-brand-600 hover:text-brand-700 whitespace-nowrap"
                    >
                      Buka &rarr;
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>

      {forwardShareTarget && profile && (
        <ShareFormModal
          formId={forwardShareTarget.formId}
          formTitle={forwardShareTarget.formTitle}
          ownerId={profile.uid}
          ownerName={profile.name}
          onClose={() => setForwardShareTarget(null)}
        />
      )}

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={getNextUpgradeTier(entitlement.effectiveTier)}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
        }}
      />
    </>
  );
}
