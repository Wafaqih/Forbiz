import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';

export function formatIndonesianDate(timestamp?: Timestamp | null): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') {
    return '-';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(timestamp.toDate());
}

export function formatIndonesianDateTime(timestamp?: Timestamp | null): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') {
    return '-';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp.toDate());
}

export function formatIndonesianDayDate(
  timestamp?: Timestamp | null,
  fallbackDate?: Date,
): string {
  const date =
    timestamp && typeof timestamp.toDate === 'function'
      ? timestamp.toDate()
      : fallbackDate;

  if (!date) {
    return '-';
  }

  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}
