import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  HardDrive,
  Link2,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import { UpgradePassModal } from '@/src/components/UpgradePassModal';
import { UserAvatar } from '@/src/components/UserAvatar';
import {
  getNextUpgradeTier,
  PLAN_DEFINITIONS,
  type PaidPlanTier,
} from '@/src/config/plans';
import { useAuth } from '@/src/features/auth/AuthContext';
import { AuthFormCard } from '@/src/features/auth/AuthPage';
import {
  fetchAdminStorageStatus,
  triggerAdminStorageCheck,
  type AdminStorageStatus,
} from '@/src/services/billingService';
import { notifyTopic } from '@/src/utils/apiClient';
import {
  acceptTeamInvite,
  addMyPaymentMethod,
  createTeamInvite,
  declineTeamInvite,
  deleteMyPaymentMethod,
  deleteTeamInvite,
  downgradePartnerToMember,
  getPaymentInfo,
  PAYMENT_HOLDER_MAX_LENGTH,
  PAYMENT_NUMBER_MAX_LENGTH,
  PAYMENT_PROVIDER_MAX_LENGTH,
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
  type TeamConnection,
  type TeamInvite,
  type TeamInviteMode,
  type TeamRelationType,
} from '@/src/types/user';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';
import {
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
  validateDisplayName,
} from '@/src/utils/validation';

type AccountTeamTab = 'member' | 'partner' | 'incoming' | 'joined';

