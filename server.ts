import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import express, { type Request, type Response } from 'express';
import {
  PLAN_DEFINITIONS,
  resolveEffectiveTier,
  type PaidPlanTier,
} from './src/config/plans.ts';
import {
  applyPaidTransactionIdempotent,
  checkAndIncrementFormQuota,
  createPendingTransaction,
  getOrCreateSubscription,
  getTransactionByReferenceId,
  getTransactionByTrxId,
  isPermanentAgencyEmail,
  listUserTransactions,
  syncFormsFloorAndGetSubscription,
  updateTransactionGatewayData,
  updateTransactionStatus,
  type BillingTransactionRecord,
  type SubscriptionRecord,
} from './src/db/billing.ts';
import {
  getMaintenanceStateDb,
  isMaintenanceAdminEmail,
} from './src/db/maintenance.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  requireAuth,
  resolveAuthenticatedUser,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { createAppRoutes } from './src/routes/appRoutes.ts';
import { isAppHttpError, isSafeId, isTransientDbError } from './src/db/errors.ts';
import {
  assertAccountSecuredDb,
  backfillLegacyUsersOnBootDb,
} from './src/db/usersAndTeams.ts';
import { getUploadQuestionForFormUploadDb } from './src/db/formsAndSubmissions.ts';
import { db } from './src/db/index.ts';
import { takeItemLists, forms, liveSheetShares, teamInvites } from './src/db/schema.ts';
import { eq, or } from 'drizzle-orm';
import {
  storeEncryptedSensitiveFile,
  validateSensitiveUploadAgainstSettings,
} from './src/lib/sensitiveVault.ts';
import {
  checkStorageAndNotifyIfNeeded,
  getCloudinaryCredentials,
  isStorageAlertRecipientEmail,
} from './src/lib/storageMonitor.ts';

function cleanEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]|['"]$/g, '').trim();
}

function getPaymenkuApiKey(): string {
  return cleanEnv(process.env.PAYMENKU_API_KEY);
}

function getPaymenkuBaseUrl(): string {
  return (cleanEnv(process.env.PAYMENKU_API_BASE) || 'https://paymenku.com/api/v1').replace(/\/+$/, '');
}

function getPaymenkuQrisChannels(): string[] {
  const configured = cleanEnv(process.env.PAYMENKU_QRIS_CHANNEL);
  if (configured) return [configured];
  return ['qris3', 'qris'];
}

function unwrapPaymenkuData(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {};
  const record = payload as Record<string, unknown>;
  if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
    return record.data as Record<string, unknown>;
  }
  return record;
}

async function readPaymenkuJson(response: globalThis.Response): Promise<{
  okJson: boolean;
  data: Record<string, unknown>;
  rawText: string;
}> {
  const rawText = await response.text().catch(() => '');
  if (!rawText.trim()) {
    return { okJson: false, data: {}, rawText: '' };
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { okJson: true, data: parsed as Record<string, unknown>, rawText };
    }
    return { okJson: true, data: { data: parsed }, rawText };
  } catch {
    return { okJson: false, data: {}, rawText };
  }
}

function extractPaymenkuErrorMessage(
  payload: Record<string, unknown>,
  fallback: string,
): string {
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  if (typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error.trim();
  }
  if (payload.errors && typeof payload.errors === 'object') {
    const firstVal = Object.values(payload.errors as Record<string, unknown>)[0];
    if (Array.isArray(firstVal) && typeof firstVal[0] === 'string' && firstVal[0].trim()) {
      return firstVal[0].trim();
    }
    if (typeof firstVal === 'string' && firstVal.trim()) {
      return firstVal.trim();
    }
  }
  return fallback;
}

function normalizePaymenkuStatus(
  rawStatus: unknown,
): 'pending' | 'paid' | 'expired' | 'failed' {
  const s = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (s === 'paid' || s === 'success' || s === 'settled' || s === 'completed') {
    return 'paid';
  }
  if (s === 'expired') {
    return 'expired';
  }
  if (s === 'failed' || s === 'cancelled' || s === 'canceled') {
    return 'failed';
  }
  return 'pending';
}

function parseOptionalDate(raw: unknown): Date | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractPaymenkuCreateFields(candidate: Record<string, unknown>): {
  trxId: string;
  qrString: string | null;
  payUrl: string | null;
} {
  const trxId = String(
    candidate.trx_id ??
      candidate.id ??
      candidate.transaction_id ??
      candidate.reference ??
      '',
  ).trim();

  const qrStringCandidates = [
    candidate.qr_string,
    candidate.qr_code,
    candidate.qr_content,
    candidate.qris_string,
    candidate.qr,
  ];
  let qrString: string | null = null;
  for (const val of qrStringCandidates) {
    if (typeof val === 'string' && val.trim()) {
      qrString = val.trim();
      break;
    }
  }
  if (!qrString) {
    qrString = sanitizeHttpUrl(
      candidate.qr_url ?? candidate.qr_image ?? candidate.qris_url,
    );
  }

  const payUrl = sanitizeHttpUrl(
    candidate.pay_url ??
      candidate.checkout_url ??
      candidate.payment_url ??
      candidate.redirect_url ??
      candidate.url,
  );

  return { trxId, qrString, payUrl };
}

