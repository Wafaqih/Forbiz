import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { User } from 'firebase/auth';
import { fromMillis, type Unsubscribe } from '@/src/types/timestamp';
import {
  confirmAccountPasswordResetOtp,
  fetchAuthSession,
  instantRegisterAccount,
  linkGoogleAccountPopup,
  loginWithIdentifierPassword,
  logoutAuthSession,
  requestAccountPasswordResetOtp,
  signInWithGooglePopup,
} from '@/src/services/authService';
import { syncLegacyFirestoreDataForUser } from '@/src/services/legacyMigrationService';
import {
  subscribeUserProfile,
  updateUserAccountType,
  updateUserContact,
  updateUserEmail,
  updateUserProfileName,
  updateUserThemePreference,
  updateUserUsername,
  updateUserVisibility,
  saveUserPassword,
} from '@/src/services/userService';
import {
  DEFAULT_STARTER_ENTITLEMENT,
  fetchMyEntitlement,
  type UserEntitlement,
} from '@/src/services/billingService';
import type {
  AccountType,
  AuthStatus,
  ThemeMode,
  UserProfile,
  VisibilityScope,
} from '@/src/types/user';
import {
  ApiError,
  setActiveSessionIdentity,
  subscribeUnauthorizedSession,
} from '@/src/utils/apiClient';
import {
  getFriendlyAuthErrorMessage,
  validateDisplayName,
} from '@/src/utils/validation';
import { AuthPromptModal } from '@/src/components/AuthPromptModal';
import { clearAllInMemoryVaultUnlockSessions } from '@/src/services/sensitiveFileService';

