import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { UploadFileCategory, UploadSettings } from '../types/form.ts';

const VAULT_MAGIC = Buffer.from('FBZV', 'ascii');
const VAULT_FORMAT_VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const EPHEMERAL_MASTER_KEY = crypto.randomBytes(32);
const EPHEMERAL_TOKEN_SECRET = crypto.randomBytes(32);
const MEMORY_VAULT_STORE = new Map<string, Buffer>();

const LOCAL_VAULT_DIR = path.resolve(process.cwd(), '.sensitive-vault-data');
const SENSITIVE_STORAGE_PREFIX = 'sensitive:';

const UNLOCK_ATTEMPT_LIMIT = 5;
const UNLOCK_COOLDOWN_MS = 15 * 60 * 1000;
const unlockAttemptTracker = new Map<
  string,
  { failures: number; lockedUntil: number }
>();

function cleanEnv(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]|['"]$/g, '').trim();
}

function getMasterKey(): Buffer {
  const configured = cleanEnv(process.env.SENSITIVE_VAULT_MASTER_KEY);
  if (configured) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_MASTER_KEY;
}

function getTokenSecret(): Buffer {
  const configured =
    cleanEnv(process.env.SENSITIVE_VAULT_TOKEN_SECRET) ||
    cleanEnv(process.env.SENSITIVE_VAULT_MASTER_KEY);
  if (configured) {
    return crypto.createHash('sha256').update(`token:${configured}`, 'utf8').digest();
  }
  return EPHEMERAL_TOKEN_SECRET;
}

