import { TierBadgeIcon } from '@/src/components/TierBadgeIcon';
import type { PlanTier } from '@/src/config/plans';
import type { AccountType } from '@/src/types/user';

interface AccountRoleBadgeProps {
  accountType?: AccountType;
  planTier?: PlanTier;
  size?: 'sm' | 'md';
}

export function AccountRoleBadge({
  accountType,
  planTier,
  size = 'sm',
}: AccountRoleBadgeProps) {
  const resolvedTier: 'pic' | 'creator' | 'agency' | null =
    planTier === 'agency'
      ? 'agency'
      : planTier === 'creator'
        ? 'creator'
        : planTier === 'pic'
          ? 'pic'
          : planTier === 'starter'
            ? null
            : accountType === 'creator'
              ? 'creator'
              : accountType === 'pic'
                ? 'pic'
                : null;

  if (!resolvedTier) {
    return null;
  }

  const label =
    resolvedTier === 'agency'
      ? 'Agensi'
      : resolvedTier === 'creator'
        ? 'Kreator'
        : 'PIC';
  const badgeClasses =
    resolvedTier === 'agency'
      ? 'text-amber-50 bg-slate-900 border-slate-800'
      : resolvedTier === 'creator'
        ? 'text-brand-900 bg-brand-50 border-brand-200'
        : 'text-emerald-900 bg-emerald-50 border-emerald-200';
  const sizeClasses =
    size === 'md'
      ? 'gap-1.5 px-2.5 py-1 text-xs'
      : 'gap-1.5 px-2 py-0.5 text-xs';
  const iconSizeClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <span
      title={`Tier ${label}`}
      className={`inline-flex items-center font-semibold rounded-md border whitespace-nowrap shrink-0 ${sizeClasses} ${badgeClasses}`}
    >
      <TierBadgeIcon tier={resolvedTier} className={`${iconSizeClass} shrink-0`} />
      <span>{label}</span>
    </span>
  );
}
