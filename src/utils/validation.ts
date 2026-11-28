import { ApiError } from '@/src/utils/apiClient';

export const USER_NAME_MIN_LENGTH = 2;
export const USER_NAME_MAX_LENGTH = 80;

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
      return 'Login gagal. Silakan coba beberapa saat lagi.';
  }
}