async function discoverPaymenkuQrisChannels(
  baseUrl: string,
  apiKey: string,
): Promise<string[]> {
  try {
    const response = await fetch(`${baseUrl}/payment-channels`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) return [];
    const { okJson, data } = await readPaymenkuJson(response);
    if (!okJson) return [];

    const rawList = Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.channels)
        ? data.channels
        : [];
    const discovered: string[] = [];

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const code = String(row.code ?? row.channel_code ?? '').trim();
      const name = String(row.name ?? row.channel_name ?? '').toLowerCase();
      const group = String(row.group ?? row.type ?? row.category ?? '').toLowerCase();
      const active =
        row.active === undefined && row.is_active === undefined && row.status === undefined
          ? true
          : row.active === true ||
            row.is_active === true ||
            String(row.status ?? '').toLowerCase() === 'active';

      if (
        code &&
        active &&
        (code.toLowerCase().includes('qris') ||
          name.includes('qris') ||
          group.includes('qris'))
      ) {
        discovered.push(code);
      }
    }

    return discovered;
  } catch {
    return [];
  }
}

async function fetchPaymenkuTransactionStatus(
  trxId: string,
  apiKey: string,
): Promise<{
  status: 'pending' | 'paid' | 'expired' | 'failed';
  amount: number | null;
  paidAt: Date | null;
} | null> {
  const baseUrl = getPaymenkuBaseUrl();
  const statusUrls = [
    `${baseUrl}/check-status/${encodeURIComponent(trxId)}`,
    `${baseUrl}/transaction/${encodeURIComponent(trxId)}`,
  ];

  for (const url of statusUrls) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      });
      if (!response.ok) continue;
      const { okJson, data: raw } = await readPaymenkuJson(response);
      if (!okJson || raw.success === false || raw.status === 'error') continue;
      const data = unwrapPaymenkuData(raw);
      const amountRaw = Number(data.amount ?? data.total_amount);
      return {
        status: normalizePaymenkuStatus(
          data.status ?? data.transaction_status ?? data.trx_status ?? data.payment_status,
        ),
        amount: Number.isFinite(amountRaw) && amountRaw > 0 ? Math.round(amountRaw) : null,
        paidAt: parseOptionalDate(data.paid_at ?? data.settled_at ?? data.updated_at),
      };
    } catch (error) {
      console.error('Failed querying Paymenku transaction status:', error);
    }
  }
  return null;
}

function serializeTransaction(tx: BillingTransactionRecord) {
  return {
    referenceId: tx.referenceId,
    trxId: tx.trxId,
    planTier: tx.planTier,
    durationDays: tx.durationDays,
    amount: tx.amount,
    channelCode: tx.channelCode,
    status: tx.status,
    qrString: tx.qrString,
    payUrl: tx.payUrl,
    expiresAtMs: tx.expiresAt ? tx.expiresAt.getTime() : null,
    paidAtMs: tx.paidAt ? tx.paidAt.getTime() : null,
    createdAtMs: tx.createdAt.getTime(),
  };
}

function serializeEntitlement(
  sub: SubscriptionRecord,
  transactions: BillingTransactionRecord[] = [],
) {
  const expiresMs = sub.planExpiresAt ? sub.planExpiresAt.getTime() : null;
  const permanent = Boolean(
    sub.isPermanentAgency || isPermanentAgencyEmail(sub.email),
  );
  const { effectiveTier, isActivePass, isExpired, isPermanent } =
    resolveEffectiveTier(sub.planTier, expiresMs, Date.now(), permanent);
  return {
    planTier: permanent ? 'agency' : sub.planTier,
    effectiveTier,
    isActivePass,
    isExpired,
    isPermanent,
    isStorageAlertAdmin: isStorageAlertRecipientEmail(sub.email),
    planExpiresAtMs: permanent ? null : expiresMs,
    formsCreatedTotal: sub.formsCreatedTotal,
    limits: PLAN_DEFINITIONS[effectiveTier].limits,
    transactions: transactions.map(serializeTransaction),
  };
}

