import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  formatCountdownMmSs,
  useMaintenance,
} from '@/src/components/MaintenanceGuard';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { SuccessToast, type SuccessToastItem } from '@/src/components/SuccessToast';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { UserAvatar } from '@/src/components/UserAvatar';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useTheme } from '@/src/contexts/ThemeContext';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  fetchAdminStorageStatus,
  triggerAdminStorageCheck,
  type AdminStorageStatus,
} from '@/src/services/billingService';
import {
  updateMaintenanceStatus,
  type MaintenanceAction,
} from '@/src/services/maintenanceService';
import { notifyTopic } from '@/src/utils/apiClient';
import {
  acceptTeamInvite,
  activateTeamInviteLink,
  addMyPaymentMethod,
  createTeamInvite,
  declineTeamInvite,
  deleteMyPaymentMethod,
  deleteTeamInvite,
  disableTeamInviteLink,
  downgradePartnerToMember,
  getPaymentInfo,
  PAYMENT_HOLDER_MAX_LENGTH,
  PAYMENT_NUMBER_MAX_LENGTH,
  PAYMENT_PROVIDER_MAX_LENGTH,
  promoteConnectionToPartner,
  regenerateTeamInviteLink,
  removeTeamConnection,
  revokeTeamInvite,
  selectDisplayedPaymentMethod,
  subscribeIncomingTeamInvites,
  subscribeJoinedTeamConnections,
  subscribeMyPaymentInfo,
  subscribeMyPaymentMethods,
  subscribeMyTeamConnections,
  subscribeSentTeamInvites,
  updateMyPaymentMethod,
} from '@/src/services/teamService';
import { getPublicUserProfile } from '@/src/services/userService';
import {
  addSocialAccount,
  deleteSocialAccount,
  SOCIAL_URL_MAX_LENGTH,
  SOCIAL_USERNAME_MAX_LENGTH,
  subscribeSocialAccounts,
  updateSocialAccount,
} from '@/src/services/socialMediaService';
import {
  buildSocialAccountUrl,
  formatFollowersCount,
  SOCIAL_PLATFORMS,
  type SocialAccount,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import {
  maskAccountHolder,
  type AccountType,
  type PaymentInfo,
  type PaymentMethod,
  type PublicUserProfile,
  type TeamConnection,
  type TeamInvite,
  type TeamInviteMode,
  type TeamRelationType,
  type VisibilityScope,
} from '@/src/types/user';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';
import {
  buildTelegramUrl,
  buildWhatsappUrl,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  TELEGRAM_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  validateDisplayName,
  validateTelegram,
  validateUsername,
  validateWhatsapp,
  WHATSAPP_MAX_LENGTH,
} from '@/src/utils/validation';

type AccountSettingsTab = 'profil' | 'sosial' | 'keamanan' | 'pembayaran' | 'tim';
type AccountTeamTab = 'member' | 'partner' | 'incoming' | 'joined';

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

  const [settingsTab, setSettingsTab] = useState<AccountSettingsTab>('profil');
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] = useState<PaidPlanTier>('creator');

  const [nameInput, setNameInput] = useState(profile?.name ?? '');
  const [accountUsernameInput, setAccountUsernameInput] = useState(profile?.username ?? '');
  const [emailInput, setEmailInput] = useState(profile?.email ?? '');
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);

  const [whatsappInput, setWhatsappInput] = useState(profile?.whatsapp ?? '');
  const [telegramInput, setTelegramInput] = useState(profile?.telegram ?? '');
  const [editingContact, setEditingContact] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const [copiedContactKey, setCopiedContactKey] = useState<string | null>(null);

  const [savingVisibilityField, setSavingVisibilityField] = useState<
    'contact' | 'payment' | 'otherInfo' | 'all' | null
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

  // Payment Info State
  const [myPayment, setMyPayment] = useState<PaymentInfo | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false);
  const [paymentFormMode, setPaymentFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [providerInput, setProviderInput] = useState('');
  const [numberInput, setNumberInput] = useState('');
  const [holderInput, setHolderInput] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [selectingPaymentId, setSelectingPaymentId] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const legacyMigratedRef = useRef(false);

  // Social Media State
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [socialFormMode, setSocialFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingSocialId, setEditingSocialId] = useState<string | null>(null);
  const [activeSocialPlatform, setActiveSocialPlatform] = useState<SocialPlatform | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [urlManuallyEdited, setUrlManuallyEdited] = useState(false);
  const [followersInput, setFollowersInput] = useState('');
  const [savingSocial, setSavingSocial] = useState(false);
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

  const [activeTab, setActiveTab] = useState<AccountTeamTab>('member');
  const [myConnections, setMyConnections] = useState<TeamConnection[]>([]);
  const [joinedConnections, setJoinedConnections] = useState<TeamConnection[]>([]);
  const [sentInvites, setSentInvites] = useState<TeamInvite[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<TeamInvite[]>([]);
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

  const canManageTeamSection = true;

  useEffect(() => {
    if (!canManageTeamSection && (activeTab === 'member' || activeTab === 'partner')) {
      setActiveTab('incoming');
    }
  }, [activeTab, canManageTeamSection]);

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
      setSettingsTab('pembayaran');
    } else if (location.hash === '#tim') {
      setSettingsTab('tim');
    }
  }, [location.hash, profileUid]);

  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => {
      setSuccessToast(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    if (!profileUid) {
      setMyPayment(null);
      setPaymentMethods([]);
      setPaymentMethodsLoaded(false);
      setSocialAccounts([]);
      setJoinedConnections([]);
      setMyConnections([]);
      return;
    }

    const unsubPayment = subscribeMyPaymentInfo(profileUid, (info) => {
      setMyPayment(info);
    });

    const unsubMethods = subscribeMyPaymentMethods(profileUid, (methods) => {
      setPaymentMethods(methods);
      setPaymentMethodsLoaded(true);
    });

    const unsubSocial = subscribeSocialAccounts(profileUid, (accs) => {
      setSocialAccounts(accs);
    });

    const unsubJoined = subscribeJoinedTeamConnections(
      profileUid,
      setJoinedConnections,
    );
    const unsubConnections = subscribeMyTeamConnections(profileUid, setMyConnections);

    return () => {
      unsubPayment();
      unsubMethods();
      unsubSocial();
      unsubJoined();
      unsubConnections();
    };
  }, [profileUid]);

  useEffect(() => {
    if (!profileUid) {
      setIncomingInvites([]);
      return;
    }

    const unsubIncoming = subscribeIncomingTeamInvites(
      profileEmail ?? '',
      setIncomingInvites,
    );

    return () => {
      unsubIncoming();
    };
  }, [profileEmail, profileUid]);

  useEffect(() => {
    if (!profileUid) {
      setSentInvites([]);
      return;
    }

    const unsubSent = subscribeSentTeamInvites(profileUid, setSentInvites);
    return () => {
      unsubSent();
    };
  }, [profileUid]);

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

  useEffect(() => {
    if (
      !profile ||
      !paymentMethodsLoaded ||
      legacyMigratedRef.current ||
      paymentMethods.length > 0 ||
      !myPayment ||
      myPayment.activeMethodId
    ) {
      return;
    }

    legacyMigratedRef.current = true;
    void addMyPaymentMethod(
      profile.uid,
      {
        providerName: myPayment.providerName,
        accountNumber: myPayment.accountNumber,
        accountHolder: myPayment.accountHolder,
      },
      true,
    ).catch((err) => {
      console.error('Legacy payment migration failed:', err);
      legacyMigratedRef.current = false;
    });
  }, [myPayment, paymentMethods.length, paymentMethodsLoaded, profile]);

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

  useEffect(() => {
    if (!selectedConnection && !selectedJoinedConnection) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedConnectionId(null);
        setSelectedJoinedConnectionId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedConnection, selectedJoinedConnection]);

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk atau daftar akun Forbuz untuk mengelola profil, payment, dan tim." />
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

  const activePaymentId = myPayment?.activeMethodId ?? paymentMethods[0]?.id ?? null;

  const maxFormsTotal = entitlement.limits.maxFormsTotal;
  const formQuotaPercent =
    maxFormsTotal && maxFormsTotal > 0
      ? Math.min(100, Math.round((entitlement.formsCreatedTotal / maxFormsTotal) * 100))
      : null;

  const passStatusMeta = entitlement.isPermanent
    ? {
        label: 'Aktif Permanen',
        tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        detail: 'Akses penuh Agensi tanpa masa berlaku.',
      }
    : entitlement.isActivePass && entitlement.planExpiresAtMs
      ? {
          label: 'Pass Aktif',
          tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          detail: `Berlaku hingga ${formatShortPassDate(entitlement.planExpiresAtMs)}`,
        }
      : entitlement.isExpired && entitlement.planExpiresAtMs
        ? {
            label: 'Berakhir',
            tone: 'text-amber-700 bg-amber-50 border-amber-200',
            detail: `Berakhir ${formatShortPassDate(entitlement.planExpiresAtMs)} · Formulir lama tetap menerima respons`,
          }
        : {
            label: 'Gratis',
            tone: 'text-slate-600 bg-slate-100 border-slate-200',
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
    setProfileFeedback(null);
    setEditingProfile(true);
  };

  const cancelEditProfile = () => {
    setNameInput(profile.name);
    setAccountUsernameInput(profile.username);
    setEmailInput(profile.email ?? '');
    setProfileFeedback(null);
    setEditingProfile(false);
  };

  const openEditPassword = () => {
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setShowAccountPasswords(false);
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
    setPasswordFeedback(null);
    setEditingPassword(false);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile || isProfileUnchanged) return;
    setProfileFeedback(null);

    const nameValidation = validateDisplayName(nameInput);
    if (!nameValidation.valid) {
      setProfileFeedback({
        type: 'error',
        message: nameValidation.error ?? 'Nama tampilan tidak valid.',
      });
      return;
    }

    const usernameValidation = validateUsername(accountUsernameInput);
    if (!usernameValidation.valid) {
      setProfileFeedback({
        type: 'error',
        message: usernameValidation.error ?? 'Username tidak valid.',
      });
      return;
    }

    if (
      normalizedEmailInput &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmailInput)
    ) {
      setProfileFeedback({
        type: 'error',
        message: 'Format alamat email tidak valid.',
      });
      return;
    }

    if (!normalizedEmailInput && profile.hasGoogleLinked) {
      setProfileFeedback({
        type: 'error',
        message: 'Email tidak dapat dikosongkan selama akun Google masih terhubung.',
      });
      return;
    }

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
    setContactFeedback(null);
    setEditingContact(true);
  };

  const cancelEditContact = () => {
    setWhatsappInput(profile.whatsapp ?? '');
    setTelegramInput(profile.telegram ?? '');
    setContactFeedback(null);
    setEditingContact(false);
  };

  const handleSaveContact = async (e: FormEvent) => {
    e.preventDefault();
    if (savingContact) return;
    setContactFeedback(null);

    const waValidation = validateWhatsapp(whatsappInput);
    if (!waValidation.valid) {
      setContactFeedback({
        type: 'error',
        message: waValidation.error ?? 'Nomor WhatsApp tidak valid.',
      });
      return;
    }

    const tgValidation = validateTelegram(telegramInput);
    if (!tgValidation.valid) {
      setContactFeedback({
        type: 'error',
        message: tgValidation.error ?? 'Username Telegram tidak valid.',
      });
      return;
    }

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
      // Clipboard blocked silently
    }
  };

  const handleChangeVisibility = async (
    field: 'contact' | 'payment' | 'otherInfo',
    scope: VisibilityScope,
  ) => {
    const current =
      field === 'contact'
        ? profile.contactVisibility ?? 'team'
        : field === 'payment'
          ? profile.paymentVisibility ?? 'team'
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
          : field === 'payment'
            ? { paymentVisibility: scope }
            : { otherInfoVisibility: scope },
      );
      showSuccessToast(
        field === 'contact'
          ? `Visibilitas kontak diubah menjadi ${scopeLabel}.`
          : field === 'payment'
            ? `Visibilitas payment diubah menjadi ${scopeLabel}.`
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
      (profile.paymentVisibility ?? 'team') === 'private' &&
      (profile.otherInfoVisibility ?? 'team') === 'private';
    if (savingVisibilityField || allPrivate) return;

    setVisibilityFeedback(null);
    setSavingVisibilityField('all');
    try {
      await updateVisibilitySettings({
        contactVisibility: 'private',
        paymentVisibility: 'private',
        otherInfoVisibility: 'private',
      });
      showSuccessToast('Semua visibilitas akun diubah menjadi Privat.');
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

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordFeedback(null);

    if (profile.hasPassword && !currentPasswordInput) {
      setPasswordFeedback({
        type: 'error',
        message: 'Masukkan password saat ini.',
      });
      return;
    }
    if (
      newPasswordInput.length < PASSWORD_MIN_LENGTH ||
      newPasswordInput.length > PASSWORD_MAX_LENGTH
    ) {
      setPasswordFeedback({
        type: 'error',
        message: `Password baru harus ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} karakter.`,
      });
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordFeedback({
        type: 'error',
        message: 'Konfirmasi password tidak cocok.',
      });
      return;
    }

    const wasPasswordSet = profile.hasPassword;
    setSavingPassword(true);
    try {
      await setAccountPassword(
        newPasswordInput,
        wasPasswordSet ? currentPasswordInput : undefined,
      );
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setShowAccountPasswords(false);
      setEditingPassword(false);
      showSuccessToast(
        wasPasswordSet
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

  const openAddPaymentForm = () => {
    setPaymentFeedback(null);
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
    setPaymentFormMode('add');
  };

  const openEditPaymentForm = (method: PaymentMethod) => {
    setPaymentFeedback(null);
    setEditingPaymentId(method.id);
    setProviderInput(method.providerName);
    setNumberInput(method.accountNumber);
    setHolderInput(method.accountHolder);
    setPaymentFormMode('edit');
  };

  const closePaymentForm = () => {
    setPaymentFormMode('closed');
    setEditingPaymentId(null);
    setProviderInput('');
    setNumberInput('');
    setHolderInput('');
  };

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    setPaymentFeedback(null);
    setSavingPayment(true);
    try {
      if (paymentFormMode === 'edit' && editingPaymentId) {
        const isDisplayed =
          activePaymentId === editingPaymentId || paymentMethods.length === 1;
        await updateMyPaymentMethod(
          profile.uid,
          editingPaymentId,
          {
            providerName: providerInput,
            accountNumber: numberInput,
            accountHolder: holderInput,
          },
          isDisplayed,
        );
        showSuccessToast('Informasi payment diperbarui.');
      } else {
        const shouldDisplay = paymentMethods.length === 0 || !myPayment;
        await addMyPaymentMethod(
          profile.uid,
          {
            providerName: providerInput,
            accountNumber: numberInput,
            accountHolder: holderInput,
          },
          shouldDisplay,
        );
        showSuccessToast('Informasi payment ditambahkan.');
      }
      closePaymentForm();
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan informasi payment.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleSelectDisplayedPayment = async (method: PaymentMethod) => {
    if (selectingPaymentId || activePaymentId === method.id) return;
    setPaymentFeedback(null);
    setSelectingPaymentId(method.id);
    try {
      await selectDisplayedPaymentMethod(profile.uid, method);
      showSuccessToast('Metode payment utama diperbarui.');
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal memilih payment yang ditampilkan.',
      });
    } finally {
      setSelectingPaymentId(null);
    }
  };

  const handleDeletePaymentMethod = async (method: PaymentMethod) => {
    setPaymentFeedback(null);
    setSavingPayment(true);
    try {
      const remaining = paymentMethods.filter((m) => m.id !== method.id);
      const wasDisplayed = activePaymentId === method.id;
      await deleteMyPaymentMethod(
        profile.uid,
        method.id,
        wasDisplayed,
        remaining[0] ?? null,
      );
      if (editingPaymentId === method.id) {
        closePaymentForm();
      }
      showSuccessToast('Informasi payment dihapus.');
    } catch (error) {
      setPaymentFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menghapus informasi payment.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const openAddSocialForm = (platform: SocialPlatform) => {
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
  };

  const handleSocialUsernameChange = (nextUsername: string) => {
    setUsernameInput(nextUsername);
    if (socialFeedback) setSocialFeedback(null);
    if (!urlManuallyEdited && activeSocialPlatform) {
      setUrlInput(buildSocialAccountUrl(activeSocialPlatform, nextUsername));
    }
  };

  const handleSaveSocial = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !activeSocialPlatform) return;
    setSocialFeedback(null);

    const trimmedFollowers = followersInput.trim();
    let parsedFollowers: number | null = null;
    if (trimmedFollowers) {
      const digitsOnly = trimmedFollowers.replace(/[.,\s]/g, '');
      if (!/^\d+$/.test(digitsOnly)) {
        setSocialFeedback({
          type: 'error',
          message: 'Jumlah followers harus berupa angka bulat positif.',
        });
        return;
      }
      parsedFollowers = Number(digitsOnly);
      if (!Number.isSafeInteger(parsedFollowers) || parsedFollowers > 2_000_000_000) {
        setSocialFeedback({
          type: 'error',
          message: 'Jumlah followers melebihi batas maksimal.',
        });
        return;
      }
    }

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

  const openUpgradeModal = (reason?: string, tier?: PaidPlanTier) => {
    setUpgradeReason(reason ?? null);
    setUpgradeInitialTier(tier ?? getNextUpgradeTier(entitlement.effectiveTier));
    setUpgradeModalOpen(true);
  };

  const checkInviteQuotaBeforeAction = (relationType: TeamRelationType): boolean => {
    const maxMembers = entitlement.limits.maxMembers;
    const maxPartners = entitlement.limits.maxPartners;

    if (relationType === 'partner' && maxPartners === 0) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Fitur Partner/Tim memerlukan paket berbayar (Paket Starter tidak dapat mengundang partner). Aktifkan ${nextPlan.name} untuk mengundang partner.`,
        nextTier,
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
        `Batas ${maxMembers} Anggota pada ${activePlanDef.name} tercapai. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        nextTier,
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
        maxPartners === 0
          ? `Fitur Partner/Tim memerlukan paket berbayar (Paket Starter tidak dapat mengundang partner). Aktifkan ${nextPlan.name} untuk mengundang partner.`
          : `Batas ${maxPartners} Partner/Tim pada ${activePlanDef.name} tercapai. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        nextTier,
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
    try {
      await navigator.clipboard.writeText(info.accountNumber);
      setCopiedPaymentUid(uid);
      window.setTimeout(() => setCopiedPaymentUid(null), 2000);
    } catch {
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
          ? `Fitur Partner/Tim memerlukan paket berbayar (${activePlanDef.name} starter tidak dapat mengundang partner). Aktifkan ${nextPlan.name} untuk menjadikan partner.`
          : `Batas ${maxPartners} Partner/Tim pada ${activePlanDef.name} tercapai. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        nextTier,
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
    { id: 'pembayaran', label: 'Pembayaran', icon: CreditCard },
    {
      id: 'tim',
      label: 'Tim & Undangan',
      icon: Users,
      badge: incomingInvites.length > 0 ? incomingInvites.length : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Page Header */}
      <div className="pb-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Akun
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Kelola profil, keamanan akses, metode pembayaran, dan jaringan tim Anda.
        </p>
      </div>

      {/* Security Warning Banner (only if browser-local account is unsecured) */}
      {!isAccountSecured && (
        <div className="p-4 sm:p-5 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-amber-950">
                Akun ini baru tersimpan di browser Anda
              </h2>
              <p className="text-xs text-amber-800 leading-relaxed">
                Buat password atau kaitkan akun Google agar data formulir dan penghasilan Anda tetap aman saat pindah perangkat.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={scrollToSecuritySection}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Buat Password
            </button>
            <button
              type="button"
              disabled={linkingGoogle || authBusy}
              onClick={() => void handleLinkGoogle()}
              className="px-3.5 py-2 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100/70 border border-amber-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              Kaitkan Google
            </button>
          </div>
        </div>
      )}

      {/* 2 & 3. Top Overview Grid: Profile Identity + Membership / Pass */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Profile Overview */}
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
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
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4 text-xs text-slate-500 flex-wrap">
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
            <span className="tabular-nums">
              {myConnections.length} Anggota · {socialAccounts.length} Media Sosial
            </span>
          </div>
        </section>

        {/* Membership / Pass Overview */}
        <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    entitlement.effectiveTier === 'agency'
                      ? 'bg-slate-900 border-slate-800'
                      : entitlement.effectiveTier === 'pic'
                        ? 'bg-emerald-50 border-emerald-200'
                        : entitlement.effectiveTier === 'creator'
                          ? 'bg-brand-50 border-brand-200'
                          : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <TierBadgeIcon tier={entitlement.effectiveTier} className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {activePlanDef.name}
                    </h3>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-md ${passStatusMeta.tone}`}
                    >
                      {passStatusMeta.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {passStatusMeta.detail}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Kuota Formulir</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {maxFormsTotal === null
                    ? `${entitlement.formsCreatedTotal} (Unlimited)`
                    : `${entitlement.formsCreatedTotal} / ${maxFormsTotal}`}
                </span>
              </div>
              {formQuotaPercent !== null && (
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      formQuotaPercent >= 100
                        ? 'bg-amber-500'
                        : 'bg-brand-600'
                    }`}
                    style={{ width: `${Math.max(4, formQuotaPercent)}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {!entitlement.isPermanent && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => openUpgradeModal()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  {entitlement.isActivePass ? 'Perpanjang / Upgrade' : 'Aktifkan Pass'}
                </span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      </div>

      {/* 4. Account Settings Navigation (Horizontal Tabs) */}
      <div
        role="tablist"
        aria-label="Pengaturan Akun"
        className="flex items-center gap-6 border-b border-slate-200 overflow-x-auto"
      >
        {settingsTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`account-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`account-panel-${tab.id}`}
              onClick={() => setSettingsTab(tab.id)}
              className={`inline-flex items-center gap-2 pb-3 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-brand-600 text-brand-700 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="px-1.5 py-0.5 text-xs font-mono font-semibold text-brand-700 bg-brand-50 border border-brand-200 rounded-md tabular-nums">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 5. TAB PROFIL */}
      {settingsTab === 'profil' && (
        <div
          id="account-panel-profil"
          role="tabpanel"
          aria-labelledby="account-tab-profil"
          className="space-y-6"
        >
          {/* Detail Profil */}
          <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Detail Profil
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Informasi identitas dan kontak yang digunakan pada akun Anda.
                </p>
              </div>
              {!editingProfile && (
                <button
                  type="button"
                  onClick={openEditProfile}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Ubah Profil
                </button>
              )}
            </div>

            {!editingProfile ? (
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500">
                      Nama Tampilan
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 truncate">
                      {profile.name}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500">
                      Username
                    </dt>
                    <dd className="mt-1 text-sm font-mono text-slate-900 truncate">
                      @{profile.username}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <span>Email</span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-normal text-slate-400">
                        <Lock className="w-3 h-3" />
                        Privat
                      </span>
                    </dt>
                    <dd
                      className={`mt-1 text-sm truncate ${
                        profile.email ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {profile.email || 'Belum diisi'}
                    </dd>
                  </div>
                </dl>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      Tautan Profil
                    </p>
                    <p className="text-xs font-mono text-slate-700 truncate">
                      {buildShareUrl(`/u/${profile.username}`)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          'profile-url',
                          buildShareUrl(`/u/${profile.username}`),
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      {copiedContactKey === 'profile-url' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Salin
                        </>
                      )}
                    </button>
                    <Link
                      to={`/u/${profile.username}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors"
                    >
                      <span>Lihat Profil</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="pt-4 border-t border-slate-100 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="account-display-name"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Nama Tampilan
                    </label>
                    <input
                      id="account-display-name"
                      type="text"
                      required
                      minLength={USER_NAME_MIN_LENGTH}
                      maxLength={USER_NAME_MAX_LENGTH}
                      value={nameInput}
                      onChange={(e) => {
                        setNameInput(e.target.value);
                        if (profileFeedback) setProfileFeedback(null);
                      }}
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="account-username"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Username
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 select-none">
                        @
                      </span>
                      <input
                        id="account-username"
                        type="text"
                        required
                        minLength={USERNAME_MIN_LENGTH}
                        maxLength={USERNAME_MAX_LENGTH}
                        value={accountUsernameInput}
                        onChange={(e) => {
                          setAccountUsernameInput(e.target.value.replace(/^@+/, ''));
                          if (profileFeedback) setProfileFeedback(null);
                        }}
                        className="w-full pl-8 pr-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="account-email"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Email (Privat · Opsional)
                    </label>
                    <input
                      id="account-email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (profileFeedback) setProfileFeedback(null);
                      }}
                      placeholder="nama@email.com"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingProfile || isProfileUnchanged}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                    Simpan Profil
                  </button>
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={cancelEditProfile}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {profileFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{profileFeedback.message}</span>
              </div>
            )}
          </section>

          {/* Informasi Kontak: WhatsApp & Telegram */}
          <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-semibold text-slate-900">
                    Informasi Kontak
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                    {profile.contactVisibility === 'private' ? (
                      <>
                        <Lock className="w-3 h-3" />
                        Privat
                      </>
                    ) : profile.contactVisibility === 'public' ? (
                      <>
                        <Globe className="w-3 h-3" />
                        Publik
                      </>
                    ) : (
                      <>
                        <Users className="w-3 h-3" />
                        Tim Terhubung
                      </>
                    )}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tambahkan nomor WhatsApp dan username Telegram untuk memudahkan komunikasi dengan tim atau klien.
                </p>
              </div>
              {!editingContact && (
                <button
                  type="button"
                  onClick={openEditContact}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Ubah Kontak
                </button>
              )}
            </div>

            {!editingContact ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      WhatsApp
                    </dt>
                    <dd className="mt-1 text-sm font-semibold truncate">
                      {profile.whatsapp ? (
                        buildWhatsappUrl(profile.whatsapp) ? (
                          <a
                            href={buildWhatsappUrl(profile.whatsapp)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                          >
                            <span>{profile.whatsapp}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-slate-900">{profile.whatsapp}</span>
                        )
                      ) : (
                        <span className="font-normal text-slate-400">Belum diisi</span>
                      )}
                    </dd>
                  </div>
                  {profile.whatsapp && (
                    <button
                      type="button"
                      onClick={() => void handleCopyText('my-wa', profile.whatsapp)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                      title="Salin nomor WhatsApp"
                    >
                      {copiedContactKey === 'my-wa' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      Telegram
                    </dt>
                    <dd className="mt-1 text-sm font-semibold truncate">
                      {profile.telegram ? (
                        buildTelegramUrl(profile.telegram) ? (
                          <a
                            href={buildTelegramUrl(profile.telegram)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                          >
                            <span>@{profile.telegram}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-slate-900">@{profile.telegram}</span>
                        )
                      ) : (
                        <span className="font-normal text-slate-400">Belum diisi</span>
                      )}
                    </dd>
                  </div>
                  {profile.telegram && (
                    <button
                      type="button"
                      onClick={() => void handleCopyText('my-tg', `@${profile.telegram}`)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                      title="Salin username Telegram"
                    >
                      {copiedContactKey === 'my-tg' ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </dl>
            ) : (
              <form
                onSubmit={(e) => void handleSaveContact(e)}
                className="pt-4 border-t border-slate-100 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="account-whatsapp"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      WhatsApp
                    </label>
                    <input
                      id="account-whatsapp"
                      type="text"
                      maxLength={WHATSAPP_MAX_LENGTH}
                      value={whatsappInput}
                      onChange={(e) => {
                        setWhatsappInput(e.target.value);
                        if (contactFeedback) setContactFeedback(null);
                      }}
                      placeholder="081234567890 atau +6281234567890"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="account-telegram"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Telegram
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 select-none">
                        @
                      </span>
                      <input
                        id="account-telegram"
                        type="text"
                        maxLength={TELEGRAM_MAX_LENGTH}
                        value={telegramInput}
                        onChange={(e) => {
                          setTelegramInput(e.target.value.replace(/^@+/, ''));
                          if (contactFeedback) setContactFeedback(null);
                        }}
                        placeholder="username_telegram"
                        className="w-full pl-8 pr-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingContact}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingContact && <Loader2 className="w-4 h-4 animate-spin" />}
                    Simpan Kontak
                  </button>
                  <button
                    type="button"
                    disabled={savingContact}
                    onClick={cancelEditContact}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}

            {contactFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{contactFeedback.message}</span>
              </div>
            )}
          </section>

          {/* Privasi & Visibilitas Informasi */}
          <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Privasi &amp; Visibilitas Informasi
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Atur siapa yang dapat melihat info kontak, payment, dan profil Anda.
                </p>
              </div>
              {((profile.contactVisibility ?? 'team') !== 'private' ||
                (profile.paymentVisibility ?? 'team') !== 'private' ||
                (profile.otherInfoVisibility ?? 'team') !== 'private') && (
                <button
                  type="button"
                  disabled={savingVisibilityField !== null}
                  onClick={() => void handleMakeAllPrivate()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50"
                >
                  {savingVisibilityField === 'all' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  Privatkan Semua
                </button>
              )}
            </div>

            {visibilityFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{visibilityFeedback.message}</span>
              </div>
            )}

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {(
                [
                  {
                    field: 'contact' as const,
                    title: 'Info Kontak (WhatsApp & Telegram)',
                    ariaLabel: 'Visibilitas info kontak',
                    value: profile.contactVisibility ?? 'team',
                    descriptions: {
                      private: 'Hanya dapat dilihat oleh Anda sendiri.',
                      team: 'Hanya dapat dilihat oleh pengguna atau tim yang terhubung.',
                      public: 'Dapat dilihat oleh siapa pun melalui tautan profil.',
                    },
                  },
                  {
                    field: 'payment' as const,
                    title: 'Info Payment',
                    ariaLabel: 'Visibilitas info payment',
                    value: profile.paymentVisibility ?? 'team',
                    descriptions: {
                      private: 'Hanya dapat dilihat oleh Anda sendiri.',
                      team: 'Hanya dapat dilihat oleh pengguna atau tim yang terhubung.',
                      public:
                        'Dapat dilihat secara publik pada tautan profil (nama pemilik disamarkan).',
                    },
                  },
                  {
                    field: 'otherInfo' as const,
                    title: 'Info Lainnya (Tanggal Bergabung & Media Sosial)',
                    ariaLabel: 'Visibilitas info lainnya',
                    value: profile.otherInfoVisibility ?? 'team',
                    descriptions: {
                      private:
                        'Hanya dapat dilihat oleh Anda sendiri. Jika semua privat, profil publik ikut dikunci.',
                      team: 'Hanya dapat dilihat oleh pengguna atau tim yang terhubung.',
                      public: 'Dapat dilihat oleh siapa pun melalui tautan profil.',
                    },
                  },
                ] as const
              ).map((item) => {
                const isBusy =
                  savingVisibilityField === item.field ||
                  savingVisibilityField === 'all';
                return (
                  <div
                    key={item.field}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.descriptions[item.value]}
                      </p>
                    </div>

                    <div
                      role="group"
                      aria-label={item.ariaLabel}
                      className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-xl shrink-0 self-start sm:self-center"
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleChangeVisibility(item.field, 'private')
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          item.value === 'private'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Privat
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleChangeVisibility(item.field, 'team')
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          item.value === 'team'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        Tim
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleChangeVisibility(item.field, 'public')
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                          item.value === 'public'
                            ? 'bg-white text-brand-700 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        Publik
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Email &amp; Akun Gmail
                  </p>
                  <p className="text-xs text-slate-500">
                    Selalu disembunyikan dan tidak dapat dilihat oleh siapa pun.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl shrink-0 self-start sm:self-center">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  Privat
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 5b. TAB MEDIA SOSIAL */}
      {settingsTab === 'sosial' && (
        <div
          id="account-panel-sosial"
          role="tabpanel"
          aria-labelledby="account-tab-sosial"
          className="space-y-6"
        >
          {/* Media Sosial */}
          <section
            id="sosial"
            ref={socialSectionRef}
            className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden scroll-mt-6"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                  <Share2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Akun Media Sosial
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Simpan akun berdasarkan platform agar cepat dipilih saat mengisi formulir.
                  </p>
                </div>
              </div>
            </div>

            {socialFeedback && (
              <div className="px-6 pt-4">
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{socialFeedback.message}</span>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {SOCIAL_PLATFORMS.map((platform) => {
                const platformAccounts = socialAccounts.filter(
                  (acc) => acc.platform === platform,
                );
                const isFormOpenHere =
                  socialFormMode !== 'closed' && activeSocialPlatform === platform;

                return (
                  <div key={platform} className="px-6 py-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {platform}
                        </h3>
                        {platformAccounts.length > 0 && (
                          <span className="text-xs text-slate-500 tabular-nums">
                            ({platformAccounts.length})
                          </span>
                        )}
                      </div>

                      {!isFormOpenHere && (
                        <button
                          type="button"
                          onClick={() => openAddSocialForm(platform)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Tambah
                        </button>
                      )}
                    </div>

                    {platformAccounts.length > 0 && (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                        {platformAccounts.map((acc) => (
                          <div
                            key={acc.id}
                            className="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/60 transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-slate-900">
                                  @{acc.username}
                                </span>
                                {acc.followersCount !== null &&
                                  acc.followersCount !== undefined && (
                                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                                      · {formatFollowersCount(acc.followersCount)} followers
                                    </span>
                                  )}
                              </div>
                              {acc.accountUrl && (
                                <a
                                  href={acc.accountUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-0.5 text-xs text-brand-600 hover:underline truncate block"
                                >
                                  {acc.accountUrl}
                                </a>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={savingSocial}
                                onClick={() => openEditSocialForm(acc)}
                                aria-label={`Ubah ${acc.username}`}
                                title="Ubah"
                                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={savingSocial}
                                onClick={() => void handleDeleteSocialAccount(acc.id)}
                                aria-label={`Hapus ${acc.username}`}
                                title="Hapus"
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {isFormOpenHere && (
                      <form
                        onSubmit={handleSaveSocial}
                        className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor={`social-username-${platform}`}
                              className="block text-xs font-medium text-slate-700 mb-1.5"
                            >
                              Username
                            </label>
                            <input
                              id={`social-username-${platform}`}
                              type="text"
                              required
                              maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                              value={usernameInput}
                              onChange={(e) => handleSocialUsernameChange(e.target.value)}
                              placeholder="namapengguna"
                              className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`social-followers-${platform}`}
                              className="block text-xs font-medium text-slate-700 mb-1.5"
                            >
                              Jumlah Followers (Opsional)
                            </label>
                            <input
                              id={`social-followers-${platform}`}
                              type="number"
                              min={0}
                              step={1}
                              value={followersInput}
                              onChange={(e) => {
                                setFollowersInput(e.target.value);
                                if (socialFeedback) setSocialFeedback(null);
                              }}
                              placeholder="Contoh: 15000"
                              className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500 tabular-nums"
                            />
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`social-url-${platform}`}
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Link Akun
                          </label>
                          <input
                            id={`social-url-${platform}`}
                            type="url"
                            maxLength={SOCIAL_URL_MAX_LENGTH}
                            value={urlInput}
                            onChange={(e) => {
                              const nextUrl = e.target.value;
                              setUrlInput(nextUrl);
                              setUrlManuallyEdited(nextUrl.trim().length > 0);
                              if (socialFeedback) setSocialFeedback(null);
                            }}
                            placeholder={
                              buildSocialAccountUrl(platform, 'username') || 'https://...'
                            }
                            className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                          />
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={savingSocial}
                            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {savingSocial && <Loader2 className="w-4 h-4 animate-spin" />}
                            {socialFormMode === 'edit' ? 'Perbarui' : 'Simpan'}
                          </button>

                          <button
                            type="button"
                            disabled={savingSocial}
                            onClick={closeSocialForm}
                            className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 6. TAB KEAMANAN */}
      {settingsTab === 'keamanan' && (
        <div
          id="account-panel-keamanan"
          role="tabpanel"
          aria-labelledby="account-tab-keamanan"
          className="space-y-6"
        >
          <section
            id="keamanan"
            ref={securitySectionRef}
            className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden scroll-mt-6"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Keamanan &amp; Akses Akun
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Gunakan password atau akun Google untuk masuk kembali dari perangkat lain.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {/* Google Linking */}
              <div className="p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        Akun Google
                      </p>
                      {profile.hasGoogleLinked && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          Terhubung
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {profile.hasGoogleLinked
                        ? profile.googleEmail || profile.email
                        : 'Belum dikaitkan. Kaitkan agar bisa masuk 1-klik dengan Google tanpa kehilangan data.'}
                    </p>
                    <p className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Akun Gmail dan email Anda tidak dapat dilihat oleh siapa pun.</span>
                    </p>
                  </div>

                  {!profile.hasGoogleLinked && (
                    <button
                      type="button"
                      disabled={linkingGoogle || authBusy}
                      onClick={() => void handleLinkGoogle()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center disabled:opacity-60"
                    >
                      {linkingGoogle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Kaitkan Akun Google
                    </button>
                  )}
                </div>

                {securityFeedback && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{securityFeedback.message}</span>
                  </div>
                )}
              </div>

              {/* Password Management */}
              <div className="p-6 space-y-4">
                {!editingPassword ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                        <p className="text-sm font-semibold text-slate-900">
                          Password Akun
                        </p>
                      </div>
                      <p className="text-xs text-slate-500">
                        {profile.hasPassword ? (
                          <>
                            <span className="font-mono tracking-wider text-slate-800">
                              ••••••••••••
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>Password aktif untuk login dari perangkat lain</span>
                          </>
                        ) : (
                          'Belum dibuat. Tambahkan password agar bisa masuk dari perangkat lain menggunakan @username.'
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={openEditPassword}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      {profile.hasPassword ? (
                        <>
                          <Pencil className="w-3.5 h-3.5" />
                          Ubah Password
                        </>
                      ) : (
                        'Buat Password'
                      )}
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => void handleSavePassword(e)}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-slate-500" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          {profile.hasPassword ? 'Ubah Password' : 'Buat Password Akun'}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowAccountPasswords((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {showAccountPasswords ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Sembunyikan
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Tampilkan
                          </>
                        )}
                      </button>
                    </div>

                    <div
                      className={`grid grid-cols-1 gap-4 ${
                        profile.hasPassword ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                      }`}
                    >
                      {profile.hasPassword && (
                        <div>
                          <label
                            htmlFor="account-current-password"
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Password Saat Ini
                          </label>
                          <input
                            id="account-current-password"
                            type={showAccountPasswords ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={currentPasswordInput}
                            onChange={(e) => {
                              setCurrentPasswordInput(e.target.value);
                              if (passwordFeedback) setPasswordFeedback(null);
                            }}
                            placeholder="Password saat ini"
                            className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="account-new-password"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Password Baru
                        </label>
                        <input
                          ref={newPasswordInputRef}
                          id="account-new-password"
                          type={showAccountPasswords ? 'text' : 'password'}
                          required
                          minLength={PASSWORD_MIN_LENGTH}
                          maxLength={PASSWORD_MAX_LENGTH}
                          autoComplete="new-password"
                          value={newPasswordInput}
                          onChange={(e) => {
                            setNewPasswordInput(e.target.value);
                            if (passwordFeedback) setPasswordFeedback(null);
                          }}
                          placeholder="Minimal 8 karakter"
                          className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="account-confirm-password"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Konfirmasi Password
                        </label>
                        <input
                          id="account-confirm-password"
                          type={showAccountPasswords ? 'text' : 'password'}
                          required
                          minLength={PASSWORD_MIN_LENGTH}
                          maxLength={PASSWORD_MAX_LENGTH}
                          autoComplete="new-password"
                          value={confirmPasswordInput}
                          onChange={(e) => {
                            setConfirmPasswordInput(e.target.value);
                            if (passwordFeedback) setPasswordFeedback(null);
                          }}
                          placeholder="Ulangi password baru"
                          className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingPassword}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {savingPassword && <Loader2 className="w-4 h-4 animate-spin" />}
                        {profile.hasPassword ? 'Simpan Password' : 'Buat Password'}
                      </button>
                      <button
                        type="button"
                        disabled={savingPassword}
                        onClick={cancelEditPassword}
                        className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {passwordFeedback && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{passwordFeedback.message}</span>
                  </div>
                )}
              </div>
            </div>
          </section>



          {/* Admin Maintenance Control (only visible for forbuzzers@gmail.com) */}
          {isMaintenanceAdmin && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Pemeliharaan Sistem
                    </h2>
                    <p className="text-xs text-slate-500">
                      {maintenancePhase === 'locked'
                        ? 'Sistem terkunci. Hanya akun admin ini yang dapat mengakses.'
                        : maintenancePhase === 'countdown' &&
                            maintenanceRemainingSeconds !== null
                          ? `Hitung mundur berjalan (${formatCountdownMmSs(maintenanceRemainingSeconds)}).`
                          : 'Status normal. Semua pengguna dapat beraktivitas.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 self-start sm:self-center ${
                    maintenancePhase === 'locked'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : maintenancePhase === 'countdown'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {maintenancePhase === 'locked'
                    ? 'Terkunci'
                    : maintenancePhase === 'countdown' &&
                        maintenanceRemainingSeconds !== null
                      ? `Countdown ${formatCountdownMmSs(maintenanceRemainingSeconds)}`
                      : 'Normal'}
                </span>
              </div>

              <div>
                <label
                  htmlFor="maintenance-message-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Pesan Pemberitahuan
                </label>
                <input
                  id="maintenance-message-input"
                  type="text"
                  maxLength={280}
                  value={maintenanceMessageInput}
                  onChange={(e) => setMaintenanceMessageInput(e.target.value)}
                  placeholder="Pembaruan sistem sedang dipersiapkan. Mohon selesaikan aktivitas Anda."
                  className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {maintenancePhase === 'normal' && (
                  <>
                    <button
                      type="button"
                      disabled={maintenanceBusy}
                      onClick={() => void handleMaintenanceAction('start_countdown')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-500 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                    >
                      Mulai Countdown 15 Menit
                    </button>
                    <button
                      type="button"
                      disabled={maintenanceBusy}
                      onClick={() => void handleMaintenanceAction('lock_now')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                    >
                      Kunci Sekarang
                    </button>
                  </>
                )}

                {maintenancePhase === 'countdown' && (
                  <>
                    <button
                      type="button"
                      disabled={maintenanceBusy}
                      onClick={() => void handleMaintenanceAction('lock_now')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                    >
                      Kunci Sekarang
                    </button>
                    <button
                      type="button"
                      disabled={maintenanceBusy}
                      onClick={() => void handleMaintenanceAction('disable')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                    >
                      Batalkan
                    </button>
                  </>
                )}

                {maintenancePhase === 'locked' && (
                  <button
                    type="button"
                    disabled={maintenanceBusy}
                    onClick={() => void handleMaintenanceAction('disable')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
                  >
                    Buka Kunci Sistem
                  </button>
                )}
              </div>

              {maintenanceError && (
                <p className="text-xs text-red-600">{maintenanceError}</p>
              )}
            </section>
          )}

          {/* Admin Storage Monitor (only visible for alert recipient account) */}
          {isStorageAlertAdmin && (
            <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Pemantauan Penyimpanan
                    </h2>
                    <p className="text-xs text-slate-500">
                      Notifikasi otomatis dikirim ke akun ini saat pemakaian mencapai 75%, 90%, atau 95%.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRecheckStorage()}
                  disabled={storageLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${storageLoading ? 'animate-spin' : ''}`}
                  />
                  Periksa
                </button>
              </div>

              {storageError && (
                <p className="text-xs text-red-600">{storageError}</p>
              )}

              {storageStatus && (() => {
                const formatSize = (bytes: number) => {
                  if (bytes <= 0) return '0 B';
                  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
                  let val = bytes;
                  let idx = 0;
                  while (val >= 1024 && idx < units.length - 1) {
                    val /= 1024;
                    idx += 1;
                  }
                  return `${val >= 10 || idx === 0 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
                };

                const barClass = (pct: number | null) => {
                  if (pct === null) return 'bg-slate-300';
                  if (pct >= 90) return 'bg-red-600';
                  if (pct >= 75) return 'bg-amber-500';
                  return 'bg-brand-600';
                };

                const sqlPct = storageStatus.sql.usedPercent;
                const cldCredits = storageStatus.cloudinary.credits;
                const cldStorage = storageStatus.cloudinary.storage;

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 border border-slate-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">Database SQL</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {sqlPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barClass(sqlPct)}`}
                          style={{ width: `${Math.min(100, Math.max(2, sqlPct))}%` }}
                        />
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {storageStatus.sql.error
                          ? storageStatus.sql.error
                          : `${formatSize(storageStatus.sql.usedBytes)} / ${formatSize(storageStatus.sql.limitBytes)}`}
                      </p>
                    </div>

                    <div className="p-4 border border-slate-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          Cloudinary
                          {storageStatus.cloudinary.plan
                            ? ` (${storageStatus.cloudinary.plan})`
                            : ''}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {cldCredits?.usedPercent !== null &&
                          cldCredits?.usedPercent !== undefined
                            ? `${cldCredits.usedPercent}%`
                            : cldStorage?.usedPercent !== null &&
                                cldStorage?.usedPercent !== undefined
                              ? `${cldStorage.usedPercent}%`
                              : '—'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barClass(
                            cldCredits?.usedPercent ?? cldStorage?.usedPercent ?? null,
                          )}`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(
                                2,
                                cldCredits?.usedPercent ?? cldStorage?.usedPercent ?? 0,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {storageStatus.cloudinary.error
                          ? storageStatus.cloudinary.error
                          : !storageStatus.cloudinary.configured
                            ? 'Belum dikonfigurasi'
                            : cldCredits && cldCredits.limit !== null
                              ? `Kredit ${cldCredits.usage}/${cldCredits.limit} · File ${formatSize(cldStorage?.usage ?? 0)}`
                              : `File ${formatSize(cldStorage?.usage ?? 0)}`}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {/* 7. TAB PEMBAYARAN */}
      {settingsTab === 'pembayaran' && (
        <div
          id="account-panel-pembayaran"
          role="tabpanel"
          aria-labelledby="account-tab-pembayaran"
          className="space-y-6"
        >
          <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-brand-600 flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Informasi Payment
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {profile.paymentVisibility === 'private'
                      ? 'Pilih satu metode utama. Saat ini info payment Anda bersifat Privat.'
                      : profile.paymentVisibility === 'public'
                        ? 'Pilih satu metode utama. Saat ini info payment Anda dapat dilihat secara Publik (nama pemilik disamarkan).'
                        : 'Pilih satu metode utama yang ditampilkan kepada pengguna/tim yang terhubung setelah undangan bergabung disetujui.'}
                  </p>
                </div>
              </div>

              {isAccountSecured && paymentMethods.length > 0 && paymentFormMode === 'closed' && (
                <button
                  type="button"
                  onClick={openAddPaymentForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Payment
                </button>
              )}
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  Siapa yang dapat melihat Info Payment Anda?
                </p>
                <p className="text-xs text-slate-500">
                  {profile.paymentVisibility === 'private'
                    ? 'Privat — hanya Anda sendiri yang dapat melihatnya.'
                    : profile.paymentVisibility === 'public'
                      ? 'Publik — siapa pun yang membuka tautan profil Anda dapat melihat metode payment utama.'
                      : 'Tim Terhubung — hanya pengguna atau tim yang terhubung yang dapat melihatnya.'}
                </p>
              </div>
              <div
                role="group"
                aria-label="Visibilitas info payment"
                className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-xl shrink-0 self-start sm:self-center"
              >
                <button
                  type="button"
                  disabled={savingVisibilityField !== null}
                  onClick={() => void handleChangeVisibility('payment', 'private')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    profile.paymentVisibility === 'private'
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Privat
                </button>
                <button
                  type="button"
                  disabled={savingVisibilityField !== null}
                  onClick={() => void handleChangeVisibility('payment', 'team')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    (profile.paymentVisibility ?? 'team') === 'team'
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Tim
                </button>
                <button
                  type="button"
                  disabled={savingVisibilityField !== null}
                  onClick={() => void handleChangeVisibility('payment', 'public')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    profile.paymentVisibility === 'public'
                      ? 'bg-brand-600 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Publik
                </button>
              </div>
            </div>

            {/* Saved Payment Methods List */}
            {paymentMethods.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {paymentMethods.map((method) => {
                  const isSelected = activePaymentId === method.id;
                  const isSelecting = selectingPaymentId === method.id;

                  return (
                    <div
                      key={method.id}
                      className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                        isSelected ? 'bg-brand-50/40' : 'bg-white hover:bg-slate-50/60'
                      }`}
                    >
                      <label className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="radio"
                          name="active-payment-method"
                          checked={isSelected}
                          disabled={Boolean(selectingPaymentId)}
                          onChange={() => void handleSelectDisplayedPayment(method)}
                          className="text-brand-600 focus:ring-brand-600 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900">
                              {method.providerName}
                            </span>
                            <span className="text-sm font-mono tabular-nums text-slate-700">
                              {method.accountNumber}
                            </span>
                            {isSelected && (
                              <span className="text-xs font-semibold text-brand-700">
                                · Utama
                              </span>
                            )}
                            {isSelecting && (
                              <Loader2 className="w-3.5 h-3.5 text-brand-600 animate-spin" />
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">
                            a.n. {maskAccountHolder(method.accountHolder)}
                          </p>
                        </div>
                      </label>

                      <div className="flex items-center gap-1 shrink-0">
                        {isAccountSecured && (
                          <button
                            type="button"
                            disabled={savingPayment}
                            onClick={() => openEditPaymentForm(method)}
                            aria-label={`Ubah ${method.providerName}`}
                            title="Ubah"
                            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingPayment}
                          onClick={() => void handleDeletePaymentMethod(method)}
                          aria-label={`Hapus ${method.providerName}`}
                          title="Hapus"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Security Gate, Empty Display Row, or Add/Edit Payment Form */}
            {!isAccountSecured ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Buat password atau kaitkan akun Google terlebih dahulu di tab <strong>Keamanan</strong> sebelum menyimpan atau mengubah metode payment.
                </p>
                <button
                  type="button"
                  onClick={scrollToSecuritySection}
                  className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  Amankan Akun
                </button>
              </div>
            ) : paymentFormMode !== 'closed' ? (
              <form
                onSubmit={handleSavePayment}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="payment-provider"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Bank / E-Wallet
                    </label>
                    <input
                      id="payment-provider"
                      type="text"
                      required
                      maxLength={PAYMENT_PROVIDER_MAX_LENGTH}
                      value={providerInput}
                      onChange={(e) => {
                        setProviderInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="BCA, Mandiri, GoPay..."
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="payment-number"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Nomor Rekening / Akun
                    </label>
                    <input
                      id="payment-number"
                      type="text"
                      required
                      maxLength={PAYMENT_NUMBER_MAX_LENGTH}
                      value={numberInput}
                      onChange={(e) => {
                        setNumberInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="1234567890"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="payment-holder"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Atas Nama
                    </label>
                    <input
                      id="payment-holder"
                      type="text"
                      required
                      maxLength={PAYMENT_HOLDER_MAX_LENGTH}
                      value={holderInput}
                      onChange={(e) => {
                        setHolderInput(e.target.value);
                        if (paymentFeedback) setPaymentFeedback(null);
                      }}
                      placeholder="Nama pemilik rekening"
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {savingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                    {paymentFormMode === 'edit' ? 'Perbarui Payment' : 'Simpan Payment'}
                  </button>

                  <button
                    type="button"
                    disabled={savingPayment}
                    onClick={closePaymentForm}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </form>
            ) : paymentMethods.length === 0 ? (
              !paymentMethodsLoaded ? (
                <div className="space-y-3">
                  <div className="h-16 bg-slate-50 border border-slate-200 rounded-xl animate-pulse" />
                </div>
              ) : (
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      Belum ada informasi payment tersimpan
                    </p>
                    <p className="text-xs text-slate-500">
                      Tambahkan rekening bank atau e-wallet untuk menerima pencairan fee.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddPaymentForm}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Payment
                  </button>
                </div>
              )
            ) : null}

            {paymentFeedback && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl border text-sm bg-red-50 border-red-200 text-red-700"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{paymentFeedback.message}</span>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 8. TAB TIM & UNDANGAN */}
      {settingsTab === 'tim' && (
        <div
          id="account-panel-tim"
          role="tabpanel"
          aria-labelledby="account-tab-tim"
          className="space-y-6"
        >
          <section className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-6 pt-5 pb-0 border-b border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Tim &amp; Undangan
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {isCreator
                      ? 'Kelola Anggota dan Partner/Tim Anda, atau terima undangan dari Kreator lain.'
                      : `Undang hingga ${entitlement.limits.maxMembers ?? 10} Anggota, atau terima undangan sebagai Anggota maupun Partner/Tim.`}
                  </p>
                </div>
              </div>

              <div role="tablist" className="flex items-center gap-4 overflow-x-auto">
                {canManageTeamSection && (
                  <>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'member'}
                      onClick={() => {
                        setActiveTab('member');
                        setInviteFeedback(null);
                        setTeamActionError(null);
                        closeConnectionDetail();
                      }}
                      className={`pb-3 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        activeTab === 'member'
                          ? 'border-brand-600 text-brand-700 font-semibold'
                          : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
                      }`}
                    >
                      Anggota ({myConnections.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'partner'}
                      onClick={() => {
                        setActiveTab('partner');
                        setInviteFeedback(null);
                        setTeamActionError(null);
                        closeConnectionDetail();
                      }}
                      className={`pb-3 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        activeTab === 'partner'
                          ? 'border-brand-600 text-brand-700 font-semibold'
                          : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
                      }`}
                    >
                      Partner/Tim ({partnerConnections.length})
                    </button>
                  </>
                )}

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'incoming'}
                  onClick={() => {
                    setActiveTab('incoming');
                    setTeamActionError(null);
                  }}
                  className={`pb-3 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'incoming'
                      ? 'border-brand-600 text-brand-700 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
                  }`}
                >
                  Undangan Masuk
                  {incomingInvites.length > 0 && ` (${incomingInvites.length})`}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'joined'}
                  onClick={() => {
                    setActiveTab('joined');
                    setTeamActionError(null);
                  }}
                  className={`pb-3 text-sm border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'joined'
                      ? 'border-brand-600 text-brand-700 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-900 font-medium'
                  }`}
                >
                  Terhubung ({joinedConnections.length})
                </button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {teamActionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{teamActionError}</span>
                </div>
              )}

              {/* Creator Invite Form & List */}
              {canManageTeamSection && (activeTab === 'member' || activeTab === 'partner') && (
                <>
                  {activeTab === 'partner' && entitlement.limits.maxPartners === 0 ? (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-600">
                        Mengundang Partner/Tim memerlukan PIC Pass, Kreator Pass, atau Agensi Pass aktif. Pada paket Starter, Anda tetap dapat mengundang hingga {entitlement.limits.maxMembers ?? 10} Anggota di tab Anggota.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openUpgradeModal(
                            'Undang Partner/Tim memerlukan PIC Pass, Kreator Pass, atau Agensi Pass aktif.',
                            'pic',
                          )
                        }
                        className="px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
                      >
                        Aktifkan Pass
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleCreateInvite}
                      className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            {activeTab === 'partner'
                              ? 'Undang Partner / Tim Baru'
                              : 'Undang Anggota Baru'}
                          </span>
                          {activeTab === 'member' &&
                            entitlement.limits.maxMembers !== null && (
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                · {memberOnlyConnections.length}/{entitlement.limits.maxMembers} Anggota
                              </span>
                            )}
                          {activeTab === 'partner' &&
                            entitlement.limits.maxPartners !== null && (
                              <span className="text-[11px] text-slate-500 tabular-nums">
                                · {partnerConnections.length}/{entitlement.limits.maxPartners} Partner
                              </span>
                            )}
                        </div>

                        <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg self-start">
                          <button
                            type="button"
                            onClick={() => {
                              setInviteMode('email');
                              setInviteFeedback(null);
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              inviteMode === 'email'
                                ? 'bg-brand-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Email / Username
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInviteMode('link');
                              setInviteFeedback(null);
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              inviteMode === 'link'
                                ? 'bg-brand-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Tautan Undangan
                          </button>
                        </div>
                      </div>

                      {inviteMode === 'email' ? (
                        <>
                          <input
                            type="text"
                            required
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="nama@email.com atau @username"
                            aria-label="Email atau username tujuan"
                            className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                          />

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs text-slate-500">
                              {activeTab === 'partner'
                                ? 'Masukkan email akun atau @username tujuan. Undangan dikirim ke notifikasi target.'
                                : 'Khusus pengguna non-Kreator. Masukkan email atau @username tujuan; undangan dikirim ke notifikasi target.'}
                            </span>

                            <button
                              type="submit"
                              disabled={inviting}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {inviting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserPlus className="w-3.5 h-3.5" />
                              )}
                              Kirim Undangan
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="space-y-3 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-2 text-xs">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  activeLinkInvite?.status === 'pending'
                                    ? 'bg-emerald-500'
                                    : 'bg-slate-300'
                                }`}
                              />
                              <span className="font-medium text-slate-700">
                                {!activeLinkInvite
                                  ? 'Tautan belum diaktifkan'
                                  : activeLinkInvite.status === 'pending'
                                    ? 'Tautan Aktif'
                                    : 'Tautan Nonaktif'}
                              </span>
                            </div>
                            <span className="text-xs text-slate-500">
                              {activeTab === 'partner'
                                ? 'Satu tautan berlaku untuk undangan Partner/Tim.'
                                : 'Satu tautan berlaku untuk undangan Anggota non-Kreator.'}
                            </span>
                          </div>

                          {activeLinkInvite && (
                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
                              <span
                                className={`flex-1 min-w-0 truncate font-mono text-xs ${
                                  activeLinkInvite.status === 'pending'
                                    ? 'text-slate-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {buildShareUrl(`/invite/${activeLinkInvite.inviteToken}`)}
                              </span>
                              <button
                                type="button"
                                disabled={activeLinkInvite.status !== 'pending'}
                                onClick={() => void handleCopyInviteLink(activeLinkInvite)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg cursor-pointer shrink-0"
                              >
                                {copiedInviteId === activeLinkInvite.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Tersalin
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Salin
                                  </>
                                )}
                              </button>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {activeLinkInvite?.status === 'pending' ? (
                              <button
                                type="button"
                                disabled={linkActionBusy !== null}
                                onClick={() => void handleDisableLinkInvite()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {linkActionBusy === 'disable' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                                Nonaktifkan
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={linkActionBusy !== null}
                                onClick={() => void handleActivateLinkInvite()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {linkActionBusy === 'activate' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Power className="w-3.5 h-3.5" />
                                )}
                                Aktifkan
                              </button>
                            )}

                            {activeLinkInvite && (
                              <button
                                type="button"
                                disabled={linkActionBusy !== null}
                                onClick={() => void handleRegenerateLinkInvite()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                              >
                                {linkActionBusy === 'regenerate' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-3.5 h-3.5" />
                                )}
                                Perbarui
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {inviteFeedback && (
                        <p role="alert" className="text-xs text-red-600">
                          {inviteFeedback.message}
                        </p>
                      )}
                    </form>
                  )}

                  {/* Active Connections List */}
                  {visibleConnections.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5">
                      <p className="text-sm font-medium text-slate-700">
                        {activeTab === 'partner'
                          ? 'Belum ada Partner/Tim yang terhubung'
                          : 'Belum ada Anggota yang terhubung'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {activeTab === 'partner'
                          ? 'Partner/Tim dapat membantu mengelola rekapitulasi dan komponen Pilih Tim.'
                          : 'Anggota yang menerima undangan akan tampil di sini.'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {visibleConnections.map((conn, index) => (
                        <button
                          key={conn.connectionId}
                          type="button"
                          onClick={() => openConnectionDetail(conn.connectionId)}
                          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-xs font-mono font-medium text-slate-400 tabular-nums shrink-0 min-w-[1.5rem]">
                              {index + 1}.
                            </span>
                            <span className="text-sm font-medium text-slate-900 truncate">
                              {conn.memberName || conn.teamName}
                            </span>
                            <AccountRoleBadge accountType={conn.memberAccountType} />
                            {activeTab === 'member' &&
                              conn.relationType === 'partner' && (
                                <span className="text-xs font-medium text-brand-700 shrink-0">
                                  · Partner
                                </span>
                              )}
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Pending Invites */}
                  {pendingSentInvites.length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      <p className="text-xs font-medium text-slate-500">
                        Undangan Aktif ({pendingSentInvites.length})
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                        {pendingSentInvites.map((inv) => (
                          <div
                            key={inv.id}
                            className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {inv.inviteMode === 'email'
                                  ? inv.targetName || inv.targetEmail || 'Undangan Akun'
                                  : 'Tautan Undangan'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {inv.targetUid
                                  ? 'Undangan Akun · Terkirim ke notifikasi & menu Akun'
                                  : 'Undangan Email · Khusus email tujuan'}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleCopyInviteLink(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-lg cursor-pointer"
                              >
                                {copiedInviteId === inv.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Tersalin
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Salin Tautan
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={busyActionId === inv.id}
                                onClick={() => void handleRevokeInvite(inv.id)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                Batalkan
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Incoming Invitations */}
              {activeTab === 'incoming' && (
                <>
                  {incomingError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                    >
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>{incomingError}</span>
                    </div>
                  )}

                  {incomingInvites.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5">
                      <p className="text-sm font-medium text-slate-700">
                        Tidak ada undangan tim yang menunggu konfirmasi
                      </p>
                      {!profileEmail && (
                        <p className="text-xs text-slate-500">
                          Tambahkan email di tab Profil atau kaitkan Google untuk menerima undangan via email.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {incomingInvites.map((inv) => {
                        const blockedAsCreator =
                          inv.relationType === 'member' && isCreatorOrAgency;
                        const ineligibleNote = blockedAsCreator
                          ? 'Khusus pengguna non-Kreator.'
                          : null;
                        const isPartnerUpgrade =
                          inv.relationType === 'partner' &&
                          joinedConnections.some(
                            (c) =>
                              c.inviterId === inv.inviterId &&
                              c.relationType === 'member',
                          );

                        return (
                          <div
                            key={inv.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900">
                                {isPartnerUpgrade
                                  ? `${inv.inviterName} meminta konfirmasi Anda menjadi Partner/Tim`
                                  : `${inv.inviterName} mengundang Anda sebagai ${
                                      inv.relationType === 'partner'
                                        ? 'Partner/Tim'
                                        : 'Anggota'
                                    }`}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {ineligibleNote ??
                                  (isPartnerUpgrade
                                    ? 'Anda akan mendapat akses pada komponen Pilih Tim dan Rekapitulasi.'
                                    : 'Info payment Anda akan terlihat oleh pengundang setelah disetujui.')}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={busyActionId === inv.id}
                                onClick={() => void handleDeclineInvite(inv.id)}
                                className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                disabled={busyActionId === inv.id || Boolean(ineligibleNote)}
                                onClick={() => void handleAcceptInvite(inv)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer"
                              >
                                {busyActionId === inv.id && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                Terima
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {/* Joined Connections */}
              {activeTab === 'joined' && (
                <>
                  {joinedConnections.length === 0 ? (
                    <div className="py-10 text-center space-y-1.5">
                      <p className="text-sm font-medium text-slate-700">
                        Anda belum terhubung dengan Kreator mana pun
                      </p>
                      <p className="text-xs text-slate-500">
                        Undangan yang Anda setujui akan muncul di daftar ini.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {joinedConnections.map((conn) => (
                        <div
                          key={conn.connectionId}
                          className="p-4 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() => openJoinedConnectionDetail(conn.connectionId)}
                            className="min-w-0 flex-1 text-left hover:opacity-80 transition-opacity cursor-pointer"
                          >
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {conn.inviterName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {conn.relationType === 'partner'
                                ? 'Partner/Tim'
                                : 'Anggota Tim'}{' '}
                              · Lihat kontak &amp; profil
                            </p>
                          </button>

                          <button
                            type="button"
                            disabled={busyActionId === conn.connectionId}
                            onClick={() => void handleRemoveConnection(conn.connectionId)}
                            className="px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-xl transition-colors cursor-pointer shrink-0"
                          >
                            Keluar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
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

      {(selectedConnection || selectedJoinedConnection) && (() => {
        const isOwned = Boolean(selectedConnection);
        const conn = (selectedConnection ?? selectedJoinedConnection)!;
        const targetUid = isOwned ? conn.memberId : conn.inviterId;
        const displayName = isOwned
          ? conn.memberName || conn.teamName
          : conn.inviterName;
        const payment =
          inspectedPublicProfile?.payment ??
          (isOwned ? memberPayments[conn.memberId] : null) ??
          null;
        const pendingPartnerInvite =
          isOwned &&
          activeTab === 'member' &&
          conn.relationType === 'member'
            ? pendingPartnerInviteByUid.get(conn.memberId)
            : undefined;
        const canPromote =
          isOwned &&
          isCreator &&
          activeTab === 'member' &&
          conn.relationType === 'member' &&
          !pendingPartnerInvite;
        const canDemote =
          isOwned &&
          isCreator &&
          activeTab === 'partner' &&
          conn.relationType === 'partner' &&
          conn.memberAccountType !== 'creator';

        const waContact = inspectedPublicProfile?.contact?.whatsapp ?? '';
        const tgContact = inspectedPublicProfile?.contact?.telegram ?? '';
        const waContactUrl = waContact ? buildWhatsappUrl(waContact) : '';
        const tgContactUrl = tgContact ? buildTelegramUrl(tgContact) : '';
        const targetUsername =
          inspectedPublicProfile?.username || conn.memberUsername || '';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="connection-detail-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          >
            <div
              className="fixed inset-0"
              onClick={closeConnectionDetail}
              aria-hidden="true"
            />

            <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <h2
                    id="connection-detail-title"
                    className="text-base font-bold text-slate-900 truncate"
                  >
                    {displayName}
                  </h2>
                  <AccountRoleBadge
                    accountType={
                      inspectedPublicProfile?.accountType ??
                      (isOwned ? conn.memberAccountType : 'creator')
                    }
                  />
                  {conn.relationType === 'partner' && (
                    <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-md shrink-0">
                      Partner
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeConnectionDetail}
                  aria-label="Tutup detail"
                  className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 overflow-y-auto space-y-5">
                {modalError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                {/* Info Kontak */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Informasi Kontak
                  </h3>
                  {loadingInspectedProfile ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memuat kontak...</span>
                    </div>
                  ) : inspectedPublicProfile && inspectedPublicProfile.contact === null ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-xs text-slate-600">
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Informasi kontak bersifat privat</span>
                    </div>
                  ) : (
                    <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 shrink-0 flex items-center gap-1.5">
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          WhatsApp
                        </dt>
                        <dd className="font-medium text-slate-900 truncate">
                          {waContact ? (
                            waContactUrl ? (
                              <a
                                href={waContactUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                              >
                                <span>{waContact}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              waContact
                            )
                          ) : (
                            <span className="text-slate-400">Belum diisi</span>
                          )}
                        </dd>
                      </div>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 shrink-0 flex items-center gap-1.5">
                          <Send className="w-3.5 h-3.5 text-sky-600" />
                          Telegram
                        </dt>
                        <dd className="font-medium text-slate-900 truncate">
                          {tgContact ? (
                            tgContactUrl ? (
                              <a
                                href={tgContactUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                              >
                                <span>@{tgContact}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              `@${tgContact}`
                            )
                          ) : (
                            <span className="text-slate-400">Belum diisi</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>

                {/* Info Payment */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Informasi Payment
                  </h3>
                  {payment ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <CreditCard className="w-4 h-4 text-brand-600 shrink-0" />
                          <span>{payment.providerName}</span>
                        </div>
                        <p className="text-sm font-mono tabular-nums text-slate-800">
                          {payment.accountNumber}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          a.n. {maskAccountHolder(payment.accountHolder)}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopyPayment(targetUid, payment)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-white hover:bg-brand-50 border border-slate-200 rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        {copiedPaymentUid === targetUid ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Salin
                          </>
                        )}
                      </button>
                    </div>
                  ) : inspectedPublicProfile?.paymentVisibility === 'private' ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-xs text-slate-600">
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Informasi payment bersifat privat</span>
                    </div>
                  ) : (
                    <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                      Belum mengisi informasi payment
                    </p>
                  )}
                </div>

                {/* Info Lain */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Info Lainnya
                  </h3>
                  <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                    {targetUsername && (
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Username</dt>
                        <dd className="font-mono font-medium text-slate-900 truncate">
                          @{targetUsername}
                        </dd>
                      </div>
                    )}
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Status</dt>
                      <dd className="font-medium text-slate-900">
                        {conn.relationType === 'partner' ? 'Partner/Tim' : 'Anggota'}
                      </dd>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Terhubung</dt>
                      <dd className="font-medium text-slate-900">
                        {formatIndonesianDate(conn.createdAt)}
                      </dd>
                    </div>
                    {inspectedPublicProfile?.otherInfo?.createdAt && (
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <dt className="text-slate-500 shrink-0">Bergabung Forbuz</dt>
                        <dd className="font-medium text-slate-900">
                          {formatIndonesianDate(inspectedPublicProfile.otherInfo.createdAt)}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {targetUsername && (
                    <Link
                      to={`/u/${targetUsername}`}
                      onClick={closeConnectionDetail}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline pt-1"
                    >
                      <span>Buka halaman profil lengkap</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>

                {/* Aksi */}
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  {pendingPartnerInvite && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-amber-800">
                        Menunggu konfirmasi Partner
                      </span>
                      <button
                        type="button"
                        disabled={busyActionId === pendingPartnerInvite.id}
                        onClick={() =>
                          void handleRevokeInvite(pendingPartnerInvite.id)
                        }
                        className="text-xs font-medium text-red-700 hover:underline cursor-pointer shrink-0"
                      >
                        Batalkan
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {canPromote &&
                      (confirmPromoteId === conn.connectionId ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs text-brand-700">
                            Jadikan Partner?
                          </span>
                          <button
                            type="button"
                            disabled={busyActionId === conn.connectionId}
                            onClick={() => void handlePromoteToPartner(conn)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmPromoteId(null)}
                            className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmRemoveId(null);
                            setConfirmPromoteId(conn.connectionId);
                          }}
                          className="px-3.5 py-2 text-xs font-medium text-brand-700 hover:bg-brand-50 border border-brand-200 rounded-xl transition-colors cursor-pointer"
                        >
                          Jadikan Partner
                        </button>
                      ))}

                    {canDemote ? (
                      confirmDemoteId === conn.connectionId ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs text-red-700">
                            Lepas Partner?
                          </span>
                          <button
                            type="button"
                            disabled={busyActionId === conn.connectionId}
                            onClick={() =>
                              void handleDemotePartner(conn.connectionId)
                            }
                            className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDemoteId(null)}
                            className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDemoteId(conn.connectionId)}
                          className="px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-xl transition-colors cursor-pointer"
                        >
                          Lepas Partner
                        </button>
                      )
                    ) : confirmRemoveId === conn.connectionId ? (
                      <div className="inline-flex items-center gap-2">
                        <span className="text-xs text-red-700">
                          {isOwned ? 'Keluarkan?' : 'Keluar dari tim?'}
                        </span>
                        <button
                          type="button"
                          disabled={busyActionId === conn.connectionId}
                          onClick={() =>
                            void handleRemoveConnection(conn.connectionId)
                          }
                          className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                        >
                          Ya
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmPromoteId(null);
                          setConfirmRemoveId(conn.connectionId);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-xl transition-colors cursor-pointer"
                      >
                        {isOwned ? 'Keluarkan' : 'Keluar'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <SuccessToast
        toast={successToast}
        onDismiss={() => setSuccessToast(null)}
      />
    </div>
  );
}
