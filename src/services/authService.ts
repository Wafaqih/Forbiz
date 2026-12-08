import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '@/src/config/firebase';
import { hydrateTimestamps } from '@/src/types/timestamp';
import type { UserProfile } from '@/src/types/user';
import { apiFetch, setClientSessionToken } from '@/src/utils/apiClient';

export async function fetchAuthSession(): Promise<{
  authenticated: boolean;
  profile: UserProfile | null;
}> {
  const res = await apiFetch<{
    authenticated: boolean;
    profile: UserProfile | null;
  }>('/api/auth/session', { authMode: 'optional' });
  const authenticated = Boolean(res.authenticated && res.profile);
  if (!authenticated) {
    setClientSessionToken(null);
  }
  return {
    authenticated,
    profile: res.profile ? hydrateTimestamps(res.profile) : null,
  };
}

export async function instantRegisterAccount(name: string): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile; sessionToken?: string }>(
    '/api/auth/instant-register',
    {
      method: 'POST',
      authMode: 'none',
      body: { name },
    },
  );
  if (res.sessionToken) {
    setClientSessionToken(res.sessionToken);
  }
  return hydrateTimestamps(res.profile);
}

export async function loginWithIdentifierPassword(
  identifier: string,
  password: string,
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile; sessionToken?: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      authMode: 'none',
      body: { identifier, password },
    },
  );
  if (res.sessionToken) {
    setClientSessionToken(res.sessionToken);
  }
  return hydrateTimestamps(res.profile);
}

export async function signInWithGooglePopup(): Promise<{
  profile: UserProfile;
  isNewUser: boolean;
  firebaseUser: User;
}> {
  const credential = await signInWithPopup(auth, googleProvider);
  const idToken = await credential.user.getIdToken(true);
  const res = await apiFetch<{
    profile: UserProfile;
    isNewUser: boolean;
    sessionToken?: string;
  }>('/api/auth/google', {
    method: 'POST',
    authMode: 'none',
    body: { idToken },
  });
  if (res.sessionToken) {
    setClientSessionToken(res.sessionToken);
  }
  return {
    profile: hydrateTimestamps(res.profile),
    isNewUser: Boolean(res.isNewUser),
    firebaseUser: credential.user,
  };
}

export async function linkGoogleAccountPopup(): Promise<{
  profile: UserProfile;
  firebaseUser: User;
}> {
  const credential = await signInWithPopup(auth, googleProvider);
  const idToken = await credential.user.getIdToken(true);
  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/link-google', {
    method: 'POST',
    body: { idToken },
  });
  return {
    profile: hydrateTimestamps(res.profile),
    firebaseUser: credential.user,
  };
}

export async function logoutAuthSession(): Promise<void> {
  try {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      authMode: 'none',
    });
  } finally {
    setClientSessionToken(null);
  }
  try {
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // Ignore Firebase client signOut failures after server session is cleared
  }
}

export async function requestAccountPasswordResetOtp(
  email: string,
): Promise<{
  ok: boolean;
  maskedEmail: string;
  cooldownSeconds: number;
  expiresInSeconds: number;
}> {
  return apiFetch<{
    ok: boolean;
    maskedEmail: string;
    cooldownSeconds: number;
    expiresInSeconds: number;
  }>('/api/auth/forgot-password/request', {
    method: 'POST',
    authMode: 'none',
    body: { email },
  });
}

export async function confirmAccountPasswordResetOtp(input: {
  email: string;
  otp: string;
  newPassword: string;
}): Promise<UserProfile> {
  const res = await apiFetch<{
    ok: boolean;
    profile: UserProfile;
    sessionToken?: string;
  }>('/api/auth/forgot-password/confirm', {
    method: 'POST',
    authMode: 'none',
    body: input,
  });
  if (res.sessionToken) {
    setClientSessionToken(res.sessionToken);
  }
  return hydrateTimestamps(res.profile);
}

