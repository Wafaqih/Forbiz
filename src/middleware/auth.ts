import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

async function verifyTokenViaIdentityToolkit(
  idToken: string,
): Promise<DecodedIdToken | null> {
  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        photoUrl?: string;
      }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    return {
      uid: user.localId,
      sub: user.localId,
      aud: firebaseConfig.projectId,
      iss: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      auth_time: nowSec,
      iat: nowSec,
      exp: nowSec + 3600,
      email: user.email,
      email_verified: user.emailVerified === true,
      name: user.displayName,
      picture: user.photoUrl,
      firebase: {
        identities: user.email ? { email: [user.email] } : {},
        sign_in_provider: 'google.com',
      },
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
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Sesi login tidak valid. Silakan muat ulang halaman dan login kembali.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'Token autentikasi tidak ditemukan.',
    });
    return;
  }

  try {
    let decodedToken: DecodedIdToken | null = null;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch (verifyError) {
      const code =
        typeof verifyError === 'object' &&
        verifyError !== null &&
        'code' in verifyError
          ? String((verifyError as { code: unknown }).code)
          : '';
      if (code === 'auth/id-token-expired' || code === 'auth/argument-error') {
        throw verifyError;
      }
      decodedToken = await verifyTokenViaIdentityToolkit(token);
      if (!decodedToken) {
        throw verifyError;
      }
    }

    if (decodedToken.email_verified !== true) {
      res.status(403).json({
        error: 'Email akun Google harus terverifikasi untuk melanjutkan.',
      });
      return;
    }
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({
      error: 'Sesi login telah berakhir. Silakan masuk kembali.',
    });
  }
};