export interface R2Credentials {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export function getR2Credentials(): R2Credentials | null {
  const accountId = cleanEnv(process.env.R2_ACCOUNT_ID);
  const accessKeyId = cleanEnv(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnv(process.env.R2_SECRET_ACCESS_KEY);
  const bucketName = cleanEnv(process.env.R2_BUCKET_NAME);
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

let cachedR2Client: { key: string; client: S3Client } | null = null;

function getR2Client(creds: R2Credentials): S3Client {
  const cacheKey = `${creds.accountId}:${creds.accessKeyId}:${creds.bucketName}`;
  if (cachedR2Client && cachedR2Client.key === cacheKey) {
    return cachedR2Client.client;
  }
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${creds.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: creds.accessKeyId,
      secretAccessKey: creds.secretAccessKey,
    },
  });
  cachedR2Client = { key: cacheKey, client };
  return client;
}

export function isSensitiveStoragePath(storagePath: unknown): storagePath is string {
  return (
    typeof storagePath === 'string' &&
    storagePath.startsWith(SENSITIVE_STORAGE_PREFIX) &&
    storagePath.length > SENSITIVE_STORAGE_PREFIX.length
  );
}

export function extractSensitiveObjectKey(storagePath: string): string {
  if (!isSensitiveStoragePath(storagePath)) {
    throw new Error('Path sensitif content tidak valid.');
  }
  const rel = storagePath.slice(SENSITIVE_STORAGE_PREFIX.length).replace(/^\/+/, '');
  if (!/^[a-zA-Z0-9_./-]+$/.test(rel) || rel.includes('..')) {
    throw new Error('Format kunci sensitif content tidak valid.');
  }
  return rel;
}

function resolveConfinedLocalVaultPath(objectKey: string): string {
  const normalizedKey = objectKey.replace(/^\/+/, '');
  if (!normalizedKey || normalizedKey.includes('..') || !/^[a-zA-Z0-9_./-]+$/.test(normalizedKey)) {
    throw new Error('Kunci penyimpanan lokal tidak valid.');
  }
  const resolved = path.resolve(LOCAL_VAULT_DIR, normalizedKey);
  if (!resolved.startsWith(LOCAL_VAULT_DIR + path.sep)) {
    throw new Error('Akses path di luar direktori brankas ditolak.');
  }
  return resolved;
}

export function encryptSensitiveBuffer(plaintext: Buffer): Buffer {
  const masterKey = getMasterKey();
  const dek = crypto.randomBytes(32);

  const dekIv = crypto.randomBytes(IV_BYTES);
  const dekCipher = crypto.createCipheriv('aes-256-gcm', masterKey, dekIv);
  const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
  const dekTag = dekCipher.getAuthTag();

  const dataIv = crypto.randomBytes(IV_BYTES);
  const dataCipher = crypto.createCipheriv('aes-256-gcm', dek, dataIv);
  const ciphertext = Buffer.concat([dataCipher.update(plaintext), dataCipher.final()]);
  const dataTag = dataCipher.getAuthTag();

  const header = Buffer.alloc(7);
  VAULT_MAGIC.copy(header, 0);
  header.writeUInt8(VAULT_FORMAT_VERSION, 4);
  header.writeUInt16BE(wrappedDek.length, 5);

  return Buffer.concat([
    header,
    dekIv,
    dekTag,
    wrappedDek,
    dataIv,
    dataTag,
    ciphertext,
  ]);
}

export function decryptSensitiveBuffer(packed: Buffer): Buffer {
  const minLen = 7 + IV_BYTES + TAG_BYTES + 1 + IV_BYTES + TAG_BYTES;
  if (packed.length < minLen) {
    throw new Error('Payload file terenkripsi rusak atau tidak lengkap.');
  }
  if (!packed.subarray(0, 4).equals(VAULT_MAGIC)) {
    throw new Error('Format file brankas tidak dikenali.');
  }
  const version = packed.readUInt8(4);
  if (version !== VAULT_FORMAT_VERSION) {
    throw new Error('Versi enkripsi file tidak didukung.');
  }

  const wrappedDekLen = packed.readUInt16BE(5);
  let offset = 7;
  const dekIv = packed.subarray(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const dekTag = packed.subarray(offset, offset + TAG_BYTES);
  offset += TAG_BYTES;
  const wrappedDek = packed.subarray(offset, offset + wrappedDekLen);
  offset += wrappedDekLen;

  const dataIv = packed.subarray(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const dataTag = packed.subarray(offset, offset + TAG_BYTES);
  offset += TAG_BYTES;
  const ciphertext = packed.subarray(offset);

  const masterKey = getMasterKey();
  const dekDecipher = crypto.createDecipheriv('aes-256-gcm', masterKey, dekIv);
  dekDecipher.setAuthTag(dekTag);
  const dek = Buffer.concat([dekDecipher.update(wrappedDek), dekDecipher.final()]);

  const dataDecipher = crypto.createDecipheriv('aes-256-gcm', dek, dataIv);
  dataDecipher.setAuthTag(dataTag);
  return Buffer.concat([dataDecipher.update(ciphertext), dataDecipher.final()]);
}

export function hashVaultPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyVaultPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function checkUnlockRateLimit(ownerUid: string, formId: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const key = `${ownerUid}:${formId}`;
  const entry = unlockAttemptTracker.get(key);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    };
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    unlockAttemptTracker.delete(key);
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordUnlockFailure(ownerUid: string, formId: string): {
  remainingAttempts: number;
  lockedUntil: number | null;
} {
  const key = `${ownerUid}:${formId}`;
  const now = Date.now();
  const current = unlockAttemptTracker.get(key);
  const failures = (current && current.lockedUntil <= now ? current.failures : 0) + 1;
  if (failures >= UNLOCK_ATTEMPT_LIMIT) {
    const lockedUntil = now + UNLOCK_COOLDOWN_MS;
    unlockAttemptTracker.set(key, { failures, lockedUntil });
    return { remainingAttempts: 0, lockedUntil };
  }
  unlockAttemptTracker.set(key, { failures, lockedUntil: 0 });
  return {
    remainingAttempts: UNLOCK_ATTEMPT_LIMIT - failures,
    lockedUntil: null,
  };
}

export function clearUnlockRateLimit(ownerUid: string, formId: string): void {
  unlockAttemptTracker.delete(`${ownerUid}:${formId}`);
}

export function createVaultUnlockToken(input: {
  formId: string;
  ownerId: string;
  vaultVersion: number;
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const ttlMs = input.ttlMs ?? 15 * 60 * 1000;
  const expiresAt = Date.now() + ttlMs;
  const payloadObj = {
    f: input.formId,
    o: input.ownerId,
    v: input.vaultVersion,
    exp: expiresAt,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export function verifyVaultUnlockToken(
  token: string,
  expected: { formId: string; ownerId: string; vaultVersion: number },
): { valid: boolean; expiresAt?: number; reason?: string } {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Token brankas tidak ditemukan.' };
  }
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) {
    return { valid: false, reason: 'Format token brankas tidak valid.' };
  }
  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) {
    return { valid: false, reason: 'Token brankas tidak lengkap.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(payloadB64)
    .digest('base64url');

  try {
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, reason: 'Tanda tangan token brankas tidak valid.' };
    }
  } catch {
    return { valid: false, reason: 'Token brankas tidak valid.' };
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as { f?: string; o?: string; v?: number; exp?: number };

    if (
      decoded.f !== expected.formId ||
      decoded.o !== expected.ownerId ||
      decoded.v !== expected.vaultVersion
    ) {
      return {
        valid: false,
        reason: 'Sesi brankas sudah kedaluwarsa atau password telah diperbarui.',
      };
    }

    if (typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return { valid: false, reason: 'Sesi brankas telah berakhir. Masukkan password kembali.' };
    }

    return { valid: true, expiresAt: decoded.exp };
  } catch {
    return { valid: false, reason: 'Isi token brankas tidak valid.' };
  }
}

export async function storeEncryptedSensitiveFile(input: {
  formId: string;
  submissionId: string;
  questionId: string;
  plaintext: Buffer;
}): Promise<{ storagePath: string; storageProvider: 'r2' | 'vault' }> {
  const randomSuffix = crypto.randomBytes(8).toString('hex');
  const objectKey = `sensitive/forms/${input.formId}/${input.submissionId}/${input.questionId}_${randomSuffix}.enc`;
  const encrypted = encryptSensitiveBuffer(input.plaintext);
  const storagePath = `${SENSITIVE_STORAGE_PREFIX}${objectKey}`;

  const r2 = getR2Credentials();
  if (r2) {
    const client = getR2Client(r2);
    await client.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: objectKey,
        Body: encrypted,
        ContentType: 'application/octet-stream',
        Metadata: {
          'x-forbiz-encrypted': 'aes-256-gcm-v1',
        },
      }),
    );
    return { storagePath, storageProvider: 'r2' };
  }

