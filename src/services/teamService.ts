import { hydrateTimestamps, type Unsubscribe } from '@/src/types/timestamp';
import type {
  AccountType,
  PaymentInfo,
  PaymentMethod,
  TeamConnection,
  TeamInvite,
  TeamInviteMode,
  TeamRelationType,
  UserProfile,
} from '@/src/types/user';
import {
  ApiError,
  apiFetch,
  createPollingSubscription,
  isPermissionDeniedError,
  notifyTopic,
} from '@/src/utils/apiClient';

export const PAYMENT_PROVIDER_MAX_LENGTH = 60;
export const PAYMENT_NUMBER_MAX_LENGTH = 60;
export const PAYMENT_HOLDER_MAX_LENGTH = 80;
export const TEAM_LABEL_MAX_LENGTH = 100;

export function generateInviteToken(length = 28): string {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function getPaymentInfo(uid: string): Promise<PaymentInfo | null> {
  try {
    const res = await apiFetch<{ info: PaymentInfo | null }>(
      `/api/payment-info/${encodeURIComponent(uid)}`,
      { authMode: 'optional' },
    );
    return res.info ? hydrateTimestamps(res.info) : null;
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

export function subscribeMyPaymentInfo(
  uid: string,
  onData: (info: PaymentInfo | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    `payment-info:${uid}`,
    () => getPaymentInfo(uid),
    onData,
    onError,
    10000,
  );
}

function sanitizePaymentInput(input: {
  providerName: string;
  accountNumber: string;
  accountHolder: string;
}) {
  const providerName = input.providerName.trim().slice(0, PAYMENT_PROVIDER_MAX_LENGTH);
  const accountNumber = input.accountNumber.trim().slice(0, PAYMENT_NUMBER_MAX_LENGTH);
  const accountHolder = input.accountHolder.trim().slice(0, PAYMENT_HOLDER_MAX_LENGTH);

  if (!providerName) {
    throw new Error('Nama Bank atau E-Wallet wajib diisi.');
  }
  if (!accountNumber) {
    throw new Error('Nomor rekening atau nomor E-Wallet wajib diisi.');
  }
  if (!accountHolder) {
    throw new Error('Nama pemilik rekening wajib diisi.');
  }

  return { providerName, accountNumber, accountHolder };
}

export async function saveMyPaymentInfo(
  uid: string,
  input: {
    providerName: string;
    accountNumber: string;
    accountHolder: string;
  },
): Promise<void> {
  const clean = sanitizePaymentInput(input);
  await apiFetch<{ info: PaymentInfo }>('/api/payment-info/me', {
    method: 'PUT',
    body: clean,
  });
  notifyTopic(`payment-info:${uid}`);
}

export async function deleteMyPaymentInfo(uid: string): Promise<void> {
  await apiFetch<{ ok: true }>('/api/payment-info/me', {
    method: 'DELETE',
  });
  notifyTopic(`payment-info:${uid}`);
}

export function subscribeMyPaymentMethods(
  uid: string,
  onData: (methods: PaymentMethod[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    `payment-methods:${uid}`,
    async () => {
      const res = await apiFetch<{ methods: PaymentMethod[] }>(
        '/api/payment-methods/me',
      );
      const items = hydrateTimestamps(res.methods ?? []);
      items.sort(
        (a, b) =>
          (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    10000,
  );
}

export async function addMyPaymentMethod(
  uid: string,
  input: {
    providerName: string;
    accountNumber: string;
    accountHolder: string;
  },
  setAsDisplayed: boolean,
): Promise<string> {
  const clean = sanitizePaymentInput(input);
  const res = await apiFetch<{ id: string }>('/api/payment-methods/me', {
    method: 'POST',
    body: { ...clean, setAsDisplayed },
  });
  notifyTopic(`payment-methods:${uid}`, `payment-info:${uid}`);
  return res.id;
}

export async function updateMyPaymentMethod(
  uid: string,
  methodId: string,
  input: {
    providerName: string;
    accountNumber: string;
    accountHolder: string;
  },
  isCurrentlyDisplayed: boolean,
): Promise<void> {
  const clean = sanitizePaymentInput(input);
  await apiFetch<{ ok: true }>(
    `/api/payment-methods/me/${encodeURIComponent(methodId)}`,
    {
      method: 'PUT',
      body: { ...clean, isCurrentlyDisplayed },
    },
  );
  notifyTopic(`payment-methods:${uid}`, `payment-info:${uid}`);
}

export async function selectDisplayedPaymentMethod(
  uid: string,
  method: PaymentMethod,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/payment-methods/me/${encodeURIComponent(method.id)}/select`,
    {
      method: 'POST',
    },
  );
  notifyTopic(`payment-info:${uid}`);
}

export async function deleteMyPaymentMethod(
  uid: string,
  methodId: string,
  wasCurrentlyDisplayed: boolean,
  nextActiveMethod: PaymentMethod | null,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/payment-methods/me/${encodeURIComponent(methodId)}`,
    {
      method: 'DELETE',
      body: {
        wasCurrentlyDisplayed,
        nextActiveMethodId: nextActiveMethod?.id ?? null,
      },
    },
  );
  notifyTopic(`payment-methods:${uid}`, `payment-info:${uid}`);
}

export async function createTeamInvite(input: {
  inviterId: string;
  inviterName: string;
  inviterEmail: string;
  inviterUsername?: string;
  relationType: TeamRelationType;
  teamLabel?: string;
  inviteMode: TeamInviteMode;
  targetEmail?: string;
  targetIdentifier?: string;
}): Promise<TeamInvite> {
  const rawTarget =
    input.inviteMode === 'email'
      ? (input.targetIdentifier ?? input.targetEmail ?? '').trim()
      : '';
  const isEmailTarget = rawTarget.includes('@') && !rawTarget.startsWith('@');
  const normalizedEmail = isEmailTarget ? rawTarget.toLowerCase() : '';
  const cleanUsername =
    input.inviteMode === 'email' && !isEmailTarget
      ? rawTarget.replace(/^@+/, '').toLowerCase()
      : '';

  if (input.inviteMode === 'email') {
    if (!rawTarget) {
      throw new Error('Masukkan email atau username tujuan.');
    }
    if (isEmailTarget) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new Error('Masukkan alamat email yang valid.');
      }
      if (
        input.inviterEmail.trim() &&
        normalizedEmail === input.inviterEmail.trim().toLowerCase()
      ) {
        throw new Error('Anda tidak dapat mengundang email Anda sendiri.');
      }
    } else {
      if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername) || !/[a-z0-9]/.test(cleanUsername)) {
        throw new Error(
          'Username harus 3–30 karakter (huruf kecil, angka, atau garis bawah).',
        );
      }
      if (
        input.inviterUsername &&
        cleanUsername === input.inviterUsername.trim().toLowerCase()
      ) {
        throw new Error('Anda tidak dapat mengundang username Anda sendiri.');
      }
    }
  }

  const cleanLabel = (input.teamLabel ?? '').trim().slice(0, TEAM_LABEL_MAX_LENGTH);
  const res = await apiFetch<{ invite: TeamInvite }>('/api/team-invites', {
    method: 'POST',
    body: {
      inviterName: (input.inviterName.trim() || 'Kreator').slice(0, 80),
      relationType: input.relationType,
      teamLabel: cleanLabel,
      inviteMode: input.inviteMode,
      targetEmail: normalizedEmail,
      targetIdentifier: rawTarget,
    },
  });

  notifyTopic(`team-invites:sent:${input.inviterId}`, 'team-invites:sent');
  return hydrateTimestamps(res.invite);
}

export async function activateTeamInviteLink(input: {
  inviterId: string;
  inviterName: string;
  relationType: TeamRelationType;
}): Promise<TeamInvite> {
  const res = await apiFetch<{ invite: TeamInvite }>('/api/team-invites/link/activate', {
    method: 'POST',
    body: {
      inviterName: (input.inviterName.trim() || 'Kreator').slice(0, 80),
      relationType: input.relationType,
    },
  });
  notifyTopic(`team-invites:sent:${input.inviterId}`, 'team-invites:sent');
  return hydrateTimestamps(res.invite);
}

export async function disableTeamInviteLink(input: {
  inviterId: string;
  relationType: TeamRelationType;
}): Promise<TeamInvite> {
  const res = await apiFetch<{ invite: TeamInvite }>('/api/team-invites/link/disable', {
    method: 'POST',
    body: {
      relationType: input.relationType,
    },
  });
  notifyTopic(`team-invites:sent:${input.inviterId}`, 'team-invites:sent');
  return hydrateTimestamps(res.invite);
}

export async function regenerateTeamInviteLink(input: {
  inviterId: string;
  inviterName: string;
  relationType: TeamRelationType;
}): Promise<TeamInvite> {
  const res = await apiFetch<{ invite: TeamInvite }>(
    '/api/team-invites/link/regenerate',
    {
      method: 'POST',
      body: {
        inviterName: (input.inviterName.trim() || 'Kreator').slice(0, 80),
        relationType: input.relationType,
      },
    },
  );
  notifyTopic(`team-invites:sent:${input.inviterId}`, 'team-invites:sent');
  return hydrateTimestamps(res.invite);
}

export async function getTeamInviteByToken(
  inviteToken: string,
): Promise<TeamInvite | null> {
  try {
    const res = await apiFetch<{ invite: TeamInvite | null }>(
      `/api/team-invites/${encodeURIComponent(inviteToken)}`,
      { authMode: 'optional' },
    );
    return res.invite ? hydrateTimestamps(res.invite) : null;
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

export async function revokeTeamInvite(inviteId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/team-invites/${encodeURIComponent(inviteId)}/revoke`,
    { method: 'POST' },
  );
  notifyTopic('team-invites:sent');
}

export async function deleteTeamInvite(inviteId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/team-invites/${encodeURIComponent(inviteId)}`,
    { method: 'DELETE' },
  );
  notifyTopic('team-invites:sent');
}

export async function declineTeamInvite(inviteId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/team-invites/${encodeURIComponent(inviteId)}/decline`,
    { method: 'POST' },
  );
  notifyTopic('team-invites:incoming');
}

export async function acceptTeamInvite(
  invite: TeamInvite,
  profile: UserProfile,
): Promise<void> {
  if (invite.inviterId === profile.uid) {
    throw new Error('Anda tidak dapat menerima undangan Anda sendiri.');
  }
  if (invite.status !== 'pending') {
    throw new Error('Undangan ini sudah tidak aktif atau telah diproses.');
  }

  const recipientAccountType: AccountType = profile.accountType ?? 'standard';
  if (invite.relationType === 'member' && recipientAccountType === 'creator') {
    throw new Error(
      'Undangan Anggota hanya ditujukan untuk pengguna Starter/Standar.',
    );
  }

  await apiFetch<{ ok: true }>(
    `/api/team-invites/${encodeURIComponent(invite.id)}/accept`,
    {
      method: 'POST',
      body: { inviteToken: invite.inviteToken },
    },
  );

  notifyTopic(
    'team-invites:incoming',
    `team-invites:sent:${invite.inviterId}`,
    `team-connections:owned:${invite.inviterId}`,
    `team-connections:joined:${profile.uid}`,
  );
}

export function subscribeSentTeamInvites(
  inviterId: string,
  onData: (invites: TeamInvite[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    [`team-invites:sent:${inviterId}`, 'team-invites:sent'],
    async () => {
      const res = await apiFetch<{ invites: TeamInvite[] }>(
        '/api/team-invites/sent',
      );
      const items = hydrateTimestamps(res.invites ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    8000,
  );
}

export function subscribeIncomingTeamInvites(
  email: string,
  onData: (invites: TeamInvite[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const normalized = email.trim().toLowerCase();
  return createPollingSubscription(
    [`team-invites:incoming:${normalized}`, 'team-invites:incoming'],
    async () => {
      const res = await apiFetch<{ invites: TeamInvite[] }>(
        '/api/team-invites/incoming',
      );
      const items = hydrateTimestamps(res.invites ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    8000,
  );
}

export function subscribeMyTeamConnections(
  inviterId: string,
  onData: (connections: TeamConnection[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    [`team-connections:owned:${inviterId}`, 'team-connections:owned'],
    async () => {
      const res = await apiFetch<{ connections: TeamConnection[] }>(
        '/api/team-connections/owned',
      );
      const items = hydrateTimestamps(res.connections ?? []);
      items.sort((a, b) => a.teamName.localeCompare(b.teamName, 'id'));
      return items;
    },
    onData,
    onError,
    8000,
  );
}

export function subscribeJoinedTeamConnections(
  memberId: string,
  onData: (connections: TeamConnection[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createPollingSubscription(
    [`team-connections:joined:${memberId}`, 'team-connections:joined'],
    async () => {
      const res = await apiFetch<{ connections: TeamConnection[] }>(
        '/api/team-connections/joined',
      );
      const items = hydrateTimestamps(res.connections ?? []);
      items.sort(
        (a, b) =>
          (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
      );
      return items;
    },
    onData,
    onError,
    8000,
  );
}

export async function syncJoinedTeamConnectionsName(
  uid: string,
  displayName: string,
  accountType: AccountType = 'standard',
): Promise<void> {
  const cleanName = displayName.trim().slice(0, 80);
  if (!cleanName) return;

  await apiFetch<{ ok: true }>('/api/team-connections/sync-name', {
    method: 'POST',
    body: { displayName: cleanName, accountType },
  });
  notifyTopic(`team-connections:joined:${uid}`, 'team-connections:joined');
}

export async function promoteConnectionToPartner(
  connectionId: string,
): Promise<TeamInvite> {
  const res = await apiFetch<{ invite: TeamInvite }>(
    `/api/team-connections/${encodeURIComponent(connectionId)}/promote`,
    { method: 'POST' },
  );
  notifyTopic('team-invites:sent', 'team-connections:owned');
  return hydrateTimestamps(res.invite);
}

export async function downgradePartnerToMember(
  connectionId: string,
): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/team-connections/${encodeURIComponent(connectionId)}/downgrade`,
    { method: 'POST' },
  );
  notifyTopic('team-connections:owned', 'team-connections:joined');
}

export async function removeTeamConnection(connectionId: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/team-connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE' },
  );
  notifyTopic('team-connections:owned', 'team-connections:joined');
}
