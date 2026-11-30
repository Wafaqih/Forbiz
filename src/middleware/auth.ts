import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  hasValidCookieMutationCsrf,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  verifySignedSessionToken,
} from '../lib/authSession.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { getUserAuthRecordByUid } from '../db/usersAndTeams.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

function buildDecodedTokenFromUserRow(
  row: typeof users.$inferSelect,
): DecodedIdToken {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid: row.uid,
    sub: row.uid,
    aud: firebaseConfig.projectId || 'forbiz',
    iss: `https://securetoken.google.com/${firebaseConfig.projectId || 'forbiz'}`,
    auth_time: nowSec,
    iat: nowSec,
    exp: nowSec + 86400,
    email: row.email || undefined,
    email_verified: Boolean(row.googleUid && row.email),
    name: row.name,
    picture: row.photoUrl || undefined,
    firebase: {
      identities: row.email ? { email: [row.email] } : {},
      sign_in_provider: row.googleUid ? 'google.com' : 'custom',
    },
  };
}

async function resolveFromFirebaseBearer(
  token: string,
): Promise<DecodedIdToken | null> {
  if (!token || token.startsWith('dummy:')) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const byGoogle = (
      await db
        .select()
        .from(users)
        .where(eq(users.googleUid, decoded.uid))
        .limit(1)
    )[0];
    if (byGoogle) {
      return buildDecodedTokenFromUserRow(byGoogle);
    }
    const byUid = (
      await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1)
    )[0];
    if (byUid) {
      return buildDecodedTokenFromUserRow(byUid);
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function resolveAuthenticatedUser(
  req: Request,
): Promise<{ user: DecodedIdToken | null; csrfFailed?: boolean }> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.startsWith('fbz:')) {
      const payload = verifySignedSessionToken(token.slice(4));
      if (payload) {
        const row = await getUserAuthRecordByUid(payload.uid);
        if (row && row.tokenVersion === payload.ver) {
          return { user: buildDecodedTokenFromUserRow(row) };
        }
      }
    } else {
      const bearerUser = await resolveFromFirebaseBearer(token);
      if (bearerUser) {
        return { user: bearerUser };
      }
    }
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const rawCookieToken = cookies[SESSION_COOKIE_NAME];
  if (!rawCookieToken) {
    return { user: null };
  }

  const payload = verifySignedSessionToken(rawCookieToken);
  if (!payload) {
    return { user: null };
  }

  if (!hasValidCookieMutationCsrf(req)) {
    return { user: null, csrfFailed: true };
  }

  const row = await getUserAuthRecordByUid(payload.uid);
  if (!row || row.tokenVersion !== payload.ver) {
    return { user: null };
  }

  return { user: buildDecodedTokenFromUserRow(row) };
}

export async function resolveOptionalAuthUserFromRequest(
  req: Request,
): Promise<{ uid: string; email: string; name?: string } | null> {
  try {
    const { user } = await resolveAuthenticatedUser(req);
    if (!user) return null;
    return {
      uid: user.uid,
      email: user.email ?? '',
      name: typeof user.name === 'string' ? user.name : undefined,
    };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const result = await resolveAuthenticatedUser(req);
    if (result.csrfFailed) {
      res.status(403).json({
        error: 'Permintaan tidak valid.',
        code: 'CSRF_INVALID',
      });
      return;
    }
    if (!result.user) {
      res.status(401).json({
        error: 'Silakan masuk atau daftar terlebih dahulu.',
        code: 'UNAUTHENTICATED',
      });
      return;
    }
    req.user = result.user;
    next();
  } catch (error) {
    console.error('Error verifying session:', error);
    res.status(500).json({
      error: 'Gagal memverifikasi sesi akun.',
    });
  }
};
