import { eq } from 'drizzle-orm';
import { AppHttpError, isAppHttpError, logDbError } from './errors.ts';
import { db } from './index.ts';
import { maintenanceSettings } from './schema.ts';

export const MAINTENANCE_ADMIN_EMAIL = 'forbuzzers@gmail.com';
const GLOBAL_MAINTENANCE_ID = 'global';
const CACHE_TTL_MS = 2000;

export type MaintenancePhase = 'normal' | 'countdown' | 'locked';
export type MaintenanceAction = 'start_countdown' | 'lock_now' | 'disable';

export interface MaintenanceStatusPayload {
  phase: MaintenancePhase;
  lockAt: string | null;
  message: string;
  serverNow: string;
  updatedAt: string | null;
}

interface CachedMaintenanceRow {
  mode: string;
  lockAtMs: number | null;
  message: string;
  updatedAtMs: number | null;
  fetchedAtMs: number;
}

let cachedRow: CachedMaintenanceRow | null = null;
let warnedMissingTable = false;

export function isMaintenanceAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === MAINTENANCE_ADMIN_EMAIL;
}

export function invalidateMaintenanceCache(): void {
  cachedRow = null;
}

function resolveStatusFromRow(row: CachedMaintenanceRow): MaintenanceStatusPayload {
  const nowMs = Date.now();
  let phase: MaintenancePhase = 'normal';

  if (row.mode === 'locked') {
    phase = 'locked';
  } else if (row.mode === 'countdown') {
    if (row.lockAtMs !== null && nowMs >= row.lockAtMs) {
      phase = 'locked';
    } else if (row.lockAtMs !== null) {
      phase = 'countdown';
    }
  }

  return {
    phase,
    lockAt: row.lockAtMs !== null ? new Date(row.lockAtMs).toISOString() : null,
    message: row.message,
    serverNow: new Date(nowMs).toISOString(),
    updatedAt: row.updatedAtMs !== null ? new Date(row.updatedAtMs).toISOString() : null,
  };
}

export async function getMaintenanceStateDb(): Promise<MaintenanceStatusPayload> {
  const nowMs = Date.now();
  if (cachedRow && nowMs - cachedRow.fetchedAtMs < CACHE_TTL_MS) {
    return resolveStatusFromRow(cachedRow);
  }

  try {
    const rows = await db
      .select()
      .from(maintenanceSettings)
      .where(eq(maintenanceSettings.id, GLOBAL_MAINTENANCE_ID))
      .limit(1);

    const row = rows[0];
    cachedRow = row
      ? {
          mode: row.mode,
          lockAtMs: row.lockAt ? row.lockAt.getTime() : null,
          message: row.message ?? '',
          updatedAtMs: row.updatedAt ? row.updatedAt.getTime() : null,
          fetchedAtMs: nowMs,
        }
      : {
          mode: 'normal',
          lockAtMs: null,
          message: '',
          updatedAtMs: null,
          fetchedAtMs: nowMs,
        };

    return resolveStatusFromRow(cachedRow);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('maintenance_settings') && !warnedMissingTable) {
      warnedMissingTable = true;
      console.warn('maintenance_settings table not ready yet; defaulting to normal mode.');
    } else if (!message.includes('maintenance_settings')) {
      logDbError('getMaintenanceStateDb', error);
    }
    return {
      phase: 'normal',
      lockAt: null,
      message: '',
      serverNow: new Date(nowMs).toISOString(),
      updatedAt: null,
    };
  }
}

export async function updateMaintenanceStateDb(input: {
  action: unknown;
  actorEmail: string;
  durationMinutes?: unknown;
  message?: unknown;
}): Promise<MaintenanceStatusPayload> {
  const action = input.action;
  if (
    action !== 'start_countdown' &&
    action !== 'lock_now' &&
    action !== 'disable'
  ) {
    throw new AppHttpError(400, 'Aksi pemeliharaan tidak valid.');
  }

  const rawDuration = Number(input.durationMinutes);
  const durationMinutes =
    Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 120
      ? Math.round(rawDuration)
      : 15;

  const cleanMessage =
    typeof input.message === 'string' ? input.message.trim().slice(0, 300) : '';

  const now = new Date();
  let mode: MaintenancePhase = 'normal';
  let lockAt: Date | null = null;
  let messageToSave = '';

  if (action === 'start_countdown') {
    mode = 'countdown';
    lockAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
    messageToSave =
      cleanMessage ||
      'Sistem akan segera memasuki pemeliharaan. Mohon selesaikan dan kirim aktivitas Anda sebelum waktu habis.';
  } else if (action === 'lock_now') {
    mode = 'locked';
    lockAt = now;
    messageToSave =
      cleanMessage ||
      'Sistem sedang dalam pemeliharaan. Semua aktivitas ditahan sementara hingga pembaruan selesai.';
  } else {
    mode = 'normal';
    lockAt = null;
    messageToSave = '';
  }

  try {
    await db
      .insert(maintenanceSettings)
      .values({
        id: GLOBAL_MAINTENANCE_ID,
        mode,
        lockAt,
        message: messageToSave,
        updatedByEmail: input.actorEmail.trim().toLowerCase(),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: maintenanceSettings.id,
        set: {
          mode,
          lockAt,
          message: messageToSave,
          updatedByEmail: input.actorEmail.trim().toLowerCase(),
          updatedAt: now,
        },
      });

    cachedRow = {
      mode,
      lockAtMs: lockAt ? lockAt.getTime() : null,
      message: messageToSave,
      updatedAtMs: now.getTime(),
      fetchedAtMs: now.getTime(),
    };

    return resolveStatusFromRow(cachedRow);
  } catch (error) {
    if (isAppHttpError(error)) throw error;
    logDbError('updateMaintenanceStateDb', error);
    throw new Error('Gagal memperbarui status pemeliharaan.', { cause: error });
  }
}
