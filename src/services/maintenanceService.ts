import type { Unsubscribe } from '@/src/types/timestamp';
import { apiFetch, createRealtimeSubscription } from '@/src/utils/apiClient';

export type MaintenancePhase = 'normal' | 'countdown' | 'locked';
export type MaintenanceAction = 'start_countdown' | 'lock_now' | 'disable';

export interface MaintenanceStatus {
  phase: MaintenancePhase;
  lockAt: string | null;
  message: string;
  serverNow: string;
  updatedAt: string | null;
}

export const MAINTENANCE_ADMIN_EMAIL = 'forbuzzers@gmail.com';

export function isMaintenanceAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === MAINTENANCE_ADMIN_EMAIL;
}

export async function fetchMaintenanceStatus(): Promise<MaintenanceStatus> {
  const res = await apiFetch<{ status: MaintenanceStatus }>(
    '/api/maintenance/status',
    { authMode: 'none' },
  );
  return res.status;
}

export function subscribeMaintenanceStatus(
  onData: (status: MaintenanceStatus) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return createRealtimeSubscription(
    'system:maintenance',
    fetchMaintenanceStatus,
    onData,
    onError,
    { allowGuest: true, fallbackIntervalMs: 20_000 },
  );
}

export async function updateMaintenanceStatus(input: {
  action: MaintenanceAction;
  durationMinutes?: number;
  message?: string;
}): Promise<MaintenanceStatus> {
  const res = await apiFetch<{ status: MaintenanceStatus }>(
    '/api/admin/maintenance',
    {
      method: 'POST',
      body: input,
    },
  );
  return res.status;
}
