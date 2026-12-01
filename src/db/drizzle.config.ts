import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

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
      'Ignoring invalid DATABASE_URL format in drizzle.config.ts; falling back to SQL_* variables.',
    );
  }
  return '';
}

const databaseUrl = resolveValidDatabaseUrl(process.env.DATABASE_URL);
const sqlHost = (process.env.SQL_HOST || '').trim() || '127.0.0.1';
const rawPort = Number(process.env.SQL_PORT);
const sqlPort = Number.isInteger(rawPort) && rawPort > 0 ? rawPort : 5432;
const sqlDbName = (process.env.SQL_DB_NAME || '').trim();
const user = (process.env.SQL_ADMIN_USER || process.env.SQL_USER || '').trim();
const password = (process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '').trim();
const rawSsl = (process.env.SQL_SSL || '').trim().toLowerCase();
const ssl: boolean | { rejectUnauthorized: boolean } =
  !rawSsl || rawSsl === 'false' || rawSsl === '0' || rawSsl === 'disable' || rawSsl === 'off'
    ? false
    : rawSsl === 'no-verify' || rawSsl === 'allow-self-signed' || rawSsl === 'insecure'
      ? { rejectUnauthorized: false }
      : {
          rejectUnauthorized:
            (process.env.SQL_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false',
        };

if (!databaseUrl) {
  if (!sqlDbName) {
    throw new Error('DATABASE_URL or SQL_DB_NAME must be set in environment variables.');
  }
  if (!user) {
    throw new Error('DATABASE_URL or SQL_ADMIN_USER/SQL_USER must be set in environment variables.');
  }
  if (!password) {
    throw new Error(
      'DATABASE_URL or SQL_ADMIN_PASSWORD/SQL_PASSWORD must be set in environment variables.',
    );
  }
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: databaseUrl,
        ...(ssl ? { ssl } : {}),
      }
    : {
        host: sqlHost,
        port: sqlPort,
        user,
        password,
        database: sqlDbName,
        ssl,
      },
  verbose: true,
});
