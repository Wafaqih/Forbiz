import type { ApprovalStatus, ApprovementRole } from '@/src/types/form';

export const APPROVEMENT_ROLE_LABELS: Record<ApprovementRole, string> = {
  owner: 'Owner',
  partner: 'Partner',
  client: 'Klien',
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; shortLabel: string; badgeClass: string; textClass: string }
> = {
  pending: {
    label: 'Menunggu Review',
    shortLabel: 'Menunggu',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    textClass: 'text-slate-600',
  },
  approved: {
    label: 'Disetujui',
    shortLabel: 'Disetujui',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    textClass: 'text-emerald-700',
  },
  revision: {
    label: 'Perlu Revisi',
    shortLabel: 'Revisi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    textClass: 'text-amber-700',
  },
  rejected: {
    label: 'Ditolak',
    shortLabel: 'Ditolak',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    textClass: 'text-red-700',
  },
};

export function normalizeApprovalStatus(raw?: string | null): ApprovalStatus {
  if (raw === 'approved' || raw === 'revision' || raw === 'rejected') {
    return raw;
  }
  return 'pending';
}

export function formatApprovalActor(
  role?: ApprovementRole | null,
  name?: string | null,
): string {
  if (!role) return '';
  if (role === 'client') return 'Klien';
  const cleanName = (name ?? '').trim();
  if (role === 'partner') {
    return cleanName ? `Partner (${cleanName})` : 'Partner';
  }
  return cleanName ? `Owner (${cleanName})` : 'Owner';
}

export function formatApprovalActionLabel(
  status?: ApprovalStatus | string | null,
  role?: ApprovementRole | null,
  name?: string | null,
): string {
  const normalized = normalizeApprovalStatus(status);
  const baseLabel = APPROVAL_STATUS_META[normalized].label;
  if (normalized === 'pending' || !role) {
    return baseLabel;
  }
  const actor = formatApprovalActor(role, name);
  return actor ? `${baseLabel} oleh ${actor}` : baseLabel;
}