type PendingAuthCallback = (profile: UserProfile) => void | Promise<void>;

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authStatus: AuthStatus;
  isGuest: boolean;
  authBusy: boolean;
  authError: string | null;
  authPromptOpen: boolean;
  authPromptReason: string | null;
  entitlement: UserEntitlement;
  entitlementLoaded: boolean;
  refreshEntitlement: (existingForms?: number) => Promise<UserEntitlement | null>;
  applyEntitlementUpdate: (next: UserEntitlement) => void;
  clearAuthError: () => void;
  openAuthPrompt: (reason?: string, onAuthenticated?: PendingAuthCallback) => void;
  closeAuthPrompt: () => void;
  instantRegister: (displayName: string) => Promise<UserProfile | null>;
  loginWithPassword: (identifier: string, password: string) => Promise<UserProfile | null>;
  requestAccountPasswordReset: (email: string) => Promise<{
    maskedEmail: string;
    cooldownSeconds: number;
    expiresInSeconds: number;
  } | null>;
  confirmAccountPasswordReset: (input: {
    email: string;
    otp: string;
    newPassword: string;
  }) => Promise<UserProfile | null>;
  loginWithGoogle: () => Promise<UserProfile | null>;
  linkGoogleAccount: () => Promise<UserProfile | null>;
  updateProfileName: (newName: string) => Promise<UserProfile | null>;
  updateUsername: (newUsername: string) => Promise<UserProfile | null>;
  updateEmail: (newEmail: string) => Promise<UserProfile | null>;
  updateContactInfo: (whatsapp: string, telegram: string) => Promise<UserProfile | null>;
  updateVisibilitySettings: (input: {
    contactVisibility?: VisibilityScope;
    paymentVisibility?: VisibilityScope;
    otherInfoVisibility?: VisibilityScope;
  }) => Promise<UserProfile | null>;
  setAccountPassword: (newPassword: string, currentPassword?: string) => Promise<UserProfile | null>;
  updateAccountType: (accountType: AccountType) => Promise<void>;
  updateThemePreference: (themePreference: ThemeMode) => Promise<UserProfile | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement>(
    DEFAULT_STARTER_ENTITLEMENT,
  );
  const [entitlementLoaded, setEntitlementLoaded] = useState(false);
  const [hasServerEntitlement, setHasServerEntitlement] = useState(false);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);

  const profileUnsubRef = useRef<Unsubscribe | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const lastSyncedRoleRef = useRef<string | null>(null);
  const pendingAuthCallbackRef = useRef<PendingAuthCallback | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const detachProfileListener = useCallback(() => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  }, []);

  const attachProfileListener = useCallback(
    (uid: string) => {
      detachProfileListener();
      profileUnsubRef.current = subscribeUserProfile(
        uid,
        (nextProfile) => {
          if (nextProfile) {
            setProfile(nextProfile);
            setAuthStatus('authenticated');
            setActiveSessionIdentity(nextProfile.uid);
          } else {
            setProfile(null);
            setAuthStatus('unauthenticated');
            setActiveSessionIdentity(null);
          }
        },
        (error) => {
          if (error instanceof ApiError && error.status === 401) {
            setProfile(null);
            setAuthStatus('unauthenticated');
            setActiveSessionIdentity(null);
          }
        },
      );
    },
    [detachProfileListener],
  );

  // Restore server cookie session on initial load
  useEffect(() => {
    let active = true;
    setAuthStatus('loading');
    void fetchAuthSession()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.profile) {
          setProfile(res.profile);
          setAuthStatus('authenticated');
          setActiveSessionIdentity(res.profile.uid);
          attachProfileListener(res.profile.uid);
        } else {
          setProfile(null);
          setAuthStatus('unauthenticated');
          setActiveSessionIdentity(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setProfile(null);
        setAuthStatus('unauthenticated');
        setActiveSessionIdentity(null);
      });

    const unsubUnauthorized = subscribeUnauthorizedSession(() => {
      if (!active) return;
      detachProfileListener();
      setFirebaseUser(null);
      setProfile(null);
      setAuthStatus('unauthenticated');
      setActiveSessionIdentity(null);
      setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
    });

    return () => {
      active = false;
      unsubUnauthorized();
      detachProfileListener();
    };
  }, [attachProfileListener, detachProfileListener]);

  useEffect(() => {
    if (authStatus === 'authenticated' && profile) {
      const pending = pendingAuthCallbackRef.current;
      if (authPromptOpen) {
        setAuthPromptOpen(false);
        setAuthPromptReason(null);
      }
      if (pending) {
        pendingAuthCallbackRef.current = null;
        void Promise.resolve(pending(profile)).catch((err) => {
          console.error('Failed running post-auth action:', err);
        });
      }
    }
  }, [authPromptOpen, authStatus, profile]);

  const applyEntitlementUpdate = useCallback((next: UserEntitlement) => {
    setEntitlement(next);
    setEntitlementLoaded(true);
    setHasServerEntitlement(true);
  }, []);

  const refreshEntitlement = useCallback(
    async (existingForms?: number): Promise<UserEntitlement | null> => {
      if (!profileRef.current?.uid) {
        setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
        setEntitlementLoaded(true);
        return null;
      }
      try {
        const next = await fetchMyEntitlement(existingForms);
        setEntitlement(next);
        setEntitlementLoaded(true);
        setHasServerEntitlement(true);
        return next;
      } catch (error) {
        console.error('Failed to refresh user entitlement:', error);
        setEntitlementLoaded(true);
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    if (authStatus !== 'authenticated' || !profile?.uid) {
      lastSyncedRoleRef.current = null;
      setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
      setEntitlementLoaded(authStatus !== 'loading');
      setHasServerEntitlement(false);
      return;
    }

    let active = true;
    setEntitlementLoaded(false);
    void fetchMyEntitlement()
      .then((next) => {
        if (!active) return;
        setEntitlement(next);
        setEntitlementLoaded(true);
        setHasServerEntitlement(true);
      })
      .catch((error) => {
        if (!(error instanceof ApiError && error.status === 401)) {
          console.error('Failed loading initial entitlement:', error);
        }
        if (active) {
          setEntitlementLoaded(true);
        }
      });

    return () => {
      active = false;
    };
  }, [authStatus, profile?.uid]);

  useEffect(() => {
    if (!profile || !entitlementLoaded || !hasServerEntitlement) return;
    const currentAccountType: AccountType = profile.accountType ?? 'standard';
    const desiredAccountType: AccountType = entitlement.isActivePass
      ? entitlement.effectiveTier === 'pic'
        ? 'pic'
        : 'creator'
      : currentAccountType === 'creator' || currentAccountType === 'pic'
        ? 'standard'
        : currentAccountType;
    const syncKey = `${profile.uid}:${desiredAccountType}`;

    if (
      currentAccountType !== desiredAccountType &&
      lastSyncedRoleRef.current !== syncKey
    ) {
      lastSyncedRoleRef.current = syncKey;
      void updateUserAccountType(profile.uid, desiredAccountType).catch((err) => {
        console.error('Failed syncing accountType from entitlement:', err);
        lastSyncedRoleRef.current = null;
      });
    }
  }, [
    entitlement.effectiveTier,
    entitlement.isActivePass,
    entitlementLoaded,
    hasServerEntitlement,
    profile,
  ]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const openAuthPrompt = useCallback(
    (reason?: string, onAuthenticated?: PendingAuthCallback) => {
      const currentProfile = profileRef.current;
      if (currentProfile) {
        if (onAuthenticated) {
          void Promise.resolve(onAuthenticated(currentProfile)).catch((err) => {
            console.error('Failed running action:', err);
          });
        }
        return;
      }
      pendingAuthCallbackRef.current = onAuthenticated ?? null;
      setAuthError(null);
      setAuthPromptReason(reason ?? null);
      setAuthPromptOpen(true);
    },
    [],
  );

  const closeAuthPrompt = useCallback(() => {
    pendingAuthCallbackRef.current = null;
    setAuthPromptOpen(false);
    setAuthPromptReason(null);
    setAuthError(null);
  }, []);

  const activateAuthenticatedProfile = useCallback(
    (nextProfile: UserProfile) => {
      setProfile(nextProfile);
      setAuthStatus('authenticated');
      setAuthError(null);
      setActiveSessionIdentity(nextProfile.uid);
      attachProfileListener(nextProfile.uid);
    },
    [attachProfileListener],
  );

  const instantRegister = useCallback(
    async (displayName: string): Promise<UserProfile | null> => {
      const validation = validateDisplayName(displayName);
      if (!validation.valid) {
        setAuthError(validation.error ?? 'Nama tampilan tidak valid.');
        return null;
      }
      setAuthError(null);
      setAuthBusy(true);
      try {
        clearAllInMemoryVaultUnlockSessions();
        const created = await instantRegisterAccount(validation.sanitized);
        activateAuthenticatedProfile(created);
        return created;
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    [activateAuthenticatedProfile],
  );

  const loginWithPassword = useCallback(
    async (identifier: string, password: string): Promise<UserProfile | null> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        clearAllInMemoryVaultUnlockSessions();
        const loggedIn = await loginWithIdentifierPassword(identifier, password);
        activateAuthenticatedProfile(loggedIn);
        return loggedIn;
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    [activateAuthenticatedProfile],
  );

  const requestAccountPasswordReset = useCallback(
    async (
      email: string,
    ): Promise<{
      maskedEmail: string;
      cooldownSeconds: number;
      expiresInSeconds: number;
    } | null> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        return await requestAccountPasswordResetOtp(email);
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    [],
  );

  const confirmAccountPasswordReset = useCallback(
    async (input: {
      email: string;
      otp: string;
      newPassword: string;
    }): Promise<UserProfile | null> => {
      setAuthError(null);
      setAuthBusy(true);
      try {
        clearAllInMemoryVaultUnlockSessions();
        const updatedProfile = await confirmAccountPasswordResetOtp(input);
        activateAuthenticatedProfile(updatedProfile);
        return updatedProfile;
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    [activateAuthenticatedProfile],
  );

  const loginWithGoogle = useCallback(async (): Promise<UserProfile | null> => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      clearAllInMemoryVaultUnlockSessions();
      const { profile: signedProfile, firebaseUser: fbUser } =
        await signInWithGooglePopup();
      setFirebaseUser(fbUser);
      activateAuthenticatedProfile(signedProfile);

      void syncLegacyFirestoreDataForUser(fbUser).then((migrated) => {
        if (migrated) {
          setProfile(migrated);
        }
      });

      return signedProfile;
    } catch (error) {
      setAuthError(getFriendlyAuthErrorMessage(error));
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [activateAuthenticatedProfile]);

  const linkGoogleAccount = useCallback(async (): Promise<UserProfile | null> => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const { profile: linkedProfile, firebaseUser: fbUser } =
        await linkGoogleAccountPopup();
      setFirebaseUser(fbUser);
      setProfile(linkedProfile);
      void refreshEntitlement();
      return linkedProfile;
    } catch (error) {
      const friendly = getFriendlyAuthErrorMessage(error);
      setAuthError(friendly);
      throw new Error(friendly);
    } finally {
      setAuthBusy(false);
    }
  }, [refreshEntitlement]);

  const updateProfileName = useCallback(
    async (newName: string): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserProfileName(currentUid, newName);
      setProfile(updated);
      return updated;
    },
    [],
  );

  const updateUsername = useCallback(
    async (newUsername: string): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserUsername(currentUid, newUsername);
      setProfile(updated);
      return updated;
    },
    [],
  );

  const updateEmail = useCallback(
    async (newEmail: string): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserEmail(currentUid, newEmail);
      setProfile(updated);
      void refreshEntitlement();
      return updated;
    },
    [refreshEntitlement],
  );

  const updateContactInfo = useCallback(
    async (whatsapp: string, telegram: string): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserContact(currentUid, { whatsapp, telegram });
      setProfile(updated);
      return updated;
    },
    [],
  );

  const updateVisibilitySettings = useCallback(
    async (input: {
      contactVisibility?: VisibilityScope;
      paymentVisibility?: VisibilityScope;
      otherInfoVisibility?: VisibilityScope;
    }): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserVisibility(currentUid, input);
      setProfile(updated);
      return updated;
    },
    [],
  );

  const setAccountPassword = useCallback(
    async (
      newPassword: string,
      currentPassword?: string,
    ): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await saveUserPassword(currentUid, {
        newPassword,
        ...(currentPassword ? { currentPassword } : {}),
      });
      setProfile(updated);
      return updated;
    },
    [],
  );

  const updateAccountType = useCallback(async (accountType: AccountType) => {
    const currentUid = profileRef.current?.uid;
    if (!currentUid) return;
    await updateUserAccountType(currentUid, accountType);
    setProfile((prev) =>
      prev ? { ...prev, accountType, updatedAt: fromMillis(Date.now()) } : prev,
    );
  }, []);

  const updateThemePreference = useCallback(
    async (themePreference: ThemeMode): Promise<UserProfile | null> => {
      const currentUid = profileRef.current?.uid;
      if (!currentUid) return null;
      const updated = await updateUserThemePreference(currentUid, themePreference);
      setProfile(updated);
      return updated;
    },
    [],
  );

  const logout = useCallback(async () => {
    setAuthBusy(true);
    try {
      clearAllInMemoryVaultUnlockSessions();
      detachProfileListener();
      await logoutAuthSession();
      setFirebaseUser(null);
      setProfile(null);
      setAuthStatus('unauthenticated');
      setActiveSessionIdentity(null);
      setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
      setAuthError(null);
    } finally {
      setAuthBusy(false);
    }
  }, [detachProfileListener]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authStatus,
        isGuest: authStatus === 'unauthenticated',
        authBusy,
        authError,
        authPromptOpen,
        authPromptReason,
        entitlement,
        entitlementLoaded,
        refreshEntitlement,
        applyEntitlementUpdate,
        clearAuthError,
        openAuthPrompt,
        closeAuthPrompt,
        instantRegister,
        loginWithPassword,
        requestAccountPasswordReset,
        confirmAccountPasswordReset,
        loginWithGoogle,
        linkGoogleAccount,
        updateProfileName,
        updateUsername,
        updateEmail,
        updateContactInfo,
        updateVisibilitySettings,
        setAccountPassword,
        updateAccountType,
        updateThemePreference,
        logout,
      }}
    >
      {children}
      <AuthPromptModal />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
