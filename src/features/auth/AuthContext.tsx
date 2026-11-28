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
import type { Unsubscribe } from '@/src/types/timestamp';
import {
  logoutFirebase,
  signInWithGooglePopup,
  subscribeAuthState,
} from '@/src/services/authService';
import {
  createUserProfile,
  getUserProfile,
  subscribeUserProfile,
  updateUserAccountType,
  updateUserProfileName,
} from '@/src/services/userService';
import {
  DEFAULT_STARTER_ENTITLEMENT,
  fetchMyEntitlement,
  type UserEntitlement,
} from '@/src/services/billingService';
import {
  hasAttemptedLegacyMigration,
  syncLegacyFirestoreDataForUser,
} from '@/src/services/legacyMigrationService';
import type { AccountType, AuthStatus, UserProfile } from '@/src/types/user';
import { ApiError } from '@/src/utils/apiClient';
import { getFriendlyAuthErrorMessage, validateDisplayName } from '@/src/utils/validation';
import { AuthPromptModal } from '@/src/components/AuthPromptModal';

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
  loginWithGoogle: () => Promise<void>;
  registerWithGoogle: (displayName: string) => Promise<void>;
  completeProfileSetup: (displayName: string) => Promise<void>;
  updateProfileName: (newName: string) => Promise<void>;
  updateAccountType: (accountType: AccountType) => Promise<void>;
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
  const firebaseUserRef = useRef<User | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const isManualAuthFlowRef = useRef(false);
  const lastSyncedRoleRef = useRef<string | null>(null);
  const pendingAuthCallbackRef = useRef<PendingAuthCallback | null>(null);

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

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

  const detachProfileListener = useCallback(() => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  }, []);

  const attachProfileListener = useCallback(
    (user: User) => {
      detachProfileListener();
      const uid = user.uid;
      profileUnsubRef.current = subscribeUserProfile(
        uid,
        (nextProfile) => {
          if (nextProfile) {
            setProfile(nextProfile);
            setAuthStatus('authenticated');
            if (!hasAttemptedLegacyMigration(uid)) {
              void syncLegacyFirestoreDataForUser(user);
            }
          } else if (!hasAttemptedLegacyMigration(uid)) {
            void syncLegacyFirestoreDataForUser(user).then((restored) => {
              if (restored) {
                setProfile(restored);
                setAuthStatus('authenticated');
              } else {
                setProfile(null);
                setAuthStatus('needs_profile');
              }
            });
          } else {
            setProfile(null);
            setAuthStatus('needs_profile');
          }
        },
        (error) => {
          const isAuthRejection =
            error instanceof ApiError &&
            (error.status === 401 || error.status === 403);
          const isTransient =
            error instanceof ApiError &&
            (error.status === 0 ||
              error.status === 408 ||
              error.status === 502 ||
              error.status === 503);
          if (profileRef.current && !isAuthRejection) {
            return;
          }
          if (isTransient) {
            console.warn('Temporary issue subscribing to user profile:', error);
          } else {
            console.error('Failed subscribing to user profile:', error);
          }
          setAuthError(getFriendlyAuthErrorMessage(error));
          setProfile(null);
          setAuthStatus('unauthenticated');
        },
      );
    },
    [detachProfileListener],
  );

  const applyEntitlementUpdate = useCallback((next: UserEntitlement) => {
    setEntitlement(next);
    setEntitlementLoaded(true);
    setHasServerEntitlement(true);
  }, []);

  const refreshEntitlement = useCallback(
    async (existingForms?: number): Promise<UserEntitlement | null> => {
      if (!firebaseUserRef.current) return null;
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
    if (!firebaseUser || authStatus !== 'authenticated') {
      if (!firebaseUser) {
        setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
        setEntitlementLoaded(false);
        setHasServerEntitlement(false);
        lastSyncedRoleRef.current = null;
      }
      return;
    }

    let active = true;
    void fetchMyEntitlement()
      .then((next) => {
        if (!active) return;
        setEntitlement(next);
        setEntitlementLoaded(true);
        setHasServerEntitlement(true);
      })
      .catch((error) => {
        console.error('Failed loading initial entitlement:', error);
        if (active) {
          setEntitlementLoaded(true);
        }
      });

    return () => {
      active = false;
    };
  }, [authStatus, firebaseUser]);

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

  useEffect(() => {
    const unsubAuth = subscribeAuthState((nextUser) => {
      if (isManualAuthFlowRef.current) {
        return;
      }

      if (!nextUser) {
        detachProfileListener();
        setFirebaseUser(null);
        setProfile(null);
        setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
        setEntitlementLoaded(false);
        setHasServerEntitlement(false);
        setAuthStatus('unauthenticated');
        return;
      }

      setFirebaseUser(nextUser);
      setAuthError(null);
      attachProfileListener(nextUser);
    });

    return () => {
      unsubAuth();
      detachProfileListener();
    };
  }, [attachProfileListener, detachProfileListener]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const openAuthPrompt = useCallback(
    (reason?: string, onAuthenticated?: PendingAuthCallback) => {
      if (authStatus === 'authenticated' && profileRef.current) {
        if (onAuthenticated) {
          void Promise.resolve(onAuthenticated(profileRef.current)).catch((err) => {
            console.error('Failed running authenticated action:', err);
          });
        }
        return;
      }
      setAuthError(null);
      pendingAuthCallbackRef.current = onAuthenticated ?? null;
      setAuthPromptReason(reason ?? null);
      setAuthPromptOpen(true);
    },
    [authStatus],
  );

  const closeAuthPrompt = useCallback(() => {
    pendingAuthCallbackRef.current = null;
    setAuthPromptOpen(false);
    setAuthPromptReason(null);
    setAuthError(null);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthBusy(true);
    isManualAuthFlowRef.current = true;

    try {
      const signedInUser = await signInWithGooglePopup();
      firebaseUserRef.current = signedInUser;
      setFirebaseUser(signedInUser);

      let existingProfile = await getUserProfile(signedInUser.uid);
      if (!existingProfile) {
        const restored = await syncLegacyFirestoreDataForUser(signedInUser, {
          force: true,
        });
        if (restored) {
          existingProfile = restored;
        }
      } else if (!hasAttemptedLegacyMigration(signedInUser.uid)) {
        void syncLegacyFirestoreDataForUser(signedInUser);
      }

      if (existingProfile) {
        setProfile(existingProfile);
        setAuthStatus('authenticated');
        attachProfileListener(signedInUser);
      } else {
        setProfile(null);
        setAuthStatus('needs_profile');
      }
    } catch (error) {
      setAuthError(getFriendlyAuthErrorMessage(error));
    } finally {
      isManualAuthFlowRef.current = false;
      setAuthBusy(false);
    }
  }, [attachProfileListener]);

  const registerWithGoogle = useCallback(
    async (displayName: string) => {
      const validation = validateDisplayName(displayName);
      if (!validation.valid) {
        setAuthError(validation.error ?? 'Nama tampilan tidak valid.');
        return;
      }

      setAuthError(null);
      setAuthBusy(true);
      isManualAuthFlowRef.current = true;

      try {
        const signedInUser = await signInWithGooglePopup();
        firebaseUserRef.current = signedInUser;
        setFirebaseUser(signedInUser);

        let existingProfile = await getUserProfile(signedInUser.uid);
        if (!existingProfile) {
          const restored = await syncLegacyFirestoreDataForUser(signedInUser, {
            force: true,
          });
          if (restored) {
            existingProfile = restored;
          }
        } else if (!hasAttemptedLegacyMigration(signedInUser.uid)) {
          void syncLegacyFirestoreDataForUser(signedInUser);
        }

        const finalProfile =
          existingProfile ??
          (await createUserProfile({
            uid: signedInUser.uid,
            name: validation.sanitized,
            email: signedInUser.email ?? '',
            photoURL: signedInUser.photoURL ?? '',
          }));

        setProfile(finalProfile);
        setAuthStatus('authenticated');
        attachProfileListener(signedInUser);
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
      } finally {
        isManualAuthFlowRef.current = false;
        setAuthBusy(false);
      }
    },
    [attachProfileListener],
  );

  const completeProfileSetup = useCallback(
    async (displayName: string) => {
      if (!firebaseUser) {
        setAuthError('Sesi Google tidak ditemukan. Silakan masuk ulang.');
        return;
      }

      const validation = validateDisplayName(displayName);
      if (!validation.valid) {
        setAuthError(validation.error ?? 'Nama tampilan tidak valid.');
        return;
      }

      setAuthError(null);
      setAuthBusy(true);

      try {
        const createdProfile = await createUserProfile({
          uid: firebaseUser.uid,
          name: validation.sanitized,
          email: firebaseUser.email ?? '',
          photoURL: firebaseUser.photoURL ?? '',
        });
        setProfile(createdProfile);
        setAuthStatus('authenticated');
        attachProfileListener(firebaseUser);
      } catch (error) {
        setAuthError(getFriendlyAuthErrorMessage(error));
      } finally {
        setAuthBusy(false);
      }
    },
    [attachProfileListener, firebaseUser],
  );

  const updateProfileName = useCallback(
    async (newName: string) => {
      if (!firebaseUser) {
        throw new Error('Anda belum login.');
      }
      await updateUserProfileName(firebaseUser.uid, newName);
    },
    [firebaseUser],
  );

  const updateAccountType = useCallback(
    async (accountType: AccountType) => {
      if (!firebaseUser) {
        throw new Error('Anda belum login.');
      }
      await updateUserAccountType(firebaseUser.uid, accountType);
    },
    [firebaseUser],
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    isManualAuthFlowRef.current = true;
    detachProfileListener();
    setFirebaseUser(null);
    setProfile(null);
    setEntitlement(DEFAULT_STARTER_ENTITLEMENT);
    setEntitlementLoaded(false);
    setHasServerEntitlement(false);
    lastSyncedRoleRef.current = null;
    setAuthStatus('unauthenticated');
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
    try {
      await logoutFirebase();
    } finally {
      isManualAuthFlowRef.current = false;
    }
  }, [detachProfileListener]);

  const isGuest = authStatus !== 'authenticated' || !profile;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authStatus,
        isGuest,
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
        loginWithGoogle,
        registerWithGoogle,
        completeProfileSetup,
        updateProfileName,
        updateAccountType,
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
