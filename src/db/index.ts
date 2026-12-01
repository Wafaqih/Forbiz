import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { withDbRetry } from './errors.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function extractSqlText(queryTextOrConfig: unknown): string {
  if (typeof queryTextOrConfig === 'string') return queryTextOrConfig;
  if (
    queryTextOrConfig &&
    typeof queryTextOrConfig === 'object' &&
    'text' in queryTextOrConfig &&
    typeof (queryTextOrConfig as { text?: unknown }).text === 'string'
  ) {
    return (queryTextOrConfig as { text: string }).text;
  }
  return '';
}

function isSafeRetryableReadQuery(sqlText: string): boolean {
  const normalized = sqlText.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith('select ')) {
    return !/\bfor\s+(?:no\s+key\s+)?(?:update|share)\b/i.test(normalized);
  }
  if (normalized.startsWith('with ')) {
    return !/\b(?:insert\s+into|delete\s+from|update\s+["\w]+\s+set|for\s+(?:no\s+key\s+)?(?:update|share))\b/i.test(
      normalized,
    );
  }
  return false;
}

function attachTransientPoolRetries(pool: Pool): void {
  const marker = '__transientRetryWrapped';
  const tagged = pool as unknown as Record<string, unknown>;
  if (tagged[marker]) return;
  tagged[marker] = true;

  const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => unknown;
  const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;

  tagged.query = (...args: unknown[]) => {
    const lastArg = args[args.length - 1];
    if (typeof lastArg === 'function') {
      return originalQuery(...args);
    }
    const sqlText = extractSqlText(args[0]);
    if (!isSafeRetryableReadQuery(sqlText)) {
      return originalQuery(...args);
    }
    return withDbRetry(() => originalQuery(...args) as Promise<unknown>);
  };

  tagged.connect = (...args: unknown[]) => {
    const lastArg = args[args.length - 1];
    if (typeof lastArg === 'function') {
      return originalConnect(...args);
    }
    return withDbRetry(() => originalConnect(...args) as Promise<unknown>);
  };
}

function resolveSslConfig(): false | { rejectUnauthorized: boolean } | undefined {
  const raw = (process.env.SQL_SSL || '').trim().toLowerCase();
  if (!raw || raw === 'false' || raw === '0' || raw === 'disable' || raw === 'off') {
    return undefined;
  }
  if (raw === 'no-verify' || raw === 'allow-self-signed' || raw === 'insecure') {
    return { rejectUnauthorized: false };
  }
  const rejectUnauthorized =
    (process.env.SQL_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false';
  return { rejectUnauthorized };
}

function resolveValidDatabaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim().replace(/^['"]|['"]$/g, '').trim();
  if (!trimmed || trimmed.startsWith('**') || trimmed.includes('REDACTED')) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') &&
      Boolean(parsed.hostname)
    ) {
      return trimmed;
    }
  } catch {
    console.warn(
      'Ignoring invalid DATABASE_URL format; falling back to SQL_HOST/SQL_USER/SQL_DB_NAME.',
    );
  }
  return '';
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = resolveValidDatabaseUrl(process.env.DATABASE_URL);

    const sqlHost = (process.env.SQL_HOST || '').trim() || '127.0.0.1';
    const rawPort = Number(process.env.SQL_PORT);
    const sqlPort = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 5432;
    const isUnixSocket = Boolean(!databaseUrl && sqlHost.startsWith('/'));
    const ssl = resolveSslConfig();

    global._postgresPool = new Pool(
      databaseUrl
        ? {
            connectionString: databaseUrl,
            ...(ssl ? { ssl } : {}),
            max: 10,
            idleTimeoutMillis: 20000,
            connectionTimeoutMillis: 15000,
            keepAlive: true,
            keepAliveInitialDelayMillis: 10000,
          }
        : {
            host: sqlHost,
            port: sqlPort,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
            ...(ssl ? { ssl } : {}),
            max: 10,
            idleTimeoutMillis: 20000,
            connectionTimeoutMillis: 15000,
            ...(isUnixSocket
              ? {}
              : {
                  keepAlive: true,
                  keepAliveInitialDelayMillis: 10000,
                }),
          },
    );

    // Prevent unhandled pool-level errors from crashing the application
    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = err?.message || '';
      const code = err?.code || '';
      const isExpectedIdleDisconnect =
        msg.includes('Connection terminated') ||
        msg.includes('Client has encountered a connection error') ||
        msg.includes('server closed the connection unexpectedly') ||
        msg.includes('timeout exceeded when trying to connect') ||
        msg.includes('broken pipe') ||
        msg.includes('.s.PGSQL.') ||
        code === 'ENOENT' ||
        code === 'ECONNREFUSED' ||
        code === 'ECONNRESET' ||
        code === 'EPIPE' ||
        code === 'ETIMEDOUT' ||
        code === 'EAI_AGAIN' ||
        code === 'ENOTFOUND' ||
        code === '53300' ||
        code === '57P01' ||
        code === '57P02' ||
        code === '57P03' ||
        code === '57P04' ||
        code === '08000' ||
        code === '08001' ||
        code === '08003' ||
        code === '08004' ||
        code === '08006';

      if (isExpectedIdleDisconnect) {
        // pg.Pool automatically evicts the dead idle client and opens a fresh one on next query
        return;
      }

      console.error('SQL pool error:', msg || 'Unknown error');
    });
  }

  attachTransientPoolRetries(global._postgresPool);
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
