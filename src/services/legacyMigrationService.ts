import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  where,
  type DocumentData,
  type Query,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, firestoreDb } from '@/src/config/firebase';
import { hydrateTimestamps } from '@/src/types/timestamp';
import type { UserProfile } from '@/src/types/user';
import { apiFetch, notifyTopic } from '@/src/utils/apiClient';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function serializeValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const sec =
      typeof rec.seconds === 'number'
        ? rec.seconds
        : typeof rec._seconds === 'number'
          ? rec._seconds
          : null;
    if (
      sec !== null &&
      Number.isFinite(sec) &&
      Object.keys(rec).every((k) =>
        ['seconds', 'nanoseconds', '_seconds', '_nanoseconds', 'type'].includes(k),
      )
    ) {
      const ns =
        typeof rec.nanoseconds === 'number'
          ? rec.nanoseconds
          : typeof rec._nanoseconds === 'number'
            ? rec._nanoseconds
            : 0;
      const ms = sec * 1000 + Math.floor(ns / 1_000_000);
      const dt = new Date(ms);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toISOString();
      }
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v !== undefined) {
        out[k] = serializeValue(v);
      }
    }
    return out;
  }
  return val;
}

function serializeDoc(id: string, data: DocumentData): Record<string, unknown> {
  const converted = serializeValue(data) as Record<string, unknown>;
  return { id, ...converted };
}

interface MigrationTracker {
  hadError: boolean;
}

async function safeGetDoc(
  path: string,
  segments: [string, ...string[]],
  tracker?: MigrationTracker,
) {
  try {
    const snap = await getDoc(doc(firestoreDb, ...segments));
    return snap.exists() ? serializeDoc(snap.id, snap.data()) : null;
  } catch (error) {
    if (tracker) {
      tracker.hadError = true;
    }
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function safeQuery(
  path: string,
  q: Query<DocumentData>,
  tracker?: MigrationTracker,
): Promise<Array<Record<string, unknown>>> {
  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => serializeDoc(d.id, d.data()));
  } catch (error) {
    if (tracker) {
      tracker.hadError = true;
    }
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        return [];
      }
    }
    return [];
  }
}

const LEGACY_V1_KEY_PREFIX = 'forbiz_legacy_migrated_v1:';
const MIGRATION_KEY_PREFIX = 'forbiz_legacy_migrated_v2:';
const inFlightMigrations = new Map<string, Promise<UserProfile | null>>();

