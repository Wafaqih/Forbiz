import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { createNotificationDb } from '../db/notifications.ts';
import { users, userSubscriptions } from '../db/schema.ts';

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey?: string;
  apiSecret?: string;
  uploadPreset?: string;
}

export interface StorageMetricSnapshot {
  usage: number;
  limit: number | null;
  usedPercent: number | null;
}

export interface CloudinaryUsageSnapshot {
  configured: boolean;
  mode: 'signed' | 'unsigned' | 'unconfigured';
  connected: boolean;
  plan: string | null;
  credits: StorageMetricSnapshot | null;
  storage: StorageMetricSnapshot | null;
  bandwidth: StorageMetricSnapshot | null;
  objects: StorageMetricSnapshot | null;
  error?: string;
}

export interface SqlUsageSnapshot {
  usedBytes: number;
  limitBytes: number;
  usedPercent: number;
  error?: string;
}

export interface StorageStatusSnapshot {
  checkedAt: string;
  alertEmails: string[];
  thresholds: number[];
  cloudinary: CloudinaryUsageSnapshot;
  sql: SqlUsageSnapshot;
}

const DEFAULT_ALERT_EMAILS = ['forbuzzers@gmail.com'];
const DEFAULT_SQL_LIMIT_GB = 10;
const ALERT_THRESHOLDS = [95, 90, 75] as const;
const STORAGE_CHECK_TTL_MS = 15 * 60 * 1000;
const RECIPIENT_CACHE_TTL_MS = 5 * 60 * 1000;

let lastCheckAt = 0;
let lastSnapshot: StorageStatusSnapshot | null = null;
let inFlightCheck: Promise<{
  snapshot: StorageStatusSnapshot;
  alertsCreated: number;
}> | null = null;

const recipientUidCache = new Map<string, { isRecipient: boolean; expiresAt: number }>();

function cleanEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]|['"]$/g, '').trim();
}

export function getCloudinaryCredentials(): CloudinaryCredentials | null {
  const cloudinaryUrl = cleanEnv(process.env.CLOUDINARY_URL);
  if (cloudinaryUrl) {
    try {
      const parsed = new URL(cloudinaryUrl);
      const cloudName = parsed.hostname;
      const apiKey = decodeURIComponent(parsed.username);
      const apiSecret = decodeURIComponent(parsed.password);
      if (cloudName && apiKey && apiSecret) {
        return { cloudName, apiKey, apiSecret };
      }
    } catch {
      // Fall through to individual env vars
    }
  }

  const cloudName =
    cleanEnv(process.env.CLOUDINARY_CLOUD_NAME) ||
    cleanEnv(process.env.VITE_CLOUDINARY_CLOUD_NAME);
  const apiKey = cleanEnv(process.env.CLOUDINARY_API_KEY);
  const apiSecret = cleanEnv(process.env.CLOUDINARY_API_SECRET);
  const uploadPreset =
    cleanEnv(process.env.CLOUDINARY_UPLOAD_PRESET) ||
    cleanEnv(process.env.VITE_CLOUDINARY_UPLOAD_PRESET);

  if (cloudName && apiKey && apiSecret) {
    return { cloudName, apiKey, apiSecret };
  }

  if (cloudName && uploadPreset) {
    return { cloudName, uploadPreset };
  }

  return null;
}

export function getStorageAlertEmails(): string[] {
  const raw = cleanEnv(process.env.STORAGE_ALERT_EMAILS);
  if (!raw) return [...DEFAULT_ALERT_EMAILS];
  const parsed = raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@'));
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_ALERT_EMAILS];
}

export function isStorageAlertRecipientEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getStorageAlertEmails().includes(normalized);
}

function getSqlStorageLimitBytes(): number {
  const rawGb = Number(cleanEnv(process.env.SQL_STORAGE_LIMIT_GB));
  const limitGb =
    Number.isFinite(rawGb) && rawGb > 0 ? rawGb : DEFAULT_SQL_LIMIT_GB;
  return Math.round(limitGb * 1024 * 1024 * 1024);
}

