import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  Gift,
  LogOut,
  QrCode,
  Receipt,
  Share2,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { useMaintenance } from '@/src/components/MaintenanceGuard';
import { SuccessToast, type SuccessToastItem } from '@/src/components/SuccessToast';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { UserAvatar } from '@/src/components/UserAvatar';
import {
  formatIdrCurrency,
  getNextUpgradeTier,
  isValidPaygItemId,
  PAYG_ITEMS,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
  type PaygItemId,
} from '@/src/config/plans';
import { AccountBillingTab } from '@/src/features/account/AccountBillingTab';
import {
  AccountProfileTab,
  type ContactFieldErrors,
  type ProfileFieldErrors,
} from '@/src/features/account/AccountProfileTab';
import {
  AccountSecurityTab,
  type PasswordFieldErrors,
} from '@/src/features/account/AccountSecurityTab';
import {
  AccountSocialTab,
  type SocialFieldErrors,
} from '@/src/features/account/AccountSocialTab';
import {
  AccountTeamTab,
  type AccountTeamTabId,
} from '@/src/features/account/AccountTeamTab';
import { ConnectionDetailModal } from '@/src/features/account/ConnectionDetailModal';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  confirmAccountPasswordResetOtp,
  requestAccountPasswordResetOtp,
} from '@/src/services/authService';
import {
  fetchAdminStorageStatus,
  triggerAdminStorageCheck,
  type AdminStorageStatus,
  type BillingTransaction,
} from '@/src/services/billingService';
import {
  updateMaintenanceStatus,
  type MaintenanceAction,
} from '@/src/services/maintenanceService';
import {
  addSocialAccount,
  deleteSocialAccount,
  subscribeSocialAccounts,
  updateSocialAccount,
} from '@/src/services/socialMediaService';
import {
  acceptTeamInvite,
  activateTeamInviteLink,
  createTeamInvite,
  declineTeamInvite,
  deleteTeamInvite,
  disableTeamInviteLink,
  downgradePartnerToMember,
  getPaymentInfo,
  promoteConnectionToPartner,
  regenerateTeamInviteLink,
  removeTeamConnection,
  revokeTeamInvite,
  subscribeIncomingTeamInvites,
  subscribeJoinedTeamConnections,
  subscribeMyTeamConnections,
  subscribeSentTeamInvites,
} from '@/src/services/teamService';
import { getPublicUserProfile } from '@/src/services/userService';
import {
  buildSocialAccountUrl,
  type SocialAccount,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import type {
  AccountType,
  PaymentInfo,
  PublicUserProfile,
  TeamConnection,
  TeamInvite,
  TeamInviteMode,
  TeamRelationType,
  VisibilityScope,
} from '@/src/types/user';
import { notifyTopic } from '@/src/utils/apiClient';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateDisplayName,
  validateTelegram,
  validateUsername,
  validateWhatsapp,
} from '@/src/utils/validation';

type AccountSettingsTab = 'profil' | 'sosial' | 'keamanan' | 'tim' | 'tagihan';