function hasLegacyV1Migration(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${LEGACY_V1_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function hasAttemptedLegacyMigration(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${MIGRATION_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function markLegacyMigrationAttempted(uid: string): void {
  try {
    window.localStorage.setItem(`${MIGRATION_KEY_PREFIX}${uid}`, '1');
  } catch {
    // Ignore storage failures
  }
}

export async function syncLegacyFirestoreDataForUser(
  user: User,
  options: { force?: boolean } = {},
): Promise<UserProfile | null> {
  const uid = user.uid;
  if (!uid) return null;
  if (!options.force && hasAttemptedLegacyMigration(uid)) {
    return null;
  }

  const existing = inFlightMigrations.get(uid);
  if (existing) {
    return existing;
  }

  const task = (async (): Promise<UserProfile | null> => {
    try {
      await testConnection();

      const emailLower = (user.email ?? '').trim().toLowerCase();
      const tracker: MigrationTracker = { hadError: false };
      const resyncExistingUser = hasLegacyV1Migration(uid) && !options.force;

      const [
        userProfile,
        paymentInfo,
        paymentMethods,
        socialAccounts,
        invitesInviter,
        invitesAccepted,
        invitesEmail,
        connsInviter,
        connsMember,
        ownedLists,
        ownedBatchGroups,
        ownedForms,
        ownerSubmissions,
        userSubmissions,
        ownedLiveSheetShares,
        ownedLiveSheetSecrets,
        ownedRecaps,
        recapSharesOwner,
        recapSharesPartner,
      ] = await Promise.all([
        safeGetDoc(`users/${uid}`, ['users', uid], tracker),
        safeGetDoc(`paymentInfos/${uid}`, ['paymentInfos', uid]),
        safeQuery(
          `users/${uid}/paymentMethods`,
          query(collection(firestoreDb, 'users', uid, 'paymentMethods')),
          tracker,
        ),
        safeQuery(
          `users/${uid}/socialAccounts`,
          query(collection(firestoreDb, 'users', uid, 'socialAccounts')),
          tracker,
        ),
        safeQuery(
          'teamInvites(inviter)',
          query(collection(firestoreDb, 'teamInvites'), where('inviterId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'teamInvites(accepted)',
          query(
            collection(firestoreDb, 'teamInvites'),
            where('acceptedByUid', '==', uid),
          ),
          tracker,
        ),
        emailLower
          ? safeQuery(
              'teamInvites(email)',
              query(
                collection(firestoreDb, 'teamInvites'),
                where('inviteMode', '==', 'email'),
                where('targetEmail', '==', emailLower),
              ),
              tracker,
            )
          : Promise.resolve([]),
        safeQuery(
          'teamConnections(inviter)',
          query(
            collection(firestoreDb, 'teamConnections'),
            where('inviterId', '==', uid),
          ),
          tracker,
        ),
        safeQuery(
          'teamConnections(member)',
          query(collection(firestoreDb, 'teamConnections'), where('memberId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'takeItemLists',
          query(collection(firestoreDb, 'takeItemLists'), where('ownerId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'batchGroups',
          query(collection(firestoreDb, 'batchGroups'), where('ownerId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'forms',
          query(collection(firestoreDb, 'forms'), where('ownerId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'submissions(owner)',
          query(
            collection(firestoreDb, 'submissions'),
            where('formOwnerId', '==', uid),
          ),
          tracker,
        ),
        safeQuery(
          'submissions(user)',
          query(collection(firestoreDb, 'submissions'), where('userId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'liveSheetShares',
          query(
            collection(firestoreDb, 'liveSheetShares'),
            where('ownerId', '==', uid),
          ),
          tracker,
        ),
        safeQuery(
          'liveSheetSecrets',
          query(
            collection(firestoreDb, 'liveSheetSecrets'),
            where('ownerId', '==', uid),
          ),
          tracker,
        ),
        safeQuery(
          'recaps',
          query(collection(firestoreDb, 'recaps'), where('ownerId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'recapShares(owner)',
          query(collection(firestoreDb, 'recapShares'), where('ownerId', '==', uid)),
          tracker,
        ),
        safeQuery(
          'recapShares(partner)',
          query(collection(firestoreDb, 'recapShares'), where('partnerId', '==', uid)),
          tracker,
        ),
      ]);

      // Fetch subcollections for owned forms and takeItemLists
      const formsWithQuestions = await Promise.all(
        ownedForms.map(async (f) => {
          const formId = String(f.id ?? '');
          const [questions, privateCfg] = await Promise.all([
            safeQuery(
              `forms/${formId}/questions`,
              query(collection(firestoreDb, 'forms', formId, 'questions')),
              tracker,
            ),
            safeGetDoc(`formPrivateConfigs/${formId}`, [
              'formPrivateConfigs',
              formId,
            ]),
          ]);
          return {
            ...f,
            fee: typeof privateCfg?.fee === 'number' ? privateCfg.fee : 0,
            questions,
          };
        }),
      );

      const listsWithItems = await Promise.all(
        ownedLists.map(async (list) => {
          const listId = String(list.id ?? '');
          const items = await safeQuery(
            `takeItemLists/${listId}/items`,
            query(collection(firestoreDb, 'takeItemLists', listId, 'items')),
            tracker,
          );
          return { ...list, items };
        }),
      );

      // Deduplicate merged queries
      const inviteMap = new Map<string, Record<string, unknown>>();
      for (const item of [...invitesInviter, ...invitesAccepted, ...invitesEmail]) {
        const key = String(item.inviteToken ?? item.id ?? '');
        if (key) inviteMap.set(key, item);
      }

      const connMap = new Map<string, Record<string, unknown>>();
      for (const item of [...connsInviter, ...connsMember]) {
        const key = String(item.connectionId ?? item.id ?? '');
        if (key) connMap.set(key, item);
      }

      const subMap = new Map<string, Record<string, unknown>>();
      for (const item of [...ownerSubmissions, ...userSubmissions]) {
        const key = String(item.id ?? '');
        if (key) subMap.set(key, item);
      }

      const liveSheetMap = new Map<string, Record<string, unknown>>();
      for (const ls of [...ownedLiveSheetSecrets, ...ownedLiveSheetShares]) {
        const fId = String(ls.formId ?? ls.id ?? '');
        const token = String(ls.activeShareToken ?? ls.shareToken ?? '');
        if (!fId || !token) continue;
        const prev = liveSheetMap.get(fId) ?? {};
        liveSheetMap.set(fId, {
          ...prev,
          ...ls,
          formId: fId,
          activeShareToken: token,
        });
      }

      const recapShareMap = new Map<string, Record<string, unknown>>();
      for (const item of [...recapSharesOwner, ...recapSharesPartner]) {
        const key = String(item.shareId ?? item.id ?? '');
        if (key) recapShareMap.set(key, item);
      }

      const allSubmissions = Array.from(subMap.values());

      const hasAnyData =
        Boolean(userProfile) ||
        Boolean(paymentInfo) ||
        paymentMethods.length > 0 ||
        socialAccounts.length > 0 ||
        inviteMap.size > 0 ||
        connMap.size > 0 ||
        listsWithItems.length > 0 ||
        ownedBatchGroups.length > 0 ||
        formsWithQuestions.length > 0 ||
        allSubmissions.length > 0 ||
        liveSheetMap.size > 0 ||
        ownedRecaps.length > 0 ||
        recapShareMap.size > 0;

      if (!hasAnyData) {
        if (!tracker.hadError) {
          markLegacyMigrationAttempted(uid);
        }
        return null;
      }

      const SUBMISSION_CHUNK_SIZE = 250;
      const firstSubmissionsChunk = allSubmissions.slice(0, SUBMISSION_CHUNK_SIZE);

      const res = await apiFetch<{
        profile: UserProfile | null;
        importedCounts?: Record<string, number>;
      }>('/api/migration/import-legacy', {
        method: 'POST',
        timeoutMs: 60000,
        body: {
          resyncExistingUser,
          userProfile,
          paymentInfo,
          paymentMethods,
          socialAccounts,
          teamInvites: Array.from(inviteMap.values()),
          teamConnections: Array.from(connMap.values()),
          takeItemLists: listsWithItems,
          batchGroups: ownedBatchGroups.map((bg) => ({
            ...bg,
            groupId: bg.groupId ?? bg.id,
          })),
          forms: formsWithQuestions,
          submissions: firstSubmissionsChunk,
          liveSheetShares: Array.from(liveSheetMap.values()),
          recaps: ownedRecaps,
          recapShares: Array.from(recapShareMap.values()).map((rs) => ({
            ...rs,
            shareId: rs.shareId ?? rs.id,
          })),
        },
      });

      for (
        let offset = SUBMISSION_CHUNK_SIZE;
        offset < allSubmissions.length;
        offset += SUBMISSION_CHUNK_SIZE
      ) {
        const chunk = allSubmissions.slice(offset, offset + SUBMISSION_CHUNK_SIZE);
        await apiFetch('/api/migration/import-legacy', {
          method: 'POST',
          timeoutMs: 60000,
          body: {
            resyncExistingUser,
            submissions: chunk,
          },
        });
      }

      if (!tracker.hadError) {
        markLegacyMigrationAttempted(uid);
      }
      notifyTopic(
        `user:${uid}`,
        `forms:mine:${uid}`,
        `submissions:mine:${uid}`,
        `take-items:mine:${uid}`,
        `recaps:mine:${uid}`,
        `payment-info:${uid}`,
        `payment-methods:${uid}`,
        `social-accounts:${uid}`,
        `team-connections:owned:${uid}`,
        `team-connections:joined:${uid}`,
      );

      return res.profile ? hydrateTimestamps(res.profile) : null;
    } catch (error) {
      console.error('Legacy Firestore migration check failed:', error);
      return null;
    } finally {
      inFlightMigrations.delete(uid);
    }
  })();

  inFlightMigrations.set(uid, task);
  return task;
}