  MEMORY_VAULT_STORE.set(objectKey, encrypted);
  try {
    const targetPath = resolveConfinedLocalVaultPath(objectKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, encrypted);
  } catch (err) {
    console.warn('Local disk vault write skipped, using in-memory vault store:', err);
  }
  return { storagePath, storageProvider: 'vault' };
}

export async function readAndDecryptSensitiveFile(storagePath: string): Promise<Buffer> {
  const objectKey = extractSensitiveObjectKey(storagePath);
  const r2 = getR2Credentials();

  if (r2) {
    const client = getR2Client(r2);
    const out = await client.send(
      new GetObjectCommand({
        Bucket: r2.bucketName,
        Key: objectKey,
      }),
    );
    if (!out.Body) {
      throw new Error('Sensitif content tidak ditemukan di penyimpanan R2.');
    }
    const bytes = await out.Body.transformToByteArray();
    return decryptSensitiveBuffer(Buffer.from(bytes));
  }

  const memBuf = MEMORY_VAULT_STORE.get(objectKey);
  if (memBuf) {
    return decryptSensitiveBuffer(memBuf);
  }

  const targetPath = resolveConfinedLocalVaultPath(objectKey);
  const diskBuf = await fs.readFile(targetPath);
  return decryptSensitiveBuffer(diskBuf);
}

