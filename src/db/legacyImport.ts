import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  isSafeConnectionId,
  isSafeId,
  isSafeToken,
  sanitizeExternalUrl,
} from './errors.ts';
import { db } from './index.ts';
import { isNonInputQuestionType } from '../types/form.ts';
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
} from './schema.ts';
import { generateUniqueUsernameDb, serializeUser } from './usersAndTeams.ts';
import type { BatchGroupItem } from '../types/form.ts';
import type { SocialPlatform } from '../types/socialMedia.ts';

export interface LegacyImportPayload {
  resyncExistingUser?: boolean;
  userProfile?: {
    uid?: unknown;
    name?: unknown;
    email?: unknown;
    photoURL?: unknown;
    accountType?: unknown;
    upgradedAt?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  } | null;
  paymentInfo?: {
    uid?: unknown;
    providerName?: unknown;
    accountNumber?: unknown;
    accountHolder?: unknown;
    activeMethodId?: unknown;
    updatedAt?: unknown;
  } | null;
  paymentMethods?: Array<{
    id?: unknown;
    uid?: unknown;
    providerName?: unknown;
    accountNumber?: unknown;
    accountHolder?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  socialAccounts?: Array<{
    id?: unknown;
    uid?: unknown;
    platform?: unknown;
    username?: unknown;
    accountUrl?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  teamInvites?: Array<{
    id?: unknown;
    inviteToken?: unknown;
    inviterId?: unknown;
    inviterName?: unknown;
    relationType?: unknown;
    teamLabel?: unknown;
    inviteMode?: unknown;
    targetEmail?: unknown;
    status?: unknown;
    acceptedByUid?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  teamConnections?: Array<{
    connectionId?: unknown;
    inviterId?: unknown;
    inviterName?: unknown;
    memberId?: unknown;
    memberName?: unknown;
    memberEmail?: unknown;
    memberAccountType?: unknown;
    relationType?: unknown;
    teamName?: unknown;
    inviteId?: unknown;
    status?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  takeItemLists?: Array<{
    id?: unknown;
    title?: unknown;
    description?: unknown;
    ownerId?: unknown;
    ownerName?: unknown;
    reservationDurationMinutes?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    items?: Array<{
      id?: unknown;
      listId?: unknown;
      label?: unknown;
      status?: unknown;
      takenBy?: unknown;
      takenByName?: unknown;
      takenUntil?: unknown;
      submissionId?: unknown;
      claimedAt?: unknown;
      order?: unknown;
      createdAt?: unknown;
      updatedAt?: unknown;
    }>;
  }>;
  batchGroups?: Array<{
    groupId?: unknown;
    ownerId?: unknown;
    items?: unknown;
    updatedAt?: unknown;
  }>;
  forms?: Array<{
    id?: unknown;
    title?: unknown;
    description?: unknown;
    ownerId?: unknown;
    ownerName?: unknown;
    status?: unknown;
    currentVersion?: unknown;
    responseCount?: unknown;
    responseLimit?: unknown;
    takeItemListId?: unknown;
    takeItemListTitle?: unknown;
    batchGroupId?: unknown;
    batchNumber?: unknown;
    fee?: unknown;
    publishedAt?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    questions?: Array<{
      id?: unknown;
      type?: unknown;
      title?: unknown;
      description?: unknown;
      required?: unknown;
      order?: unknown;
      choiceSettings?: unknown;
      uploadSettings?: unknown;
      teamChoiceSettings?: unknown;
      socialMediaSettings?: unknown;
      readOnlyTextSettings?: unknown;
      contentBlockSettings?: unknown;
      createdAt?: unknown;
      updatedAt?: unknown;
    }>;
  }>;
  submissions?: Array<{
    id?: unknown;
    formId?: unknown;
    formTitle?: unknown;
    formOwnerId?: unknown;
    formOwnerName?: unknown;
    formVersion?: unknown;
    userId?: unknown;
    userName?: unknown;
    answers?: unknown;
    questionSnapshots?: unknown;
    takeItemListId?: unknown;
    takeItems?: unknown;
    submittedAt?: unknown;
  }>;
  liveSheetShares?: Array<{
    formId?: unknown;
    ownerId?: unknown;
    shareToken?: unknown;
    activeShareToken?: unknown;
    formTitle?: unknown;
    active?: unknown;
    accessMode?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  recaps?: Array<{
    id?: unknown;
    ownerId?: unknown;
    ownerName?: unknown;
    title?: unknown;
    selectedFormIds?: unknown;
    summaryData?: unknown;
    feeConfig?: unknown;
    paymentStatuses?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
  recapShares?: Array<{
    shareId?: unknown;
    recapId?: unknown;
    recapTitle?: unknown;
    ownerId?: unknown;
    ownerName?: unknown;
    partnerId?: unknown;
    partnerName?: unknown;
    connectionId?: unknown;
    totalForms?: unknown;
    totalSubmissions?: unknown;
    recapCreatedAt?: unknown;
    status?: unknown;
    feeConfig?: unknown;
    paymentStatuses?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
  }>;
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
  if (typeof raw === 'string' || typeof raw === 'number') {
    const parsed = new Date(raw);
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

export async function importLegacyFirestoreDataDb(
  authUid: string,
  authEmail: string,
  authDisplayName: string,
  payload: LegacyImportPayload,
) {
  const normalizedAuthEmail = authEmail.trim().toLowerCase().slice(0, 254);
  const now = new Date();
  const importedCounts = {
    profile: 0,
    forms: 0,
    questions: 0,
    submissions: 0,
    takeItemLists: 0,
    takeItems: 0,
    paymentMethods: 0,
    socialAccounts: 0,
    teamInvites: 0,
    teamConnections: 0,
    recaps: 0,
  };

  try {
    const profileResult = await db.transaction(async (tx) => {
      // 1. User profile (only if legacy userProfile exists or caller already has profile or legacy data)
      const existingUsers = await tx
        .select()
        .from(users)
        .where(eq(users.uid, authUid))
        .limit(1);

      const hasLegacyUser =
        payload.userProfile &&
        typeof payload.userProfile === 'object' &&
        (payload.userProfile.uid === undefined || payload.userProfile.uid === authUid);

      const hasAnyLegacyOwnedData =
        Boolean(hasLegacyUser) ||
        (Array.isArray(payload.forms) && payload.forms.length > 0) ||
        (Array.isArray(payload.takeItemLists) && payload.takeItemLists.length > 0) ||
        (Array.isArray(payload.submissions) && payload.submissions.length > 0) ||
        (Array.isArray(payload.recaps) && payload.recaps.length > 0) ||
        (Array.isArray(payload.paymentMethods) && payload.paymentMethods.length > 0) ||
        (Array.isArray(payload.socialAccounts) && payload.socialAccounts.length > 0) ||
        (Array.isArray(payload.teamConnections) && payload.teamConnections.length > 0) ||
        Boolean(payload.paymentInfo);

      if (!existingUsers[0] && hasAnyLegacyOwnedData) {
        const rawProfile = payload.userProfile ?? {};
        const nameCandidate =
          cleanStr(rawProfile.name, 80) ||
          cleanStr(authDisplayName, 80) ||
          normalizedAuthEmail.split('@')[0] ||
          'Pengguna';
        const finalName = nameCandidate.length >= 2 ? nameCandidate : 'Pengguna';
        const accountType =
          rawProfile.accountType === 'pic' ||
          rawProfile.accountType === 'creator' ||
          rawProfile.accountType === 'team' ||
          rawProfile.accountType === 'standard'
            ? rawProfile.accountType
            : 'standard';

        const generatedUsername = await generateUniqueUsernameDb(finalName);

        await tx
          .insert(users)
          .values({
            uid: authUid,
            name: finalName,
            username: generatedUsername,
            email: normalizedAuthEmail,
            passwordHash: null,
            googleUid: authUid,
            googleEmail: normalizedAuthEmail || null,
            tokenVersion: 1,
            photoUrl: cleanPhotoUrl(rawProfile.photoURL),
            accountType,
            upgradedAt: parseOptionalDate(rawProfile.upgradedAt),
            createdAt: parseDate(rawProfile.createdAt, now),
            updatedAt: parseDate(rawProfile.updatedAt, now),
          })
          .onConflictDoNothing({ target: users.uid });
        importedCounts.profile = 1;
      }

      const freshUsers = await tx
        .select()
        .from(users)
        .where(eq(users.uid, authUid))
        .limit(1);
      const userRow = freshUsers[0] ?? null;

      // Only insert user-referencing child tables if userRow exists
      if (userRow) {
        // 2. Payment Methods
        if (Array.isArray(payload.paymentMethods)) {
          for (const pm of payload.paymentMethods.slice(0, 50)) {
            if (!pm || !isSafeId(pm.id)) continue;
            const providerName = cleanStr(pm.providerName, 60);
            const accountNumber = cleanStr(pm.accountNumber, 60);
            const accountHolder = cleanStr(pm.accountHolder, 80);
            if (!providerName || !accountNumber || !accountHolder) continue;
            await tx
              .insert(paymentMethods)
              .values({
                id: pm.id,
                uid: authUid,
                providerName,
                accountNumber,
                accountHolder,
                createdAt: parseDate(pm.createdAt, now),
                updatedAt: parseDate(pm.updatedAt, now),
              })
              .onConflictDoNothing({ target: paymentMethods.id });
            importedCounts.paymentMethods += 1;
          }
        }

        // 3. Payment Info
        if (payload.paymentInfo && typeof payload.paymentInfo === 'object') {
          const pi = payload.paymentInfo;
          const providerName = cleanStr(pi.providerName, 60);
          const accountNumber = cleanStr(pi.accountNumber, 60);
          const accountHolder = cleanStr(pi.accountHolder, 80);
          if (providerName && accountNumber && accountHolder) {
            await tx
              .insert(paymentInfos)
              .values({
                uid: authUid,
                providerName,
                accountNumber,
                accountHolder,
                activeMethodId: isSafeId(pi.activeMethodId) ? pi.activeMethodId : null,
                updatedAt: parseDate(pi.updatedAt, now),
              })
              .onConflictDoNothing({ target: paymentInfos.uid });
          }
        }

        // 4. Social Accounts
        if (Array.isArray(payload.socialAccounts)) {
          for (const sa of payload.socialAccounts.slice(0, 50)) {
            if (!sa || !isSafeId(sa.id)) continue;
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
            await tx
              .insert(socialAccounts)
              .values({
                id: sa.id,
                uid: authUid,
                platform: sa.platform,
                username,
                accountUrl,
                createdAt: parseDate(sa.createdAt, now),
                updatedAt: parseDate(sa.updatedAt, now),
              })
              .onConflictDoNothing({ target: socialAccounts.id });
            importedCounts.socialAccounts += 1;
          }
        }
      }

      // 5. Team Invites
      if (Array.isArray(payload.teamInvites)) {
        for (const inv of payload.teamInvites.slice(0, 200)) {
          if (!inv) continue;
          const token = isSafeToken(inv.inviteToken)
            ? inv.inviteToken
            : isSafeToken(inv.id)
              ? inv.id
              : null;
          if (!token) continue;
          const inviterId = isSafeId(inv.inviterId) ? inv.inviterId : '';
          const acceptedByUid = isSafeId(inv.acceptedByUid) ? inv.acceptedByUid : null;
          const targetEmail = cleanStr(inv.targetEmail, 254).toLowerCase();
          const authorized =
            inviterId === authUid ||
            acceptedByUid === authUid ||
            (inv.inviteMode === 'email' && targetEmail === normalizedAuthEmail);
          if (!authorized || !inviterId) continue;

          const relationType =
            inv.relationType === 'partner' || inv.relationType === 'member'
              ? inv.relationType
              : 'member';
          const inviteMode =
            inv.inviteMode === 'email' || inv.inviteMode === 'link'
              ? inv.inviteMode
              : 'link';
          const status =
            inv.status === 'pending' ||
            inv.status === 'accepted' ||
            inv.status === 'declined' ||
            inv.status === 'revoked'
              ? inv.status
              : 'pending';

          await tx
            .insert(teamInvites)
            .values({
              id: isSafeToken(inv.id) ? inv.id : token,
              inviteToken: token,
              inviterId,
              inviterName: cleanStr(inv.inviterName, 80, 'Kreator'),
              relationType,
              teamLabel: cleanStr(inv.teamLabel, 100),
              inviteMode,
              targetEmail,
              status,
              acceptedByUid,
              createdAt: parseDate(inv.createdAt, now),
              updatedAt: parseDate(inv.updatedAt, now),
            })
            .onConflictDoNothing({ target: teamInvites.id });
          importedCounts.teamInvites += 1;
        }
      }

      // 6. Team Connections
      if (Array.isArray(payload.teamConnections)) {
        for (const conn of payload.teamConnections.slice(0, 200)) {
          if (!conn || !isSafeConnectionId(conn.connectionId)) continue;
          if (!isSafeId(conn.inviterId) || !isSafeId(conn.memberId)) continue;
          if (conn.inviterId !== authUid && conn.memberId !== authUid) continue;
          const inviteId = isSafeToken(conn.inviteId) ? conn.inviteId : conn.connectionId;

          await tx
            .insert(teamConnections)
            .values({
              connectionId: conn.connectionId,
              inviterId: conn.inviterId,
              inviterName: cleanStr(conn.inviterName, 80, 'Kreator'),
              memberId: conn.memberId,
              memberName: cleanStr(conn.memberName, 80, 'Pengguna'),
              memberEmail: cleanStr(conn.memberEmail, 254).toLowerCase() || 'unknown@forbuz.local',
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
              createdAt: parseDate(conn.createdAt, now),
              updatedAt: parseDate(conn.updatedAt, now),
            })
            .onConflictDoNothing({ target: teamConnections.connectionId });
          importedCounts.teamConnections += 1;
        }
      }

      // 7. Take Item Lists & Items
      if (Array.isArray(payload.takeItemLists)) {
        for (const list of payload.takeItemLists.slice(0, 100)) {
          if (!list || !isSafeId(list.id)) continue;
          await tx
            .insert(takeItemLists)
            .values({
              id: list.id,
              title: cleanStr(list.title, 200, 'Daftar Item'),
              description: cleanStr(list.description, 500),
              ownerId: authUid,
              ownerName: cleanStr(list.ownerName, 80, userRow?.name ?? 'Pengguna'),
              reservationDurationMinutes:
                typeof list.reservationDurationMinutes === 'number' &&
                Number.isFinite(list.reservationDurationMinutes)
                  ? Math.max(0, Math.min(120, Math.round(list.reservationDurationMinutes)))
                  : 0,
              createdAt: parseDate(list.createdAt, now),
              updatedAt: parseDate(list.updatedAt, now),
            })
            .onConflictDoNothing({ target: takeItemLists.id });
          importedCounts.takeItemLists += 1;

          if (Array.isArray(list.items)) {
            for (const item of list.items.slice(0, 2000)) {
              if (!item || !isSafeId(item.id)) continue;
              const status =
                item.status === 'reserved' || item.status === 'claimed'
                  ? item.status
                  : 'available';
              await tx
                .insert(takeItems)
                .values({
                  id: item.id,
                  listId: list.id,
                  label: cleanStr(item.label, 200, 'Item'),
                  status,
                  takenBy: isSafeId(item.takenBy) ? item.takenBy : null,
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
                  createdAt: parseDate(item.createdAt, now),
                  updatedAt: parseDate(item.updatedAt, now),
                })
                .onConflictDoNothing({ target: takeItems.id });
              importedCounts.takeItems += 1;
            }
          }
        }
      }

      // 8. Batch Groups
      if (Array.isArray(payload.batchGroups)) {
        for (const bg of payload.batchGroups.slice(0, 100)) {
          if (!bg || !isSafeId(bg.groupId)) continue;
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

          await tx
            .insert(batchGroups)
            .values({
              groupId: bg.groupId,
              ownerId: authUid,
              items: cleanItems,
              updatedAt: parseDate(bg.updatedAt, now),
            })
            .onConflictDoNothing({ target: batchGroups.groupId });
        }
      }

      // 9. Forms & Form Questions
      const resyncExistingUser = Boolean(payload.resyncExistingUser);
      const submissionFormIdsInPayload = new Set<string>();
      if (Array.isArray(payload.submissions)) {
        for (const sub of payload.submissions) {
          if (sub && isSafeId(sub.formId) && sub.formOwnerId === authUid) {
            submissionFormIdsInPayload.add(sub.formId);
          }
        }
      }

      const existingFormIdSet = new Set<string>();
      const existingSubFormIdSet = new Set<string>();
      if (resyncExistingUser && Array.isArray(payload.forms) && payload.forms.length > 0) {
        const incomingFormIds = payload.forms
          .slice(0, 500)
          .map((f) => (f && isSafeId(f.id) ? f.id : null))
          .filter((id): id is string => Boolean(id));
        if (incomingFormIds.length > 0) {
          const [existingFormRows, existingSubFormRows] = await Promise.all([
            tx
              .select({ id: forms.id })
              .from(forms)
              .where(inArray(forms.id, incomingFormIds)),
            tx
              .selectDistinct({ formId: submissions.formId })
              .from(submissions)
              .where(
                and(
                  inArray(submissions.formId, incomingFormIds),
                  eq(submissions.formOwnerId, authUid),
                ),
              ),
          ]);
          for (const row of existingFormRows) existingFormIdSet.add(row.id);
          for (const row of existingSubFormRows) existingSubFormIdSet.add(row.formId);
        }
      }

      if (Array.isArray(payload.forms)) {
        for (const f of payload.forms.slice(0, 500)) {
          if (!f || !isSafeId(f.id)) continue;
          const hasResponses =
            submissionFormIdsInPayload.has(f.id) ||
            existingSubFormIdSet.has(f.id) ||
            (typeof f.responseCount === 'number' && f.responseCount > 0);
          if (resyncExistingUser && !existingFormIdSet.has(f.id) && !hasResponses) {
            continue;
          }

          const status =
            f.status === 'Published' || f.status === 'Closed' ? f.status : 'Draft';
          await tx
            .insert(forms)
            .values({
              id: f.id,
              title: cleanStr(f.title, 150, 'Formulir Tanpa Judul'),
              description: cleanStr(f.description, 2000),
              ownerId: authUid,
              ownerName: cleanStr(f.ownerName, 80, userRow?.name ?? 'Pengguna'),
              status,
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
              fee:
                typeof f.fee === 'number' && Number.isFinite(f.fee)
                  ? Math.max(0, Math.round(f.fee))
                  : 0,
              publishedAt: parseOptionalDate(f.publishedAt),
              createdAt: parseDate(f.createdAt, now),
              updatedAt: parseDate(f.updatedAt, now),
            })
            .onConflictDoNothing({ target: forms.id });
          importedCounts.forms += 1;

          if (Array.isArray(f.questions)) {
            for (const q of f.questions.slice(0, 200)) {
              if (!q || !isSafeId(q.id)) continue;
              const qType =
                typeof q.type === 'string' && q.type.trim()
                  ? q.type.trim()
                  : 'short_text';
              const isNonInput = isNonInputQuestionType(qType);
              await tx
                .insert(formQuestions)
                .values({
                  id: q.id,
                  formId: f.id,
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
                  teamChoiceSettings:
                    q.teamChoiceSettings && typeof q.teamChoiceSettings === 'object'
                      ? q.teamChoiceSettings
                      : null,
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
                  imageSettings:
                    'imageSettings' in q && q.imageSettings && typeof q.imageSettings === 'object'
                      ? q.imageSettings
                      : null,
                  copySnippetSettings:
                    'copySnippetSettings' in q && q.copySnippetSettings && typeof q.copySnippetSettings === 'object'
                      ? q.copySnippetSettings
                      : null,
                  fileAttachmentSettings:
                    'fileAttachmentSettings' in q && q.fileAttachmentSettings && typeof q.fileAttachmentSettings === 'object'
                      ? q.fileAttachmentSettings
                      : null,
                  videoEmbedSettings:
                    'videoEmbedSettings' in q && q.videoEmbedSettings && typeof q.videoEmbedSettings === 'object'
                      ? q.videoEmbedSettings
                      : null,
                  linkCardSettings:
                    'linkCardSettings' in q && q.linkCardSettings && typeof q.linkCardSettings === 'object'
                      ? q.linkCardSettings
                      : null,
                  sectionSettings:
                    'sectionSettings' in q && q.sectionSettings && typeof q.sectionSettings === 'object'
                      ? q.sectionSettings
                      : null,
                  pageBreakSettings:
                    'pageBreakSettings' in q && q.pageBreakSettings && typeof q.pageBreakSettings === 'object'
                      ? q.pageBreakSettings
                      : null,
                  createdAt: parseDate(q.createdAt, now),
                  updatedAt: parseDate(q.updatedAt, now),
                })
                .onConflictDoNothing({ target: formQuestions.id });
              importedCounts.questions += 1;
            }
          }
        }
      }

      // 10. Submissions (owned by formOwnerId == authUid OR userId == authUid)
      const touchedOwnedFormIds = new Set<string>();
      if (Array.isArray(payload.submissions)) {
        for (const sub of payload.submissions.slice(0, 2000)) {
          if (!sub || !isSafeId(sub.id) || !isSafeId(sub.formId)) continue;
          const formOwnerId = isSafeId(sub.formOwnerId) ? sub.formOwnerId : '';
          const userId = isSafeId(sub.userId) ? sub.userId : '';
          if (formOwnerId !== authUid && userId !== authUid) continue;

          const effectiveFormOwnerId = formOwnerId || authUid;
          await tx
            .insert(submissions)
            .values({
              id: sub.id,
              formId: sub.formId,
              formTitle: cleanStr(sub.formTitle, 150, 'Formulir'),
              formOwnerId: effectiveFormOwnerId,
              formOwnerName: cleanStr(sub.formOwnerName, 80, 'Kreator'),
              formVersion:
                typeof sub.formVersion === 'number' && Number.isFinite(sub.formVersion)
                  ? Math.max(1, Math.round(sub.formVersion))
                  : 1,
              userId: userId || authUid,
              userName: cleanStr(sub.userName, 80, 'Pengisi'),
              answers:
                sub.answers && typeof sub.answers === 'object' ? sub.answers : {},
              questionSnapshots: Array.isArray(sub.questionSnapshots)
                ? sub.questionSnapshots
                : [],
              takeItemListId: isSafeId(sub.takeItemListId) ? sub.takeItemListId : null,
              takeItems: Array.isArray(sub.takeItems) ? sub.takeItems : [],
              submittedAt: parseDate(sub.submittedAt, now),
            })
            .onConflictDoNothing({ target: submissions.id });
          importedCounts.submissions += 1;
          if (effectiveFormOwnerId === authUid) {
            touchedOwnedFormIds.add(sub.formId);
          }
        }
      }

      // 10b. Reconstruct missing parent forms & questions for orphaned owned submissions
      // and reconcile responseCount so imported responses are never hidden.
      if (touchedOwnedFormIds.size > 0) {
        const touchedIds = Array.from(touchedOwnedFormIds);
        const existingForms = await tx
          .select({
            id: forms.id,
            ownerId: forms.ownerId,
            responseCount: forms.responseCount,
          })
          .from(forms)
          .where(inArray(forms.id, touchedIds));

        const existingMap = new Map(existingForms.map((row) => [row.id, row]));

        for (const missingFormId of touchedIds) {
          if (existingMap.has(missingFormId)) continue;

          const subRows = await tx
            .select()
            .from(submissions)
            .where(
              and(
                eq(submissions.formId, missingFormId),
                eq(submissions.formOwnerId, authUid),
              ),
            )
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
              ownerId: authUid,
              ownerName: (lastSub.formOwnerName || userRow?.name || 'Pengguna').slice(
                0,
                80,
              ),
              status: 'Closed',
              isArchived: false,
              currentVersion: maxVersion,
              responseCount: subRows.length,
              takeItemListId: linkedListId,
              takeItemListTitle: linkedListTitle,
              fee: 0,
              publishedAt: firstSub.submittedAt,
              createdAt: firstSub.submittedAt,
              updatedAt: lastSub.submittedAt,
            })
            .onConflictDoNothing({ target: forms.id });
          importedCounts.forms += 1;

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
                  if (!choiceOptionsMap.has(qId)) {
                    choiceOptionsMap.set(qId, new Set());
                  }
                  choiceOptionsMap.get(qId)!.add(ans.trim().slice(0, 150));
                } else if (Array.isArray(ans)) {
                  choiceMultiMap.set(qId, true);
                  if (!choiceOptionsMap.has(qId)) {
                    choiceOptionsMap.set(qId, new Set());
                  }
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
            await tx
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
              .onConflictDoNothing({ target: formQuestions.id });
            importedCounts.questions += 1;
          }
        }

        const countRows = await tx
          .select({
            formId: submissions.formId,
            cnt: sql<number>`count(*)::int`,
          })
          .from(submissions)
          .where(
            and(
              inArray(submissions.formId, touchedIds),
              eq(submissions.formOwnerId, authUid),
            ),
          )
          .groupBy(submissions.formId);

        for (const row of countRows) {
          const existing = existingMap.get(row.formId);
          if (existing && existing.ownerId === authUid && row.cnt > existing.responseCount) {
            await tx
              .update(forms)
              .set({ responseCount: row.cnt })
              .where(eq(forms.id, row.formId));
          }
        }
      }

      // 11. Live Sheet Shares
      if (Array.isArray(payload.liveSheetShares)) {
        for (const ls of payload.liveSheetShares.slice(0, 500)) {
          if (!ls || !isSafeId(ls.formId)) continue;
          const shareToken = isSafeToken(ls.activeShareToken)
            ? ls.activeShareToken
            : isSafeToken(ls.shareToken)
              ? ls.shareToken
              : null;
          if (!shareToken) continue;
          await tx
            .insert(liveSheetShares)
            .values({
              formId: ls.formId,
              ownerId: authUid,
              activeShareToken: shareToken,
              clientShareToken: null,
              formTitle: cleanStr(ls.formTitle, 150, 'Formulir'),
              active: Boolean(ls.active),
              clientActive: false,
              accessMode: 'public',
              createdAt: parseDate(ls.createdAt, now),
              updatedAt: parseDate(ls.updatedAt, now),
            })
            .onConflictDoNothing({ target: liveSheetShares.formId });
        }
      }

      // 12. Recaps
      if (Array.isArray(payload.recaps)) {
        for (const rc of payload.recaps.slice(0, 100)) {
          if (!rc || !isSafeId(rc.id)) continue;
          const selectedFormIds = Array.isArray(rc.selectedFormIds)
            ? rc.selectedFormIds.filter((id): id is string => isSafeId(id))
            : [];
          await tx
            .insert(recaps)
            .values({
              id: rc.id,
              ownerId: authUid,
              ownerName: cleanStr(rc.ownerName, 80, userRow?.name ?? ''),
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
              createdAt: parseDate(rc.createdAt, now),
              updatedAt: parseDate(rc.updatedAt, now),
            })
            .onConflictDoNothing({ target: recaps.id });
          importedCounts.recaps += 1;
        }
      }

      // 13. Recap Shares (only if parent recap exists in Cloud SQL)
      if (Array.isArray(payload.recapShares) && payload.recapShares.length > 0) {
        const recapIds = Array.from(
          new Set(
            payload.recapShares
              .map((s) => (isSafeId(s?.recapId) ? s.recapId : null))
              .filter((id): id is string => Boolean(id)),
          ),
        );
        const existingRecapSet = new Set<string>();
        if (recapIds.length > 0) {
          const existingRecaps = await tx
            .select({ id: recaps.id })
            .from(recaps)
            .where(inArray(recaps.id, recapIds));
          for (const r of existingRecaps) {
            existingRecapSet.add(r.id);
          }
        }

        for (const rs of payload.recapShares.slice(0, 200)) {
          if (!rs || !isSafeConnectionId(rs.shareId) || !isSafeId(rs.recapId)) continue;
          if (!existingRecapSet.has(rs.recapId)) continue;
          if (!isSafeId(rs.ownerId) || !isSafeId(rs.partnerId)) continue;
          if (rs.ownerId !== authUid && rs.partnerId !== authUid) continue;

          await tx
            .insert(recapShares)
            .values({
              shareId: rs.shareId,
              recapId: rs.recapId,
              recapTitle: cleanStr(rs.recapTitle, 150, 'Rekapitulasi'),
              ownerId: rs.ownerId,
              ownerName: cleanStr(rs.ownerName, 80, 'Kreator'),
              partnerId: rs.partnerId,
              partnerName: cleanStr(rs.partnerName, 80, 'Partner'),
              connectionId: isSafeConnectionId(rs.connectionId)
                ? rs.connectionId
                : `${rs.ownerId}_${rs.partnerId}`,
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
              createdAt: parseDate(rs.createdAt, now),
              updatedAt: parseDate(rs.updatedAt, now),
            })
            .onConflictDoNothing({ target: recapShares.shareId });
        }
      }

      return userRow ? serializeUser(userRow) : null;
    });

    return { profile: profileResult, importedCounts };
  } catch (error) {
    console.error('Database query failed in importLegacyFirestoreDataDb:', error);
    throw new Error('Gagal memulihkan data akun dari penyimpanan lama.', {
      cause: error,
    });
  }
}
