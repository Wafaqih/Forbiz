import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import process from 'node:process';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  isSafeConnectionId,
  isSafeId,
  isSafeToken,
  sanitizeExternalUrl,
} from '../src/db/errors.ts';
import { createPool, db } from '../src/db/index.ts';
import {
  batchGroups,
  formQuestions,
  forms,
  liveSheetShares,
  paymentInfos,
  paymentMethods,
  recaps,
  recapShares,
  socialAccounts,
  submissions,
  takeItemLists,
  takeItems,
  teamConnections,
  teamInvites,
  users,
} from '../src/db/schema.ts';
import { isValidUsername, normalizeUsernameInput } from '../src/db/usersAndTeams.ts';
import type { BatchGroupItem } from '../src/types/form.ts';
import type { SocialPlatform } from '../src/types/socialMedia.ts';

interface CliArgs {
  authFile: string;
  firestoreFile: string;
  apply: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  let authFile = '/tmp/auth_users.json';
  let firestoreFile = '/tmp/strange_ranger_firestore_dump.json';
  let apply = false;

  for (const arg of argv) {
    if (arg.startsWith('--auth=')) {
      authFile = arg.slice('--auth='.length).trim() || authFile;
    } else if (arg.startsWith('--firestore=')) {
      firestoreFile = arg.slice('--firestore='.length).trim() || firestoreFile;
    } else if (arg === '--apply') {
      apply = true;
    } else if (arg === '--dry-run') {
      apply = false;
    }
  }

  return { authFile, firestoreFile, apply };
}

interface AuthExportUser {
  localId?: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  photoUrl?: string;
  createdAt?: string | number;
  lastSignedInAt?: string | number;
}

interface FirestoreDump {
  exportedAt?: string;
  projectId?: string;
  databaseId?: string;
  collections?: Record<string, Array<Record<string, unknown>>>;
  subcollections?: {
    paymentMethodsByUid?: Record<string, Array<Record<string, unknown>>>;
    socialAccountsByUid?: Record<string, Array<Record<string, unknown>>>;
    questionsByFormId?: Record<string, Array<Record<string, unknown>>>;
    takeItemsByListId?: Record<string, Array<Record<string, unknown>>>;
  };
}

const VALID_PLATFORMS = new Set<SocialPlatform>([
  'Instagram',
  'Tiktok',
  'Youtube',
  'X',
  'Threads',
  'Facebook',
]);

function extractDate(raw: unknown): Date | null {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{10,16}$/.test(trimmed)) {
      const num = Number(trimmed);
      const ms = trimmed.length <= 10 ? num * 1000 : num;
      const parsed = new Date(ms);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const sec =
      typeof rec.seconds === 'number'
        ? rec.seconds
        : typeof rec._seconds === 'number'
          ? rec._seconds
          : null;
    if (sec !== null && Number.isFinite(sec)) {
      const ns =
        typeof rec.nanoseconds === 'number'
          ? rec.nanoseconds
          : typeof rec._nanoseconds === 'number'
            ? rec._nanoseconds
            : 0;
      const parsed = new Date(sec * 1000 + Math.floor(ns / 1_000_000));
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  }
  return null;
}

function parseDate(raw: unknown, fallback: Date = new Date()): Date {
  return extractDate(raw) ?? fallback;
}

function parseOptionalDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  return extractDate(raw);
}

function cleanStr(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen) || fallback;
}

function cleanPhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    return sanitizeExternalUrl(raw, 1000);
  } catch {
    return '';
  }
}

function allocateUniqueUsername(displayName: string, usedUsernames: Set<string>): string {
  let base = normalizeUsernameInput(displayName);
  if (base.length < 3) {
    base = base ? `${base}_user` : 'pengguna';
  }
  base = base.slice(0, 24);

  const candidates = [base];
  for (let i = 0; i < 12; i += 1) {
    const suffix = crypto.randomInt(10, 9999);
    candidates.push(`${base.slice(0, 25)}_${suffix}`);
  }

  for (const candidate of candidates) {
    if (isValidUsername(candidate) && !usedUsernames.has(candidate)) {
      usedUsernames.add(candidate);
      return candidate;
    }
  }

  while (true) {
    const fallback = `user_${crypto.randomBytes(4).toString('hex')}`;
    if (!usedUsernames.has(fallback)) {
      usedUsernames.add(fallback);
      return fallback;
    }
  }
}

async function readOptionalJson<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