async function deleteR2ObjectsByPrefix(prefix: string): Promise<void> {
  const r2 = getR2Credentials();
  if (!r2) return;
  const client = getR2Client(r2);

  let continuationToken: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: r2.bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (listed.Contents ?? [])
      .map((item) => item.Key)
      .filter((k): k is string => Boolean(k));
    if (keys.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: r2.bucketName,
          Delete: {
            Objects: keys.map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
    }
    if (listed.IsTruncated && listed.NextContinuationToken) {
      continuationToken = listed.NextContinuationToken;
    } else {
      break;
    }
  }
}

export async function deleteSensitiveFilesForSubmission(
  formId: string,
  submissionId: string,
  storagePaths: string[] = [],
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(formId) || !/^[a-zA-Z0-9_-]+$/.test(submissionId)) {
    return;
  }

  const prefix = `sensitive/forms/${formId}/${submissionId}/`;
  const r2 = getR2Credentials();
  if (r2) {
    try {
      await deleteR2ObjectsByPrefix(prefix);
      const client = getR2Client(r2);
      for (const sp of storagePaths) {
        if (isSensitiveStoragePath(sp)) {
          const key = extractSensitiveObjectKey(sp);
          await client.send(
            new DeleteObjectCommand({
              Bucket: r2.bucketName,
              Key: key,
            }),
          );
        }
      }
    } catch (err) {
      console.warn('Best-effort R2 sensitive file cleanup error:', err);
    }
  }

  for (const key of Array.from(MEMORY_VAULT_STORE.keys())) {
    if (key.startsWith(prefix)) {
      MEMORY_VAULT_STORE.delete(key);
    }
  }
  for (const sp of storagePaths) {
    if (isSensitiveStoragePath(sp)) {
      try {
        const key = extractSensitiveObjectKey(sp);
        MEMORY_VAULT_STORE.delete(key);
      } catch {
        // Ignore invalid path during cleanup
      }
    }
  }

  try {
    const dirPath = resolveConfinedLocalVaultPath(`sensitive/forms/${formId}/${submissionId}`);
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Best-effort local cleanup
  }
}

export async function deleteSensitiveFilesForForm(formId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(formId)) {
    return;
  }
  const prefix = `sensitive/forms/${formId}/`;
  try {
    await deleteR2ObjectsByPrefix(prefix);
  } catch (err) {
    console.warn('Best-effort R2 form sensitive cleanup error:', err);
  }

  for (const key of Array.from(MEMORY_VAULT_STORE.keys())) {
    if (key.startsWith(prefix)) {
      MEMORY_VAULT_STORE.delete(key);
    }
  }

  try {
    const dirPath = resolveConfinedLocalVaultPath(`sensitive/forms/${formId}`);
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Best-effort local cleanup
  }
}

export async function storeEncryptedPaymentProofFile(input: {
  ownerId: string;
  sourceType: string;
  sourceId: string;
  proofId: string;
  plaintext: Buffer;
}): Promise<{ storagePath: string; storageProvider: 'r2' | 'vault' }> {
  const safeOwner = input.ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeSourceType = input.sourceType.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeSourceId = input.sourceId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeProofId = input.proofId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const objectKey = `sensitive/payment-proofs/${safeOwner}/${safeSourceType}/${safeSourceId}/${safeProofId}.enc`;
  const encrypted = encryptSensitiveBuffer(input.plaintext);
  const storagePath = `${SENSITIVE_STORAGE_PREFIX}${objectKey}`;

  const r2 = getR2Credentials();
  if (r2) {
    const client = getR2Client(r2);
    await client.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: objectKey,
        Body: encrypted,
        ContentType: 'application/octet-stream',
        Metadata: {
          'x-forbiz-encrypted': 'aes-256-gcm-v1',
        },
      }),
    );
    return { storagePath, storageProvider: 'r2' };
  }

  MEMORY_VAULT_STORE.set(objectKey, encrypted);
  try {
    const targetPath = resolveConfinedLocalVaultPath(objectKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, encrypted);
  } catch (err) {
    console.warn('Local disk payment proof write skipped, using in-memory vault store:', err);
  }
  return { storagePath, storageProvider: 'vault' };
}

