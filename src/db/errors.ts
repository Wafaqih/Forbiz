export class AppHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.name = 'AppHttpError';
    this.status = status;
    this.code = code;
  }
}

export function isAppHttpError(err: unknown): err is AppHttpError {
  return err instanceof AppHttpError;
}

const TRANSIENT_DB_CODES = new Set([
  'ENOENT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  '57P01',
  '57P02',
  '57P03',
  '57P04',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '53300',
]);

export function isTransientDbError(err: unknown, depth = 0): boolean {
  if (!err || depth > 6) return false;
  if (typeof err === 'object') {
    const obj = err as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
      errors?: unknown[];
    };
    const code = typeof obj.code === 'string' ? obj.code : '';
    const msg = typeof obj.message === 'string' ? obj.message : '';
    if (TRANSIENT_DB_CODES.has(code)) return true;
    if (
      msg.includes('.s.PGSQL.') ||
      msg.includes('Connection terminated') ||
      msg.includes('Client has encountered a connection error') ||
      msg.includes('server closed the connection unexpectedly') ||
      msg.includes('the database system is starting up') ||
      msg.includes('the database system is shutting down') ||
      msg.includes('remaining connection slots') ||
      msg.includes('sorry, too many clients already') ||
      msg.includes('timeout expired') ||
      msg.includes('timeout exceeded when trying to connect') ||
      msg.includes('broken pipe') ||
      msg.includes('ECONNRESET') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('EPIPE') ||
      msg.includes('EAI_AGAIN') ||
      msg.includes('connect ENOENT')
    ) {
      return true;
    }
    if (obj.cause && isTransientDbError(obj.cause, depth + 1)) {
      return true;
    }
    if (Array.isArray(obj.errors)) {
      for (const inner of obj.errors) {
        if (isTransientDbError(inner, depth + 1)) return true;
      }
    }
  }
  return false;
}

const DEFAULT_RETRY_DELAYS_MS = [550, 1300, 2600];

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  delaysMs: readonly number[] = DEFAULT_RETRY_DELAYS_MS,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransientDbError(error) || attempt >= delaysMs.length) {
        throw error;
      }
      const baseDelay = delaysMs[attempt] ?? 600;
      const jitter = Math.floor(Math.random() * 250);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
    }
  }
}

function getRootErrorMessage(error: unknown, depth = 0): string {
  if (!error || depth > 5) return 'Unknown error';
  if (typeof error === 'object') {
    const obj = error as { cause?: unknown; message?: unknown; code?: unknown };
    if (obj.cause && obj.cause !== error) {
      const nested = getRootErrorMessage(obj.cause, depth + 1);
      if (nested && nested !== 'Unknown error') return nested;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    if (typeof obj.code === 'string' && obj.code.trim()) {
      return obj.code.trim();
    }
  }
  return String(error);
}

export function logDbError(context: string, error: unknown): void {
  if (isTransientDbError(error)) {
    console.warn(`Transient DB error in ${context}:`, getRootErrorMessage(error));
  } else {
    console.error(`Database query failed in ${context}:`, error);
  }
}

export function isSafeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function isSafeConnectionId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 3 &&
    value.length <= 260 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function isSafeToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 16 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function sanitizeExternalUrl(raw: unknown, maxLen = 500): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    throw new AppHttpError(400, 'URL tidak valid atau tidak diizinkan.', 'INVALID_URL');
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new AppHttpError(400, 'URL hanya mendukung protokol http atau https.', 'INVALID_URL');
      }
      return parsed.toString().slice(0, maxLen);
    } catch (err) {
      if (isAppHttpError(err)) throw err;
      throw new AppHttpError(400, 'Format URL tidak valid.', 'INVALID_URL');
    }
  }
  return trimmed;
}

export function sanitizeHttpOnlyUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AppHttpError(400, 'URL file tidak valid.', 'INVALID_URL');
  }
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AppHttpError(400, 'URL file tidak valid.', 'INVALID_URL');
    }
    return parsed.toString();
  } catch (err) {
    if (isAppHttpError(err)) throw err;
    throw new AppHttpError(400, 'URL file tidak valid.', 'INVALID_URL');
  }
}