const ACCOUNT_TIER_RANK: Record<string, number> = {
  standard: 0,
  team: 1,
  pic: 2,
  creator: 3,
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(
    args.apply
      ? '=== MODE: APPLY (menulis ke PostgreSQL) ==='
      : '=== MODE: DRY-RUN (simulasi tanpa commit ke PostgreSQL) ===',
  );

  const authJson = await readOptionalJson<{ users?: AuthExportUser[] } | AuthExportUser[]>(
    args.authFile,
  );
  const authUsers: AuthExportUser[] = Array.isArray(authJson)
    ? authJson
    : Array.isArray(authJson?.users)
      ? authJson.users
      : [];

  const dump = await readOptionalJson<FirestoreDump>(args.firestoreFile);

  if (authUsers.length === 0 && !dump) {
    console.error(
      `Tidak ada data sumber yang ditemukan.\n  - Auth file: ${args.authFile}\n  - Firestore dump: ${args.firestoreFile}`,
    );
    process.exit(1);
  }

  console.log(`Sumber Auth users: ${authUsers.length} akun (${args.authFile})`);
  console.log(
    `Sumber Firestore dump: ${dump ? `${dump.projectId ?? 'unknown'} (${args.firestoreFile})` : 'tidak ada'}`,
  );

  const cols = dump?.collections ?? {};
  const subs = dump?.subcollections ?? {};

  // Build unified legacy user records keyed by oldUid
  interface LegacyUserSeed {
    oldUid: string;
    email: string;
    name: string;
    photoUrl: string;
    accountType: 'standard' | 'pic' | 'creator' | 'team';
    upgradedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }

  const now = new Date();
  const legacyUserMap = new Map<string, LegacyUserSeed>();

  for (const au of authUsers) {
    const uid = typeof au.localId === 'string' ? au.localId.trim() : '';
    if (!uid || !isSafeId(uid)) continue;
    const email = (au.email ?? '').trim().toLowerCase().slice(0, 254);
    const name =
      cleanStr(au.displayName, 80) ||
      (email ? email.split('@')[0].slice(0, 80) : '') ||
      'Pengguna';
    const created = parseDate(au.createdAt, now);
    legacyUserMap.set(uid, {
      oldUid: uid,
      email,
      name: name.length >= 2 ? name : 'Pengguna',
      photoUrl: cleanPhotoUrl(au.photoUrl),
      accountType: 'standard',
      upgradedAt: null,
      createdAt: created,
      updatedAt: parseDate(au.lastSignedInAt, created),
    });
  }

  for (const fu of cols.users ?? []) {
    const uid = String(fu.uid ?? fu.id ?? '').trim();
    if (!uid || !isSafeId(uid)) continue;
    const prev = legacyUserMap.get(uid);
    const email = cleanStr(fu.email, 254).toLowerCase() || prev?.email || '';
    const rawName = cleanStr(fu.name, 80) || prev?.name || (email ? email.split('@')[0] : 'Pengguna');
    const name = rawName.length >= 2 ? rawName : 'Pengguna';
    const acct =
      fu.accountType === 'pic' ||
      fu.accountType === 'creator' ||
      fu.accountType === 'team' ||
      fu.accountType === 'standard'
        ? fu.accountType
        : prev?.accountType ?? 'standard';
    const photoUrl = cleanPhotoUrl(fu.photoURL) || prev?.photoUrl || '';
    legacyUserMap.set(uid, {
      oldUid: uid,
      email,
      name,
      photoUrl,
      accountType: acct,
      upgradedAt: parseOptionalDate(fu.upgradedAt) ?? prev?.upgradedAt ?? null,
      createdAt: parseDate(fu.createdAt ?? fu._createTime, prev?.createdAt ?? now),
      updatedAt: parseDate(fu.updatedAt ?? fu._updateTime, prev?.updatedAt ?? now),
    });
  }

  const stats = {
    usersMatchedByEmail: 0,
    usersEnriched: 0,
    usersInserted: 0,
    paymentMethods: 0,
    paymentInfos: 0,
    socialAccounts: 0,
    teamInvites: 0,
    teamConnections: 0,
    takeItemLists: 0,
    takeItems: 0,
    batchGroups: 0,
    forms: 0,
    formQuestions: 0,
    submissions: 0,
    reconstructedForms: 0,
    liveSheetShares: 0,
    recaps: 0,
    recapShares: 0,
  };

  class DryRunRollback extends Error {}

  try {
    await db.transaction(async (tx) => {
      // Load existing users in PostgreSQL to match by email or uid
      const existingUsers = await tx.select().from(users);
      const existingByUid = new Map(existingUsers.map((u) => [u.uid, u]));
      const existingByEmail = new Map<string, (typeof existingUsers)[number]>();
      const usedUsernames = new Set<string>();

      for (const u of existingUsers) {
        if (u.username) usedUsernames.add(u.username);
        const em = (u.email || u.googleEmail || '').trim().toLowerCase();
        if (em && !existingByEmail.has(em)) {
          existingByEmail.set(em, u);
        }
      }

      const uidMap = new Map<string, string>();
      const remapUid = (raw: unknown): string => {
        if (typeof raw !== 'string') return '';
        const id = raw.trim();
        return uidMap.get(id) ?? id;
      };

      // 1. Restore / match users
      for (const seed of legacyUserMap.values()) {
        const byUid = existingByUid.get(seed.oldUid);
        const byEmail = seed.email ? existingByEmail.get(seed.email) : undefined;
        const matched = byUid ?? byEmail;

        if (matched) {
          uidMap.set(seed.oldUid, matched.uid);
          if (!byUid && byEmail) {
            stats.usersMatchedByEmail += 1;
          }

          const patch: Partial<typeof users.$inferInsert> = {};
          let changed = false;
          if (!matched.photoUrl && seed.photoUrl) {
            patch.photoUrl = seed.photoUrl;
            changed = true;
          }
          if (
            (ACCOUNT_TIER_RANK[seed.accountType] ?? 0) >
            (ACCOUNT_TIER_RANK[matched.accountType] ?? 0)
          ) {
            patch.accountType = seed.accountType;
            if (!matched.upgradedAt && seed.upgradedAt) {
              patch.upgradedAt = seed.upgradedAt;
            }
            changed = true;
          }
          if (changed) {
            await tx.update(users).set(patch).where(eq(users.uid, matched.uid));
            stats.usersEnriched += 1;
          }
          continue;
        }

        const username = allocateUniqueUsername(seed.name, usedUsernames);
        await tx
          .insert(users)
          .values({
            uid: seed.oldUid,
            name: seed.name,
            username,
            email: seed.email,
            passwordHash: null,
            googleUid: null,
            googleEmail: seed.email || null,
            tokenVersion: 1,
            photoUrl: seed.photoUrl,
            accountType: seed.accountType,
            themePreference: 'light',
            whatsapp: '',
            telegram: '',
            contactVisibility: 'team',
            paymentVisibility: 'team',
            otherInfoVisibility: 'team',
            upgradedAt: seed.upgradedAt,
            createdAt: seed.createdAt,
            updatedAt: seed.updatedAt,
          })
          .onConflictDoNothing({ target: users.uid });

        uidMap.set(seed.oldUid, seed.oldUid);
        if (seed.email) {
          existingByEmail.set(seed.email, {
            uid: seed.oldUid,
            name: seed.name,
            username,
            email: seed.email,
            passwordHash: null,
            googleUid: null,
            googleEmail: seed.email,
            tokenVersion: 1,
            photoUrl: seed.photoUrl,
            accountType: seed.accountType,
            themePreference: 'light',
            whatsapp: '',
            telegram: '',
            contactVisibility: 'team',
            paymentVisibility: 'team',
            otherInfoVisibility: 'team',
            upgradedAt: seed.upgradedAt,
            createdAt: seed.createdAt,
            updatedAt: seed.updatedAt,
          });
        }
        stats.usersInserted += 1;
      }

      // Refresh valid UID set for FK-safe child inserts
      const validUserRows = await tx.select({ uid: users.uid }).from(users);
      const validUidSet = new Set(validUserRows.map((r) => r.uid));

      // 2. Payment Methods
      for (const [rawUid, items] of Object.entries(subs.paymentMethodsByUid ?? {})) {
        const targetUid = remapUid(rawUid);
        if (!validUidSet.has(targetUid)) continue;
        for (const pm of items) {
          const pmId = String(pm.id ?? '').trim();
          if (!isSafeId(pmId)) continue;
          const providerName = cleanStr(pm.providerName, 60);
          const accountNumber = cleanStr(pm.accountNumber, 60);
          const accountHolder = cleanStr(pm.accountHolder, 80);
          if (!providerName || !accountNumber || !accountHolder) continue;

          const inserted = await tx
            .insert(paymentMethods)
            .values({
              id: pmId,
              uid: targetUid,
              providerName,
              accountNumber,
              accountHolder,
              createdAt: parseDate(pm.createdAt ?? pm._createTime, now),
              updatedAt: parseDate(pm.updatedAt ?? pm._updateTime, now),
            })
            .onConflictDoNothing({ target: paymentMethods.id })
            .returning({ id: paymentMethods.id });
          if (inserted.length > 0) stats.paymentMethods += 1;
        }
      }

      // 3. Payment Infos
      for (const pi of cols.paymentInfos ?? []) {
        const targetUid = remapUid(pi.uid ?? pi.id);
        if (!validUidSet.has(targetUid)) continue;
        const providerName = cleanStr(pi.providerName, 60);
        const accountNumber = cleanStr(pi.accountNumber, 60);
        const accountHolder = cleanStr(pi.accountHolder, 80);
        if (!providerName || !accountNumber || !accountHolder) continue;

        const inserted = await tx
          .insert(paymentInfos)
          .values({
            uid: targetUid,
            providerName,
            accountNumber,
            accountHolder,
            activeMethodId: isSafeId(pi.activeMethodId) ? pi.activeMethodId : null,
            updatedAt: parseDate(pi.updatedAt ?? pi._updateTime, now),
          })
          .onConflictDoNothing({ target: paymentInfos.uid })
          .returning({ uid: paymentInfos.uid });
        if (inserted.length > 0) stats.paymentInfos += 1;
      }

      // 4. Social Accounts
      for (const [rawUid, items] of Object.entries(subs.socialAccountsByUid ?? {})) {
        const targetUid = remapUid(rawUid);
        if (!validUidSet.has(targetUid)) continue;
        for (const sa of items) {
          const saId = String(sa.id ?? '').trim();
          if (!isSafeId(saId)) continue;
          if (
            typeof sa.platform !== 'string' ||
            !VALID_PLATFORMS.has(sa.platform as SocialPlatform)
          ) {
            continue;
          }
          const username = cleanStr(sa.username, 100);
          if (!username) continue;
          let accountUrl = '';
          if (typeof sa.accountUrl === 'string' && sa.accountUrl.trim()) {
            try {
              accountUrl = sanitizeExternalUrl(sa.accountUrl, 500);
            } catch {
              accountUrl = '';
            }
          }

          const inserted = await tx
            .insert(socialAccounts)
            .values({
              id: saId,
              uid: targetUid,
              platform: sa.platform,
              username,
              accountUrl,
              createdAt: parseDate(sa.createdAt ?? sa._createTime, now),
              updatedAt: parseDate(sa.updatedAt ?? sa._updateTime, now),
            })
            .onConflictDoNothing({ target: socialAccounts.id })
            .returning({ id: socialAccounts.id });
          if (inserted.length > 0) stats.socialAccounts += 1;
        }
      }

      // 5. Team Invites
      for (const inv of cols.teamInvites ?? []) {
        const token = isSafeToken(inv.inviteToken)
          ? inv.inviteToken
          : isSafeToken(inv.id)
            ? inv.id
            : null;
        if (!token) continue;
        const inviterId = remapUid(inv.inviterId);
        if (!isSafeId(inviterId)) continue;
        const acceptedByUid = isSafeId(inv.acceptedByUid)
          ? remapUid(inv.acceptedByUid)
          : null;

        const inserted = await tx
          .insert(teamInvites)
          .values({
            id: isSafeToken(inv.id) ? inv.id : token,
            inviteToken: token,
            inviterId,
            inviterName: cleanStr(inv.inviterName, 80, 'Kreator'),
            relationType:
              inv.relationType === 'partner' || inv.relationType === 'member'
                ? inv.relationType
                : 'member',
            teamLabel: cleanStr(inv.teamLabel, 100),
            inviteMode:
              inv.inviteMode === 'email' || inv.inviteMode === 'link'
                ? inv.inviteMode
                : 'link',
            targetEmail: cleanStr(inv.targetEmail, 254).toLowerCase(),
            status:
              inv.status === 'pending' ||
              inv.status === 'accepted' ||
              inv.status === 'declined' ||
              inv.status === 'revoked'
                ? inv.status
                : 'pending',
            acceptedByUid,
            createdAt: parseDate(inv.createdAt ?? inv._createTime, now),
            updatedAt: parseDate(inv.updatedAt ?? inv._updateTime, now),
          })
          .onConflictDoNothing()
          .returning({ id: teamInvites.id });
        if (inserted.length > 0) stats.teamInvites += 1;
      }

      // 6. Team Connections (track connectionId remap if inviter/member UID remapped)
      const connectionIdMap = new Map<string, string>();
      for (const conn of cols.teamConnections ?? []) {
        const oldConnId = String(conn.connectionId ?? conn.id ?? '').trim();
        if (!isSafeConnectionId(oldConnId)) continue;
        const oldInviter = String(conn.inviterId ?? '').trim();
        const oldMember = String(conn.memberId ?? '').trim();
        if (!isSafeId(oldInviter) || !isSafeId(oldMember)) continue;

        const inviterId = remapUid(oldInviter);
        const memberId = remapUid(oldMember);
        if (inviterId === memberId) continue;

        const newConnId =
          inviterId !== oldInviter || memberId !== oldMember
            ? `${inviterId}_${memberId}`
            : oldConnId;
        connectionIdMap.set(oldConnId, newConnId);

        const inviteId = isSafeToken(conn.inviteId) ? conn.inviteId : newConnId;
        const inserted = await tx
          .insert(teamConnections)
          .values({
            connectionId: newConnId,
            inviterId,
            inviterName: cleanStr(conn.inviterName, 80, 'Kreator'),
            memberId,
            memberName: cleanStr(conn.memberName, 80, 'Pengguna'),
            memberEmail:
              cleanStr(conn.memberEmail, 254).toLowerCase() || 'unknown@forbuz.local',
            memberAccountType:
              conn.memberAccountType === 'pic' ||
              conn.memberAccountType === 'creator' ||
              conn.memberAccountType === 'team' ||
              conn.memberAccountType === 'standard'
                ? conn.memberAccountType
                : 'standard',
            relationType:
              conn.relationType === 'partner' || conn.relationType === 'member'
                ? conn.relationType
                : 'member',
            teamName: cleanStr(conn.teamName, 100, 'Tim'),
            inviteId,
            status: conn.status === 'removed' ? 'removed' : 'active',
            createdAt: parseDate(conn.createdAt ?? conn._createTime, now),
            updatedAt: parseDate(conn.updatedAt ?? conn._updateTime, now),
          })
          .onConflictDoNothing({ target: teamConnections.connectionId })
          .returning({ connectionId: teamConnections.connectionId });
        if (inserted.length > 0) stats.teamConnections += 1;
      }

      // 7. Take Item Lists & Items
      for (const list of cols.takeItemLists ?? []) {
        const listId = String(list.id ?? '').trim();
        if (!isSafeId(listId)) continue;
        const ownerId = remapUid(list.ownerId);
        if (!isSafeId(ownerId)) continue;

        const insertedList = await tx
          .insert(takeItemLists)
          .values({
            id: listId,
            title: cleanStr(list.title, 200, 'Daftar Item'),
            description: cleanStr(list.description, 500),
            ownerId,
            ownerName: cleanStr(list.ownerName, 80, 'Pengguna'),
            reservationDurationMinutes:
              typeof list.reservationDurationMinutes === 'number' &&
              Number.isFinite(list.reservationDurationMinutes)
                ? Math.max(0, Math.min(120, Math.round(list.reservationDurationMinutes)))
                : 0,
            createdAt: parseDate(list.createdAt ?? list._createTime, now),
            updatedAt: parseDate(list.updatedAt ?? list._updateTime, now),
          })
          .onConflictDoNothing({ target: takeItemLists.id })
          .returning({ id: takeItemLists.id });
        if (insertedList.length > 0) stats.takeItemLists += 1;

        const items = subs.takeItemsByListId?.[listId] ?? [];
        for (const item of items) {
          const itemId = String(item.id ?? '').trim();
          if (!isSafeId(itemId)) continue;
          const status =
            item.status === 'reserved' || item.status === 'claimed'
              ? item.status
              : 'available';
          const takenBy = isSafeId(item.takenBy) ? remapUid(item.takenBy) : null;
          const insertedItem = await tx
            .insert(takeItems)
            .values({
              id: itemId,
              listId,
              label: cleanStr(item.label, 200, 'Item'),
              status,
              takenBy,
              takenByName:
                typeof item.takenByName === 'string'
                  ? item.takenByName.trim().slice(0, 80) || null
                  : null,
              takenUntil: parseOptionalDate(item.takenUntil),
              submissionId: isSafeId(item.submissionId) ? item.submissionId : null,
              claimedAt: parseOptionalDate(item.claimedAt),
              order:
                typeof item.order === 'number' && Number.isFinite(item.order)
                  ? Math.round(item.order)
                  : 0,
              createdAt: parseDate(item.createdAt ?? item._createTime, now),
              updatedAt: parseDate(item.updatedAt ?? item._updateTime, now),
            })
            .onConflictDoNothing({ target: takeItems.id })
            .returning({ id: takeItems.id });
          if (insertedItem.length > 0) stats.takeItems += 1;
        }
      }

      // 8. Batch Groups
      for (const bg of cols.batchGroups ?? []) {
        const groupId = String(bg.groupId ?? bg.id ?? '').trim();
        if (!isSafeId(groupId)) continue;
        const ownerId = remapUid(bg.ownerId);
        if (!isSafeId(ownerId)) continue;
        const rawItems = Array.isArray(bg.items) ? bg.items : [];
        const cleanItems: BatchGroupItem[] = rawItems
          .filter(
            (item): item is { formId: string; batchNumber: number } =>
              Boolean(item) &&
              typeof item === 'object' &&
              isSafeId((item as { formId?: unknown }).formId) &&
              typeof (item as { batchNumber?: unknown }).batchNumber === 'number',
          )
          .map((item) => ({
            formId: item.formId,
            batchNumber: item.batchNumber,
          }));

        const inserted = await tx
          .insert(batchGroups)
          .values({
            groupId,
            ownerId,
            title: cleanStr(bg.title, 150, 'Grup Batch'),
            items: cleanItems,
            updatedAt: parseDate(bg.updatedAt ?? bg._updateTime, now),
          })
          .onConflictDoNothing({ target: batchGroups.groupId })
          .returning({ groupId: batchGroups.groupId });
        if (inserted.length > 0) stats.batchGroups += 1;
      }

      // Build fee lookup from formPrivateConfigs
      const formFeeMap = new Map<string, number>();
      for (const cfg of cols.formPrivateConfigs ?? []) {
        const fId = String(cfg.formId ?? cfg.id ?? '').trim();
        if (fId && typeof cfg.fee === 'number' && Number.isFinite(cfg.fee)) {
          formFeeMap.set(fId, Math.max(0, Math.round(cfg.fee)));
        }
      }

      // 9. Forms & Questions
      for (const f of cols.forms ?? []) {
        const formId = String(f.id ?? '').trim();
        if (!isSafeId(formId)) continue;
        const ownerId = remapUid(f.ownerId);
        if (!isSafeId(ownerId)) continue;

        const status =
          f.status === 'Published' || f.status === 'Closed' ? f.status : 'Draft';
        const fee = formFeeMap.get(formId) ?? (typeof f.fee === 'number' ? Math.max(0, Math.round(f.fee)) : 0);

        const insertedForm = await tx
          .insert(forms)
          .values({
            id: formId,
            title: cleanStr(f.title, 150, 'Formulir Tanpa Judul'),
            description: cleanStr(f.description, 2000),
            ownerId,
            ownerName: cleanStr(f.ownerName, 80, 'Pengguna'),
            status,
            isArchived: Boolean(f.isArchived),
            archivedAt: parseOptionalDate(f.archivedAt),
            currentVersion:
              typeof f.currentVersion === 'number' && Number.isFinite(f.currentVersion)
                ? Math.max(1, Math.round(f.currentVersion))
                : 1,
            responseCount:
              typeof f.responseCount === 'number' && Number.isFinite(f.responseCount)
                ? Math.max(0, Math.round(f.responseCount))
                : 0,
            responseLimit:
              typeof f.responseLimit === 'number' && Number.isFinite(f.responseLimit)
                ? Math.max(1, Math.round(f.responseLimit))
                : null,
            takeItemListId: isSafeId(f.takeItemListId) ? f.takeItemListId : null,
            takeItemListTitle:
              typeof f.takeItemListTitle === 'string'
                ? f.takeItemListTitle.trim().slice(0, 200) || null
                : null,
            batchGroupId: isSafeId(f.batchGroupId) ? f.batchGroupId : null,
            batchNumber:
              typeof f.batchNumber === 'number' && Number.isFinite(f.batchNumber)
                ? Math.max(1, Math.round(f.batchNumber))
                : null,
            fee,
            approvementEnabled: Boolean(f.approvementEnabled),
            publishedAt: parseOptionalDate(f.publishedAt),
            createdAt: parseDate(f.createdAt ?? f._createTime, now),
            updatedAt: parseDate(f.updatedAt ?? f._updateTime, now),
          })
          .onConflictDoNothing({ target: forms.id })
          .returning({ id: forms.id });
        if (insertedForm.length > 0) stats.forms += 1;

        const questions = subs.questionsByFormId?.[formId] ?? [];
        for (const q of questions) {
          const qId = String(q.id ?? '').trim();
          if (!isSafeId(qId)) continue;
          const qType =
            typeof q.type === 'string' && q.type.trim() ? q.type.trim() : 'short_text';
          const isNonInput =
            qType === 'read_only_text' ||
            qType === 'content_block' ||
            qType === 'separator';

          let teamChoiceSettings =
            q.teamChoiceSettings && typeof q.teamChoiceSettings === 'object'
              ? (q.teamChoiceSettings as Record<string, unknown>)
              : null;
          if (teamChoiceSettings && Array.isArray(teamChoiceSettings.teams)) {
            teamChoiceSettings = {
              ...teamChoiceSettings,
              teams: teamChoiceSettings.teams.map((t) => {
                if (!t || typeof t !== 'object') return t;
                const rec = t as Record<string, unknown>;
                const oldConn = typeof rec.connectionId === 'string' ? rec.connectionId : '';
                return {
                  ...rec,
                  ...(typeof rec.memberId === 'string'
                    ? { memberId: remapUid(rec.memberId) }
                    : {}),
                  ...(oldConn
                    ? { connectionId: connectionIdMap.get(oldConn) ?? oldConn }
                    : {}),
                };
              }),
            };
          }

          const insertedQ = await tx
            .insert(formQuestions)
            .values({
              id: qId,
              formId,
              type: qType,
              title: isNonInput
                ? cleanStr(q.title, 200)
                : cleanStr(q.title, 200, 'Pertanyaan'),
              description: cleanStr(q.description, 500),
              required: isNonInput ? false : Boolean(q.required),
              order:
                typeof q.order === 'number' && Number.isFinite(q.order)
                  ? Math.round(q.order)
                  : 0,
              choiceSettings:
                q.choiceSettings && typeof q.choiceSettings === 'object'
                  ? q.choiceSettings
                  : null,
              uploadSettings:
                q.uploadSettings && typeof q.uploadSettings === 'object'
                  ? q.uploadSettings
                  : null,
              teamChoiceSettings,
              socialMediaSettings:
                q.socialMediaSettings && typeof q.socialMediaSettings === 'object'
                  ? q.socialMediaSettings
                  : null,
              readOnlyTextSettings:
                q.readOnlyTextSettings && typeof q.readOnlyTextSettings === 'object'
                  ? q.readOnlyTextSettings
                  : null,
              contentBlockSettings:
                q.contentBlockSettings && typeof q.contentBlockSettings === 'object'
                  ? q.contentBlockSettings
                  : null,
              createdAt: parseDate(q.createdAt ?? q._createTime, now),
              updatedAt: parseDate(q.updatedAt ?? q._updateTime, now),
            })
            .onConflictDoNothing({ target: formQuestions.id })
            .returning({ id: formQuestions.id });
          if (insertedQ.length > 0) stats.formQuestions += 1;
        }
      }

      // 10. Submissions
      const touchedFormIds = new Set<string>();
      for (const sub of cols.submissions ?? []) {
        const subId = String(sub.id ?? '').trim();
        const formId = String(sub.formId ?? '').trim();
        if (!isSafeId(subId) || !isSafeId(formId)) continue;

        const formOwnerId = remapUid(sub.formOwnerId);
        const userId = remapUid(sub.userId);
        if (!isSafeId(formOwnerId) || !isSafeId(userId)) continue;

        const insertedSub = await tx
          .insert(submissions)
          .values({
            id: subId,
            formId,
            formTitle: cleanStr(sub.formTitle, 150, 'Formulir'),
            formOwnerId,
            formOwnerName: cleanStr(sub.formOwnerName, 80, 'Kreator'),
            formVersion:
              typeof sub.formVersion === 'number' && Number.isFinite(sub.formVersion)
                ? Math.max(1, Math.round(sub.formVersion))
                : 1,
            userId,
            userName: cleanStr(sub.userName, 80, 'Pengisi'),
            answers: sub.answers && typeof sub.answers === 'object' ? sub.answers : {},
            questionSnapshots: Array.isArray(sub.questionSnapshots)
              ? sub.questionSnapshots
              : [],
            takeItemListId: isSafeId(sub.takeItemListId) ? sub.takeItemListId : null,
            takeItems: Array.isArray(sub.takeItems) ? sub.takeItems : [],
            approvalStatus:
              sub.approvalStatus === 'approved' ||
              sub.approvalStatus === 'revision_requested' ||
              sub.approvalStatus === 'rejected'
                ? sub.approvalStatus
                : 'pending',
            approvalNote: cleanStr(sub.approvalNote, 1000),
            approvalByRole:
              typeof sub.approvalByRole === 'string' ? sub.approvalByRole : null,
            approvalByUid: isSafeId(sub.approvalByUid)
              ? remapUid(sub.approvalByUid)
              : null,
            approvalByName:
              typeof sub.approvalByName === 'string'
                ? sub.approvalByName.slice(0, 80)
                : null,
            approvalUpdatedAt: parseOptionalDate(sub.approvalUpdatedAt),
            revisionSubmittedAt: parseOptionalDate(sub.revisionSubmittedAt),
            submittedAt: parseDate(sub.submittedAt ?? sub._createTime, now),
          })
          .onConflictDoNothing({ target: submissions.id })
          .returning({ id: submissions.id });
        if (insertedSub.length > 0) stats.submissions += 1;
        touchedFormIds.add(formId);
      }

      // 10b. Reconstruct any missing parent forms & reconcile responseCount
      if (touchedFormIds.size > 0) {
        const touchedIds = Array.from(touchedFormIds);
        const existingForms = await tx
          .select({
            id: forms.id,
            responseCount: forms.responseCount,
          })
          .from(forms)
          .where(inArray(forms.id, touchedIds));
        const existingFormMap = new Map(existingForms.map((row) => [row.id, row]));

        for (const missingFormId of touchedIds) {
          if (existingFormMap.has(missingFormId)) continue;
          const subRows = await tx
            .select()
            .from(submissions)
            .where(eq(submissions.formId, missingFormId))
            .orderBy(asc(submissions.submittedAt));
          if (subRows.length === 0) continue;

          const firstSub = subRows[0];
          const lastSub = subRows[subRows.length - 1];
          const maxVersion = subRows.reduce(
            (max, s) => Math.max(max, s.formVersion || 1),
            1,
          );
          const linkedListId =
            subRows.find((s) => isSafeId(s.takeItemListId))?.takeItemListId ?? null;
          let linkedListTitle: string | null = null;
          if (linkedListId) {
            const listRows = await tx
              .select({ title: takeItemLists.title })
              .from(takeItemLists)
              .where(eq(takeItemLists.id, linkedListId))
              .limit(1);
            linkedListTitle = listRows[0]?.title ?? null;
          }

          await tx
            .insert(forms)
            .values({
              id: missingFormId,
              title: (lastSub.formTitle || 'Formulir').slice(0, 150),
              description: '',
              ownerId: lastSub.formOwnerId,
              ownerName: (lastSub.formOwnerName || 'Pengguna').slice(0, 80),
              status: 'Closed',
              isArchived: false,
              currentVersion: maxVersion,
              responseCount: subRows.length,
              takeItemListId: linkedListId,
              takeItemListTitle: linkedListTitle,
              fee: formFeeMap.get(missingFormId) ?? 0,
              publishedAt: firstSub.submittedAt,
              createdAt: firstSub.submittedAt,
              updatedAt: lastSub.submittedAt,
            })
            .onConflictDoNothing({ target: forms.id });
          stats.reconstructedForms += 1;

          const snapshotMap = new Map<
            string,
            { id: string; title: string; type: string; order: number }
          >();
          const choiceOptionsMap = new Map<string, Set<string>>();
          const choiceMultiMap = new Map<string, boolean>();

          for (const s of subRows) {
            const snaps = Array.isArray(s.questionSnapshots)
              ? (s.questionSnapshots as Array<Record<string, unknown>>)
              : [];
            for (const snap of snaps) {
              if (!snap || !isSafeId(snap.id)) continue;
              const qId = snap.id;
              if (!snapshotMap.has(qId)) {
                snapshotMap.set(qId, {
                  id: qId,
                  title: cleanStr(snap.title, 200, 'Pertanyaan'),
                  type:
                    typeof snap.type === 'string' && snap.type.trim()
                      ? snap.type.trim()
                      : 'short_text',
                  order:
                    typeof snap.order === 'number' && Number.isFinite(snap.order)
                      ? Math.round(snap.order)
                      : snapshotMap.size,
                });
              }
            }
            if (s.answers && typeof s.answers === 'object' && !Array.isArray(s.answers)) {
              for (const [qId, ans] of Object.entries(
                s.answers as Record<string, unknown>,
              )) {
                if (typeof ans === 'string' && ans.trim()) {
                  if (!choiceOptionsMap.has(qId)) choiceOptionsMap.set(qId, new Set());
                  choiceOptionsMap.get(qId)!.add(ans.trim().slice(0, 150));
                } else if (Array.isArray(ans)) {
                  choiceMultiMap.set(qId, true);
                  if (!choiceOptionsMap.has(qId)) choiceOptionsMap.set(qId, new Set());
                  for (const item of ans) {
                    if (typeof item === 'string' && item.trim()) {
                      choiceOptionsMap.get(qId)!.add(item.trim().slice(0, 150));
                    }
                  }
                }
              }
            }
          }

          for (const q of snapshotMap.values()) {
            const observedOptions = Array.from(choiceOptionsMap.get(q.id) ?? []).slice(
              0,
              30,
            );
            const insertedQ = await tx
              .insert(formQuestions)
              .values({
                id: q.id,
                formId: missingFormId,
                type: q.type,
                title: q.title,
                description: '',
                required: false,
                order: q.order,
                choiceSettings:
                  q.type === 'choice'
                    ? {
                        allowMultiple: Boolean(choiceMultiMap.get(q.id)),
                        options:
                          observedOptions.length > 0 ? observedOptions : ['Pilihan 1'],
                        allowOther: true,
                      }
                    : null,
                uploadSettings:
                  q.type === 'upload_file'
                    ? { acceptedTypes: ['any'], maxSizeMB: 10 }
                    : null,
                teamChoiceSettings:
                  q.type === 'choice_team' ? { teams: [], allowOther: true } : null,
                socialMediaSettings:
                  q.type === 'social_media'
                    ? { platforms: [], allowManual: false }
                    : null,
                createdAt: firstSub.submittedAt,
                updatedAt: firstSub.submittedAt,
              })
              .onConflictDoNothing({ target: formQuestions.id })
              .returning({ id: formQuestions.id });
            if (insertedQ.length > 0) stats.formQuestions += 1;
          }
        }

        const countRows = await tx
          .select({
            formId: submissions.formId,
            cnt: sql<number>`count(*)::int`,
          })
          .from(submissions)
          .where(inArray(submissions.formId, touchedIds))
          .groupBy(submissions.formId);

        for (const row of countRows) {
          const existing = existingFormMap.get(row.formId);
          if (existing && row.cnt > existing.responseCount) {
            await tx
              .update(forms)
              .set({ responseCount: row.cnt })
              .where(eq(forms.id, row.formId));
          }
        }
      }

      // 11. Live Sheet Shares
      const liveSheetMap = new Map<string, Record<string, unknown>>();
      for (const ls of [...(cols.liveSheetSecrets ?? []), ...(cols.liveSheetShares ?? [])]) {
        const fId = String(ls.formId ?? ls.id ?? '').trim();
        const token = String(ls.activeShareToken ?? ls.shareToken ?? '').trim();
        if (!isSafeId(fId) || !isSafeToken(token)) continue;
        const prev = liveSheetMap.get(fId) ?? {};
        liveSheetMap.set(fId, {
          ...prev,
          ...ls,
          formId: fId,
          activeShareToken: token,
        });
      }
      for (const ls of liveSheetMap.values()) {
        const fId = String(ls.formId);
        const ownerId = remapUid(ls.ownerId);
        const shareToken = String(ls.activeShareToken);
        if (!isSafeId(ownerId)) continue;
        const inserted = await tx
          .insert(liveSheetShares)
          .values({
            formId: fId,
            ownerId,
            activeShareToken: shareToken,
            clientShareToken: null,
            partnerShareToken: null,
            formTitle: cleanStr(ls.formTitle, 150, 'Formulir'),
            active: Boolean(ls.active),
            clientActive: false,
            partnerActive: false,
            accessMode: ls.accessMode === 'authenticated' ? 'authenticated' : 'public',
            createdAt: parseDate(ls.createdAt ?? ls._createTime, now),
            updatedAt: parseDate(ls.updatedAt ?? ls._updateTime, now),
          })
          .onConflictDoNothing()
          .returning({ formId: liveSheetShares.formId });
        if (inserted.length > 0) stats.liveSheetShares += 1;
      }

      // 12. Recaps
      for (const rc of cols.recaps ?? []) {
        const rcId = String(rc.id ?? '').trim();
        if (!isSafeId(rcId)) continue;
        const ownerId = remapUid(rc.ownerId);
        if (!isSafeId(ownerId)) continue;
        const selectedFormIds = Array.isArray(rc.selectedFormIds)
          ? rc.selectedFormIds.filter((id): id is string => isSafeId(id))
          : [];
        const inserted = await tx
          .insert(recaps)
          .values({
            id: rcId,
            ownerId,
            ownerName: cleanStr(rc.ownerName, 80, ''),
            title: cleanStr(rc.title, 150, 'Rekapitulasi'),
            selectedFormIds,
            summaryData:
              rc.summaryData && typeof rc.summaryData === 'object'
                ? rc.summaryData
                : { totalForms: 0, totalSubmissions: 0, forms: [], teams: [] },
            feeConfig:
              rc.feeConfig && typeof rc.feeConfig === 'object' ? rc.feeConfig : null,
            paymentStatuses:
              rc.paymentStatuses && typeof rc.paymentStatuses === 'object'
                ? rc.paymentStatuses
                : null,
            createdAt: parseDate(rc.createdAt ?? rc._createTime, now),
            updatedAt: parseDate(rc.updatedAt ?? rc._updateTime, now),
          })
          .onConflictDoNothing({ target: recaps.id })
          .returning({ id: recaps.id });
        if (inserted.length > 0) stats.recaps += 1;
      }

      // 13. Recap Shares
      const rawRecapShares = cols.recapShares ?? [];
      if (rawRecapShares.length > 0) {
        const existingRecaps = await tx.select({ id: recaps.id }).from(recaps);
        const existingRecapSet = new Set(existingRecaps.map((r) => r.id));

        for (const rs of rawRecapShares) {
          const shareId = String(rs.shareId ?? rs.id ?? '').trim();
          const recapId = String(rs.recapId ?? '').trim();
          if (!isSafeConnectionId(shareId) || !isSafeId(recapId)) continue;
          if (!existingRecapSet.has(recapId)) continue;
          const ownerId = remapUid(rs.ownerId);
          const partnerId = remapUid(rs.partnerId);
          if (!isSafeId(ownerId) || !isSafeId(partnerId) || ownerId === partnerId) continue;

          const oldConnId = String(rs.connectionId ?? '').trim();
          const connectionId = isSafeConnectionId(oldConnId)
            ? connectionIdMap.get(oldConnId) ?? oldConnId
            : `${ownerId}_${partnerId}`;

          const inserted = await tx
            .insert(recapShares)
            .values({
              shareId,
              recapId,
              recapTitle: cleanStr(rs.recapTitle, 150, 'Rekapitulasi'),
              ownerId,
              ownerName: cleanStr(rs.ownerName, 80, 'Kreator'),
              partnerId,
              partnerName: cleanStr(rs.partnerName, 80, 'Partner'),
              connectionId,
              totalForms:
                typeof rs.totalForms === 'number' && Number.isFinite(rs.totalForms)
                  ? Math.max(0, Math.round(rs.totalForms))
                  : 0,
              totalSubmissions:
                typeof rs.totalSubmissions === 'number' &&
                Number.isFinite(rs.totalSubmissions)
                  ? Math.max(0, Math.round(rs.totalSubmissions))
                  : 0,
              recapCreatedAt: parseOptionalDate(rs.recapCreatedAt),
              status:
                rs.status === 'accepted' || rs.status === 'declined'
                  ? rs.status
                  : 'pending',
              feeConfig:
                rs.feeConfig && typeof rs.feeConfig === 'object' ? rs.feeConfig : null,
              paymentStatuses:
                rs.paymentStatuses && typeof rs.paymentStatuses === 'object'
                  ? rs.paymentStatuses
                  : null,
              createdAt: parseDate(rs.createdAt ?? rs._createTime, now),
              updatedAt: parseDate(rs.updatedAt ?? rs._updateTime, now),
            })
            .onConflictDoNothing({ target: recapShares.shareId })
            .returning({ shareId: recapShares.shareId });
          if (inserted.length > 0) stats.recapShares += 1;
        }
      }

      if (!args.apply) {
        throw new DryRunRollback('DRY_RUN_COMPLETE');
      }
    });
  } catch (err) {
    if (!(err instanceof DryRunRollback)) {
      throw err;
    }
  } finally {
    await createPool().end();
  }

  console.log('\nRingkasan hasil:');
  console.table(stats);
  if (!args.apply) {
    console.log(
      '\nCatatan: Ini baru DRY-RUN (tidak ada perubahan yang disimpan).\nJika angka di atas sudah sesuai, jalankan ulang dengan tambahan flag --apply.',
    );
  } else {
    console.log('\nRestore selesai dan tersimpan ke PostgreSQL!');
  }
}

main().catch((err) => {
  console.error('Restore gagal:', err);
  process.exit(1);
});