function formatShortPassDate(ms: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

export function AccountPage() {
  const {
    profile,
    entitlement,
    authBusy,
    refreshEntitlement,
    applyEntitlementUpdate,
    updateProfileName,
    updateUsername,
    updateEmail,
    updateContactInfo,
    updateVisibilitySettings,
    setAccountPassword,
    linkGoogleAccount,
    logout,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [settingsTab, setSettingsTab] = useState<AccountSettingsTab>('profil');
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] = useState<PaidPlanTier>('creator');
  const [upgradeInitialTab, setUpgradeInitialTab] = useState<'pass' | 'payg'>('pass');
  const [upgradeInitialPaygItem, setUpgradeInitialPaygItem] = useState<
    PaygItemId | undefined
  >(undefined);
  const [resumeTransaction, setResumeTransaction] = useState<BillingTransaction | null>(null);

  const [nameInput, setNameInput] = useState(profile?.name ?? '');
  const [accountUsernameInput, setAccountUsernameInput] = useState(profile?.username ?? '');
  const [emailInput, setEmailInput] = useState(profile?.email ?? '');
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFieldErrors, setProfileFieldErrors] = useState<ProfileFieldErrors>({});
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);

  const [whatsappInput, setWhatsappInput] = useState(profile?.whatsapp ?? '');
  const [telegramInput, setTelegramInput] = useState(profile?.telegram ?? '');
  const [editingContact, setEditingContact] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactFieldErrors, setContactFieldErrors] = useState<ContactFieldErrors>({});
  const [contactFeedback, setContactFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const [copiedContactKey, setCopiedContactKey] = useState<string | null>(null);

  const [savingVisibilityField, setSavingVisibilityField] = useState<
    'contact' | 'otherInfo' | 'all' | null
  >(null);
  const [visibilityFeedback, setVisibilityFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);

  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showAccountPasswords, setShowAccountPasswords] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordResetMode, setPasswordResetMode] = useState(false);
  const [passwordOtpSent, setPasswordOtpSent] = useState(false);
  const [passwordOtpMaskedEmail, setPasswordOtpMaskedEmail] = useState('');
  const [passwordOtpCooldown, setPasswordOtpCooldown] = useState(0);
  const [sendingPasswordOtp, setSendingPasswordOtp] = useState(false);
  const [passwordOtpInput, setPasswordOtpInput] = useState('');
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<PasswordFieldErrors>({});
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [securityFeedback, setSecurityFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);

  const [successToast, setSuccessToast] = useState<SuccessToastItem | null>(null);
  const toastIdRef = useRef(0);
  const showSuccessToast = (message: string) => {
    toastIdRef.current += 1;
    setSuccessToast({ id: toastIdRef.current, message });
  };

  useEffect(() => {
    if (passwordOtpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setPasswordOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [passwordOtpCooldown]);

  const securitySectionRef = useRef<HTMLElement | null>(null);
  const socialSectionRef = useRef<HTMLElement | null>(null);
  const newPasswordInputRef = useRef<HTMLInputElement | null>(null);

  const [storageStatus, setStorageStatus] = useState<AdminStorageStatus | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  const {
    status: maintenanceStatus,
    effectivePhase: maintenancePhase,
    remainingSeconds: maintenanceRemainingSeconds,
    isAdmin: isMaintenanceAdmin,
    applyStatus: applyMaintenanceStatus,
  } = useMaintenance();
  const [maintenanceMessageInput, setMaintenanceMessageInput] = useState('');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null);

  // Social Media State
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [socialLoading, setSocialLoading] = useState(true);
  const [socialLoadError, setSocialLoadError] = useState<string | null>(null);
  const [socialRetryTick, setSocialRetryTick] = useState(0);
  const [socialFormMode, setSocialFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingSocialId, setEditingSocialId] = useState<string | null>(null);
  const [activeSocialPlatform, setActiveSocialPlatform] = useState<SocialPlatform | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlManuallyEdited, setUrlManuallyEdited] = useState(false);
  const [followersInput, setFollowersInput] = useState('');
  const [savingSocial, setSavingSocial] = useState(false);
  const [socialFieldErrors, setSocialFieldErrors] = useState<SocialFieldErrors>({});
  const [socialFeedback, setSocialFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);

  // Team & Invite State
  const accountType: AccountType = profile?.accountType ?? 'standard';
  const isCreator = entitlement.isActivePass;
  const isCreatorOrAgency =
    entitlement.effectiveTier === 'creator' ||
    entitlement.effectiveTier === 'agency';
  const activePlanDef = PLAN_DEFINITIONS[entitlement.effectiveTier];

  const [activeTab, setActiveTab] = useState<AccountTeamTabId>('member');
  const [myConnections, setMyConnections] = useState<TeamConnection[]>([]);
  const [joinedConnections, setJoinedConnections] = useState<TeamConnection[]>([]);
  const [sentInvites, setSentInvites] = useState<TeamInvite[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<TeamInvite[]>([]);
  const [teamLoading, setTeamLoading] = useState(true);
  const [teamLoadError, setTeamLoadError] = useState<string | null>(null);
  const [teamRetryTick, setTeamRetryTick] = useState(0);
  const [memberPayments, setMemberPayments] = useState<
    Record<string, PaymentInfo | null>
  >({});

  // Invite creation form state
  const [inviteMode, setInviteMode] = useState<TeamInviteMode>('email');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [linkActionBusy, setLinkActionBusy] = useState<
    'activate' | 'disable' | 'regenerate' | null
  >(null);
  const [inviteFeedback, setInviteFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const [incomingError, setIncomingError] = useState<string | null>(null);
  const [teamActionError, setTeamActionError] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [copiedPaymentUid, setCopiedPaymentUid] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmPromoteId, setConfirmPromoteId] = useState<string | null>(null);
  const [confirmDemoteId, setConfirmDemoteId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [selectedJoinedConnectionId, setSelectedJoinedConnectionId] = useState<string | null>(null);
  const [inspectedPublicProfile, setInspectedPublicProfile] = useState<PublicUserProfile | null>(null);
  const [loadingInspectedProfile, setLoadingInspectedProfile] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile?.name ?? '');
    setAccountUsernameInput(profile?.username ?? '');
    setEmailInput(profile?.email ?? '');
    setWhatsappInput(profile?.whatsapp ?? '');
    setTelegramInput(profile?.telegram ?? '');
  }, [profile?.email, profile?.name, profile?.telegram, profile?.username, profile?.whatsapp]);

  const profileUid = profile?.uid ?? null;
  const profileEmail = profile?.email?.trim() || '';

  useEffect(() => {
    if (!profileUid) return;
    if (location.hash === '#keamanan') {
      setSettingsTab('keamanan');
      setEditingPassword(true);
      window.setTimeout(() => {
        securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        newPasswordInputRef.current?.focus();
      }, 120);
    } else if (location.hash === '#sosial') {
      setSettingsTab('sosial');
      window.setTimeout(() => {
        socialSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } else if (location.hash === '#pembayaran') {
      navigate('/finance?tab=pendapatan', { replace: true });
    } else if (location.hash === '#tim') {
      setSettingsTab('tim');
    } else if (location.hash === '#tagihan') {
      setSettingsTab('tagihan');
    }
  }, [location.hash, navigate, profileUid]);

  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => {
      setSuccessToast(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    if (!profileUid) {
      setSocialAccounts([]);
      setSocialLoading(false);
      setSocialLoadError(null);
      return;
    }

    setSocialLoading(true);
    setSocialLoadError(null);
    const unsubSocial = subscribeSocialAccounts(
      profileUid,
      (accs) => {
        setSocialAccounts(accs);
        setSocialLoading(false);
        setSocialLoadError(null);
      },
      (err) => {
        setSocialLoading(false);
        setSocialLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar akun media sosial.',
        );
      },
    );

    return () => {
      unsubSocial();
    };
  }, [profileUid, socialRetryTick]);

  useEffect(() => {
    if (!profileUid) {
      setJoinedConnections([]);
      setMyConnections([]);
      setSentInvites([]);
      setTeamLoading(false);
      setTeamLoadError(null);
      return;
    }

    setTeamLoading(true);
    setTeamLoadError(null);
    let ownedReady = false;
    let joinedReady = false;
    let sentReady = false;
    const markReady = () => {
      if (ownedReady && joinedReady && sentReady) {
        setTeamLoading(false);
      }
    };
    const handleErr = (err: unknown) => {
      setTeamLoading(false);
      setTeamLoadError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data tim dan undangan.',
      );
    };

    const unsubJoined = subscribeJoinedTeamConnections(
      profileUid,
      (items) => {
        joinedReady = true;
        setJoinedConnections(items);
        setTeamLoadError(null);
        markReady();
      },
      handleErr,
    );
    const unsubConnections = subscribeMyTeamConnections(
      profileUid,
      (items) => {
        ownedReady = true;
        setMyConnections(items);
        setTeamLoadError(null);
        markReady();
      },
      handleErr,
    );
    const unsubSent = subscribeSentTeamInvites(
      profileUid,
      (items) => {
        sentReady = true;
        setSentInvites(items);
        setTeamLoadError(null);
        markReady();
      },
      handleErr,
    );

    return () => {
      unsubJoined();
      unsubConnections();
      unsubSent();
    };
  }, [profileUid, teamRetryTick]);

  useEffect(() => {
    if (!profileUid) {
      setIncomingInvites([]);
      return;
    }

    const unsubIncoming = subscribeIncomingTeamInvites(
      profileEmail ?? '',
      (items) => {
        setIncomingInvites(items);
      },
      (err) => {
        setIncomingError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat daftar undangan masuk.',
        );
      },
    );

    return () => {
      unsubIncoming();
    };
  }, [profileEmail, profileUid, teamRetryTick]);

  const isStorageAlertAdmin = Boolean(entitlement.isStorageAlertAdmin);

  useEffect(() => {
    if (!isStorageAlertAdmin) {
      setStorageStatus(null);
      return;
    }

    let active = true;
    setStorageLoading(true);
    setStorageError(null);
    void fetchAdminStorageStatus()
      .then((status) => {
        if (active) setStorageStatus(status);
      })
      .catch((error) => {
        if (active) {
          setStorageError(
            error instanceof Error
              ? error.message
              : 'Gagal memuat status penyimpanan.',
          );
        }
      })
      .finally(() => {
        if (active) setStorageLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isStorageAlertAdmin]);

  const handleRecheckStorage = async () => {
    if (!isStorageAlertAdmin || storageLoading) return;
    setStorageLoading(true);
    setStorageError(null);
    try {
      const res = await triggerAdminStorageCheck();
      setStorageStatus(res.status);
      if (res.alertsCreated > 0) {
        notifyTopic('notifications:mine');
      }
      showSuccessToast('Status penyimpanan diperbarui.');
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : 'Gagal memeriksa kapasitas penyimpanan.',
      );
    } finally {
      setStorageLoading(false);
    }
  };

  useEffect(() => {
    if (maintenanceStatus?.message) {
      setMaintenanceMessageInput((prev) =>
        prev.trim() ? prev : maintenanceStatus.message,
      );
    }
  }, [maintenanceStatus?.message]);

  const handleMaintenanceAction = async (action: MaintenanceAction) => {
    if (!isMaintenanceAdmin || maintenanceBusy) return;
    setMaintenanceBusy(true);
    setMaintenanceError(null);
    try {
      const next = await updateMaintenanceStatus({
        action,
        durationMinutes: 15,
        message: maintenanceMessageInput.trim() || undefined,
      });
      applyMaintenanceStatus(next);
      if (action === 'start_countdown') {
        showSuccessToast('Countdown pemeliharaan 15 menit diaktifkan.');
      } else if (action === 'lock_now') {
        showSuccessToast('Sistem terkunci untuk pemeliharaan.');
      } else {
        showSuccessToast('Sistem kembali dibuka untuk semua pengguna.');
      }
    } catch (error) {
      setMaintenanceError(
        error instanceof Error
          ? error.message
          : 'Gagal memperbarui status pemeliharaan.',
      );
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const memberIdsKey = useMemo(
    () =>
      Array.from(new Set(myConnections.map((c) => c.memberId)))
        .sort()
        .join(','),
    [myConnections],
  );

  useEffect(() => {
    if (!memberIdsKey) {
      setMemberPayments({});
      return;
    }

    const memberIds = memberIdsKey.split(',').filter(Boolean);
    let active = true;
    const loadPayments = async () => {
      try {
        const entries = await Promise.all(
          memberIds.map(async (memberId) => {
            const info = await getPaymentInfo(memberId);
            return [memberId, info] as const;
          }),
        );
        if (!active) return;
        const nextMap: Record<string, PaymentInfo | null> = {};
        for (const [uid, info] of entries) {
          nextMap[uid] = info;
        }
        setMemberPayments(nextMap);
      } catch (error) {
        console.warn('Failed loading member payments:', error);
      }
    };

    void loadPayments();
    return () => {
      active = false;
    };
  }, [memberIdsKey]);

  const partnerConnections = useMemo(
    () => myConnections.filter((c) => c.relationType === 'partner'),
    [myConnections],
  );

  const memberOnlyConnections = useMemo(
    () => myConnections.filter((c) => c.relationType === 'member'),
    [myConnections],
  );

  const pendingPartnerInviteByUid = useMemo(() => {
    const map = new Map<string, TeamInvite>();
    for (const inv of sentInvites) {
      if (
        inv.status === 'pending' &&
        inv.relationType === 'partner' &&
        inv.targetUid
      ) {
        map.set(inv.targetUid, inv);
      }
    }
    return map;
  }, [sentInvites]);

  const activeLinkInvite = useMemo(() => {
    const relation: TeamRelationType = activeTab === 'partner' ? 'partner' : 'member';
    const candidates = sentInvites.filter(
      (inv) => inv.inviteMode === 'link' && inv.relationType === relation,
    );
    return (
      candidates.find((inv) => inv.status === 'pending') ??
      candidates.find((inv) => inv.status === 'revoked') ??
      candidates[0] ??
      null
    );
  }, [activeTab, sentInvites]);

  const pendingSentInvites = useMemo(
    () =>
      sentInvites.filter(
        (inv) =>
          inv.status === 'pending' &&
          inv.inviteMode === 'email' &&
          inv.relationType === (activeTab === 'partner' ? 'partner' : 'member'),
      ),
    [activeTab, sentInvites],
  );

  const visibleConnections = useMemo(
    () => (activeTab === 'partner' ? partnerConnections : myConnections),
    [activeTab, myConnections, partnerConnections],
  );

  const selectedConnection = useMemo(
    () =>
      selectedConnectionId
        ? visibleConnections.find((c) => c.connectionId === selectedConnectionId) ?? null
        : null,
    [selectedConnectionId, visibleConnections],
  );

  const selectedJoinedConnection = useMemo(
    () =>
      selectedJoinedConnectionId
        ? joinedConnections.find((c) => c.connectionId === selectedJoinedConnectionId) ?? null
        : null,
    [joinedConnections, selectedJoinedConnectionId],
  );

  const inspectedTargetUid = selectedConnection
    ? selectedConnection.memberId
    : selectedJoinedConnection
      ? selectedJoinedConnection.inviterId
      : null;

  useEffect(() => {
    if (!inspectedTargetUid) {
      setInspectedPublicProfile(null);
      setLoadingInspectedProfile(false);
      return;
    }

    let active = true;
    setLoadingInspectedProfile(true);
    setInspectedPublicProfile(null);
    void getPublicUserProfile(inspectedTargetUid)
      .then((res) => {
        if (!active) return;
        setInspectedPublicProfile(res);
      })
      .catch(() => {
        if (!active) return;
        setInspectedPublicProfile(null);
      })
      .finally(() => {
        if (active) setLoadingInspectedProfile(false);
      });

    return () => {
      active = false;
    };
  }, [inspectedTargetUid]);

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
          <AuthFormCard reason="Masuk atau daftar akun Forbuz untuk mengelola profil, keamanan, dan tim Anda." />
        </div>
      </div>
    );
  }

  const isAccountSecured = Boolean(profile.hasPassword || profile.hasGoogleLinked);

  const normalizedUsernameInput = accountUsernameInput
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
  const normalizedEmailInput = emailInput.trim().toLowerCase();
  const isNameChanged = nameInput.trim() !== profile.name;
  const isUsernameChanged = normalizedUsernameInput !== profile.username;
  const isEmailChanged = normalizedEmailInput !== (profile.email || '').toLowerCase();
  const isProfileUnchanged = !isNameChanged && !isUsernameChanged && !isEmailChanged;

  const nowMs = Date.now();
  const availableCreditIdr = Math.max(0, entitlement.availableCreditIdr ?? 0);
  const reservedCreditIdr = Math.max(0, entitlement.reservedCreditIdr ?? 0);
  const activePendingTx =
    entitlement.transactions.find(
      (tx) =>
        tx.status === 'pending' &&
        (Boolean(tx.qrString) || Boolean(tx.payUrl)) &&
        (!tx.expiresAtMs || tx.expiresAtMs > nowMs),
    ) ?? null;

  const remainingPassDays =
    entitlement.isActivePass &&
    !entitlement.isPermanent &&
    entitlement.planExpiresAtMs
      ? Math.max(0, Math.ceil((entitlement.planExpiresAtMs - nowMs) / (24 * 60 * 60 * 1000)))
      : null;

  const passStatusMeta = entitlement.isPermanent
    ? {
        label: 'Aktif Permanen',
        tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        dotClass: 'bg-emerald-300',
        detail: 'Akses penuh Business tanpa masa berlaku.',
      }
    : entitlement.isActivePass && entitlement.planExpiresAtMs
      ? {
          label: 'Aktif',
          tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          dotClass: 'bg-emerald-300',
          detail: `Berlaku hingga ${formatShortPassDate(entitlement.planExpiresAtMs)} · ${
            remainingPassDays && remainingPassDays > 0
              ? `${remainingPassDays} hari lagi`
              : 'Berakhir hari ini'
          }`,
        }
      : entitlement.isExpired && entitlement.planExpiresAtMs
        ? {
            label: 'Berakhir',
            tone: 'text-amber-700 bg-amber-50 border-amber-200',
            dotClass: 'bg-amber-300',
            detail: `Berakhir ${formatShortPassDate(entitlement.planExpiresAtMs)} · Formulir lama tetap menerima respons`,
          }
        : {
            label: 'Gratis',
            tone: 'text-slate-600 bg-slate-100 border-slate-200',
            dotClass: 'bg-sky-200',
            detail: 'Terima undangan & isi form tanpa batas.',
          };

  const scrollToSecuritySection = () => {
    setSettingsTab('keamanan');
    setEditingPassword(true);
    window.setTimeout(() => {
      securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      newPasswordInputRef.current?.focus();
    }, 60);
  };

  const openEditProfile = () => {
    setNameInput(profile.name);
    setAccountUsernameInput(profile.username);
    setEmailInput(profile.email ?? '');
    setProfileFieldErrors({});
    setProfileFeedback(null);
    setEditingProfile(true);
  };

  const cancelEditProfile = () => {
    setNameInput(profile.name);
    setAccountUsernameInput(profile.username);
    setEmailInput(profile.email ?? '');
    setProfileFieldErrors({});
    setProfileFeedback(null);
    setEditingProfile(false);
  };

  const openEditPassword = () => {
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setShowAccountPasswords(false);
    setPasswordResetMode(false);
    setPasswordOtpSent(false);
    setPasswordOtpMaskedEmail('');
    setPasswordOtpInput('');
    setPasswordFieldErrors({});
    setPasswordFeedback(null);
    setEditingPassword(true);
    window.setTimeout(() => {
      newPasswordInputRef.current?.focus();
    }, 60);
  };

  const cancelEditPassword = () => {
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setShowAccountPasswords(false);
    setPasswordResetMode(false);
    setPasswordOtpSent(false);
    setPasswordOtpMaskedEmail('');
    setPasswordOtpInput('');
    setPasswordFieldErrors({});
    setPasswordFeedback(null);
    setEditingPassword(false);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile || isProfileUnchanged) return;
    setProfileFeedback(null);

    const nextErrors: ProfileFieldErrors = {};
    const nameValidation = validateDisplayName(nameInput);
    if (!nameValidation.valid) {
      nextErrors.name = nameValidation.error ?? 'Nama tampilan tidak valid.';
    }

    const usernameValidation = validateUsername(accountUsernameInput);
    if (!usernameValidation.valid) {
      nextErrors.username = usernameValidation.error ?? 'Username tidak valid.';
    }

    if (
      normalizedEmailInput &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmailInput)
    ) {
      nextErrors.email = 'Format alamat email tidak valid.';
    } else if (!normalizedEmailInput && profile.hasGoogleLinked) {
      nextErrors.email =
        'Email tidak dapat dikosongkan selama akun Google masih terhubung.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setProfileFieldErrors(nextErrors);
      return;
    }

    setProfileFieldErrors({});
    setSavingProfile(true);
    try {
      if (isNameChanged) {
        await updateProfileName(nameValidation.sanitized);
      }
      if (isUsernameChanged) {
        await updateUsername(usernameValidation.sanitized);
      }
      if (isEmailChanged) {
        await updateEmail(normalizedEmailInput);
      }
      const changedCount =
        Number(isNameChanged) + Number(isUsernameChanged) + Number(isEmailChanged);
      const successMsg =
        changedCount === 1
          ? isNameChanged
            ? 'Nama tampilan berhasil diperbarui.'
            : isUsernameChanged
              ? 'Username berhasil diperbarui.'
              : 'Email berhasil diperbarui.'
          : 'Profil berhasil diperbarui.';
      setEditingProfile(false);
      showSuccessToast(successMsg);
    } catch (error) {
      setProfileFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal memperbarui profil.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const openEditContact = () => {
    setWhatsappInput(profile.whatsapp ?? '');
    setTelegramInput(profile.telegram ?? '');
    setContactFieldErrors({});
    setContactFeedback(null);
    setEditingContact(true);
  };

  const cancelEditContact = () => {
    setWhatsappInput(profile.whatsapp ?? '');
    setTelegramInput(profile.telegram ?? '');
    setContactFieldErrors({});
    setContactFeedback(null);
    setEditingContact(false);
  };

  const handleSaveContact = async (e: FormEvent) => {
    e.preventDefault();
    if (savingContact) return;
    setContactFeedback(null);

    const nextErrors: ContactFieldErrors = {};
    const waValidation = validateWhatsapp(whatsappInput);
    if (!waValidation.valid) {
      nextErrors.whatsapp = waValidation.error ?? 'Nomor WhatsApp tidak valid.';
    }

    const tgValidation = validateTelegram(telegramInput);
    if (!tgValidation.valid) {
      nextErrors.telegram = tgValidation.error ?? 'Username Telegram tidak valid.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setContactFieldErrors(nextErrors);
      return;
    }

    setContactFieldErrors({});
    if (
      waValidation.sanitized === (profile.whatsapp ?? '') &&
      tgValidation.sanitized === (profile.telegram ?? '')
    ) {
      setEditingContact(false);
      return;
    }

    setSavingContact(true);
    try {
      await updateContactInfo(waValidation.sanitized, tgValidation.sanitized);
      setEditingContact(false);
      showSuccessToast('Informasi kontak berhasil diperbarui.');
    } catch (error) {
      setContactFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui informasi kontak.',
      });
    } finally {
      setSavingContact(false);
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedContactKey(key);
      window.setTimeout(() => setCopiedContactKey(null), 2000);
    } catch {
      if (key === 'profile-url') {
        setProfileFeedback({
          type: 'error',
          message: 'Gagal menyalin tautan profil ke clipboard.',
        });
      } else {
        setContactFeedback({
          type: 'error',
          message: 'Gagal menyalin informasi kontak ke clipboard.',
        });
      }
    }
  };

  const handleChangeVisibility = async (
    field: 'contact' | 'otherInfo',
    scope: VisibilityScope,
  ) => {
    const current =
      field === 'contact'
        ? profile.contactVisibility ?? 'team'
        : profile.otherInfoVisibility ?? 'team';
    if (savingVisibilityField || current === scope) return;

    setVisibilityFeedback(null);
    setSavingVisibilityField(field);
    const scopeLabel =
      scope === 'private' ? 'Privat' : scope === 'public' ? 'Publik' : 'Tim Terhubung';
    try {
      await updateVisibilitySettings(
        field === 'contact'
          ? { contactVisibility: scope }
          : { otherInfoVisibility: scope },
      );
      showSuccessToast(
        field === 'contact'
          ? `Visibilitas kontak diubah menjadi ${scopeLabel}.`
          : `Visibilitas info lainnya diubah menjadi ${scopeLabel}.`,
      );
    } catch (error) {
      setVisibilityFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui pengaturan visibilitas.',
      });
    } finally {
      setSavingVisibilityField(null);
    }
  };

  const handleMakeAllPrivate = async () => {
    const allPrivate =
      (profile.contactVisibility ?? 'team') === 'private' &&
      (profile.otherInfoVisibility ?? 'team') === 'private';
    if (savingVisibilityField || allPrivate) return;

    setVisibilityFeedback(null);
    setSavingVisibilityField('all');
    try {
      await updateVisibilitySettings({
        contactVisibility: 'private',
        otherInfoVisibility: 'private',
      });
      showSuccessToast('Visibilitas kontak dan info profil diubah menjadi Privat.');
    } catch (error) {
      setVisibilityFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui pengaturan visibilitas.',
      });
    } finally {
      setSavingVisibilityField(null);
    }
  };

  const handleSendAccountPasswordOtp = async () => {
    if (!profile.email || sendingPasswordOtp || passwordOtpCooldown > 0) return;
    setPasswordFeedback(null);
    setPasswordFieldErrors((prev) => ({ ...prev, otp: undefined }));
    setSendingPasswordOtp(true);
    try {
      const res = await requestAccountPasswordResetOtp(profile.email);
      setPasswordOtpSent(true);
      setPasswordOtpMaskedEmail(res.maskedEmail || profile.email);
      setPasswordOtpCooldown(res.cooldownSeconds || 60);
    } catch (error) {
      setPasswordFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal mengirim kode OTP ke email akun.',
      });
    } finally {
      setSendingPasswordOtp(false);
    }
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordFeedback(null);

    const nextErrors: PasswordFieldErrors = {};
    const usingOtpReset = Boolean(profile.hasPassword && passwordResetMode);

    if (usingOtpReset) {
      if (!/^\d{6}$/.test(passwordOtpInput.trim())) {
        nextErrors.otp = 'Masukkan kode OTP 6 digit dari email Anda.';
      }
    } else if (profile.hasPassword && !currentPasswordInput) {
      nextErrors.currentPassword = 'Masukkan password saat ini.';
    }
    if (
      newPasswordInput.length < PASSWORD_MIN_LENGTH ||
      newPasswordInput.length > PASSWORD_MAX_LENGTH
    ) {
      nextErrors.newPassword = `Password baru harus ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} karakter.`;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      nextErrors.confirmPassword = 'Konfirmasi password tidak cocok.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setPasswordFieldErrors(nextErrors);
      return;
    }

    setPasswordFieldErrors({});
    const wasPasswordSet = profile.hasPassword;
    setSavingPassword(true);
    try {
      if (usingOtpReset) {
        if (!profile.email) {
          throw new Error('Akun belum memiliki alamat email untuk reset via OTP.');
        }
        await confirmAccountPasswordResetOtp({
          email: profile.email,
          otp: passwordOtpInput.trim(),
          newPassword: newPasswordInput,
        });
        notifyTopic(`user:${profile.uid}`);
      } else {
        await setAccountPassword(
          newPasswordInput,
          wasPasswordSet ? currentPasswordInput : undefined,
        );
      }
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordOtpInput('');
      setPasswordResetMode(false);
      setPasswordOtpSent(false);
      setShowAccountPasswords(false);
      setEditingPassword(false);
      showSuccessToast(
        usingOtpReset
          ? 'Password akun berhasil direset.'
          : wasPasswordSet
            ? 'Password akun berhasil diubah.'
            : 'Password akun berhasil dibuat.',
      );
    } catch (error) {
      setPasswordFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal menyimpan password akun.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLinkGoogle = async () => {
    if (linkingGoogle || authBusy) return;
    setSecurityFeedback(null);
    setLinkingGoogle(true);
    try {
      await linkGoogleAccount();
      showSuccessToast('Akun Google berhasil dikaitkan.');
    } catch (error) {
      setSecurityFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Gagal mengaitkan akun Google.',
      });
    } finally {
      setLinkingGoogle(false);
    }
  };

  const openAddSocialForm = (platform: SocialPlatform) => {
    setSocialFieldErrors({});
    setSocialFeedback(null);
    setEditingSocialId(null);
    setActiveSocialPlatform(platform);
    setUsernameInput('');
    setUrlInput('');
    setUrlManuallyEdited(false);
    setFollowersInput('');
    setSocialFormMode('add');
  };

  const openEditSocialForm = (acc: SocialAccount) => {
    setSocialFieldErrors({});
    setSocialFeedback(null);
    setEditingSocialId(acc.id);
    setActiveSocialPlatform(acc.platform);
    setUsernameInput(acc.username);
    const generated = buildSocialAccountUrl(acc.platform, acc.username);
    const existingUrl = acc.accountUrl ?? '';
    setUrlInput(existingUrl || generated);
    setUrlManuallyEdited(Boolean(existingUrl && existingUrl !== generated));
    setFollowersInput(
      acc.followersCount !== null && acc.followersCount !== undefined
        ? String(acc.followersCount)
        : '',
    );
    setSocialFormMode('edit');
  };

  const closeSocialForm = () => {
    setSocialFormMode('closed');
    setEditingSocialId(null);
    setActiveSocialPlatform(null);
    setUsernameInput('');
    setUrlInput('');
    setUrlManuallyEdited(false);
    setFollowersInput('');
    setSocialFieldErrors({});
  };

  const handleSocialUsernameChange = (nextUsername: string) => {
    setUsernameInput(nextUsername);
    if (socialFieldErrors.username) {
      setSocialFieldErrors((prev) => ({ ...prev, username: undefined }));
    }
    if (socialFeedback) setSocialFeedback(null);
    if (!urlManuallyEdited && activeSocialPlatform) {
      setUrlInput(buildSocialAccountUrl(activeSocialPlatform, nextUsername));
    }
  };

  const handleSaveSocial = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !activeSocialPlatform) return;
    setSocialFeedback(null);

    const nextErrors: SocialFieldErrors = {};
    if (!usernameInput.trim().replace(/^@+/, '')) {
      nextErrors.username = 'Username akun media sosial wajib diisi.';
    }

    const trimmedFollowers = followersInput.trim();
    let parsedFollowers: number | null = null;
    if (trimmedFollowers) {
      const digitsOnly = trimmedFollowers.replace(/[.,\s]/g, '');
      if (!/^\d+$/.test(digitsOnly)) {
        nextErrors.followers = 'Jumlah followers harus berupa angka bulat positif.';
      } else {
        parsedFollowers = Number(digitsOnly);
        if (!Number.isSafeInteger(parsedFollowers) || parsedFollowers > 2_000_000_000) {
          nextErrors.followers = 'Jumlah followers melebihi batas maksimal.';
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setSocialFieldErrors(nextErrors);
      return;
    }

    setSocialFieldErrors({});
    const finalUrl =
      urlInput.trim() || buildSocialAccountUrl(activeSocialPlatform, usernameInput);

    setSavingSocial(true);
    try {
      if (socialFormMode === 'edit' && editingSocialId) {
        await updateSocialAccount(profile.uid, editingSocialId, {
          platform: activeSocialPlatform,
          username: usernameInput,
          accountUrl: finalUrl,
          followersCount: parsedFollowers,
        });
        showSuccessToast('Akun media sosial berhasil diperbarui.');
      } else {
        await addSocialAccount(profile.uid, {
          platform: activeSocialPlatform,
          username: usernameInput,
          accountUrl: finalUrl,
          followersCount: parsedFollowers,
        });
        showSuccessToast('Akun media sosial berhasil ditambahkan.');
      }
      closeSocialForm();
    } catch (error) {
      setSocialFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan akun media sosial.',
      });
    } finally {
      setSavingSocial(false);
    }
  };

  const handleDeleteSocialAccount = async (accId: string) => {
    if (!profile) return;
    setSocialFeedback(null);
    setSavingSocial(true);
    try {
      await deleteSocialAccount(profile.uid, accId);
      if (editingSocialId === accId) {
        closeSocialForm();
      }
      showSuccessToast('Akun media sosial berhasil dihapus.');
    } catch (error) {
      setSocialFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menghapus akun media sosial.',
      });
    } finally {
      setSavingSocial(false);
    }
  };

  const openUpgradeModal = (
    reason?: string,
    tier?: PaidPlanTier,
    options?: { tab?: 'pass' | 'payg'; paygItem?: PaygItemId },
  ) => {
    setResumeTransaction(null);
    setUpgradeReason(reason ?? null);
    setUpgradeInitialTier(tier ?? getNextUpgradeTier(entitlement.effectiveTier));
    setUpgradeInitialTab(options?.tab ?? 'pass');
    setUpgradeInitialPaygItem(options?.paygItem);
    setUpgradeModalOpen(true);
  };

  const openResumeTransactionModal = (tx: BillingTransaction) => {
    const tier: PaidPlanTier =
      tx.planTier === 'agency'
        ? 'agency'
        : tx.planTier === 'creator'
          ? 'creator'
          : 'pic';
    setUpgradeReason(null);
    setUpgradeInitialTier(tier);
    setUpgradeInitialTab(tx.itemKind === 'payg' ? 'payg' : 'pass');
    setUpgradeInitialPaygItem(
      isValidPaygItemId(tx.paygItemId) ? tx.paygItemId : undefined,
    );
    setResumeTransaction(tx);
    setUpgradeModalOpen(true);
  };

  const checkInviteQuotaBeforeAction = (relationType: TeamRelationType): boolean => {
    const maxMembers = entitlement.limits.maxMembers;
    const maxPartners = entitlement.limits.maxPartners;

    if (relationType === 'partner' && maxPartners === 0) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Kuota Partner/Tim pada akun Anda belum tersedia. Tambah +3 Slot Partner lewat Ketengan atau aktifkan ${nextPlan.name}.`,
        nextTier,
        { tab: 'payg', paygItem: 'extra_partners_3' },
      );
      return false;
    }

    if (
      relationType === 'member' &&
      maxMembers !== null &&
      memberOnlyConnections.length >= maxMembers
    ) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Batas ${maxMembers} Anggota pada ${activePlanDef.name} tercapai. Tambah +10 Slot Anggota lewat Ketengan atau aktifkan ${nextPlan.name}.`,
        nextTier,
        { tab: 'payg', paygItem: 'extra_members_25' },
      );
      return false;
    }

    if (
      relationType === 'partner' &&
      maxPartners !== null &&
      partnerConnections.length >= maxPartners
    ) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Batas ${maxPartners} Partner/Tim pada ${activePlanDef.name} tercapai. Tambah +3 Slot Partner lewat Ketengan atau aktifkan ${nextPlan.name}.`,
        nextTier,
        { tab: 'payg', paygItem: 'extra_partners_3' },
      );
      return false;
    }

    return true;
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (inviting || inviteMode !== 'email') return;
    setInviteFeedback(null);

    const relationType: TeamRelationType =
      activeTab === 'partner' ? 'partner' : 'member';

    if (!checkInviteQuotaBeforeAction(relationType)) {
      return;
    }

    const rawTarget = inviteEmail.trim();
    const isEmailTarget = rawTarget.includes('@') && !rawTarget.startsWith('@');
    const normalizedEmail = isEmailTarget ? rawTarget.toLowerCase() : '';
    const cleanUsername = isEmailTarget
      ? ''
      : rawTarget.replace(/^@+/, '').toLowerCase();

    if (isEmailTarget) {
      const duplicatePending = sentInvites.some(
        (inv) =>
          inv.status === 'pending' &&
          inv.inviteMode === 'email' &&
          inv.relationType === relationType &&
          inv.targetEmail.toLowerCase() === normalizedEmail,
      );
      if (duplicatePending) {
        setInviteFeedback({
          type: 'error',
          message: 'Undangan untuk email ini sudah menunggu konfirmasi.',
        });
        return;
      }
    } else if (cleanUsername) {
      const duplicatePending = sentInvites.some(
        (inv) =>
          inv.status === 'pending' &&
          inv.inviteMode === 'email' &&
          inv.relationType === relationType &&
          (inv.targetName ?? '').toLowerCase().includes(`(@${cleanUsername})`),
      );
      if (duplicatePending) {
        setInviteFeedback({
          type: 'error',
          message: `Undangan untuk @${cleanUsername} sudah menunggu konfirmasi.`,
        });
        return;
      }
    }

    setInviting(true);
    try {
      const created = await createTeamInvite({
        inviterId: profile.uid,
        inviterName: profile.name,
        inviterEmail: profile.email,
        inviterUsername: profile.username,
        relationType,
        inviteMode: 'email',
        targetEmail: normalizedEmail,
        targetIdentifier: rawTarget,
      });

      setInviteEmail('');

      if (created.targetName) {
        showSuccessToast(
          `Undangan dikirim ke notifikasi ${created.targetName}.`,
        );
      } else {
        showSuccessToast(
          `Undangan dikirim ke ${created.targetEmail}. Penerima dapat menerimanya di menu Akun atau lewat tautan undangan.`,
        );
      }
    } catch (error) {
      setInviteFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal membuat undangan tim.',
      });
    } finally {
      setInviting(false);
    }
  };

  const handleActivateLinkInvite = async () => {
    if (linkActionBusy) return;
    setInviteFeedback(null);
    const relationType: TeamRelationType =
      activeTab === 'partner' ? 'partner' : 'member';
    if (!checkInviteQuotaBeforeAction(relationType)) {
      return;
    }

    setLinkActionBusy('activate');
    try {
      const linkInvite = await activateTeamInviteLink({
        inviterId: profile.uid,
        inviterName: profile.name,
        relationType,
      });
      const url = buildShareUrl(`/invite/${linkInvite.inviteToken}`);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedInviteId(linkInvite.id);
        window.setTimeout(() => setCopiedInviteId(null), 2000);
        showSuccessToast('Tautan undangan diaktifkan dan disalin.');
      } catch {
        showSuccessToast('Tautan undangan berhasil diaktifkan.');
      }
    } catch (error) {
      setInviteFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal mengaktifkan tautan undangan.',
      });
    } finally {
      setLinkActionBusy(null);
    }
  };

  const handleDisableLinkInvite = async () => {
    if (linkActionBusy) return;
    setInviteFeedback(null);
    const relationType: TeamRelationType =
      activeTab === 'partner' ? 'partner' : 'member';

    setLinkActionBusy('disable');
    try {
      await disableTeamInviteLink({
        inviterId: profile.uid,
        relationType,
      });
      showSuccessToast('Tautan undangan dinonaktifkan.');
    } catch (error) {
      setInviteFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menonaktifkan tautan undangan.',
      });
    } finally {
      setLinkActionBusy(null);
    }
  };

  const handleRegenerateLinkInvite = async () => {
    if (linkActionBusy) return;
    setInviteFeedback(null);
    const relationType: TeamRelationType =
      activeTab === 'partner' ? 'partner' : 'member';
    if (!checkInviteQuotaBeforeAction(relationType)) {
      return;
    }

    setLinkActionBusy('regenerate');
    try {
      const linkInvite = await regenerateTeamInviteLink({
        inviterId: profile.uid,
        inviterName: profile.name,
        relationType,
      });
      const url = buildShareUrl(`/invite/${linkInvite.inviteToken}`);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedInviteId(linkInvite.id);
        window.setTimeout(() => setCopiedInviteId(null), 2000);
        showSuccessToast('Tautan undangan diperbarui dan disalin. Tautan lama tidak berlaku.');
      } catch {
        showSuccessToast('Tautan undangan diperbarui. Tautan lama tidak berlaku.');
      }
    } catch (error) {
      setInviteFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memperbarui tautan undangan.',
      });
    } finally {
      setLinkActionBusy(null);
    }
  };

  const handleCopyInviteLink = async (invite: TeamInvite) => {
    setTeamActionError(null);
    const url = buildShareUrl(`/invite/${invite.inviteToken}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInviteId(invite.id);
      window.setTimeout(() => setCopiedInviteId(null), 2000);
    } catch {
      setTeamActionError('Gagal menyalin tautan undangan ke clipboard.');
    }
  };

  const handleCopyPayment = async (uid: string, info: PaymentInfo) => {
    setTeamActionError(null);
    setModalError(null);
    try {
      await navigator.clipboard.writeText(info.accountNumber);
      setCopiedPaymentUid(uid);
      window.setTimeout(() => setCopiedPaymentUid(null), 2000);
    } catch {
      setModalError('Gagal menyalin nomor rekening ke clipboard.');
      setTeamActionError('Gagal menyalin nomor rekening ke clipboard.');
    }
  };

  const handleAcceptInvite = async (invite: TeamInvite) => {
    setIncomingError(null);
    setBusyActionId(invite.id);
    try {
      await acceptTeamInvite(invite, profile);
      showSuccessToast('Undangan tim berhasil diterima.');
    } catch (error) {
      setIncomingError(
        error instanceof Error ? error.message : 'Gagal menyetujui undangan.',
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeclineInvite = async (inviteId: string) => {
    setIncomingError(null);
    setBusyActionId(inviteId);
    try {
      await declineTeamInvite(inviteId);
      showSuccessToast('Undangan tim ditolak.');
    } catch (error) {
      setIncomingError(
        error instanceof Error ? error.message : 'Gagal menolak undangan.',
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const openConnectionDetail = (connectionId: string) => {
    setModalError(null);
    setConfirmRemoveId(null);
    setConfirmPromoteId(null);
    setConfirmDemoteId(null);
    setSelectedJoinedConnectionId(null);
    setSelectedConnectionId(connectionId);
  };

  const openJoinedConnectionDetail = (connectionId: string) => {
    setModalError(null);
    setConfirmRemoveId(null);
    setConfirmPromoteId(null);
    setConfirmDemoteId(null);
    setSelectedConnectionId(null);
    setSelectedJoinedConnectionId(connectionId);
  };

  const closeConnectionDetail = () => {
    setSelectedConnectionId(null);
    setSelectedJoinedConnectionId(null);
    setModalError(null);
    setConfirmRemoveId(null);
    setConfirmPromoteId(null);
    setConfirmDemoteId(null);
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setTeamActionError(null);
    setModalError(null);
    setBusyActionId(inviteId);
    try {
      await revokeTeamInvite(inviteId);
      await deleteTeamInvite(inviteId);
      showSuccessToast('Undangan berhasil dibatalkan.');
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal membatalkan undangan.';
      setTeamActionError(msg);
      if (selectedConnectionId) setModalError(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePromoteToPartner = async (conn: TeamConnection) => {
    if (busyActionId) return;
    const maxPartners = entitlement.limits.maxPartners;
    if (maxPartners === 0 || (maxPartners !== null && partnerConnections.length >= maxPartners)) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      setConfirmPromoteId(null);
      setSelectedConnectionId(null);
      openUpgradeModal(
        maxPartners === 0
          ? `Kuota Partner/Tim pada akun Anda belum tersedia. Tambah +3 Slot Partner lewat Ketengan atau aktifkan ${nextPlan.name}.`
          : `Batas ${maxPartners} Partner/Tim pada ${activePlanDef.name} tercapai. Tambah +3 Slot Partner lewat Ketengan atau aktifkan ${nextPlan.name}.`,
        nextTier,
        { tab: 'payg', paygItem: 'extra_partners_3' },
      );
      return;
    }
    if (pendingPartnerInviteByUid.has(conn.memberId)) {
      setConfirmPromoteId(null);
      return;
    }

    setInviteFeedback(null);
    setModalError(null);
    setBusyActionId(conn.connectionId);
    try {
      await promoteConnectionToPartner(conn.connectionId);
      setConfirmPromoteId(null);
      showSuccessToast(
        `Permintaan Partner/Tim dikirim ke ${conn.memberName || conn.teamName}.`,
      );
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal mengirim konfirmasi Partner/Tim.';
      setInviteFeedback({ type: 'error', message: msg });
      if (selectedConnectionId) setModalError(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDemotePartner = async (connectionId: string) => {
    setTeamActionError(null);
    setModalError(null);
    setBusyActionId(connectionId);
    try {
      await downgradePartnerToMember(connectionId);
      setConfirmDemoteId(null);
      setSelectedConnectionId(null);
      showSuccessToast('Status Partner/Tim berhasil dilepas.');
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal melepas Partner/Tim.';
      setTeamActionError(msg);
      if (selectedConnectionId) setModalError(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRemoveConnection = async (connectionId: string) => {
    setTeamActionError(null);
    setModalError(null);
    setBusyActionId(connectionId);
    try {
      await removeTeamConnection(connectionId);
      setConfirmRemoveId(null);
      if (selectedConnectionId === connectionId) {
        setSelectedConnectionId(null);
      }
      showSuccessToast('Koneksi tim berhasil dihapus.');
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal menghapus koneksi tim.';
      setTeamActionError(msg);
      if (selectedConnectionId) setModalError(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const settingsTabs: {
    id: AccountSettingsTab;
    label: string;
    icon: typeof User;
    badge?: number;
  }[] = [
    { id: 'profil', label: 'Profil', icon: User },
    { id: 'sosial', label: 'Media Sosial', icon: Share2 },
    { id: 'keamanan', label: 'Keamanan', icon: ShieldCheck },
    {
      id: 'tim',
      label: 'Tim & Undangan',
      icon: Users,
      badge: incomingInvites.length > 0 ? incomingInvites.length : undefined,
    },
    {
      id: 'tagihan',
      label: 'Tagihan',
      icon: Receipt,
      badge: activePendingTx ? 1 : undefined,
    },
  ];

  const handleSettingsTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = settingsTabs.findIndex((t) => t.id === settingsTab);
    if (idx === -1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % settingsTabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + settingsTabs.length) % settingsTabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = settingsTabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const next = settingsTabs[nextIdx];
      setSettingsTab(next.id);
      document.getElementById(`account-tab-${next.id}`)?.focus();
    }
  };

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

      <div className="max-w-5xl mx-auto relative z-10 space-y-6 sm:space-y-7 fb-panel-enter">
        {/* 1. Page Header */}
        <header>
          <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight">
            Akun
          </h1>
          <p className="mt-1.5 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
            Kelola profil, keamanan akses, media sosial, dan jaringan tim Anda.
          </p>
        </header>

        {/* Security Warning Banner (only if browser-local account is unsecured) */}
        {!isAccountSecured && (
          <div className="p-4 sm:p-5 bg-amber-50 border border-amber-200 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-white border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </span>
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-amber-950">
                  Akun ini baru tersimpan di browser Anda
                </h2>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Buat password atau kaitkan akun Google agar data formulir dan akun Anda tetap aman saat pindah perangkat.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={linkingGoogle || authBusy}
                onClick={() => void handleLinkGoogle()}
                className="inline-flex items-center justify-center px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Kaitkan Google
              </button>
              <button
                type="button"
                onClick={scrollToSecuritySection}
                className="inline-flex items-center justify-center px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                Buat Password
              </button>
            </div>
          </div>
        )}

        {/* 2 & 3. Top Overview Grid: Profile Identity + Membership / Pass */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Profile Overview */}
          <section className="lg:col-span-7 fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <UserAvatar name={profile.name} photoURL={profile.photoURL} size="lg" />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 truncate">
                      {profile.name}
                    </h2>
                    <AccountRoleBadge
                      accountType={accountType}
                      planTier={entitlement.effectiveTier}
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap text-sm text-slate-500">
                    <span className="font-mono text-slate-700">@{profile.username}</span>
                    <span aria-hidden="true">·</span>
                    <span>Bergabung {formatIndonesianDate(profile.createdAt)}</span>
                  </div>
                  {profile.email && (
                    <p className="text-xs text-slate-500 truncate">
                      {profile.email}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void logout()}
                className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200/70 flex items-center justify-between gap-4 text-xs text-slate-500 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                {isAccountSecured ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="text-slate-700 font-medium">Akun terproteksi</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="text-amber-700 font-medium">Belum ada password / Google</span>
                  </>
                )}
              </span>
              <span className="font-mono tabular-nums font-medium">
                {myConnections.length} Tim Terhubung · {socialAccounts.length} Media Sosial
              </span>
            </div>
          </section>

          {/* Membership / Package Status Banner (Tier-aware visual hierarchy) */}
          {(() => {
            const tier = entitlement.effectiveTier;
            const isBusinessTier = tier === 'agency';
            const isProTier = tier === 'creator';
            const isPlusTier = tier === 'pic';

            const bannerSurfaceClass = isBusinessTier
              ? 'fb-tier-business'
              : isProTier
                ? 'fb-tier-pro'
                : isPlusTier
                  ? 'fb-tier-plus'
                  : 'fb-tier-starter';

            const iconBoxClass = isBusinessTier
              ? 'fb-tier-business-icon'
              : isProTier
                ? 'bg-white border border-brand-200 shadow-xs'
                : isPlusTier
                  ? 'bg-emerald-50 border border-emerald-200/80'
                  : 'bg-slate-100 border border-slate-200/80';

            const statusLabelClass = isBusinessTier
              ? 'text-amber-300'
              : isProTier
                ? 'text-brand-700'
                : isPlusTier
                  ? 'text-emerald-700'
                  : entitlement.isExpired
                    ? 'text-amber-700'
                    : 'text-slate-500';

            const ctaClass = isBusinessTier
              ? 'fb-tier-business-cta'
              : isPlusTier
                ? 'fb-tier-plus-cta'
                : 'bg-brand-600 hover:bg-brand-700 text-white shadow-xs';

            return (
              <section
                className={`lg:col-span-5 rounded-[26px] p-5 sm:p-6 relative overflow-hidden flex flex-col justify-between gap-4 ${bannerSurfaceClass}`}
              >
                {isProTier && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 260 200"
                    className="pointer-events-none select-none absolute -right-4 -bottom-6 w-44 h-auto text-brand-500 opacity-[0.07]"
                  >
                    <circle cx="170" cy="130" r="90" fill="currentColor" />
                    <circle cx="105" cy="155" r="58" fill="currentColor" />
                  </svg>
                )}
                {isBusinessTier && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 260 200"
                    className="pointer-events-none select-none absolute -right-4 -bottom-6 w-48 h-auto text-amber-300 opacity-[0.07]"
                  >
                    <path
                      d="M145 30L225 62V122C225 170 190 204 145 220C100 204 65 170 65 122V62L145 30Z"
                      fill="currentColor"
                    />
                  </svg>
                )}

                <div className="relative z-10 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${iconBoxClass}`}
                      >
                        <TierBadgeIcon tier={tier} className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className={`text-base font-bold truncate ${
                              isBusinessTier ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {activePlanDef.name}
                          </h3>
                          <span className={`text-xs font-semibold ${statusLabelClass}`}>
                            · {passStatusMeta.label}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 text-xs leading-relaxed ${
                            isBusinessTier ? 'text-white/80' : 'text-slate-600'
                          }`}
                        >
                          {passStatusMeta.detail}
                        </p>
                      </div>
                    </div>
                  </div>

                  {!entitlement.isPermanent && (
                    <div
                      className={`space-y-2 pt-2.5 border-t text-xs sm:text-[13px] ${
                        isBusinessTier
                          ? 'border-white/15'
                          : isProTier
                            ? 'border-brand-200/70'
                            : isPlusTier
                              ? 'border-emerald-200/70'
                              : 'border-slate-200/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            isBusinessTier ? 'text-white/80' : 'text-slate-600'
                          }`}
                        >
                          <Wallet className="w-3.5 h-3.5 shrink-0" />
                          <span>Kredit Saldo</span>
                        </span>
                        <span className="text-right font-mono tabular-nums">
                          <span
                            className={`font-bold ${
                              isBusinessTier
                                ? availableCreditIdr > 0
                                  ? 'text-amber-300'
                                  : 'text-white'
                                : availableCreditIdr > 0
                                  ? isPlusTier
                                    ? 'text-emerald-700'
                                    : 'text-brand-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatIdrCurrency(availableCreditIdr)}
                          </span>
                          {reservedCreditIdr > 0 && (
                            <span
                              className={`block text-[11px] font-normal ${
                                isBusinessTier ? 'text-amber-200/85' : 'text-amber-700'
                              }`}
                            >
                              {formatIdrCurrency(reservedCreditIdr)} pending
                            </span>
                          )}
                        </span>
                      </div>

                      {entitlement.referralCode && (
                        <div className="flex items-center justify-between gap-3">
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium ${
                              isBusinessTier ? 'text-white/80' : 'text-slate-600'
                            }`}
                          >
                            <Gift className="w-3.5 h-3.5 shrink-0" />
                            <span>Kode Referral</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText('account-referral', entitlement.referralCode!)
                            }
                            aria-label="Salin kode referral"
                            className={`inline-flex items-center gap-1.5 font-mono font-bold tracking-wider transition-colors cursor-pointer ${
                              isBusinessTier
                                ? 'text-amber-200 hover:text-white'
                                : 'text-slate-900 hover:text-brand-700'
                            }`}
                          >
                            <span>{entitlement.referralCode}</span>
                            {copiedContactKey === 'account-referral' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 opacity-70 shrink-0" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {!entitlement.isPermanent && (
                  <div className="relative z-10 pt-1">
                    <button
                      type="button"
                      onClick={() => openUpgradeModal()}
                      className={`w-full inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold rounded-full transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${ctaClass}`}
                    >
                      <span>
                        {entitlement.isActivePass ? 'Perpanjang / Upgrade' : 'Aktifkan Paket'}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </section>
            );
          })()}
        </div>

        {activePendingTx && (
          <div className="p-4 sm:p-5 bg-brand-50/70 border border-brand-200 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Pembayaran QRIS{' '}
                {activePendingTx.itemKind === 'payg' &&
                isValidPaygItemId(activePendingTx.paygItemId)
                  ? PAYG_ITEMS[activePendingTx.paygItemId].name
                  : PLAN_DEFINITIONS[
                      activePendingTx.planTier === 'agency'
                        ? 'agency'
                        : activePendingTx.planTier === 'creator'
                          ? 'creator'
                          : 'pic'
                    ].name}{' '}
                menunggu penyelesaian
              </h2>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                {formatIdrCurrency(activePendingTx.amount)}
                {activePendingTx.durationDays > 0
                  ? ` · ${activePendingTx.durationDays} hari`
                  : ' · Permanen'}{' '}
                · Ref {activePendingTx.referenceId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openResumeTransactionModal(activePendingTx)}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Lanjutkan QRIS</span>
            </button>
          </div>
        )}

        {/* 4. Account Settings Navigation (Unified Segmented Pill Bar without underline) */}
        <div
          role="tablist"
          aria-label="Pengaturan Akun"
          onKeyDown={handleSettingsTabKeyDown}
          className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1.5 fb-finance-surface border border-slate-200/80 rounded-3xl sm:rounded-full gap-1"
        >
          {settingsTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = settingsTab === tab.id;
            const spanLastMobile = idx === settingsTabs.length - 1 ? 'col-span-2 sm:col-span-1' : '';
            return (
              <button
                key={tab.id}
                id={`account-tab-${tab.id}`}
                type="button"
                role="tab"
                tabIndex={isActive ? 0 : -1}
                aria-selected={isActive}
                aria-controls={`account-panel-${tab.id}`}
                onClick={() => setSettingsTab(tab.id)}
                className={`${spanLastMobile} inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 min-h-11 text-xs sm:text-sm rounded-2xl sm:rounded-full transition-all duration-200 motion-reduce:transition-none cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="px-1.5 py-0.5 text-xs font-mono font-bold text-brand-700 bg-brand-100 rounded-full tabular-nums">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

      {/* 5. TAB PROFIL */}
      {settingsTab === 'profil' && (
        <AccountProfileTab
          profile={profile}
          nameInput={nameInput}
          accountUsernameInput={accountUsernameInput}
          emailInput={emailInput}
          editingProfile={editingProfile}
          savingProfile={savingProfile}
          isProfileUnchanged={isProfileUnchanged}
          profileFieldErrors={profileFieldErrors}
          profileFeedback={profileFeedback}
          onNameInputChange={(val) => {
            setNameInput(val);
            if (profileFieldErrors.name) {
              setProfileFieldErrors((prev) => ({ ...prev, name: undefined }));
            }
            if (profileFeedback) setProfileFeedback(null);
          }}
          onAccountUsernameInputChange={(val) => {
            setAccountUsernameInput(val);
            if (profileFieldErrors.username) {
              setProfileFieldErrors((prev) => ({ ...prev, username: undefined }));
            }
            if (profileFeedback) setProfileFeedback(null);
          }}
          onEmailInputChange={(val) => {
            setEmailInput(val);
            if (profileFieldErrors.email) {
              setProfileFieldErrors((prev) => ({ ...prev, email: undefined }));
            }
            if (profileFeedback) setProfileFeedback(null);
          }}
          onOpenEditProfile={openEditProfile}
          onCancelEditProfile={cancelEditProfile}
          onSaveProfile={handleSaveProfile}
          whatsappInput={whatsappInput}
          telegramInput={telegramInput}
          editingContact={editingContact}
          savingContact={savingContact}
          contactFieldErrors={contactFieldErrors}
          contactFeedback={contactFeedback}
          onWhatsappInputChange={(val) => {
            setWhatsappInput(val);
            if (contactFieldErrors.whatsapp) {
              setContactFieldErrors((prev) => ({ ...prev, whatsapp: undefined }));
            }
            if (contactFeedback) setContactFeedback(null);
          }}
          onTelegramInputChange={(val) => {
            setTelegramInput(val);
            if (contactFieldErrors.telegram) {
              setContactFieldErrors((prev) => ({ ...prev, telegram: undefined }));
            }
            if (contactFeedback) setContactFeedback(null);
          }}
          onOpenEditContact={openEditContact}
          onCancelEditContact={cancelEditContact}
          onSaveContact={handleSaveContact}
          copiedContactKey={copiedContactKey}
          onCopyText={handleCopyText}
          savingVisibilityField={savingVisibilityField}
          visibilityFeedback={visibilityFeedback}
          onChangeVisibility={handleChangeVisibility}
          onMakeAllPrivate={handleMakeAllPrivate}
          entitlement={entitlement}
          onEntitlementUpdated={(next) => {
            applyEntitlementUpdate(next);
            showSuccessToast('Pengaturan watermark PDF berhasil disimpan.');
          }}
          onOpenCustomWatermarkUpgrade={() =>
            openUpgradeModal(
              'Fitur Custom Logo & Watermark PDF tersedia mulai Pro, Business, atau Ketengan Custom Logo PDF.',
              'creator',
              { tab: 'payg', paygItem: 'custom_pdf_logo_30d' },
            )
          }
        />
      )}

      {/* 5b. TAB MEDIA SOSIAL */}
      {settingsTab === 'sosial' && (
        <AccountSocialTab
          socialSectionRef={socialSectionRef}
          socialAccounts={socialAccounts}
          socialLoading={socialLoading}
          socialLoadError={socialLoadError}
          onRetrySocialLoad={() => setSocialRetryTick((t) => t + 1)}
          socialFormMode={socialFormMode}
          activeSocialPlatform={activeSocialPlatform}
          usernameInput={usernameInput}
          urlInput={urlInput}
          followersInput={followersInput}
          savingSocial={savingSocial}
          socialFieldErrors={socialFieldErrors}
          socialFeedback={socialFeedback}
          onOpenAddSocialForm={openAddSocialForm}
          onOpenEditSocialForm={openEditSocialForm}
          onCloseSocialForm={closeSocialForm}
          onSocialUsernameChange={handleSocialUsernameChange}
          onUrlInputChange={(nextUrl) => {
            setUrlInput(nextUrl);
            setUrlManuallyEdited(nextUrl.trim().length > 0);
            if (socialFeedback) setSocialFeedback(null);
          }}
          onFollowersInputChange={(val) => {
            setFollowersInput(val);
            if (socialFieldErrors.followers) {
              setSocialFieldErrors((prev) => ({ ...prev, followers: undefined }));
            }
            if (socialFeedback) setSocialFeedback(null);
          }}
          onSaveSocial={handleSaveSocial}
          onDeleteSocialAccount={handleDeleteSocialAccount}
        />
      )}

      {/* 6. TAB KEAMANAN */}
      {settingsTab === 'keamanan' && (
        <AccountSecurityTab
          profile={profile}
          authBusy={authBusy}
          securitySectionRef={securitySectionRef}
          newPasswordInputRef={newPasswordInputRef}
          linkingGoogle={linkingGoogle}
          securityFeedback={securityFeedback}
          onLinkGoogle={handleLinkGoogle}
          editingPassword={editingPassword}
          savingPassword={savingPassword}
          passwordResetMode={passwordResetMode}
          passwordOtpSent={passwordOtpSent}
          passwordOtpMaskedEmail={passwordOtpMaskedEmail}
          passwordOtpCooldown={passwordOtpCooldown}
          sendingPasswordOtp={sendingPasswordOtp}
          passwordOtpInput={passwordOtpInput}
          currentPasswordInput={currentPasswordInput}
          newPasswordInput={newPasswordInput}
          confirmPasswordInput={confirmPasswordInput}
          showAccountPasswords={showAccountPasswords}
          passwordFieldErrors={passwordFieldErrors}
          passwordFeedback={passwordFeedback}
          onCurrentPasswordChange={(val) => {
            setCurrentPasswordInput(val);
            if (passwordFieldErrors.currentPassword) {
              setPasswordFieldErrors((prev) => ({
                ...prev,
                currentPassword: undefined,
              }));
            }
            if (passwordFeedback) setPasswordFeedback(null);
          }}
          onPasswordOtpChange={(val) => {
            setPasswordOtpInput(val);
            if (passwordFieldErrors.otp) {
              setPasswordFieldErrors((prev) => ({
                ...prev,
                otp: undefined,
              }));
            }
            if (passwordFeedback) setPasswordFeedback(null);
          }}
          onNewPasswordChange={(val) => {
            setNewPasswordInput(val);
            if (passwordFieldErrors.newPassword) {
              setPasswordFieldErrors((prev) => ({
                ...prev,
                newPassword: undefined,
              }));
            }
            if (passwordFeedback) setPasswordFeedback(null);
          }}
          onConfirmPasswordChange={(val) => {
            setConfirmPasswordInput(val);
            if (passwordFieldErrors.confirmPassword) {
              setPasswordFieldErrors((prev) => ({
                ...prev,
                confirmPassword: undefined,
              }));
            }
            if (passwordFeedback) setPasswordFeedback(null);
          }}
          onToggleShowPasswords={() => setShowAccountPasswords((prev) => !prev)}
          onTogglePasswordResetMode={(enabled) => {
            setPasswordResetMode(enabled);
            setPasswordFieldErrors({});
            setPasswordFeedback(null);
          }}
          onSendPasswordOtp={handleSendAccountPasswordOtp}
          onOpenEditPassword={openEditPassword}
          onCancelEditPassword={cancelEditPassword}
          onSavePassword={handleSavePassword}
          isMaintenanceAdmin={isMaintenanceAdmin}
          maintenancePhase={maintenancePhase}
          maintenanceRemainingSeconds={maintenanceRemainingSeconds}
          maintenanceMessageInput={maintenanceMessageInput}
          maintenanceBusy={maintenanceBusy}
          maintenanceError={maintenanceError}
          onMaintenanceMessageChange={setMaintenanceMessageInput}
          onMaintenanceAction={handleMaintenanceAction}
          isStorageAlertAdmin={isStorageAlertAdmin}
          storageStatus={storageStatus}
          storageLoading={storageLoading}
          storageError={storageError}
          onRecheckStorage={handleRecheckStorage}
        />
      )}

      {/* 8. TAB TIM & UNDANGAN */}
      {settingsTab === 'tim' && (
        <AccountTeamTab
          isCreator={isCreator}
          isCreatorOrAgency={isCreatorOrAgency}
          profileEmail={profileEmail}
          maxMembers={entitlement.limits.maxMembers}
          maxPartners={entitlement.limits.maxPartners}
          activeTab={activeTab}
          onSelectTab={(next) => {
            setActiveTab(next);
            setTeamActionError(null);
            if (next === 'member' || next === 'partner') {
              setInviteFeedback(null);
              closeConnectionDetail();
            }
          }}
          teamLoading={teamLoading}
          teamLoadError={teamLoadError}
          onRetryTeamLoad={() => setTeamRetryTick((t) => t + 1)}
          myConnections={myConnections}
          partnerConnections={partnerConnections}
          memberOnlyConnections={memberOnlyConnections}
          joinedConnections={joinedConnections}
          visibleConnections={visibleConnections}
          incomingInvites={incomingInvites}
          pendingSentInvites={pendingSentInvites}
          activeLinkInvite={activeLinkInvite}
          inviteMode={inviteMode}
          inviteEmail={inviteEmail}
          inviting={inviting}
          linkActionBusy={linkActionBusy}
          inviteFeedback={inviteFeedback}
          incomingError={incomingError}
          teamActionError={teamActionError}
          copiedInviteId={copiedInviteId}
          busyActionId={busyActionId}
          onInviteModeChange={(mode) => {
            setInviteMode(mode);
            setInviteFeedback(null);
          }}
          onInviteEmailChange={(val) => {
            setInviteEmail(val);
            if (inviteFeedback) setInviteFeedback(null);
          }}
          onCreateInvite={handleCreateInvite}
          onActivateLinkInvite={handleActivateLinkInvite}
          onDisableLinkInvite={handleDisableLinkInvite}
          onRegenerateLinkInvite={handleRegenerateLinkInvite}
          onCopyInviteLink={handleCopyInviteLink}
          onRevokeInvite={handleRevokeInvite}
          onAcceptInvite={handleAcceptInvite}
          onDeclineInvite={handleDeclineInvite}
          onOpenConnectionDetail={openConnectionDetail}
          onOpenJoinedConnectionDetail={openJoinedConnectionDetail}
          onRemoveConnection={handleRemoveConnection}
          onOpenUpgradeModal={openUpgradeModal}
        />
      )}
      {/* 9. TAB TAGIHAN */}
      {settingsTab === 'tagihan' && (
        <AccountBillingTab
          entitlement={entitlement}
          onResumeTransaction={openResumeTransactionModal}
          onRefreshEntitlement={() => refreshEntitlement()}
        />
      )}
      </div>
    </div>

      <UpgradePassModal
        open={upgradeModalOpen}
        reason={upgradeReason}
        initialTier={upgradeInitialTier}
        initialTab={upgradeInitialTab}
        initialPaygItem={upgradeInitialPaygItem}
        initialTransaction={resumeTransaction}
        onClose={() => {
          setUpgradeModalOpen(false);
          setUpgradeReason(null);
          setUpgradeInitialTab('pass');
          setUpgradeInitialPaygItem(undefined);
          setResumeTransaction(null);
        }}
      />

      <ConnectionDetailModal
        selectedConnection={selectedConnection}
        selectedJoinedConnection={selectedJoinedConnection}
        inspectedPublicProfile={inspectedPublicProfile}
        loadingInspectedProfile={loadingInspectedProfile}
        memberPayments={memberPayments}
        pendingPartnerInviteByUid={pendingPartnerInviteByUid}
        canManagePartners={
          entitlement.limits.maxPartners === null ||
          entitlement.limits.maxPartners > 0
        }
        activeTab={activeTab}
        modalError={modalError}
        busyActionId={busyActionId}
        copiedPaymentUid={copiedPaymentUid}
        confirmPromoteId={confirmPromoteId}
        confirmDemoteId={confirmDemoteId}
        confirmRemoveId={confirmRemoveId}
        onSetConfirmPromoteId={setConfirmPromoteId}
        onSetConfirmDemoteId={setConfirmDemoteId}
        onSetConfirmRemoveId={setConfirmRemoveId}
        onClose={closeConnectionDetail}
        onCopyPayment={handleCopyPayment}
        onRevokeInvite={handleRevokeInvite}
        onPromoteToPartner={handlePromoteToPartner}
        onDemotePartner={handleDemotePartner}
        onRemoveConnection={handleRemoveConnection}
      />

      <SuccessToast
        toast={successToast}
        onDismiss={() => setSuccessToast(null)}
      />
    </>
  );
}
