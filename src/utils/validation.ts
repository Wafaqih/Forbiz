import { ApiError } from '@/src/utils/apiClient';

export const USER_NAME_MIN_LENGTH = 2;
export const USER_NAME_MAX_LENGTH = 80;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const WHATSAPP_MAX_LENGTH = 30;
export const TELEGRAM_MAX_LENGTH = 32;

export function validateWhatsapp(rawWhatsapp: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const trimmed = rawWhatsapp.trim().slice(0, WHATSAPP_MAX_LENGTH);
  if (!trimmed) {
    return { valid: true, sanitized: '' };
  }
  const normalized = trimmed.replace(/\s+/g, ' ');
  if (!/^\+?[0-9\s\-()]+$/.test(normalized)) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'Nomor WhatsApp hanya boleh berisi angka, tanda +, spasi, atau tanda hubung.',
    };
  }
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 16) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'Nomor WhatsApp harus terdiri dari 8–16 digit angka.',
    };
  }
  return { valid: true, sanitized: normalized };
}

export function buildWhatsappUrl(rawWhatsapp: string): string {
  const digits = rawWhatsapp.replace(/\D/g, '');
  if (!digits) return '';
  const normalizedDigits = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits;
  return `https://wa.me/${normalizedDigits}`;
}

export function normalizeTelegramInput(rawTelegram: string): string {
  return rawTelegram
    .trim()
    .replace(/^https?:\/\/(www\.)?t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .trim();
}

export function validateTelegram(rawTelegram: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const trimmed = rawTelegram.trim();
  if (!trimmed) {
    return { valid: true, sanitized: '' };
  }
  const sanitized = normalizeTelegramInput(trimmed).slice(0, TELEGRAM_MAX_LENGTH);
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(sanitized)) {
    return {
      valid: false,
      sanitized,
      error: 'Username Telegram harus 3–32 karakter (huruf, angka, atau garis bawah).',
    };
  }
  return { valid: true, sanitized };
}

export function buildTelegramUrl(rawTelegram: string): string {
  const clean = normalizeTelegramInput(rawTelegram);
  if (!clean) return '';
  return `https://t.me/${encodeURIComponent(clean)}`;
}

export function validateDisplayName(rawName: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const sanitized = rawName.trim();
  if (sanitized.length < USER_NAME_MIN_LENGTH) {
    return {
      valid: false,
      sanitized,
      error: `Nama tampilan minimal ${USER_NAME_MIN_LENGTH} karakter.`,
    };
  }
  if (sanitized.length > USER_NAME_MAX_LENGTH) {
    return {
      valid: false,
      sanitized: sanitized.slice(0, USER_NAME_MAX_LENGTH),
      error: `Nama tampilan maksimal ${USER_NAME_MAX_LENGTH} karakter.`,
    };
  }
  return { valid: true, sanitized };
}

export function normalizeUsernamePreview(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[\s.-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
}

export function validateUsername(rawUsername: string): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  const sanitized = rawUsername.trim().replace(/^@+/, '').toLowerCase();
  if (sanitized.length < USERNAME_MIN_LENGTH || sanitized.length > USERNAME_MAX_LENGTH) {
    return {
      valid: false,
      sanitized,
      error: `Username harus ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} karakter.`,
    };
  }
  if (!/^[a-z0-9_]+$/.test(sanitized) || !/[a-z0-9]/.test(sanitized)) {
    return {
      valid: false,
      sanitized,
      error: 'Username hanya boleh berisi huruf kecil, angka, dan garis bawah (_).',
    };
  }
  return { valid: true, sanitized };
}

export function getFriendlyAuthErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.message.trim().length > 0) {
    return error.message;
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Login dengan Google dibatalkan. Silakan coba lagi.';
    case 'auth/popup-blocked':
      return 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Koneksi internet bermasalah. Periksa jaringan Anda dan coba lagi.';
    case 'auth/user-disabled':
      return 'Akun Google ini dinonaktifkan dan tidak dapat digunakan.';
    case 'auth/unauthorized-domain':
      return 'Domain aplikasi belum diizinkan di Firebase Authentication. Hubungi pengelola untuk menambahkan domain ini.';
    case 'auth/operation-not-allowed':
      return 'Metode login Google belum diaktifkan pada proyek Firebase Authentication.';
    case 'auth/web-storage-unsupported':
      return 'Browser memblokir penyimpanan lokal/cookie yang dibutuhkan untuk login Google. Aktifkan cookie untuk situs ini lalu coba lagi.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.';
    case 'auth/user-token-expired':
      return 'Sesi Google Anda telah berakhir. Silakan masuk ulang.';
    case 'auth/internal-error':
      return 'Layanan autentikasi Google mengalami kendala sementara. Muat ulang halaman dan coba lagi.';
    default:
      if (error instanceof Error && error.message.trim().length > 0) {
        let innerMessage = error.message;
        try {
          const parsed = JSON.parse(error.message) as { error?: string };
          if (typeof parsed.error === 'string' && parsed.error.length > 0) {
            innerMessage = parsed.error;
          }
        } catch {
          // Not JSON; inspect raw message
        }
        const lower = innerMessage.toLowerCase();
        if (lower.includes('quota')) {
          return 'Layanan sedang sibuk. Silakan coba beberapa saat lagi.';
        }
        if (lower.includes('permission') || lower.includes('insufficient')) {
          return 'Akses ke data profil ditolak oleh aturan keamanan. Silakan masuk ulang.';
        }
        if (code) {
          return `Terjadi kendala saat menghubungkan akun Google (${code}). Silakan coba lagi.`;
        }
        return innerMessage;
      }
      return 'Proses autentikasi gagal. Silakan coba beberapa saat lagi.';
  }
}
