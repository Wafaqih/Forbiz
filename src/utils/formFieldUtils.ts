import type {
  ConsentAnswer,
  DateQuestionSettings,
  MetricsRowAnswer,
  MetricsRowSettings,
  NumberQuestionSettings,
  QuestionAnswerValue,
  TeamChoiceAnswer,
  UploadedFileAnswer,
} from '../types/form.ts';
import type { SocialMediaAnswer } from '../types/socialMedia.ts';
import { formatIndonesianDate, formatIndonesianDateTime } from './date.ts';

// ============================================================================
// Type Guards for Answers
// ============================================================================

export function isUploadedFileAnswer(
  val: unknown,
): val is UploadedFileAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    'fileName' in val &&
    ('downloadURL' in val || 'isSensitive' in val || 'storagePath' in val)
  );
}

export function isUploadedFileAnswerArray(
  val: unknown,
): val is UploadedFileAnswer[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every((item) => isUploadedFileAnswer(item))
  );
}

export function normalizeFileAnswersList(
  val: unknown,
): UploadedFileAnswer[] {
  if (isUploadedFileAnswerArray(val)) return val;
  if (isUploadedFileAnswer(val)) return [val];
  return [];
}

export function isSensitiveFileObject(val: unknown): boolean {
  if (!isUploadedFileAnswer(val)) return false;
  return Boolean(val.isSensitive) || Boolean(val.locked) || !val.downloadURL;
}

export function isSensitiveFileAnswer(
  val: unknown,
): boolean {
  if (isUploadedFileAnswerArray(val)) {
    return val.some((item) => isSensitiveFileObject(item));
  }
  return isSensitiveFileObject(val);
}

export function isTeamChoiceAnswer(
  val: unknown,
): val is TeamChoiceAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    'teamName' in val &&
    'connectionId' in val
  );
}

export function isMetricsRowAnswer(
  val: unknown,
): val is MetricsRowAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    (val as { kind?: unknown }).kind === 'metrics_row' &&
    typeof (val as { values?: unknown }).values === 'object' &&
    (val as { values?: unknown }).values !== null &&
    !Array.isArray((val as { values?: unknown }).values)
  );
}

export function isConsentAnswer(
  val: unknown,
): val is ConsentAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    (val as { kind?: unknown }).kind === 'consent' &&
    typeof (val as { agreed?: unknown }).agreed === 'boolean'
  );
}

export function isSocialMediaAnswer(
  val: unknown,
): val is SocialMediaAnswer {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    !isUploadedFileAnswer(val) &&
    !isTeamChoiceAnswer(val) &&
    !isMetricsRowAnswer(val) &&
    !isConsentAnswer(val) &&
    Object.values(val as Record<string, unknown>).some(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        'platform' in item &&
        'username' in item,
    )
  );
}

// ============================================================================
// Number & Currency Formatting & Parsing
// ============================================================================

export function parseNumericValue(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Normalize whitespace & currency prefix
  const cleaned = trimmed
    .replace(/^(rp|idr)\s*/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  // Handle Indonesian formatting like 1.500.000 or 1.500,25 vs 1500.25
  let normalized = cleaned;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+(,\d+)$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else {
    normalized = cleaned.replace(/,/g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatCurrencyIDR(amount: number, allowDecimal = false): string {
  const formatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: allowDecimal && !Number.isInteger(amount) ? 2 : 0,
    maximumFractionDigits: allowDecimal ? 2 : 0,
  }).format(amount);
  return `Rp ${formatted}`;
}

export function formatNumberValue(
  raw: unknown,
  settings?: Partial<NumberQuestionSettings>,
): string {
  const num = parseNumericValue(raw);
  if (num === null) return raw === undefined || raw === null ? '' : String(raw);

  if (settings?.mode === 'currency') {
    return formatCurrencyIDR(num, Boolean(settings.allowDecimal));
  }

  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: settings?.allowDecimal ? 4 : 0,
  }).format(num);
  const unit = settings?.unit?.trim();
  return unit ? `${formatted} ${unit}` : formatted;
}

// ============================================================================
// Date & DateTime Formatting
// ============================================================================

export function formatDateAnswer(
  raw: unknown,
  settings?: Partial<DateQuestionSettings>,
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Date-only YYYY-MM-DD (avoid UTC timezone shift by parsing local components)
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const d = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (Number.isNaN(d.getTime())) return trimmed;
    return formatIndonesianDate(d);
  }

  // DateTime YYYY-MM-DDTHH:mm or ISO
  const dateTimeLocalMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(trimmed);
  if (dateTimeLocalMatch) {
    const year = Number(dateTimeLocalMatch[1]);
    const month = Number(dateTimeLocalMatch[2]);
    const day = Number(dateTimeLocalMatch[3]);
    const hour = Number(dateTimeLocalMatch[4]);
    const minute = Number(dateTimeLocalMatch[5]);
    const d = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (Number.isNaN(d.getTime())) return trimmed;
    if (settings && settings.includeTime === false) {
      return formatIndonesianDate(d);
    }
    return formatIndonesianDateTime(d);
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return settings?.includeTime ? formatIndonesianDateTime(parsed) : formatIndonesianDate(parsed);
}

