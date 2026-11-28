import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';

export type AccountType = 'standard' | 'pic' | 'creator' | 'team';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoURL: string;
  accountType?: AccountType;
  upgradedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentInfo {
  uid: string;
  providerName: string;
  accountNumber: string;
  accountHolder: string;
  activeMethodId?: string;
  updatedAt: Timestamp;
}

export interface PaymentMethod {
  id: string;
  uid: string;
  providerName: string;
  accountNumber: string;
  accountHolder: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export function maskAccountHolder(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return '*';
      return `${word[0]}${'*'.repeat(word.length - 1)}`;
    })
    .join(' ');
}

export type TeamRelationType = 'member' | 'partner';
export type TeamInviteMode = 'email' | 'link';
export type TeamInviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export interface TeamInvite {
  id: string;
  inviteToken: string;
  inviterId: string;
  inviterName: string;
  relationType: TeamRelationType;
  teamLabel: string;
  inviteMode: TeamInviteMode;
  targetEmail: string;
  status: TeamInviteStatus;
  acceptedByUid: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type TeamConnectionStatus = 'active' | 'removed';

export interface TeamConnection {
  connectionId: string;
  inviterId: string;
  inviterName: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberAccountType: AccountType;
  relationType: TeamRelationType;
  teamName: string;
  inviteId: string;
  status: TeamConnectionStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'needs_profile'
  | 'authenticated';

