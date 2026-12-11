import type {
  CustomConditionDefinition,
  CustomConditionTone,
} from '../types/form.ts';
import type { RecapConditionFilter } from '../types/recap.ts';

export const CUSTOM_CONDITION_UNASSIGNED_KEY = '__none__';
export const CUSTOM_CONDITION_MAX_ITEMS = 25;
export const CUSTOM_CONDITION_LABEL_MAX = 40;
export const CUSTOM_CONDITION_DESCRIPTION_MAX = 120;
export const CUSTOM_CONDITION_NOTE_MAX = 300;

export const CUSTOM_CONDITION_TONES: readonly CustomConditionTone[] = [
  'blue',
  'emerald',
  'amber',
  'red',
  'violet',
  'teal',
  'rose',
  'slate',
] as const;

export interface CustomConditionToneMeta {
  label: string;
  badgeClass: string;
  rowTintClass: string;
  rowAccentBorderClass: string;
  dotClass: string;
  swatchClass: string;
  chartBarClass: string;
}

export const CUSTOM_CONDITION_TONE_META: Record<
  CustomConditionTone,
  CustomConditionToneMeta
> = {
  blue: {
    label: 'Biru',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    rowTintClass:
      'bg-blue-100/75 hover:bg-blue-100/95 dark:bg-blue-900/35 dark:hover:bg-blue-900/50',
    rowAccentBorderClass: 'border-l-blue-500',
    dotClass: 'bg-blue-500',
    swatchClass: 'bg-blue-500 border-blue-600',
    chartBarClass: 'bg-blue-500',
  },
  emerald: {
    label: 'Hijau',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    rowTintClass:
      'bg-emerald-100/75 hover:bg-emerald-100/95 dark:bg-emerald-900/35 dark:hover:bg-emerald-900/50',
    rowAccentBorderClass: 'border-l-emerald-500',
    dotClass: 'bg-emerald-500',
    swatchClass: 'bg-emerald-500 border-emerald-600',
    chartBarClass: 'bg-emerald-500',
  },
  amber: {
    label: 'Oranye',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    rowTintClass:
      'bg-amber-100/75 hover:bg-amber-100/95 dark:bg-amber-900/35 dark:hover:bg-amber-900/50',
    rowAccentBorderClass: 'border-l-amber-500',
    dotClass: 'bg-amber-500',
    swatchClass: 'bg-amber-500 border-amber-600',
    chartBarClass: 'bg-amber-500',
  },
  red: {
    label: 'Merah',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    rowTintClass:
      'bg-red-100/75 hover:bg-red-100/95 dark:bg-red-900/35 dark:hover:bg-red-900/50',
    rowAccentBorderClass: 'border-l-red-500',
    dotClass: 'bg-red-500',
    swatchClass: 'bg-red-500 border-red-600',
    chartBarClass: 'bg-red-500',
  },
  violet: {
    label: 'Ungu',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    rowTintClass:
      'bg-violet-100/75 hover:bg-violet-100/95 dark:bg-violet-900/35 dark:hover:bg-violet-900/50',
    rowAccentBorderClass: 'border-l-violet-500',
    dotClass: 'bg-violet-500',
    swatchClass: 'bg-violet-500 border-violet-600',
    chartBarClass: 'bg-violet-500',
  },
  teal: {
    label: 'Teal',
    badgeClass:
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/45 dark:text-teal-300 dark:border-teal-800/60',
    rowTintClass:
      'bg-teal-100/75 hover:bg-teal-100/95 dark:bg-teal-900/35 dark:hover:bg-teal-900/50',
    rowAccentBorderClass: 'border-l-teal-500',
    dotClass: 'bg-teal-500',
    swatchClass: 'bg-teal-500 border-teal-600',
    chartBarClass: 'bg-teal-500',
  },
  rose: {
    label: 'Merah Muda',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/45 dark:text-rose-300 dark:border-rose-800/60',
    rowTintClass:
      'bg-rose-100/75 hover:bg-rose-100/95 dark:bg-rose-900/35 dark:hover:bg-rose-900/50',
    rowAccentBorderClass: 'border-l-rose-500',
    dotClass: 'bg-rose-500',
    swatchClass: 'bg-rose-500 border-rose-600',
    chartBarClass: 'bg-rose-500',
  },
  slate: {
    label: 'Netral',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    rowTintClass:
      'bg-slate-200/75 hover:bg-slate-200/95 dark:bg-slate-700/45 dark:hover:bg-slate-700/60',
    rowAccentBorderClass: 'border-l-slate-500',
    dotClass: 'bg-slate-500',
    swatchClass: 'bg-slate-500 border-slate-600',
    chartBarClass: 'bg-slate-500',
  },
};

export function normalizeCustomConditionTone(
  raw?: string | null,
): CustomConditionTone {
  if (raw && (CUSTOM_CONDITION_TONES as readonly string[]).includes(raw)) {
    return raw as CustomConditionTone;
  }
  return 'blue';
}

export function getCustomConditionToneMeta(
  raw?: string | null,
): CustomConditionToneMeta {
  return CUSTOM_CONDITION_TONE_META[normalizeCustomConditionTone(raw)];
}

export function createCustomConditionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cond_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `cond_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeCustomConditionDefinitions(
  raw: unknown,
): CustomConditionDefinition[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  const result: CustomConditionDefinition[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label =
      typeof obj.label === 'string'
        ? obj.label.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_CONDITION_LABEL_MAX)
        : '';
    if (!label) continue;

    const lowerLabel = label.toLowerCase();
    if (seenLabels.has(lowerLabel)) continue;

    let id =
      typeof obj.id === 'string'
        ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
        : '';
    if (!id || id === CUSTOM_CONDITION_UNASSIGNED_KEY) {
      id = createCustomConditionId();
    }
    if (seenIds.has(id)) {
      id = createCustomConditionId();
    }

    const description =
      typeof obj.description === 'string'
        ? obj.description.trim().slice(0, CUSTOM_CONDITION_DESCRIPTION_MAX)
        : '';

    seenIds.add(id);
    seenLabels.add(lowerLabel);
    result.push({
      id,
      label,
      tone: normalizeCustomConditionTone(
        typeof obj.tone === 'string' ? obj.tone : null,
      ),
      ...(description ? { description } : {}),
    });

    if (result.length >= CUSTOM_CONDITION_MAX_ITEMS) break;
  }

  return result;
}

export function normalizeRecapConditionFilter(
  raw: unknown,
): RecapConditionFilter | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const mode =
    obj.mode === 'include' || obj.mode === 'exclude' || obj.mode === 'all'
      ? obj.mode
      : 'all';
  const rawIds = Array.isArray(obj.conditionIds) ? obj.conditionIds : [];
  const conditionIds = Array.from(
    new Set(
      rawIds
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 50),
    ),
  );
  if (mode === 'all' || conditionIds.length === 0) {
    return { mode: 'all', conditionIds: [] };
  }
  return { mode, conditionIds };
}

export function formatRecapConditionFilterSummary(
  filter: RecapConditionFilter | undefined,
  labelMap?: Map<string, string>,
): string | null {
  if (!filter || filter.mode === 'all' || filter.conditionIds.length === 0) {
    return null;
  }
  const labels = filter.conditionIds.map((id) => {
    if (id === CUSTOM_CONDITION_UNASSIGNED_KEY) return 'Tanpa Kondisi';
    return labelMap?.get(id) ?? id;
  });
  const prefix =
    filter.mode === 'include' ? 'Hanya kondisi' : 'Kecualikan kondisi';
  return `${prefix}: ${labels.join(', ')}`;
}
