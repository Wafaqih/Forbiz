import {
  buildSocialAccountUrl,
  normalizeSocialUsername,
  type SocialAccount,
  type SocialPlatform,
} from '@/src/types/socialMedia';
import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import {
  apiFetch,
  createPollingSubscription,
  notifyTopic,
} from '@/src/utils/apiClient';

export const SOCIAL_USERNAME_MAX_LENGTH = 100;
export const SOCIAL_URL_MAX_LENGTH = 500;

export async function getSocialAccounts(_uid: string): Promise<SocialAccount[]> {
  const res = await apiFetch<{ accounts: SocialAccount[] }>('/api/social-accounts/me');
  const items = hydrateTimestamps(res.accounts ?? []);
  items.sort(
    (a, b) =>
      (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
  );
  return items;
}

export function subscribeSocialAccounts(
  uid: string,
  onData: (accounts: SocialAccount[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    `social-accounts:${uid}`,
    () => getSocialAccounts(uid),
    onData,
    onError,
    10000,
  );
}

export async function addSocialAccount(
  uid: string,
  input: {
    platform: SocialPlatform;
    username: string;
    accountUrl?: string;
    followersCount?: number | null;
  },
): Promise<string> {
  const username = normalizeSocialUsername(input.username).slice(
    0,
    SOCIAL_USERNAME_MAX_LENGTH,
  );
  if (!username) {
    throw new Error('Username akun media sosial wajib diisi.');
  }
  const accountUrl = (
    input.accountUrl?.trim() || buildSocialAccountUrl(input.platform, username)
  ).slice(0, SOCIAL_URL_MAX_LENGTH);

  const res = await apiFetch<{ id: string }>('/api/social-accounts/me', {
    method: 'POST',
    body: {
      platform: input.platform,
      username,
      accountUrl,
      followersCount:
        input.followersCount === undefined ? null : input.followersCount,
    },
  });

  notifyTopic(`social-accounts:${uid}`);
  return res.id;
}

export async function updateSocialAccount(
  uid: string,
  accountId: string,
  input: {
    platform: SocialPlatform;
    username: string;
    accountUrl?: string;
    followersCount?: number | null;
  },
): Promise<void> {
  const username = normalizeSocialUsername(input.username).slice(
    0,
    SOCIAL_USERNAME_MAX_LENGTH,
  );
  if (!username) {
    throw new Error('Username akun media sosial wajib diisi.');
  }
  const accountUrl = (
    input.accountUrl?.trim() || buildSocialAccountUrl(input.platform, username)
  ).slice(0, SOCIAL_URL_MAX_LENGTH);

  await apiFetch<{ ok: true }>(
    `/api/social-accounts/me/${encodeURIComponent(accountId)}`,
    {
      method: 'PUT',
      body: {
        platform: input.platform,
        username,
        accountUrl,
        followersCount:
          input.followersCount === undefined ? null : input.followersCount,
      },
    },
  );

  notifyTopic(`social-accounts:${uid}`);
}

export async function deleteSocialAccount(
  uid: string,
  accountId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/social-accounts/me/${encodeURIComponent(accountId)}`,
    {
      method: 'DELETE',
    },
  );

  notifyTopic(`social-accounts:${uid}`);
}
