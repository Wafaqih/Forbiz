import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';

export type SocialPlatform =
  | 'Instagram'
  | 'Tiktok'
  | 'Youtube'
  | 'X'
  | 'Threads'
  | 'Facebook';

export const SOCIAL_PLATFORMS: SocialPlatform[] = [
  'Instagram',
  'Tiktok',
  'Youtube',
  'X',
  'Threads',
  'Facebook',
];

export interface SocialAccount {
  id: string;
  uid: string;
  platform: SocialPlatform;
  username: string; // Nama tampilan akun atau nama pengguna
  accountUrl?: string; // Link akun (opsional)
  followersCount?: number | null; // Jumlah followers (opsional)
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SocialMediaQuestionSettings {
  platforms: SocialPlatform[];
  allowManual?: boolean;
}

export interface SocialMediaAccountAnswerValue {
  platform: SocialPlatform;
  username: string;
  accountUrl?: string;
  followersCount?: number | null;
}

export type SocialMediaAnswer = Record<string, SocialMediaAccountAnswerValue>; // platform -> answer value

export function normalizeSocialUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function buildSocialAccountUrl(
  platform: SocialPlatform,
  rawUsername: string,
): string {
  const username = normalizeSocialUsername(rawUsername);
  if (!username) return '';
  const encoded = encodeURIComponent(username);
  switch (platform) {
    case 'Instagram':
      return `https://instagram.com/${encoded}`;
    case 'Tiktok':
      return `https://www.tiktok.com/@${encoded}`;
    case 'Youtube':
      return `https://www.youtube.com/@${encoded}`;
    case 'X':
      return `https://x.com/${encoded}`;
    case 'Threads':
      return `https://www.threads.net/@${encoded}`;
    case 'Facebook':
      return `https://www.facebook.com/${encoded}`;
  }
}

export function formatFollowersCount(count: number): string {
  return new Intl.NumberFormat('id-ID').format(count);
}
