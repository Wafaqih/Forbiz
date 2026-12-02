import { syncJoinedTeamConnectionsName } from '@/src/services/teamService';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import type {
  AccountType,
  PublicUserProfile,
  ThemeMode,
  UserProfile,
  VisibilityScope,
} from '@/src/types/user';
import {
  ApiError,
  apiFetch,
  createPollingSubscription,
  isPermissionDeniedError,
  notifyTopic,
  setClientSessionToken,
} from '@/src/utils/apiClient';
import {
  validateDisplayName,
  validateTelegram,
  validateUsername,
  validateWhatsapp,
} from '@/src/utils/validation';

export async function getUserProfile(_uid: string): Promise<UserProfile | null> {
  const res = await apiFetch<{ profile: UserProfile | null }>('/api/users/me');
  return res.profile ? hydrateTimestamps(res.profile) : null;
}

export interface CreateUserProfileInput {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
}

export async function createUserProfile(
  input: CreateUserProfileInput,
): Promise<UserProfile> {
  const validation = validateDisplayName(input.name);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Nama tampilan tidak valid.');
  }

  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me', {
    method: 'POST',
    body: {
      name: validation.sanitized,
      photoURL: input.photoURL.slice(0, 1000),
    },
  });

  notifyTopic(`user:${input.uid}`);
  if (!res.profile) {
    throw new Error('Profil pengguna gagal dibuat di server.');
  }
  return hydrateTimestamps(res.profile);
}

export async function updateUserProfileName(
  uid: string,
  rawName: string,
): Promise<UserProfile> {
  const validation = validateDisplayName(rawName);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Nama tampilan tidak valid.');
  }

  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/name', {
    method: 'PATCH',
    body: { name: validation.sanitized },
  });

  const currentAccountType = res.profile?.accountType ?? 'standard';
  await syncJoinedTeamConnectionsName(
    uid,
    validation.sanitized,
    currentAccountType,
  );
  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function updateUserUsername(
  uid: string,
  rawUsername: string,
): Promise<UserProfile> {
  const validation = validateUsername(rawUsername);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Username tidak valid.');
  }

  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/username', {
    method: 'PATCH',
    body: { username: validation.sanitized },
  });

  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function updateUserEmail(
  uid: string,
  rawEmail: string,
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/email', {
    method: 'PATCH',
    body: { email: rawEmail.trim() },
  });

  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function updateUserContact(
  uid: string,
  input: { whatsapp: string; telegram: string },
): Promise<UserProfile> {
  const waValidation = validateWhatsapp(input.whatsapp);
  if (!waValidation.valid) {
    throw new Error(waValidation.error ?? 'Nomor WhatsApp tidak valid.');
  }
  const tgValidation = validateTelegram(input.telegram);
  if (!tgValidation.valid) {
    throw new Error(tgValidation.error ?? 'Username Telegram tidak valid.');
  }

  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/contact', {
    method: 'PATCH',
    body: {
      whatsapp: waValidation.sanitized,
      telegram: tgValidation.sanitized,
    },
  });

  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function updateUserVisibility(
  uid: string,
  input: {
    contactVisibility?: VisibilityScope;
    paymentVisibility?: VisibilityScope;
    otherInfoVisibility?: VisibilityScope;
  },
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/visibility', {
    method: 'PATCH',
    body: input,
  });

  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function getPublicUserProfile(
  uid: string,
): Promise<PublicUserProfile | null> {
  try {
    const res = await apiFetch<{ profile: PublicUserProfile | null }>(
      `/api/users/${encodeURIComponent(uid)}/public-profile`,
      { authMode: 'optional' },
    );
    return res.profile ? hydrateTimestamps(res.profile) : null;
  } catch (error) {
    if (
      isPermissionDeniedError(error) ||
      (error instanceof ApiError && error.status === 404)
    ) {
      return null;
    }
    throw error;
  }
}

export async function getPublicUserProfileByUsername(
  username: string,
): Promise<PublicUserProfile | null> {
  const clean = username.trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return null;
  try {
    const res = await apiFetch<{ profile: PublicUserProfile | null }>(
      `/api/users/by-username/${encodeURIComponent(clean)}/public-profile`,
      { authMode: 'optional' },
    );
    return res.profile ? hydrateTimestamps(res.profile) : null;
  } catch (error) {
    if (
      isPermissionDeniedError(error) ||
      (error instanceof ApiError && error.status === 404)
    ) {
      return null;
    }
    throw error;
  }
}

export async function saveUserPassword(
  uid: string,
  input: { newPassword: string; currentPassword?: string },
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile; sessionToken?: string }>(
    '/api/users/me/password',
    {
      method: 'PUT',
      body: input,
    },
  );

  if (res.sessionToken) {
    setClientSessionToken(res.sessionToken);
  }
  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export async function updateUserAccountType(
  uid: string,
  accountType: AccountType,
): Promise<void> {
  await apiFetch<{ profile: UserProfile }>('/api/users/me/account-type', {
    method: 'PATCH',
    body: { accountType },
  });

  notifyTopic(`user:${uid}`);
}

export async function updateUserThemePreference(
  uid: string,
  themePreference: ThemeMode,
): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>('/api/users/me/theme', {
    method: 'PATCH',
    body: { themePreference },
  });

  notifyTopic(`user:${uid}`);
  return hydrateTimestamps(res.profile);
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    `user:${uid}`,
    () => getUserProfile(uid),
    onData,
    onError,
    10000,
  );
}
