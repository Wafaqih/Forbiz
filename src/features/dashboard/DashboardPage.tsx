import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Plus,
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
import { checkAndIncrementFormQuotaOnServer } from '@/src/services/billingService';
import {
  subscribeUserForms,
  subscribeUserSubmissions,
} from '@/src/services/dashboardService';
import {
  createDraftForm,
  subscribeBatchGroup,
} from '@/src/services/formBuilderService';
import { subscribeUserEarningsSummary } from '@/src/services/recapService';
import { subscribeSocialAccounts } from '@/src/services/socialMediaService';
import {
  SUBMISSION_TARGET_STATUS_META,
  subscribeMySubmissionTargets,
} from '@/src/services/submissionTargetService';
import { subscribeUserTakeItemLists } from '@/src/services/takeItemService';
import { subscribeMyPaymentInfo } from '@/src/services/teamService';
import type {
  FormSummary,
  SubmissionSummary,
  SubmissionTargetRecord,
  SubmissionTargetStatus,
  TakeItemList,
} from '@/src/types/form';
import type { EarningsLedgerItem } from '@/src/types/recap';
import type { SocialAccount } from '@/src/types/socialMedia';
import type { PaymentInfo, UserProfile } from '@/src/types/user';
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
          className={`font-mono tabular-nums font-bold text-slate-900 leading-none ${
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

  // Additional data for new dashboard widgets
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
  const [paymentLoaded, setPaymentLoaded] = useState(false);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [socialLoaded, setSocialLoaded] = useState(false);
  const [takeItemLists, setTakeItemLists] = useState<TakeItemList[]>([]);
  const [mySubmissionTargets, setMySubmissionTargets] = useState<SubmissionTargetRecord[]>([]);
  const [totalEarnings, setTotalEarnings] = useState<number>(0);
  const [earningsItems, setEarningsItems] = useState<EarningsLedgerItem[]>([]);
  const [earningsDetailOpen, setEarningsDetailOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'granted',
  );

  const profileUid = profile?.uid ?? null;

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
      setPaymentInfo(null);
      setPaymentLoaded(false);
      setSocialAccounts([]);
      setSocialLoaded(false);
      setTakeItemLists([]);
      setMySubmissionTargets([]);
      setTotalEarnings(0);
      setEarningsItems([]);
      setFormsLoading(false);
      setSubmissionsLoading(false);
      return;
    }

    setFormsLoading(true);
    setSubmissionsLoading(true);
    setPaymentLoaded(false);
    setSocialLoaded(false);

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

    const unsubPayment = subscribeMyPaymentInfo(profileUid, (info) => {
      setPaymentInfo(info);
      setPaymentLoaded(true);
    });

    const unsubSocial = subscribeSocialAccounts(profileUid, (accs) => {
      setSocialAccounts(accs);
      setSocialLoaded(true);
    });

    const unsubTakeLists = subscribeUserTakeItemLists(profileUid, (lists) => {
      setTakeItemLists(lists);
    });

    const unsubTargets = subscribeMySubmissionTargets(profileUid, (targets) => {
      setMySubmissionTargets(targets);
    });

    const unsubEarnings = subscribeUserEarningsSummary(profileUid, (summary) => {
      setTotalEarnings(summary.totalEarnings);
      setEarningsItems(summary.items);
    });

    return () => {
      unsubForms();
      unsubSubmissions();
      unsubPayment();
      unsubSocial();
      unsubTakeLists();
      unsubTargets();
      unsubEarnings();
    };
  }, [profileUid]);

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
      const check = await checkAndIncrementFormQuotaOnServer(userForms.length);
      if (!check.allowed) {
        setUpgradeReason(
          check.message || 'Kuota pembuatan formulir Anda telah tercapai.',
        );
        setUpgradeModalOpen(true);
        return;
      }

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
  const isPaymentComplete = Boolean(
    paymentInfo && paymentInfo.accountNumber?.trim(),
  );
  const isSocialComplete = socialAccounts.length > 0;
  const accountCompletenessLoading =
    Boolean(profile) && (!paymentLoaded || !socialLoaded);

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
      {
        key: 'payment',
        label: 'Pembayaran',
        detail: isPaymentComplete
          ? paymentInfo?.providerName || 'Rekening tersimpan'
          : 'Belum diisi',
        completed: isPaymentComplete,
        priorityWarning: false,
      },
      {
        key: 'social',
        label: 'Media Sosial',
        detail: isSocialComplete
          ? `${socialAccounts.length} akun terhubung`
          : 'Belum ditambahkan',
        completed: isSocialComplete,
        priorityWarning: false,
      },
    ];
  }, [
    isEmailComplete,
    isIdentityComplete,
    isPaymentComplete,
    isSecurityComplete,
    isSocialComplete,
    paymentInfo?.providerName,
    profile,
    socialAccounts.length,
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
    : !isEmailComplete || !isPaymentComplete
      ? '/account'
      : '/account#sosial';

  const isNotifPromptNeeded = Boolean(profile) && notifPermission === 'default';
  const isUpgradeNeeded = Boolean(profile) && !entitlement.isActivePass;
  const showSetupBanners = isNotifPromptNeeded || isUpgradeNeeded;

  const visibleSubmissionTargets = useMemo(() => {
    const nonCancelled = mySubmissionTargets.filter((t) => t.status !== 'cancelled');
    const active = nonCancelled
      .filter((t) => t.status === 'overdue' || t.status === 'in_progress')
      .sort((a, b) => (a.status === 'overdue' ? -1 : b.status === 'overdue' ? 1 : 0));
    const finished = nonCancelled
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
      <div className="py-4 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight">
                Kelola formulir, tugas tim, dan rekap dalam satu tempat.
              </h1>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Mulai buat formulir, pantau pengisian secara langsung, atur target tim, hingga hitung rekap pembayaran tanpa proses pendaftaran yang rumit.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Formulir &amp; Live Sheet</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bagikan tautan formulir dan pantau respons yang masuk secara real-time.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Wallet className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Rekap &amp; Pembayaran</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hitung fee anggota atau partner dan bagikan rekap keuangan dengan rapi.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <AuthFormCard />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Greeting & Single Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Halo, {profile.name}
            </h1>
            <AccountRoleBadge
              accountType={profile.accountType}
              planTier={entitlement.effectiveTier}
            />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan aktivitas, formulir, tugas, dan rekap keuangan Anda.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCreateForm()}
          disabled={creating}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {creating ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Plus className="w-4 h-4" />
          )}
          Buat Formulir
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

      {/* Ringkasan Pendapatan (Earnings Summary Card) */}
      <div className="revenue-banner">
        <div className="revenue-banner-content">
          <div className="revenue-banner-label">
            <Wallet className="w-4 h-4 text-[#58739e]" />
            <span>Ringkasan Pendapatan</span>
          </div>
          <div className="revenue-banner-amount">
            Rp {totalEarnings.toLocaleString('id-ID')}
          </div>
          <p className="revenue-banner-description">
            Akumulasi pendapatan bersih yang tercatat dari seluruh rekapitulasi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEarningsDetailOpen(true)}
          className="revenue-banner-action"
        >
          <span>Detail Pendapatan</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Status Kelengkapan Akun */}
      {!completenessBannerDismissed &&
        (accountCompletenessLoading ? (
          <section
            aria-label="Status Kelengkapan Akun"
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-72 bg-slate-100 rounded animate-pulse" />
              </div>
              <div className="h-9 w-32 bg-slate-100 rounded-lg animate-pulse shrink-0" />
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full animate-pulse" />
          </section>
        ) : isAccountComplete ? (
          <section
            aria-label="Status Kelengkapan Akun"
            className="relative bg-white border border-slate-200 rounded-xl px-6 py-4 pr-12 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <button
              type="button"
              onClick={handleDismissCompletenessBanner}
              aria-label="Tutup banner kelengkapan akun"
              title="Tutup"
              className="absolute top-3 right-3 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Status Kelengkapan Akun
              </h2>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-sm font-mono tabular-nums font-semibold text-emerald-700">
                {completedStepsCount}/{totalStepsCount} ({accountCompletionPercent}%)
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Profil, keamanan, email, pembayaran, dan media sosial sudah lengkap.
            </p>
          </section>
        ) : (
          <section
            aria-label="Status Kelengkapan Akun"
            className="relative bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <button
              type="button"
              onClick={handleDismissCompletenessBanner}
              aria-label="Tutup banner kelengkapan akun"
              title="Tutup"
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-9">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="text-base font-semibold text-slate-900">
                    Status Kelengkapan Akun
                  </h2>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-sm font-mono tabular-nums font-semibold text-brand-700">
                  {completedStepsCount}/{totalStepsCount} ({accountCompletionPercent}%)
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {!isSecurityComplete
                  ? 'Tambahkan password atau kaitkan Google agar akun aman dan bisa dibuka di perangkat lain.'
                  : 'Lengkapi data akun Anda agar undangan tim dan pencairan fee berjalan lancar.'}
              </p>
            </div>

            <Link
              to={nextIncompletePath}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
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
            className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
          >
            <div
              className="h-full bg-brand-600 rounded-full transition-all duration-300"
              style={{ width: `${accountCompletionPercent}%` }}
            />
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-3 pt-4 border-t border-slate-100">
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
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-blue-900 font-semibold text-sm">
                  <Bell className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Aktifkan Notifikasi</span>
                </div>
                <p className="text-xs sm:text-sm text-blue-700">
                  Jangan lewatkan tugas atau pembaruan rekap penting dari tim.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRequestNotification()}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-blue-900 hover:text-blue-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Izinkan Notifikasi</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Upgrade Tier Prompt */}
          {isUpgradeNeeded && (
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-purple-900 font-semibold text-sm">
                  <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>Upgrade Tier Akun</span>
                </div>
                <p className="text-xs sm:text-sm text-purple-700">
                  Nikmati kuota tak terbatas dan fitur premium dengan Upgrade Pass.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUpgradeReason('Tingkatkan produktivitas dengan fitur premium lengkap.');
                  setUpgradeModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-purple-900 hover:text-purple-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Lihat Pilihan Pass</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Two concise sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Active Forms & Group Sheet Progress */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          {formsLoading ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 animate-pulse" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-36 bg-slate-100 rounded animate-pulse" />
                  <div className="h-3 w-52 bg-slate-100 rounded animate-pulse" />
                </div>
              </div>
              <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
              <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
            </div>
          ) : activeProgressEntries.length === 0 ? (
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Progress Formulir
                  </h2>
                  <p className="text-xs text-slate-500">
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
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-slate-900">
                            Progress Formulir
                          </h2>
                          <p className="text-xs text-slate-500">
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
                                  <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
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
                          ? 'border-t border-slate-200 pt-6 mt-6'
                          : ''
                      }
                    >
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-slate-900">
                            Progress Groupsheet
                          </h2>
                          <p className="text-xs text-slate-500">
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
                                <span className="mt-2 text-xs font-mono tabular-nums text-slate-600 font-medium">
                                  {groupProgress.responseLabel}
                                </span>
                              </div>

                              <div className="flex-1 min-w-0 border-t sm:border-t-0 sm:border-l border-slate-200 pt-4 sm:pt-0 sm:pl-5">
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
                                          <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                                            <span className="text-slate-500">
                                              {sheetProgress.compactLabel}
                                            </span>
                                            <span className="font-semibold text-slate-900 w-9 text-right">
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
                                          className="mt-1 h-2 w-full bg-slate-100 rounded-full overflow-hidden"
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

        {/* Recent Submitted Forms + Quick Action "Isi Lagi" (Menyematkan formulir yang pernah diisi & aksi cepat kirim jawaban lain) */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Formulir Terakhir Diisi
            </h2>
            <Link
              to="/submitted"
              className="text-xs font-medium text-brand-600 hover:text-brand-700 flex items-center gap-1"
            >
              <span>Semua Riwayat</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>

          {submissionsLoading ? (
            <div className="space-y-3">
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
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
                      className="block font-medium text-sm text-slate-900 hover:text-brand-600 truncate transition-colors"
                    >
                      {item.formTitle}
                    </Link>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                      <span>Oleh {item.formOwnerName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatIndonesianDate(item.submittedAt)}</span>
                    </div>
                  </div>
                  {/* Aksi cepat kirim jawaban lain */}
                  <Link
                    to={`/f/${item.formId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg transition-colors shrink-0"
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
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Target Pengisian Saya
              </h2>
              <p className="text-xs text-slate-500">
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
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-slate-600">
                      <span className="font-semibold text-slate-900">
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
                      <span className={`font-sans font-medium ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    {target.deadlineAt && (
                      <span className="text-slate-500 font-mono tabular-nums">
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

      {/* NEW ADDITION: Riwayat Ambil Item & Badge Item yang Masih Dapat Diambil */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-brand-600" />
              <span>Ringkasan Ambil Item (Take Items)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola daftar pengambilan item dan tugas lapangan Anda.
            </p>
          </div>
          <Link
            to="/take-items"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors self-start sm:self-auto"
          >
            <span>Kelola Ambil Item</span>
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
              <div key={list.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                <div>
                  <h3 className="font-medium text-sm text-slate-900 truncate">
                    {list.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Oleh {list.ownerName}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-200/60 text-xs">
                  <span className="text-slate-500 font-mono tabular-nums">
                    Diubah {formatIndonesianDate(list.updatedAt ?? list.createdAt)}
                  </span>
                  <Link
                    to={`/take-items/${list.id}/edit`}
                    className="font-medium text-brand-600 hover:text-brand-700"
                  >
                    Buka &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {earningsDetailOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div
            className="fixed inset-0"
            onClick={() => setEarningsDetailOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-2xl shadow-xl max-w-lg w-full border border-slate-200 max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Detail Pendapatan
              </h2>
              <button
                type="button"
                onClick={() => setEarningsDetailOpen(false)}
                aria-label="Tutup detail pendapatan"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {earningsItems.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  Belum ada pendapatan yang masuk. Atur fee lalu tekan Submit pada Rekap & Payment.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {earningsItems.map((item) => {
                    const roleText =
                      item.role === 'partner'
                        ? `Partner${item.ownerName ? ` · Dari ${item.ownerName}` : ''}`
                        : 'Pembuat Rekap';
                    return (
                      <li
                        key={item.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {item.sourceTitle}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {roleText}
                            {item.isRecapDeleted ? ' · Rekap dihapus' : ''} ·{' '}
                            {formatIndonesianDate(item.updatedAt)}
                          </p>
                        </div>
                        <span
                          className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                            item.amount >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          Rp {item.amount.toLocaleString('id-ID')}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-600">Total Pendapatan</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                Rp {totalEarnings.toLocaleString('id-ID')}
              </span>
            </div>
          </div>
        </div>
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
    </div>
  );
}
