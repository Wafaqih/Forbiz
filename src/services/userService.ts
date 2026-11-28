import { syncJoinedTeamConnectionsName } from '@/src/services/teamService';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import type { AccountType, UserProfile } from '@/src/types/user';
import {
  apiFetch,
  createPollingSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';
import { validateDisplayName } from '@/src/utils/validation';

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
): Promise<void> {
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
