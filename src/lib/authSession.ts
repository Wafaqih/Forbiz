import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'forbiz_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEY_LENGTH = 64;

declare global {
  var _forbizRuntimeSessionSecret: string | undefined;
}

function getSessionSecret(): string {
  const configured =
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.SENSITIVE_VAULT_TOKEN_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (!global._forbizRuntimeSessionSecret) {
    global._forbizRuntimeSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return global._forbizRuntimeSessionSecret;
}

export function hashAccountPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyAccountPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SessionTokenPayload {
  uid: string;
  ver: number;
  exp: number;
}

export function createSignedSessionToken(
  uid: string,
  tokenVersion: number,
  ttlMs = SESSION_TTL_MS,
): string {
  const payload: SessionTokenPayload = {
    uid,
    ver: tokenVersion,
    exp: Date.now() + ttlMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySignedSessionToken(token: string): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as Partial<SessionTokenPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.ver !== 'number' ||
      !Number.isInteger(parsed.ver) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      uid: parsed.uid,
      ver: parsed.ver,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  cookieHeader: string | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') return true;
  const forwardedSsl = String(req.headers['x-forwarded-ssl'] ?? '')
    .trim()
    .toLowerCase();
  if (forwardedSsl === 'on') return true;
  const forwarded = String(req.headers.forwarded ?? '').toLowerCase();
  if (forwarded.includes('proto=https')) return true;
  const origin = String(req.headers.origin ?? '').trim().toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer ?? '').trim().toLowerCase();
  if (referer.startsWith('https://')) return true;
  const host = String(req.get('host') ?? '').trim().toLowerCase();
  if (host.endsWith('.run.app')) return true;
  return process.env.NODE_ENV === 'production';
}

function formatSessionCookieHeader(
  value: string,
  maxAgeSeconds: number,
  https: boolean,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(
  res: Response,
  req: Request,
  uid: string,
  tokenVersion: number,
): string {
  const token = createSignedSessionToken(uid, tokenVersion);
  const https = isHttpsRequest(req);
  const headerVal = formatSessionCookieHeader(
    token,
    Math.floor(SESSION_TTL_MS / 1000),
    https,
  );
  res.append('Set-Cookie', headerVal);
  return token;
}

export function clearSessionCookie(res: Response, req: Request): void {
  const https = isHttpsRequest(req);
  const headerVal = formatSessionCookieHeader('', 0, https);
  res.append('Set-Cookie', headerVal);
}

export function hasValidCookieMutationCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const requestedWith = String(req.headers['x-requested-with'] ?? '').trim();
  if (requestedWith === 'XMLHttpRequest') {
    return true;
  }

  const host = String(req.get('host') ?? '').trim().toLowerCase();
  const origin = String(req.headers.origin ?? '').trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }

  const referer = String(req.headers.referer ?? '').trim();
  if (referer && host) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      if (refererHost === host) return true;
    } catch {
      return false;
    }
  }

  return false;
}