// ============================================================================
// WhatsApp Normalization & URL Builder
// ============================================================================

export function normalizeWhatsAppNumber(
  raw: unknown,
  defaultCountryCode = '+62',
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const hadPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  const ccDigits = defaultCountryCode.replace(/\D/g, '') || '62';

  if (hadPlus) {
    // Keep explicit country code from +<digits>
    if (digits.startsWith('00')) {
      digits = digits.replace(/^0+/, '');
    }
  } else if (digits.startsWith('0')) {
    digits = `${ccDigits}${digits.slice(1)}`;
  } else if (!digits.startsWith(ccDigits) && digits.startsWith('8') && ccDigits === '62') {
    digits = `${ccDigits}${digits}`;
  }

  if (digits.length > 15) {
    digits = digits.slice(0, 15);
  }
  return digits ? `+${digits}` : '';
}

export function isValidWhatsAppNumber(
  raw: unknown,
  defaultCountryCode = '+62',
): boolean {
  if (typeof raw !== 'string') return false;
  const normalized = normalizeWhatsAppNumber(raw, defaultCountryCode);
  const digits = normalized.replace(/\D/g, '');
  return /^[1-9]\d{8,14}$/.test(digits);
}

export function buildWhatsAppUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = normalizeWhatsAppNumber(raw);
  const digits = normalized.replace(/\D/g, '');
  if (!/^[1-9]\d{8,14}$/.test(digits)) return null;
  return `https://wa.me/${digits}`;
}

export function formatWhatsAppDisplay(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const normalized = normalizeWhatsAppNumber(raw);
  if (!normalized) return '';
  const digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('62') && digits.length >= 10) {
    const rest = digits.slice(2);
    const chunks = rest.match(/.{1,4}/g) ?? [rest];
    return `+62 ${chunks.join('-')}`;
  }
  return normalized;
}

// ============================================================================
// Metrics Row Helpers
// ============================================================================

export function formatMetricsRowAsText(
  val: MetricsRowAnswer,
  settings?: Partial<MetricsRowSettings>,
): string {
  const fields = settings?.fields ?? [];
  if (fields.length > 0) {
    const parts: string[] = [];
    for (const field of fields) {
      const rawVal = val.values?.[field.id];
      if (rawVal === undefined || rawVal === null || rawVal === '') continue;
      let formatted = String(rawVal);
      if (field.type === 'currency') {
        formatted = formatNumberValue(rawVal, { mode: 'currency', allowDecimal: false });
      } else if (field.type === 'number') {
        formatted = formatNumberValue(rawVal, { mode: 'number', allowDecimal: true, unit: field.unit });
      } else if (field.unit?.trim()) {
        formatted = `${formatted} ${field.unit.trim()}`;
      }
      parts.push(`${field.label}: ${formatted}`);
    }
    return parts.join(' · ');
  }

  return Object.entries(val.values ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

export function formatQuestionAnswerText(
  val: QuestionAnswerValue | undefined,
  question?: {
    type?: string;
    numberSettings?: NumberQuestionSettings;
    dateSettings?: DateQuestionSettings;
    metricsSettings?: MetricsRowSettings;
  },
): string {
  if (val === undefined || val === null || val === '') return '';

  if (isUploadedFileAnswerArray(val)) {
    return val
      .map((item) =>
        isSensitiveFileObject(item)
          ? `[SENSITIF CONTENT - DILINDUNGI PASSWORD] (${item.fileName})`
          : item.downloadURL || item.fileName,
      )
      .join(', ');
  }

  if (Array.isArray(val)) {
    return val.join(', ');
  }

  if (isUploadedFileAnswer(val)) {
    return isSensitiveFileObject(val)
      ? '[SENSITIF CONTENT - DILINDUNGI PASSWORD]'
      : val.downloadURL;
  }

  if (isTeamChoiceAnswer(val)) {
    return val.teamName;
  }

  if (isMetricsRowAnswer(val)) {
    return formatMetricsRowAsText(val, question?.metricsSettings);
  }

  if (isConsentAnswer(val)) {
    return val.agreed ? 'Disetujui' : 'Tidak dicentang';
  }

  if (isSocialMediaAnswer(val)) {
    return Object.values(val)
      .map((item) => `${item.platform}: @${item.username}`)
      .join(', ');
  }

  if (question?.type === 'number') {
    return formatNumberValue(val, question.numberSettings);
  }

  if (question?.type === 'date') {
    return formatDateAnswer(val, question.dateSettings);
  }

  if (question?.type === 'whatsapp') {
    return formatWhatsAppDisplay(val) || String(val);
  }

  return String(val);
}