function getCloudinaryStorageOverrideLimitBytes(): number | null {
  const rawGb = Number(cleanEnv(process.env.CLOUDINARY_STORAGE_LIMIT_GB));
  if (!Number.isFinite(rawGb) || rawGb <= 0) return null;
  return Math.round(rawGb * 1024 * 1024 * 1024);
}

function roundPercent(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseCloudinaryMetric(
  raw: unknown,
  overrideLimit?: number | null,
): StorageMetricSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const usage = Number(obj.usage ?? 0);
  if (!Number.isFinite(usage) || usage < 0) return null;

  const rawLimit = Number(obj.limit);
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? rawLimit
      : overrideLimit && overrideLimit > 0
        ? overrideLimit
        : null;

  const rawPercent = Number(obj.used_percent);
  let usedPercent: number | null = null;
  if (Number.isFinite(rawPercent) && rawPercent >= 0) {
    usedPercent = roundPercent(rawPercent);
  } else if (limit && limit > 0) {
    usedPercent = roundPercent((usage / limit) * 100);
  }

  return {
    usage,
    limit,
    usedPercent,
  };
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

export async function fetchCloudinaryUsageSnapshot(): Promise<CloudinaryUsageSnapshot> {
  const creds = getCloudinaryCredentials();
  if (!creds) {
    return {
      configured: false,
      mode: 'unconfigured',
      connected: false,
      plan: null,
      credits: null,
      storage: null,
      bandwidth: null,
      objects: null,
    };
  }

  if (!creds.apiKey || !creds.apiSecret) {
    return {
      configured: true,
      mode: 'unsigned',
      connected: true,
      plan: null,
      credits: null,
      storage: null,
      bandwidth: null,
      objects: null,
      error: 'Mode unsigned tidak memiliki akses API kuota Cloudinary.',
    };
  }

  try {
    const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/usage`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      },
    );

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = data.error as { message?: string } | undefined;
      return {
        configured: true,
        mode: 'signed',
        connected: false,
        plan: null,
        credits: null,
        storage: null,
        bandwidth: null,
        objects: null,
        error: errObj?.message || `HTTP ${res.status}`,
      };
    }

    const storageOverride = getCloudinaryStorageOverrideLimitBytes();
    return {
      configured: true,
      mode: 'signed',
      connected: true,
      plan: typeof data.plan === 'string' ? data.plan : null,
      credits: parseCloudinaryMetric(data.credits),
      storage: parseCloudinaryMetric(data.storage, storageOverride),
      bandwidth: parseCloudinaryMetric(data.bandwidth),
      objects: parseCloudinaryMetric(data.objects),
    };
  } catch (error) {
    return {
      configured: true,
      mode: 'signed',
      connected: false,
      plan: null,
      credits: null,
      storage: null,
      bandwidth: null,
      objects: null,
      error:
        error instanceof Error
          ? error.message
          : 'Gagal menghubungi API usage Cloudinary.',
    };
  }
}

export async function fetchSqlUsageSnapshot(): Promise<SqlUsageSnapshot> {
  const limitBytes = getSqlStorageLimitBytes();
  try {
    const result = await db.execute(
      sql`SELECT pg_database_size(current_database())::bigint AS size_bytes`,
    );
    const firstRow = (result.rows?.[0] ?? {}) as { size_bytes?: string | number };
    const usedBytes = Math.max(0, Number(firstRow.size_bytes ?? 0) || 0);
    const usedPercent =
      limitBytes > 0 ? roundPercent((usedBytes / limitBytes) * 100) : 0;

    return {
      usedBytes,
      limitBytes,
      usedPercent,
    };
  } catch (error) {
    return {
      usedBytes: 0,
      limitBytes,
      usedPercent: 0,
      error:
        error instanceof Error
          ? error.message
          : 'Gagal membaca ukuran database SQL.',
    };
  }
}

export async function collectStorageStatusSnapshot(): Promise<StorageStatusSnapshot> {
  const [cloudinary, sqlStatus] = await Promise.all([
    fetchCloudinaryUsageSnapshot(),
    fetchSqlUsageSnapshot(),
  ]);

  const snapshot: StorageStatusSnapshot = {
    checkedAt: new Date().toISOString(),
    alertEmails: getStorageAlertEmails(),
    thresholds: [...ALERT_THRESHOLDS].reverse(),
    cloudinary,
    sql: sqlStatus,
  };
  lastSnapshot = snapshot;
  return snapshot;
}

function resolveCrossedThreshold(usedPercent: number | null): number | null {
  if (usedPercent === null || !Number.isFinite(usedPercent)) return null;
  for (const threshold of ALERT_THRESHOLDS) {
    if (usedPercent >= threshold) {
      return threshold;
    }
  }
  return null;
}

function severityLabelForThreshold(threshold: number): string {
  if (threshold >= 95) return 'Darurat';
  if (threshold >= 90) return 'Kritis';
  return 'Peringatan';
}

function isSafeWebhookUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '169.254.169.254' ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function sendOptionalWebhookAlert(payload: {
  title: string;
  message: string;
  metric: string;
  usedPercent: number;
  threshold: number;
}) {
  const rawWebhook = cleanEnv(process.env.STORAGE_ALERT_WEBHOOK_URL);
  if (!rawWebhook) return;
  const parsed = isSafeWebhookUrl(rawWebhook);
  if (!parsed) return;

  try {
    await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `${payload.title}\n${payload.message}`,
        content: `**${payload.title}**\n${payload.message}`,
        ...payload,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    console.warn(
      'Failed sending storage alert webhook:',
      error instanceof Error ? error.message : error,
    );
  }
}

async function resolveAlertRecipientUids(): Promise<string[]> {
  const emails = getStorageAlertEmails();
  if (emails.length === 0) return [];

  const emailListSql = sql.join(
    emails.map((email) => sql`${email}`),
    sql`, `,
  );

  const [userRows, subRows] = await Promise.all([
    db
      .select({ uid: users.uid })
      .from(users)
      .where(sql`lower(${users.email}) IN (${emailListSql})`),
    db
      .select({ uid: userSubscriptions.uid })
      .from(userSubscriptions)
      .where(sql`lower(${userSubscriptions.email}) IN (${emailListSql})`),
  ]);

  const uids = new Set<string>();
  for (const row of userRows) {
    if (row.uid) uids.add(row.uid);
  }
  for (const row of subRows) {
    if (row.uid) uids.add(row.uid);
  }
  return Array.from(uids);
}

interface PendingAlert {
  metricKey: string;
  threshold: number;
  usedPercent: number;
  title: string;
  message: string;
}

function buildPendingAlerts(snapshot: StorageStatusSnapshot): PendingAlert[] {
  const alerts: PendingAlert[] = [];

  const creditsPct = snapshot.cloudinary.credits?.usedPercent ?? null;
  const creditsThreshold = resolveCrossedThreshold(creditsPct);
  if (creditsThreshold !== null && creditsPct !== null && snapshot.cloudinary.credits) {
    const severity = severityLabelForThreshold(creditsThreshold);
    const limitLabel =
      snapshot.cloudinary.credits.limit !== null
        ? `/${snapshot.cloudinary.credits.limit}`
        : '';
    alerts.push({
      metricKey: 'cloudinary_credits',
      threshold: creditsThreshold,
      usedPercent: creditsPct,
      title: `${severity}: Kuota Cloudinary ${creditsPct}%`,
      message: `Pemakaian kredit Cloudinary mencapai ${snapshot.cloudinary.credits.usage}${limitLabel} (${creditsPct}%). Segera bersihkan lampiran lama atau tingkatkan paket.`,
    });
  }

  const cldStoragePct = snapshot.cloudinary.storage?.usedPercent ?? null;
  const cldStorageThreshold = resolveCrossedThreshold(cldStoragePct);
  if (
    cldStorageThreshold !== null &&
    cldStoragePct !== null &&
    snapshot.cloudinary.storage
  ) {
    const severity = severityLabelForThreshold(cldStorageThreshold);
    const usedText = formatBytesCompact(snapshot.cloudinary.storage.usage);
    const limitText =
      snapshot.cloudinary.storage.limit !== null
        ? ` dari ${formatBytesCompact(snapshot.cloudinary.storage.limit)}`
        : '';
    alerts.push({
      metricKey: 'cloudinary_storage',
      threshold: cldStorageThreshold,
      usedPercent: cldStoragePct,
      title: `${severity}: Penyimpanan Cloudinary ${cldStoragePct}%`,
      message: `Ruang penyimpanan Cloudinary terpakai ${usedText}${limitText} (${cldStoragePct}%). Pertimbangkan menghapus file form yang tidak diperlukan.`,
    });
  }

  const cldBandwidthPct = snapshot.cloudinary.bandwidth?.usedPercent ?? null;
  const cldBandwidthThreshold = resolveCrossedThreshold(cldBandwidthPct);
  if (
    cldBandwidthThreshold !== null &&
    cldBandwidthPct !== null &&
    snapshot.cloudinary.bandwidth
  ) {
    const severity = severityLabelForThreshold(cldBandwidthThreshold);
    const usedText = formatBytesCompact(snapshot.cloudinary.bandwidth.usage);
    const limitText =
      snapshot.cloudinary.bandwidth.limit !== null
        ? ` dari ${formatBytesCompact(snapshot.cloudinary.bandwidth.limit)}`
        : '';
    alerts.push({
      metricKey: 'cloudinary_bandwidth',
      threshold: cldBandwidthThreshold,
      usedPercent: cldBandwidthPct,
      title: `${severity}: Bandwidth Cloudinary ${cldBandwidthPct}%`,
      message: `Pemakaian bandwidth Cloudinary mencapai ${usedText}${limitText} (${cldBandwidthPct}%).`,
    });
  }

  if (!snapshot.sql.error) {
    const sqlThreshold = resolveCrossedThreshold(snapshot.sql.usedPercent);
    if (sqlThreshold !== null) {
      const severity = severityLabelForThreshold(sqlThreshold);
      alerts.push({
        metricKey: 'sql_storage',
        threshold: sqlThreshold,
        usedPercent: snapshot.sql.usedPercent,
        title: `${severity}: Database SQL ${snapshot.sql.usedPercent}%`,
        message: `Ukuran database SQL saat ini ${formatBytesCompact(snapshot.sql.usedBytes)} dari batas ${formatBytesCompact(snapshot.sql.limitBytes)} (${snapshot.sql.usedPercent}%).`,
      });
    }
  }

  return alerts;
}

export async function checkStorageAndNotifyIfNeeded(options?: {
  force?: boolean;
}): Promise<{ snapshot: StorageStatusSnapshot; alertsCreated: number }> {
  const force = Boolean(options?.force);
  const nowMs = Date.now();

  if (!force && lastSnapshot && nowMs - lastCheckAt < STORAGE_CHECK_TTL_MS) {
    return { snapshot: lastSnapshot, alertsCreated: 0 };
  }

  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = (async () => {
    try {
      const snapshot = await collectStorageStatusSnapshot();
      lastCheckAt = Date.now();

      const pendingAlerts = buildPendingAlerts(snapshot);
      if (pendingAlerts.length === 0) {
        return { snapshot, alertsCreated: 0 };
      }

      const recipientUids = await resolveAlertRecipientUids();
      if (recipientUids.length === 0) {
        return { snapshot, alertsCreated: 0 };
      }

      const todayKey = new Date().toISOString().slice(0, 10);
      let alertsCreated = 0;

      for (const alert of pendingAlerts) {
        let anyNewForAlert = false;
        const eventKey = `storage_alert:${alert.metricKey}:t${alert.threshold}:${todayKey}`;

        for (const uid of recipientUids) {
          const created = await createNotificationDb({
            userId: uid,
            category: 'system',
            eventKey,
            title: alert.title,
            message: alert.message,
            link: '/account',
          });
          if (created) {
            alertsCreated += 1;
            anyNewForAlert = true;
          }
        }

        if (anyNewForAlert) {
          void sendOptionalWebhookAlert({
            title: alert.title,
            message: alert.message,
            metric: alert.metricKey,
            usedPercent: alert.usedPercent,
            threshold: alert.threshold,
          });
        }
      }

      return { snapshot, alertsCreated };
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}

export async function maybeSyncStorageAlertsForUser(uid: string): Promise<void> {
  if (!uid) return;
  const nowMs = Date.now();
  const cached = recipientUidCache.get(uid);
  let isRecipient = false;

  if (cached && cached.expiresAt > nowMs) {
    isRecipient = cached.isRecipient;
  } else {
    try {
      const [userRow] = await db
        .select({ email: users.email })
        .from(users)
        .where(sql`${users.uid} = ${uid}`)
        .limit(1);

      let email = userRow?.email ?? null;
      if (!email) {
        const [subRow] = await db
          .select({ email: userSubscriptions.email })
          .from(userSubscriptions)
          .where(sql`${userSubscriptions.uid} = ${uid}`)
          .limit(1);
        email = subRow?.email ?? null;
      }

      isRecipient = isStorageAlertRecipientEmail(email);
      recipientUidCache.set(uid, {
        isRecipient,
        expiresAt: nowMs + RECIPIENT_CACHE_TTL_MS,
      });
    } catch {
      return;
    }
  }

  if (!isRecipient) return;
  await checkStorageAndNotifyIfNeeded();
}

async function deleteCloudinaryResourcesByPrefix(prefix: string): Promise<void> {
  const creds = getCloudinaryCredentials();
  if (!creds?.apiKey || !creds?.apiSecret) return;

  if (!prefix.startsWith('forbiz/forms/') || !/^[a-zA-Z0-9_/-]+$/.test(prefix)) {
    return;
  }

  const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const resourceTypes: Array<'image' | 'video' | 'raw'> = ['image', 'video', 'raw'];

  for (const resourceType of resourceTypes) {
    let nextCursor: string | null = null;
    for (let page = 0; page < 10; page += 1) {
      const url = new URL(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/resources/${resourceType}/upload`,
      );
      url.searchParams.set('prefix', prefix);
      if (nextCursor) {
        url.searchParams.set('next_cursor', nextCursor);
      }

      try {
        const res = await fetch(url.toString(), {
          method: 'DELETE',
          headers: { Authorization: `Basic ${basicAuth}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) break;
        const payload = (await res.json().catch(() => ({}))) as {
          partial?: boolean;
          next_cursor?: string;
        };
        if (payload.partial && typeof payload.next_cursor === 'string' && payload.next_cursor) {
          nextCursor = payload.next_cursor;
        } else {
          break;
        }
      } catch {
        break;
      }
    }
  }

  const cleanFolder = prefix.replace(/\/+$/, '');
  try {
    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/folders/${cleanFolder
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/')}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Basic ${basicAuth}` },
        signal: AbortSignal.timeout(5000),
      },
    );
  } catch {
    // Ignore best-effort empty folder removal failures
  }
}

async function deleteCloudinaryPublicIds(publicIds: string[]): Promise<void> {
  const creds = getCloudinaryCredentials();
  if (!creds?.apiKey || !creds?.apiSecret || publicIds.length === 0) return;

  const safeIds = Array.from(
    new Set(
      publicIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && id.length <= 300 && /^[a-zA-Z0-9_./-]+$/.test(id)),
    ),
  ).slice(0, 100);
  if (safeIds.length === 0) return;

  const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
  const resourceTypes: Array<'image' | 'video' | 'raw'> = ['image', 'video', 'raw'];

  for (const resourceType of resourceTypes) {
    const url = new URL(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/resources/${resourceType}/upload`,
    );
    for (const id of safeIds) {
      url.searchParams.append('public_ids[]', id);
    }

    try {
      await fetch(url.toString(), {
        method: 'DELETE',
        headers: { Authorization: `Basic ${basicAuth}` },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      // Best-effort cleanup
    }
  }
}

export async function deleteCloudinaryAssetsForSubmission(
  formId: string,
  submissionId: string,
  storagePaths: string[] = [],
): Promise<void> {
  if (
    !/^[a-zA-Z0-9_-]+$/.test(formId) ||
    !/^[a-zA-Z0-9_-]+$/.test(submissionId)
  ) {
    return;
  }
  await Promise.all([
    deleteCloudinaryResourcesByPrefix(`forbiz/forms/${formId}/${submissionId}/`),
    deleteCloudinaryPublicIds(storagePaths),
  ]);
}

export async function deleteCloudinaryAssetsForForm(formId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(formId)) {
    return;
  }
  await deleteCloudinaryResourcesByPrefix(`forbiz/forms/${formId}/`);
}
