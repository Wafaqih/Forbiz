export interface CompatTimestamp {
  seconds: number;
  nanoseconds: number;
  toDate(): Date;
  toMillis(): number;
}

export type Unsubscribe = () => void;

const TIMESTAMP_KEYS = new Set([
  'createdAt',
  'updatedAt',
  'publishedAt',
  'upgradedAt',
  'submittedAt',
  'takenUntil',
  'claimedAt',
  'joinedAt',
  'recapCreatedAt',
  'submissionOpenAt',
  'submissionCloseAt',
  'submissionTargetFixedDeadlineAt',
  'deadlineAt',
  'completedAt',
  'cancelledAt',
  'archivedAt',
  'sensitiveVaultUpdatedAt',
  'approvalUpdatedAt',
  'revisionSubmittedAt',
]);

export function toCompatTimestamp(value: unknown): CompatTimestamp | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  let date: Date;

  if (
    typeof value === 'object' &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    date = (value as { toDate(): Date }).toDate();
  } else if (
    typeof value === 'object' &&
    typeof (value as { seconds?: unknown }).seconds === 'number'
  ) {
    const obj = value as { seconds: number; nanoseconds?: number };
    const ms = obj.seconds * 1000 + Math.floor((obj.nanoseconds ?? 0) / 1_000_000);
    date = new Date(ms);
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    date = new Date(value);
  } else if (typeof value === 'string') {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    date = parsed;
  } else {
    return null;
  }

  const ms = date.getTime();
  if (!Number.isFinite(ms)) {
    return null;
  }

  const seconds = Math.floor(ms / 1000);
  const nanoseconds = (ms % 1000) * 1_000_000;

  return {
    seconds,
    nanoseconds,
    toDate: () => new Date(ms),
    toMillis: () => ms,
  };
}

export function fromMillis(ms: number): CompatTimestamp {
  return toCompatTimestamp(ms)!;
}

export function hydrateTimestamps<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map((item) => hydrateTimestamps(item)) as unknown as T;
  }

  if (typeof input === 'object') {
    if (
      typeof (input as { toDate?: unknown }).toDate === 'function' &&
      typeof (input as { toMillis?: unknown }).toMillis === 'function'
    ) {
      return input;
    }

    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (key === 'history' && Array.isArray(val)) {
        out[key] = val;
      } else if (TIMESTAMP_KEYS.has(key)) {
        out[key] = val === null ? null : toCompatTimestamp(val);
      } else if (val !== null && typeof val === 'object') {
        out[key] = hydrateTimestamps(val);
      } else {
        out[key] = val;
      }
    }
    return out as T;
  }

  return input;
}