export async function deleteEncryptedSensitiveObject(storagePath: string): Promise<void> {
  if (!isSensitiveStoragePath(storagePath)) return;
  let objectKey: string;
  try {
    objectKey = extractSensitiveObjectKey(storagePath);
  } catch {
    return;
  }

  const r2 = getR2Credentials();
  if (r2) {
    try {
      const client = getR2Client(r2);
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2.bucketName,
          Key: objectKey,
        }),
      );
    } catch (err) {
      console.warn('Best-effort R2 single object cleanup error:', err);
    }
  }

  MEMORY_VAULT_STORE.delete(objectKey);

  try {
    const targetPath = resolveConfinedLocalVaultPath(objectKey);
    await fs.rm(targetPath, { force: true });
  } catch {
    // Best-effort local cleanup
  }
}

export async function deletePaymentProofFilesForSource(
  ownerId: string,
  sourceType: string,
  sourceId: string,
  storagePaths: string[] = [],
): Promise<void> {
  for (const sp of storagePaths) {
    await deleteEncryptedSensitiveObject(sp);
  }
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeSourceType = sourceType.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeSourceId = sourceId.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!safeOwner || !safeSourceType || !safeSourceId) return;

  const prefix = `sensitive/payment-proofs/${safeOwner}/${safeSourceType}/${safeSourceId}/`;
  try {
    await deleteR2ObjectsByPrefix(prefix);
  } catch (err) {
    console.warn('Best-effort R2 payment proofs source cleanup error:', err);
  }
  for (const key of Array.from(MEMORY_VAULT_STORE.keys())) {
    if (key.startsWith(prefix)) {
      MEMORY_VAULT_STORE.delete(key);
    }
  }
  try {
    const dirPath = resolveConfinedLocalVaultPath(
      `sensitive/payment-proofs/${safeOwner}/${safeSourceType}/${safeSourceId}`,
    );
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Best-effort local cleanup
  }
}

function matchesUploadCategoryServer(
  fileName: string,
  contentType: string,
  category: UploadFileCategory,
): boolean {
  const name = fileName.toLowerCase();
  const mime = contentType.toLowerCase();

  switch (category) {
    case 'any':
      return true;
    case 'image':
      return (
        mime.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/.test(name)
      );
    case 'pdf':
      return mime === 'application/pdf' || name.endsWith('.pdf');
    case 'document':
      return (
        mime.includes('word') ||
        mime === 'text/plain' ||
        /\.(doc|docx|txt|rtf|odt)$/.test(name)
      );
    case 'spreadsheet':
      return (
        mime.includes('sheet') ||
        mime.includes('excel') ||
        mime === 'text/csv' ||
        /\.(xls|xlsx|csv|ods)$/.test(name)
      );
  }
}

export function validateSensitiveUploadAgainstSettings(
  fileName: string,
  contentType: string,
  fileSize: number,
  settings?: Partial<UploadSettings> | null,
): { valid: boolean; error?: string } {
  const maxMB = Math.min(25, Math.max(1, Number(settings?.maxSizeMB) || 5));
  const maxBytes = maxMB * 1024 * 1024;
  if (fileSize <= 0 || fileSize > maxBytes) {
    return {
      valid: false,
      error: `Ukuran file harus antara 1 byte hingga ${maxMB} MB.`,
    };
  }

  const lowerName = fileName.toLowerCase();
  if (/\.(html?|svg|js|mjs|cjs|exe|bat|cmd|sh|php|jsp)$/i.test(lowerName)) {
    return {
      valid: false,
      error: 'Jenis file tersebut tidak diizinkan untuk unggahan sensitif.',
    };
  }

  const accepted = Array.isArray(settings?.acceptedTypes) && settings.acceptedTypes.length > 0
    ? settings.acceptedTypes
    : (['any'] as UploadFileCategory[]);

  if (!accepted.includes('any')) {
    const matched = accepted.some((cat) =>
      matchesUploadCategoryServer(fileName, contentType, cat),
    );
    if (!matched) {
      return {
        valid: false,
        error: 'Jenis file tidak sesuai dengan pengaturan komponen formulir.',
      };
    }
  }

  return { valid: true };
}