export function AccountPage() {
  const { profile, entitlement, updateProfileName, logout } = useAuth();
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [upgradeInitialTier, setUpgradeInitialTier] = useState<PaidPlanTier>('creator');

  const [nameInput, setNameInput] = useState(profile?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [storageStatus, setStorageStatus] = useState<AdminStorageStatus | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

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
    type: 'success' | 'error';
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
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [mainAccountTab, setMainAccountTab] = useState<'saya' | 'sosial'>('saya');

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
  const [inviteFeedback, setInviteFeedback] = useState<{
    type: 'success' | 'error';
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
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.name) {
      setNameInput(profile.name);
    }
  }, [profile?.name]);

  const canManageTeamSection = true;

  useEffect(() => {
    if (!canManageTeamSection && (activeTab === 'member' || activeTab === 'partner')) {
      setActiveTab('incoming');
    }
  }, [activeTab, canManageTeamSection]);

  const profileUid = profile?.uid ?? null;
  const profileEmail = profile?.email ?? null;

  useEffect(() => {
    if (!profileUid || !profileEmail) return;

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

    const unsubIncoming = subscribeIncomingTeamInvites(
      profileEmail,
      setIncomingInvites,
    );
    const unsubJoined = subscribeJoinedTeamConnections(
      profileUid,
      setJoinedConnections,
    );
    const unsubConnections = subscribeMyTeamConnections(profileUid, setMyConnections);

    return () => {
      unsubPayment();
      unsubMethods();
      unsubSocial();
      unsubIncoming();
      unsubJoined();
      unsubConnections();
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

  const pendingPartnerInviteByEmail = useMemo(() => {
    const map = new Map<string, TeamInvite>();
    for (const inv of sentInvites) {
      if (
        inv.status === 'pending' &&
        inv.relationType === 'partner' &&
        inv.inviteMode === 'email' &&
        inv.targetEmail
      ) {
        map.set(inv.targetEmail.toLowerCase(), inv);
      }
    }
    return map;
  }, [sentInvites]);

  const pendingSentInvites = useMemo(
    () =>
      sentInvites.filter(
        (inv) =>
          inv.status === 'pending' &&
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

  useEffect(() => {
    if (!selectedConnection) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedConnectionId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedConnection]);

  if (!profile) {
    return (
      <div className="max-w-md mx-auto py-8">
        <AuthFormCard reason="Masuk atau daftar akun Forbiz untuk mengelola profil, payment, dan tim." />
      </div>
    );
  }

  const isNameUnchanged = nameInput.trim() === profile.name;
  const activePaymentId = myPayment?.activeMethodId ?? paymentMethods[0]?.id ?? null;

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);

    const validation = validateDisplayName(nameInput);
    if (!validation.valid) {
      setProfileFeedback({
        type: 'error',
        message: validation.error ?? 'Nama tampilan tidak valid.',
      });
      return;
    }

    setSavingName(true);
    try {
      await updateProfileName(validation.sanitized);
      setProfileFeedback({
        type: 'success',
        message: 'Nama tampilan berhasil diperbarui.',
      });
    } catch (error) {
      setProfileFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Gagal menyimpan nama tampilan.',
      });
    } finally {
      setSavingName(false);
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
        setPaymentFeedback({
          type: 'success',
          message: 'Informasi payment diperbarui.',
        });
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
        setPaymentFeedback({
          type: 'success',
          message: 'Informasi payment ditambahkan.',
        });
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
      setPaymentFeedback({
        type: 'success',
        message: 'Informasi payment dihapus.',
      });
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
        setSocialFeedback({
          type: 'success',
          message: 'Akun media sosial berhasil diperbarui.',
        });
      } else {
        await addSocialAccount(profile.uid, {
          platform: activeSocialPlatform,
          username: usernameInput,
          accountUrl: finalUrl,
          followersCount: parsedFollowers,
        });
        setSocialFeedback({
          type: 'success',
          message: 'Akun media sosial berhasil ditambahkan.',
        });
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
      setSocialFeedback({
        type: 'success',
        message: 'Akun media sosial berhasil dihapus.',
      });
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

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (inviting) return;
    setInviteFeedback(null);

    const relationType: TeamRelationType =
      activeTab === 'partner' ? 'partner' : 'member';

    const maxMembers = entitlement.limits.maxMembers;
    const maxPartners = entitlement.limits.maxPartners;

    if (relationType === 'partner' && maxPartners === 0) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Fitur Partner/Tim memerlukan paket berbayar (${activePlanDef.name} starter tidak dapat mengundang partner). Aktifkan ${nextPlan.name} untuk mengundang partner.`,
        nextTier,
      );
      return;
    }

    if (
      relationType === 'member' &&
      maxMembers !== null &&
      myConnections.length >= maxMembers
    ) {
      const nextTier = getNextUpgradeTier(entitlement.effectiveTier);
      const nextPlan = PLAN_DEFINITIONS[nextTier];
      openUpgradeModal(
        `Batas ${maxMembers} Anggota pada ${activePlanDef.name} tercapai. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        nextTier,
      );
      return;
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
          ? `Fitur Partner/Tim memerlukan paket berbayar (${activePlanDef.name} starter tidak dapat mengundang partner). Aktifkan ${nextPlan.name} untuk mengundang partner.`
          : `Batas ${maxPartners} Partner/Tim pada ${activePlanDef.name} tercapai. Aktifkan ${nextPlan.name} untuk kapasitas lebih besar.`,
        nextTier,
      );
      return;
    }

    if (inviteMode === 'email') {
      const normalized = inviteEmail.trim().toLowerCase();
      const existingConn = myConnections.find(
        (c) => c.memberEmail.trim().toLowerCase() === normalized,
      );
      if (existingConn) {
        if (
          existingConn.relationType === 'partner' ||
          relationType === 'member'
        ) {
          setInviteFeedback({
            type: 'error',
            message:
              existingConn.relationType === 'partner'
                ? 'Akun ini sudah terhubung sebagai Partner/Tim.'
                : 'Akun ini sudah terdaftar di daftar Anggota. Gunakan tombol Jadikan Partner pada daftar Anggota.',
          });
          return;
        }
      }

      const duplicatePending = sentInvites.some(
        (inv) =>
          inv.status === 'pending' &&
          inv.inviteMode === 'email' &&
          inv.relationType === relationType &&
          inv.targetEmail.toLowerCase() === normalized,
      );
      if (duplicatePending) {
        setInviteFeedback({
          type: 'error',
          message: 'Undangan untuk email ini sudah menunggu konfirmasi.',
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
        relationType,
        inviteMode,
        targetEmail: inviteEmail,
      });

      setInviteEmail('');

      if (inviteMode === 'link') {
        const url = buildShareUrl(`/invite/${created.inviteToken}`);
        try {
          await navigator.clipboard.writeText(url);
          setCopiedInviteId(created.id);
          window.setTimeout(() => setCopiedInviteId(null), 2000);
          setInviteFeedback({
            type: 'success',
            message:
              'Tautan undangan dibuat dan disalin. Berlaku untuk semua penerima.',
          });
        } catch {
          setInviteFeedback({
            type: 'success',
            message: 'Tautan undangan berhasil dibuat untuk semua penerima.',
          });
        }
      } else {
        setInviteFeedback({
          type: 'success',
          message: `Undangan dikirim ke ${created.targetEmail}.`,
        });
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
    setSelectedConnectionId(connectionId);
  };

  const closeConnectionDetail = () => {
    setSelectedConnectionId(null);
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
    const normalizedEmail = conn.memberEmail.trim().toLowerCase();
    if (pendingPartnerInviteByEmail.has(normalizedEmail)) {
      setConfirmPromoteId(null);
      return;
    }

    setInviteFeedback(null);
    setModalError(null);
    setBusyActionId(conn.connectionId);
    try {
      await createTeamInvite({
        inviterId: profile.uid,
        inviterName: profile.name,
        inviterEmail: profile.email,
        relationType: 'partner',
        inviteMode: 'email',
        targetEmail: normalizedEmail,
      });
      setConfirmPromoteId(null);
      setInviteFeedback({
        type: 'success',
        message: `Permintaan Partner/Tim dikirim ke ${conn.memberName || normalizedEmail}. Menunggu konfirmasi anggota.`,
      });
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
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal menghapus koneksi tim.';
      setTeamActionError(msg);
      if (selectedConnectionId) setModalError(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Akun
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola profil, tipe akun, informasi payment, dan jaringan tim Anda.
        </p>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setMainAccountTab('saya')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            mainAccountTab === 'saya'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Saya
        </button>
        <button
          type="button"
          onClick={() => setMainAccountTab('sosial')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
            mainAccountTab === 'sosial'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Media Sosial
        </button>
      </div>

      {mainAccountTab === 'sosial' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-brand-600" />
            <p className="text-xs text-slate-600">
              Kelola akun berdasarkan jenis media sosial untuk dipilih saat mengisi formulir.
            </p>
          </div>

          {socialFeedback && (
            <div
              role="status"
              className={`flex items-start gap-2.5 p-3 rounded-lg border text-sm ${
                socialFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {socialFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span>{socialFeedback.message}</span>
            </div>
          )}

          <div className="space-y-3">
            {SOCIAL_PLATFORMS.map((platform) => {
              const platformAccounts = socialAccounts.filter(
                (acc) => acc.platform === platform,
              );
              const isFormOpenHere =
                socialFormMode !== 'closed' && activeSocialPlatform === platform;
              const hasBody = platformAccounts.length > 0 || isFormOpenHere;

              return (
                <section
                  key={platform}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div
                    className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                      hasBody ? 'border-b border-slate-100 bg-slate-50/60' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900">
                        {platform}
                      </h2>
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah
                      </button>
                    )}
                  </div>

                  {platformAccounts.length > 0 && (
                    <div className="divide-y divide-slate-100">
                      {platformAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/50 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-medium text-slate-900">
                                @{acc.username}
                              </span>
                              {acc.followersCount !== null &&
                                acc.followersCount !== undefined && (
                                  <span className="text-xs text-slate-500 tabular-nums">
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
                      className="p-4 bg-slate-50 border-t border-slate-100 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`social-username-${platform}`}
                            className="block text-xs font-medium text-slate-700 mb-1"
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
                            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`social-followers-${platform}`}
                            className="block text-xs font-medium text-slate-700 mb-1"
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
                            className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 tabular-nums"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`social-url-${platform}`}
                          className="block text-xs font-medium text-slate-700 mb-1"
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
                          className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                        />
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={savingSocial}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {savingSocial && <Loader2 className="w-4 h-4 animate-spin" />}
                          {socialFormMode === 'edit' ? 'Perbarui' : 'Simpan'}
                        </button>

                        <button
                          type="button"
                          disabled={savingSocial}
                          onClick={closeSocialForm}
                          className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {mainAccountTab === 'saya' && (
        <div className="space-y-8">
          {/* Profile & Pass Section */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <UserAvatar name={profile.name} photoURL={profile.photoURL} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 truncate">
                  {profile.name}
                </h2>
                <AccountRoleBadge
                  accountType={accountType}
                  planTier={entitlement.effectiveTier}
                />
              </div>
              <p className="text-sm text-slate-600 truncate">{profile.email}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Bergabung {formatIndonesianDate(profile.createdAt)}
              </p>
            </div>
          </div>
        </div>

        {/* Plan & Pass Summary */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <TierBadgeIcon tier={entitlement.effectiveTier} className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold text-slate-900">
                {activePlanDef.name}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {entitlement.isPermanent
                ? 'Akses Agensi aktif permanen tanpa perlu berlangganan'
                : entitlement.isActivePass && entitlement.planExpiresAtMs
                  ? `Berlaku hingga ${new Intl.DateTimeFormat('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    }).format(new Date(entitlement.planExpiresAtMs))}`
                  : entitlement.isExpired && entitlement.planExpiresAtMs
                    ? `Masa aktif Pass berakhir (${new Intl.DateTimeFormat('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }).format(new Date(entitlement.planExpiresAtMs))}) · Formulir lama tetap menerima respons`
                    : `Percobaan formulir: ${entitlement.formsCreatedTotal}/${activePlanDef.limits.maxFormsTotal ?? 2} · Terima undangan & isi form gratis`}
            </p>
          </div>

          {!entitlement.isPermanent && (
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {entitlement.isActivePass ? 'Perpanjang / Upgrade' : 'Aktifkan Pass'}
            </button>
          )}
        </div>

        {/* Display Name Form */}
        <form onSubmit={handleSaveName} className="pt-5 border-t border-slate-100 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="account-display-name"
                className="block text-sm font-medium text-slate-700 mb-1.5"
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
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
              />
            </div>

            <div>
              <label
                htmlFor="account-google-email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Email Google Terhubung
              </label>
              <input
                id="account-google-email"
                type="email"
                readOnly
                value={profile.email}
                className="w-full px-3.5 py-2.5 text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg cursor-not-allowed"
              />
            </div>
          </div>

          {profileFeedback && (
            <div
              role="status"
              className={`flex items-start gap-2.5 p-3 rounded-lg border text-sm ${
                profileFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {profileFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span>{profileFeedback.message}</span>
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={savingName || isNameUnchanged}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingName && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Profil
            </button>
          </div>
        </form>
      </section>

      {/* Payment Info Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-brand-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Informasi Payment
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Pilih satu metode yang ditampilkan ke Kreator setelah undangan bergabung disetujui.
            </p>
          </div>

          {paymentMethods.length > 0 && paymentFormMode === 'closed' && (
            <button
              type="button"
              onClick={openAddPaymentForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Payment
            </button>
          )}
        </div>

        {/* Saved Payment Methods List */}
        {paymentMethods.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {paymentMethods.map((method) => {
              const isSelected = activePaymentId === method.id;
              const isSelecting = selectingPaymentId === method.id;

              return (
                <div
                  key={method.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-brand-50/40' : 'bg-white'
                  }`}
                >
                  <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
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

        {/* Add / Edit Payment Form */}
        {(paymentMethods.length === 0 || paymentFormMode !== 'closed') && (
          <form
            onSubmit={handleSavePayment}
            className={`space-y-4 ${
              paymentMethods.length > 0
                ? 'p-4 bg-slate-50 border border-slate-200 rounded-xl'
                : ''
            }`}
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
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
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
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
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
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingPayment}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {savingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                {paymentFormMode === 'edit' ? 'Perbarui Payment' : 'Simpan Payment'}
              </button>

              {paymentMethods.length > 0 && (
                <button
                  type="button"
                  disabled={savingPayment}
                  onClick={closePaymentForm}
                  className="px-3.5 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
              )}
            </div>
          </form>
        )}

        {paymentFeedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 p-3 rounded-lg border text-sm ${
              paymentFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {paymentFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>{paymentFeedback.message}</span>
          </div>
        )}
      </section>

      {/* Team & Invitations Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 pt-5 pb-0 border-b border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isCreator ? 'Tim & Undangan' : 'Undangan & Koneksi Tim'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isCreator
                  ? 'Kelola Anggota dan Partner/Tim Anda, atau terima undangan dari Kreator lain.'
                  : 'Terima undangan untuk bergabung sebagai Anggota atau Partner/Tim dari akun Kreator.'}
              </p>
            </div>
          </div>

          <div role="tablist" className="flex items-center gap-1 overflow-x-auto">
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
                  className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'member'
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
                  className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'partner'
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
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
              className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'incoming'
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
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
              className={`px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'joined'
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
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
              className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{teamActionError}</span>
            </div>
          )}

          {/* Creator Invite Form & List */}
          {canManageTeamSection && (activeTab === 'member' || activeTab === 'partner') && (
            <>
              {!isCreator ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-600">
                    Aktifkan PIC, Kreator, atau Agensi Pass untuk mengundang Anggota &amp; Partner baru.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      openUpgradeModal(
                        'Undang Anggota & Partner memerlukan PIC Pass, Kreator Pass, atau Agensi Pass aktif.',
                        'pic',
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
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
                  <span className="text-xs font-semibold text-slate-700">
                    {activeTab === 'partner'
                      ? 'Undang Partner / Tim Baru'
                      : 'Undang Anggota Baru'}
                  </span>

                  <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg self-start">
                    <button
                      type="button"
                      onClick={() => setInviteMode('email')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        inviteMode === 'email'
                          ? 'bg-brand-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Email Google
                    </button>
                    <button
                      type="button"
                      onClick={() => setInviteMode('link')}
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

                {inviteMode === 'email' && (
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="email.rekan@gmail.com"
                    aria-label="Email Google tujuan"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {inviteMode === 'link'
                      ? activeTab === 'partner'
                        ? 'Satu tautan berlaku untuk semua penerima hingga dibatalkan.'
                        : 'Satu tautan berlaku untuk semua penerima non-Kreator hingga dibatalkan.'
                      : activeTab === 'partner'
                        ? 'Penerima melihat undangan di menu Akun.'
                        : 'Khusus pengguna non-Kreator. Penerima melihat undangan di menu Akun.'}
                  </span>

                  <button
                    type="submit"
                    disabled={inviting}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {inviting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    {inviteMode === 'link' ? 'Buat Tautan' : 'Kirim Undangan'}
                  </button>
                </div>

                {inviteFeedback && (
                  <p
                    role="status"
                    className={`text-xs ${
                      inviteFeedback.type === 'success'
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {inviteFeedback.message}
                  </p>
                )}
              </form>
              )}

              {/* Active Connections List */}
              {visibleConnections.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  {activeTab === 'partner'
                    ? 'Belum ada Partner/Tim yang terhubung.'
                    : 'Belum ada Anggota yang terhubung.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {visibleConnections.map((conn, index) => (
                    <button
                      key={conn.connectionId}
                      type="button"
                      onClick={() => openConnectionDetail(conn.connectionId)}
                      className="w-full px-4 py-3 flex items-center gap-2.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-medium text-slate-400 tabular-nums shrink-0 min-w-[1.25rem]">
                        {index + 1}.
                      </span>
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {conn.memberName || conn.teamName}
                      </span>
                      <AccountRoleBadge accountType={conn.memberAccountType} />
                      {activeTab === 'member' &&
                        conn.relationType === 'partner' && (
                          <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full shrink-0">
                            Partner
                          </span>
                        )}
                    </button>
                  ))}
                </div>
              )}

              {/* Pending Invites */}
              {pendingSentInvites.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <p className="text-xs font-medium text-slate-500">
                    Undangan Aktif ({pendingSentInvites.length})
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {pendingSentInvites.map((inv) => (
                      <div
                        key={inv.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">
                            {inv.inviteMode === 'email'
                              ? inv.targetEmail
                              : 'Tautan Undangan'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {inv.inviteMode === 'email'
                              ? 'Undangan Email'
                              : 'Via Tautan'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {inv.inviteMode === 'link' && (
                            <button
                              type="button"
                              onClick={() => void handleCopyInviteLink(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-md cursor-pointer"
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
                          )}

                          <button
                            type="button"
                            disabled={busyActionId === inv.id}
                            onClick={() => void handleRevokeInvite(inv.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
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
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{incomingError}</span>
                </div>
              )}

              {incomingInvites.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Tidak ada undangan tim yang menunggu konfirmasi.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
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
                            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                          >
                            Tolak
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === inv.id || Boolean(ineligibleNote)}
                            onClick={() => void handleAcceptInvite(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg cursor-pointer"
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

          {/* Joined Connections (for any user / Kreator joining other Kreators) */}
          {activeTab === 'joined' && (
            <>
              {joinedConnections.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Anda belum terhubung dengan Kreator mana pun.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {joinedConnections.map((conn) => (
                    <div
                      key={conn.connectionId}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {conn.inviterName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {conn.relationType === 'partner'
                            ? 'Partner/Tim'
                            : 'Anggota Tim'}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busyActionId === conn.connectionId}
                        onClick={() => void handleRemoveConnection(conn.connectionId)}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer shrink-0"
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

      {/* Admin Storage Monitor (only visible for alert recipient account) */}
      {isStorageAlertAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <HardDrive className="w-4 h-4 text-slate-600 shrink-0" />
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer shrink-0"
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
                <div className="p-3.5 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">Database SQL</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {sqlPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barClass(sqlPct)}`}
                      style={{ width: `${Math.min(100, Math.max(2, sqlPct))}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {storageStatus.sql.error
                      ? storageStatus.sql.error
                      : `${formatSize(storageStatus.sql.usedBytes)} / ${formatSize(storageStatus.sql.limitBytes)}`}
                  </p>
                </div>

                <div className="p-3.5 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      Cloudinary
                      {storageStatus.cloudinary.plan
                        ? ` (${storageStatus.cloudinary.plan})`
                        : ''}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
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
                  <p className="text-xs text-slate-500 tabular-nums">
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
          </div>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Keluar Akun</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Akhiri sesi login Anda pada perangkat ini.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {loggingOut ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <LogOut className="w-4 h-4" />
          )}
          Keluar
        </button>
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

      {selectedConnection && (() => {
        const conn = selectedConnection;
        const payment = memberPayments[conn.memberId];
        const pendingPartnerInvite =
          activeTab === 'member' && conn.relationType === 'member'
            ? pendingPartnerInviteByEmail.get(conn.memberEmail.toLowerCase())
            : undefined;
        const canPromote =
          isCreator &&
          activeTab === 'member' &&
          conn.relationType === 'member' &&
          !pendingPartnerInvite;
        const canDemote =
          isCreator &&
          activeTab === 'partner' &&
          conn.relationType === 'partner' &&
          conn.memberAccountType !== 'creator';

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
                    {conn.memberName || conn.teamName}
                  </h2>
                  <AccountRoleBadge accountType={conn.memberAccountType} />
                  {conn.relationType === 'partner' && (
                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium text-brand-700 bg-brand-50 border border-brand-200 rounded-full shrink-0">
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
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                  >
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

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
                        onClick={() => void handleCopyPayment(conn.memberId, payment)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-700 bg-white hover:bg-brand-50 border border-slate-200 rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        {copiedPaymentUid === conn.memberId ? (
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
                  ) : (
                    <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                      Belum mengisi informasi payment
                    </p>
                  )}
                </div>

                {/* Info Lain */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Info Lain
                  </h3>
                  <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">Email</dt>
                      <dd className="font-medium text-slate-900 truncate">
                        {conn.memberEmail}
                      </dd>
                    </div>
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
                  </dl>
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
                          className="px-3 py-2 text-xs font-medium text-brand-700 hover:bg-brand-50 border border-brand-200 rounded-lg transition-colors cursor-pointer"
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
                          className="px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer"
                        >
                          Lepas Partner
                        </button>
                      )
                    ) : confirmRemoveId === conn.connectionId ? (
                      <div className="inline-flex items-center gap-2">
                        <span className="text-xs text-red-700">Keluarkan?</span>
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
                        className="px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer"
                      >
                        Keluarkan
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
