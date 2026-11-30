import { toCompatTimestamp, type CompatTimestamp as Timestamp } from '@/src/types/timestamp';

export function formatIndonesianDate(
  timestamp?: Timestamp | string | Date | null,
): string {
  const compat = toCompatTimestamp(timestamp);
  if (!compat) {
    return '-';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(compat.toDate());
}

export function formatIndonesianDateTime(
  timestamp?: Timestamp | string | Date | null,
): string {
  const compat = toCompatTimestamp(timestamp);
  if (!compat) {
    return '-';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(compat.toDate());
}

export function formatIndonesianDayDate(
  timestamp?: Timestamp | string | Date | null,
  fallbackDate?: Date,
): string {
  const compat = toCompatTimestamp(timestamp);
  const date = compat ? compat.toDate() : fallbackDate;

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