function timingSafeHexEqual(receivedHex: string, expectedHex: string): boolean {
  const a = Buffer.from(receivedHex.toLowerCase(), 'utf8');
  const b = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifyWebhookSecretIfConfigured(req: Request & { rawBody?: Buffer }): boolean {
  const secret = cleanEnv(process.env.PAYMENKU_WEBHOOK_SECRET);
  if (!secret) return true;

  const tokenHeader =
    req.header('x-callback-token') ||
    req.header('x-webhook-secret') ||
    req.header('x-paymenku-token') ||
    '';

  if (tokenHeader) {
    const a = Buffer.from(tokenHeader.trim());
    const b = Buffer.from(secret);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  const sigHeader =
    req.header('x-paymenku-signature') ||
    req.header('x-webhook-signature') ||
    req.header('x-signature') ||
    '';
  const timestampHeader =
    req.header('x-paymenku-timestamp') ||
    req.header('x-webhook-timestamp') ||
    req.header('x-timestamp') ||
    '';

  if (sigHeader && req.rawBody) {
    const cleanSig = sigHeader.replace(/^sha256=/i, '').trim().toLowerCase();
    const rawText = req.rawBody.toString('utf8');

    if (timestampHeader) {
      const expectedWithTimestamp = crypto
        .createHmac('sha256', secret)
        .update(`${timestampHeader.trim()}.${rawText}`)
        .digest('hex');
      if (timingSafeHexEqual(cleanSig, expectedWithTimestamp)) {
        return true;
      }
    }

    const expectedRaw = crypto
      .createHmac('sha256', secret)
      .update(req.rawBody)
      .digest('hex');
    if (timingSafeHexEqual(cleanSig, expectedRaw)) {
      return true;
    }
  }

  return false;
}

function sanitizeFileSegment(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'file';
}

function isRawResourceType(fileName: string, contentType: string): boolean {
  const mime = contentType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  if (mime.startsWith('image/') || mime.startsWith('video/')) {
    return false;
  }
  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
    return false;
  }
  if (/\.(png|jpe?g|webp|gif|bmp|svg|avif|mp4|webm|mov)$/.test(lowerName)) {
    return false;
  }
  return true;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function renderPublicSharePage(
  req: Request,
  res: Response,
  type: 'take' | 'form' | 'share' | 'invite',
  id: string,
) {
  try {
    let title = 'Forbuz – Work Smarter, Manage Better';
    let description =
      'Solusi digital untuk menyederhanakan pengelolaan pekerjaan, koordinasi tim, pengumpulan data, dan pelaporan.';
    let imageUrl = `${req.protocol}://${req.get('host') || 'localhost:3000'}/assets/logo/Forbuz-logo-new.png`;

    if (type === 'take') {
      const [list] = await db
        .select()
        .from(takeItemLists)
        .where(eq(takeItemLists.id, id))
        .limit(1);
      if (list) {
        title = `Pilih Item: ${list.title} - Forbuz`;
        description = list.description
          ? list.description
          : `Daftar item untuk dipilih dan dikelola bersama di Forbuz. Dibuat oleh ${list.ownerName}.`;
      }
    } else if (type === 'form') {
      const [form] = await db
        .select()
        .from(forms)
        .where(eq(forms.id, id))
        .limit(1);
      if (form) {
        title = `Formulir: ${form.title} - Forbuz`;
        description = form.description
          ? form.description
          : `Formulir pengumpulan data / pendaftaran digital. Dibuat oleh ${form.ownerName}.`;
      }
    } else if (type === 'share') {
      const [share] = await db
        .select()
        .from(liveSheetShares)
        .where(
          or(
            eq(liveSheetShares.activeShareToken, id),
            eq(liveSheetShares.clientShareToken, id),
          ),
        )
        .limit(1);
      if (share) {
        const isClient = Boolean(share.clientShareToken && share.clientShareToken === id);
        const modeLabel = isClient ? 'Klien' : 'Publik';
        title = `Live Sheet (${modeLabel}): ${share.formTitle} - Forbuz`;
        description = `Pantau respons dan data Live Sheet (${modeLabel}) secara real-time untuk ${share.formTitle}.`;
      }
    } else if (type === 'invite') {
      const [invite] = await db
        .select()
        .from(teamInvites)
        .where(eq(teamInvites.inviteToken, id))
        .limit(1);
      if (invite) {
        const relationLabel = invite.relationType === 'partner' ? 'Partner' : 'Anggota Tim';
        title = `Undangan ${relationLabel}: ${invite.inviterName} - Forbuz`;
        description = invite.teamLabel
          ? `Anda diundang bergabung ke tim "${invite.teamLabel}" oleh ${invite.inviterName} di Forbuz.`
          : `Anda diundang bergabung sebagai ${relationLabel} oleh ${invite.inviterName} di Forbuz.`;
      }
    }

    const indexPath =
      process.env.NODE_ENV === 'production'
        ? path.resolve(process.cwd(), 'dist', 'index.html')
        : path.resolve(process.cwd(), 'index.html');

    let html = fs.readFileSync(indexPath, 'utf-8');

    html = html.replace(/<title>.*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
    html = html.replace(
      /<meta name="description" content=".*?" \/>/,
      `<meta name="description" content="${escapeHtml(description)}" />`,
    );
    html = html.replace(
      /<meta property="og:title" content=".*?" \/>/,
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
    );
    html = html.replace(
      /<meta property="og:description" content=".*?" \/>/,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
    );
    html = html.replace(
      /<meta property="og:url" content=".*?" \/>/,
      `<meta property="og:url" content="${escapeHtml(
        req.protocol + '://' + req.get('host') + req.originalUrl,
      )}" />`,
    );
    html = html.replace(
      /<meta property="og:image" content=".*?" \/>/,
      `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
    );
    html = html.replace(
      /<meta name="twitter:title" content=".*?" \/>/,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    );
    html = html.replace(
      /<meta name="twitter:description" content=".*?" \/>/,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    );

    if (!html.includes('property="og:image"')) {
      html = html.replace(
        '</head>',
        `  <meta property="og:image" content="${escapeHtml(imageUrl)}" />\n</head>`,
      );
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    console.error('Error rendering public share page:', err);
    res.sendFile(
      process.env.NODE_ENV === 'production'
        ? path.resolve(process.cwd(), 'dist', 'index.html')
        : path.resolve(process.cwd(), 'index.html'),
    );
  }
}

async function startServer(): Promise<void> {
  try {
    const migratedCount = await backfillLegacyUsersOnBootDb();
    if (migratedCount > 0) {
      console.log(`Auto-backfilled ${migratedCount} legacy user record(s) with generated usernames.`);
    }
  } catch (error) {
    console.warn('Deferred legacy user backfill on startup:', error instanceof Error ? error.message : error);
  }

  const app = express();
  app.set('trust proxy', 1);
  const port = Number(process.env.PORT || 3000);

  app.get('/take/:listId', (req, res) => {
    void renderPublicSharePage(req, res, 'take', req.params.listId);
  });
  app.get('/f/:formId', (req, res) => {
    void renderPublicSharePage(req, res, 'form', req.params.formId);
  });
  app.get('/share/:shareToken', (req, res) => {
    void renderPublicSharePage(req, res, 'share', req.params.shareToken);
  });
  app.get('/invite/:inviteToken', (req, res) => {
    void renderPublicSharePage(req, res, 'invite', req.params.inviteToken);
  });

  app.post(
    '/api/sensitive-files/upload',
    async (req: Request, res: Response, next) => {
      try {
        const maintenance = await getMaintenanceStateDb();
        if (maintenance.phase !== 'locked') {
          next();
          return;
        }
        const { user } = await resolveAuthenticatedUser(req).catch(() => ({
          user: null,
        }));
        if (user && isMaintenanceAdminEmail(user.email)) {
          next();
          return;
        }
        res.status(503).json({
          error:
            maintenance.message ||
            'Sistem sedang dalam pemeliharaan. Semua aktivitas ditahan sementara.',
          code: 'MAINTENANCE_LOCKED',
        });
      } catch {
        next();
      }
    },
    requireAuth,
    express.raw({ type: 'application/octet-stream', limit: '26mb' }),
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.headers['x-form-id'] ?? '').trim();
        const submissionId = String(req.headers['x-submission-id'] ?? '').trim();
        const questionId = String(req.headers['x-question-id'] ?? '').trim();
        if (!isSafeId(formId) || !isSafeId(submissionId) || !isSafeId(questionId)) {
          res.status(400).json({ error: 'Parameter unggahan sensitif content tidak valid.' });
          return;
        }

        const rawNameHeader = String(req.headers['x-file-name'] ?? 'file-sensitif');
        let fileName = 'file-sensitif';
        try {
          fileName = decodeURIComponent(rawNameHeader).trim().slice(0, 200) || 'file-sensitif';
        } catch {
          fileName = rawNameHeader.trim().slice(0, 200) || 'file-sensitif';
        }

        const contentType =
          String(req.headers['x-file-content-type'] ?? 'application/octet-stream')
            .trim()
            .slice(0, 120) || 'application/octet-stream';

        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Isi file tidak boleh kosong.' });
          return;
        }

        const { uploadSettings } = await getUploadQuestionForFormUploadDb(
          formId,
          questionId,
          req.user!.uid,
        );
        const validation = validateSensitiveUploadAgainstSettings(
          fileName,
          contentType,
          req.body.length,
          uploadSettings,
        );
        if (!validation.valid) {
          res.status(400).json({ error: validation.error || 'Sensitif content tidak valid.' });
          return;
        }

        const stored = await storeEncryptedSensitiveFile({
          formId,
          submissionId,
          questionId,
          plaintext: req.body,
        });

        res.json({
          fileName,
          fileSize: req.body.length,
          contentType,
          storagePath: stored.storagePath,
          downloadURL: '',
          isSensitive: true,
          storageProvider: stored.storageProvider,
        });
      } catch (error) {
        if (isAppHttpError(error)) {
          res.status(error.status).json({ error: error.message, code: error.code });
          return;
        }
        if (isTransientDbError(error)) {
          res.status(503).json({
            error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
            code: 'DB_UNAVAILABLE',
          });
          return;
        }
        console.error('Error in POST /api/sensitive-files/upload:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Gagal mengunggah dan mengenkripsi sensitif content.',
        });
      }
    },
  );

  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );

  app.use('/api', async (req: Request, res: Response, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const apiPath = req.path;
    if (
      apiPath === '/realtime/stream' ||
      apiPath === '/billing/webhook' ||
      apiPath === '/admin/maintenance' ||
      apiPath === '/auth/logout'
    ) {
      next();
      return;
    }

    try {
      const maintenance = await getMaintenanceStateDb();
      if (maintenance.phase !== 'locked') {
        next();
        return;
      }

      if (apiPath === '/auth/google' && typeof req.body?.idToken === 'string') {
        const decodedGoogle = await adminAuth
          .verifyIdToken(req.body.idToken.trim())
          .catch(() => null);
        if (
          decodedGoogle?.email_verified === true &&
          isMaintenanceAdminEmail(decodedGoogle.email)
        ) {
          next();
          return;
        }
      }

      const { user } = await resolveAuthenticatedUser(req).catch(() => ({
        user: null,
      }));
      if (user && isMaintenanceAdminEmail(user.email)) {
        next();
        return;
      }

      res.status(503).json({
        error:
          maintenance.message ||
          'Sistem sedang dalam pemeliharaan. Semua aktivitas ditahan sementara.',
        code: 'MAINTENANCE_LOCKED',
      });
    } catch {
      next();
    }
  });

  app.use('/api', createAppRoutes());

  app.get('/api/billing/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? `${uid}@forbuz.local`;
      const existingFormsRaw = Number(req.query.existingForms);
      const existingForms =
        Number.isFinite(existingFormsRaw) && existingFormsRaw >= 0
          ? existingFormsRaw
          : undefined;

      const [sub, transactions] = await Promise.all([
        syncFormsFloorAndGetSubscription(uid, email, existingForms),
        listUserTransactions(uid, 8),
      ]);

      res.json(serializeEntitlement(sub, transactions));
    } catch (error) {
      if (isTransientDbError(error)) {
        console.warn(
          'Transient DB error in GET /api/billing/me:',
          error instanceof Error ? error.message : error,
        );
        res.status(503).json({
          error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
          code: 'DB_UNAVAILABLE',
        });
        return;
      }
      console.error('Error in GET /api/billing/me:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Gagal memuat status paket langganan.',
      });
    }
  });

  app.post(
    '/api/billing/forms/check-and-increment',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const uid = req.user!.uid;
        const email = req.user!.email ?? `${uid}@forbuz.local`;
        const existingFormsRaw = Number(req.body?.existingForms);
        const existingForms =
          Number.isFinite(existingFormsRaw) && existingFormsRaw >= 0
            ? existingFormsRaw
            : undefined;

        const result = await checkAndIncrementFormQuota(uid, email, existingForms);
        if (!result.allowed && isPermanentAgencyEmail(email)) {
          res.json({
            allowed: true,
            effectiveTier: 'agency',
            formsCreatedTotal: result.formsCreatedTotal + 1,
            maxFormsTotal: null,
          });
          return;
        }
        if (!result.allowed) {
          res.status(403).json({
            error: result.message || 'Kuota pembuatan formulir telah tercapai.',
            ...result,
          });
          return;
        }

        res.json(result);
      } catch (error) {
        if (isTransientDbError(error)) {
          console.warn(
            'Transient DB error in POST /api/billing/forms/check-and-increment:',
            error instanceof Error ? error.message : error,
          );
          res.status(503).json({
            error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
            code: 'DB_UNAVAILABLE',
          });
          return;
        }
        console.error('Error in POST /api/billing/forms/check-and-increment:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Gagal memeriksa kuota pembuatan formulir.',
        });
      }
    },
  );

  app.post(
    '/api/billing/checkout',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      const uid = req.user!.uid;
      const email = req.user!.email ?? `${uid}@forbuz.local`;
      const rawTier = req.body?.planTier;

      if (rawTier !== 'pic' && rawTier !== 'creator' && rawTier !== 'agency') {
        res.status(400).json({ error: 'Pilihan paket Pass tidak valid.' });
        return;
      }

      const planTier: PaidPlanTier = rawTier;
      const planDef = PLAN_DEFINITIONS[planTier];
      const amount = planDef.promoPriceIdr;
      const durationDays = planDef.durationDays ?? 30;
      const referenceId = `FBZ-${planTier.toUpperCase()}-${Date.now()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      try {
        await assertAccountSecuredDb(uid);
        const apiKey = getPaymenkuApiKey();
        if (!apiKey) {
          res.status(503).json({
            error:
              'Pembayaran QRIS Paymenku belum dikonfigurasi. Atur PAYMENKU_API_KEY pada Secrets environment.',
          });
          return;
        }
        const sub = await getOrCreateSubscription(uid, email);
        if (sub.isPermanentAgency || isPermanentAgencyEmail(sub.email)) {
          res.status(400).json({
            error:
              'Akun ini sudah berstatus Agensi permanen dan tidak perlu berlangganan.',
          });
          return;
        }

        const appUrl =
          cleanEnv(process.env.APP_URL) ||
          `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
        const cleanReturnUrl = `${appUrl.replace(/\/+$/, '')}/account`;
        const customerName =
          (typeof req.body?.customerName === 'string' && req.body.customerName.trim()) ||
          (typeof req.user?.name === 'string' && req.user.name.trim()) ||
          email.split('@')[0] ||
          'Pengguna Forbuz';

        const baseUrl = getPaymenkuBaseUrl();
        const channelsToTry = [...getPaymenkuQrisChannels()];
        const triedChannels = new Set<string>();
        let lastErrorMessage = 'Gagal membuat transaksi QRIS di Paymenku.';
        let createdData: Record<string, unknown> | null = null;
        let usedChannel = channelsToTry[0] || 'qris3';
        let authRejected = false;
        let discoveredAdded = false;

        for (let idx = 0; idx < channelsToTry.length; idx += 1) {
          const channelCode = channelsToTry[idx];
          if (!channelCode || triedChannels.has(channelCode)) continue;
          triedChannels.add(channelCode);

          const gatewayRes = await fetch(`${baseUrl}/transaction/create`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              channel_code: channelCode,
              amount,
              reference_id: referenceId,
              customer_name: customerName.slice(0, 80),
              customer_email: email,
              return_url: cleanReturnUrl,
            }),
          });

          const { okJson, data: gatewayJson } = await readPaymenkuJson(gatewayRes);

          const explicitFailure =
            !okJson || gatewayJson.success === false || gatewayJson.status === 'error';

          if (gatewayRes.ok && !explicitFailure) {
            const candidate = unwrapPaymenkuData(gatewayJson);
            const extracted = extractPaymenkuCreateFields(candidate);
            if (extracted.trxId && (extracted.qrString || extracted.payUrl)) {
              createdData = candidate;
              usedChannel = channelCode;
              break;
            }
          }

          lastErrorMessage = okJson
            ? extractPaymenkuErrorMessage(
                gatewayJson,
                `Gagal membuat transaksi QRIS di Paymenku (HTTP ${gatewayRes.status}).`,
              )
            : `Paymenku mengembalikan respons non-JSON (HTTP ${gatewayRes.status}).`;

          console.warn('Paymenku checkout attempt rejected:', {
            channelCode,
            httpStatus: gatewayRes.status,
            message: lastErrorMessage,
          });

          if (gatewayRes.status === 401) {
            authRejected = true;
            break;
          }

          // If preset channels fail (and auth wasn't rejected), auto-discover active QRIS channels once
          if (!discoveredAdded && idx === channelsToTry.length - 1 && !authRejected) {
            discoveredAdded = true;
            const discovered = await discoverPaymenkuQrisChannels(baseUrl, apiKey);
            for (const code of discovered) {
              if (!triedChannels.has(code)) {
                channelsToTry.push(code);
              }
            }
          }
        }

        await createPendingTransaction({
          referenceId,
          uid,
          planTier,
          durationDays,
          amount,
          channelCode: usedChannel,
        });

        if (!createdData) {
          await updateTransactionStatus(referenceId, 'failed');
          res.status(502).json({ error: lastErrorMessage });
          return;
        }

        const { trxId, qrString, payUrl } = extractPaymenkuCreateFields(createdData);
        const expiresAt =
          parseOptionalDate(createdData.expired_at ?? createdData.expires_at) ??
          new Date(Date.now() + 24 * 60 * 60 * 1000);

        const updated = await updateTransactionGatewayData(referenceId, {
          trxId,
          qrString,
          payUrl,
          expiresAt,
        });

        if (!updated) {
          res.status(500).json({ error: 'Gagal menyimpan detail transaksi QRIS.' });
          return;
        }

        res.json(serializeTransaction(updated));
      } catch (error) {
        if (isAppHttpError(error)) {
          res.status(error.status).json({ error: error.message, code: error.code });
          return;
        }
        if (isTransientDbError(error)) {
          console.warn(
            'Transient DB error in POST /api/billing/checkout:',
            error instanceof Error ? error.message : error,
          );
          res.status(503).json({
            error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
            code: 'DB_UNAVAILABLE',
          });
          return;
        }
        console.error('Error in POST /api/billing/checkout:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Gagal memproses checkout QRIS.',
        });
      }
    },
  );

  app.get(
    '/api/billing/status/:id',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const uid = req.user!.uid;
        const email = req.user!.email ?? `${uid}@forbuz.local`;
        const id = String(req.params.id || '').trim();
        if (!id) {
          res.status(400).json({ error: 'ID transaksi tidak valid.' });
          return;
        }

        let tx =
          (await getTransactionByReferenceId(id)) ?? (await getTransactionByTrxId(id));

        if (!tx) {
          res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
          return;
        }
        if (tx.uid !== uid) {
          res.status(403).json({ error: 'Akses transaksi ditolak.' });
          return;
        }

        const apiKey = getPaymenkuApiKey();
        if (tx.status === 'pending' && tx.trxId && apiKey) {
          const remote = await fetchPaymenkuTransactionStatus(tx.trxId, apiKey);
          if (remote) {
            if (
              remote.status === 'paid' &&
              (remote.amount === null || remote.amount === tx.amount)
            ) {
              await applyPaidTransactionIdempotent(
                tx.referenceId,
                remote.paidAt ?? new Date(),
              );
            } else if (remote.status === 'expired' || remote.status === 'failed') {
              await updateTransactionStatus(tx.referenceId, remote.status);
            }
            tx = (await getTransactionByReferenceId(tx.referenceId)) ?? tx;
          }
        }

        const [sub, transactions] = await Promise.all([
          getOrCreateSubscription(uid, email),
          listUserTransactions(uid, 8),
        ]);

        res.json({
          transaction: serializeTransaction(tx),
          entitlement: serializeEntitlement(sub, transactions),
        });
      } catch (error) {
        if (isTransientDbError(error)) {
          console.warn(
            'Transient DB error in GET /api/billing/status/:id:',
            error instanceof Error ? error.message : error,
          );
          res.status(503).json({
            error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
            code: 'DB_UNAVAILABLE',
          });
          return;
        }
        console.error('Error in GET /api/billing/status/:id:', error);
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Gagal memeriksa status pembayaran.',
        });
      }
    },
  );

  const handlePaymenkuWebhook = async (
    req: Request & { rawBody?: Buffer },
    res: Response,
  ) => {
    try {
      if (!verifyWebhookSecretIfConfigured(req)) {
        res.status(401).json({ error: 'Invalid webhook signature' });
        return;
      }

      const rawBody = (req.body ?? {}) as Record<string, unknown>;
      const eventName =
        typeof rawBody.event === 'string' ? rawBody.event.trim().toLowerCase() : '';
      const payload = unwrapPaymenkuData(rawBody);
      const referenceId =
        typeof payload.reference_id === 'string'
          ? payload.reference_id.trim()
          : '';
      const trxId =
        typeof payload.trx_id === 'string'
          ? payload.trx_id.trim()
          : typeof payload.id === 'string'
            ? payload.id.trim()
            : '';

      if (!referenceId && !trxId) {
        if (eventName.includes('test') || eventName === 'ping') {
          res.status(200).json({ ok: true, test: true });
          return;
        }
        res.status(400).json({ error: 'Missing reference_id or trx_id' });
        return;
      }

      const tx =
        (referenceId ? await getTransactionByReferenceId(referenceId) : null) ??
        (trxId ? await getTransactionByTrxId(trxId) : null);

      if (!tx) {
        res.status(200).json({ ok: true, ignored: true });
        return;
      }

      const apiKey = getPaymenkuApiKey();
      const verifyTrxId = tx.trxId || trxId;
      if (!apiKey || !verifyTrxId) {
        res.status(200).json({ ok: true, skipped: true });
        return;
      }

      const remote = await fetchPaymenkuTransactionStatus(verifyTrxId, apiKey);
      if (!remote) {
        res.status(502).json({ error: 'Failed to verify with Paymenku' });
        return;
      }

      if (
        remote.status === 'paid' &&
        (remote.amount === null || remote.amount === tx.amount)
      ) {
        await applyPaidTransactionIdempotent(
          tx.referenceId,
          remote.paidAt ?? new Date(),
        );
      } else if (
        tx.status === 'pending' &&
        (remote.status === 'expired' || remote.status === 'failed')
      ) {
        await updateTransactionStatus(tx.referenceId, remote.status);
      }

      res.status(200).json({ ok: true });
    } catch (error) {
      console.error('Error in Paymenku webhook handler:', error);
      res.status(500).json({ error: 'Webhook processing failed' });
    }
  };

  app.post('/api/billing/webhook', handlePaymenkuWebhook);
  app.post('/webhook/paymenku', handlePaymenkuWebhook);


  app.get('/api/cloudinary/status', async (_req: Request, res: Response) => {
    const creds = getCloudinaryCredentials();
    if (!creds) {
      res.json({
        configured: false,
        mode: 'unconfigured',
        connected: false,
      });
      return;
    }

    if (creds.apiKey && creds.apiSecret) {
      try {
        const basicAuth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString('base64');
        const pingRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/ping`,
          {
            headers: { Authorization: `Basic ${basicAuth}` },
          },
        );
        const pingData = (await pingRes.json().catch(() => ({}))) as {
          status?: string;
          error?: { message?: string };
        };
        res.json({
          configured: true,
          mode: 'signed',
          cloudName: creds.cloudName,
          connected: pingRes.ok && pingData.status === 'ok',
          httpStatus: pingRes.status,
          message: pingRes.ok ? 'ok' : pingData.error?.message || 'Autentikasi Cloudinary gagal',
        });
      } catch {
        res.json({
          configured: true,
          mode: 'signed',
          connected: false,
          message: 'Tidak dapat menghubungi API Cloudinary',
        });
      }
      return;
    }

    res.json({
      configured: true,
      mode: 'unsigned',
      connected: true,
    });
  });

  app.post('/api/cloudinary/sign', requireAuth, async (req: AuthRequest, res: Response) => {

    const creds = getCloudinaryCredentials();
    if (!creds) {
      res.status(503).json({
        error:
          'Penyimpanan Cloudinary belum dikonfigurasi. Atur CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, dan CLOUDINARY_API_SECRET pada environment.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      formId?: unknown;
      submissionId?: unknown;
      questionId?: unknown;
      fileName?: unknown;
      contentType?: unknown;
      fileSize?: unknown;
    };

    if (!isSafeId(body.formId) || !isSafeId(body.submissionId) || !isSafeId(body.questionId)) {
      res.status(400).json({ error: 'Parameter formulir tidak valid.' });
      return;
    }

    const fileName = typeof body.fileName === 'string' ? body.fileName : 'file';
    const contentType =
      typeof body.contentType === 'string' ? body.contentType : 'application/octet-stream';
    const fileSize = typeof body.fileSize === 'number' ? body.fileSize : 0;

    if (fileSize <= 0 || fileSize > 25 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran file tidak valid atau melebihi batas 25 MB.' });
      return;
    }

    const folder = `forbiz/forms/${body.formId}/${body.submissionId}`;
    const safeFull = sanitizeFileSegment(fileName);
    const isRaw = isRawResourceType(fileName, contentType);
    const baseWithoutExt = safeFull.replace(/\.[^.]+$/, '') || 'file';
    const publicIdSegment = isRaw ? safeFull : baseWithoutExt;
    const publicId = `${body.questionId}_${publicIdSegment}`.slice(0, 140);

    if (creds.apiKey && creds.apiSecret) {
      const timestamp = Math.floor(Date.now() / 1000);
      const paramsToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}`;
      const signature = crypto
        .createHash('sha1')
        .update(`${paramsToSign}${creds.apiSecret}`)
        .digest('hex');

      void checkStorageAndNotifyIfNeeded();

      res.json({
        mode: 'signed',
        cloudName: creds.cloudName,
        apiKey: creds.apiKey,
        timestamp,
        signature,
        folder,
        publicId,
        resourceType: 'auto',
      });
      return;
    }

    void checkStorageAndNotifyIfNeeded();

    res.json({
      mode: 'unsigned',
      cloudName: creds.cloudName,
      uploadPreset: creds.uploadPreset,
      folder,
      publicId,
      resourceType: 'auto',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
    setTimeout(() => {
      void backfillLegacyUsersOnBootDb().catch(() => {});
      void checkStorageAndNotifyIfNeeded();
    }, 15_000);
    setInterval(() => {
      void checkStorageAndNotifyIfNeeded();
    }, 30 * 60 * 1000);
  });
}

void startServer();
