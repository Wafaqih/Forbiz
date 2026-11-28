# Forbiz Security Specification (Phase 1)

## 1. Data Invariants
1. **User Profile Ownership**: A `/users/{uid}` document can only be read, created, and updated by the verified authenticated user whose `request.auth.uid == uid`.
2. **Primary Identity**: `uid` inside `/users/{uid}` must strictly match `request.auth.uid` and the document path `{uid}` and remain immutable after creation.
3. **Email & Timestamp Integrity**: Users must have verified Google email (`request.auth.token.email_verified == true`), `email` must match `request.auth.token.email`, `createdAt == request.time` on creation and remains immutable, and `updatedAt == request.time` on both create and update.
4. **Form Ownership**: A `/forms/{formId}` document can only be created with `ownerId == request.auth.uid`, and can only be modified or deleted by its owner (or read by others only when `status == 'Published'`).
5. **Submission Privacy**: A `/submissions/{submissionId}` document can only be read or listed by the submitter (`userId == request.auth.uid`) or the form owner (`formOwnerId == request.auth.uid`). Submitter cannot forge `formOwnerId` (must match `get(/databases/$(database)/documents/forms/$(formId)).data.ownerId`), and form must be `Published`.

## 2. Dirty Dozen Payloads (Must Fail with PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Authenticated user `userB` reading `/users/userA` (PII email leak).
3. Authenticated user `userA` creating `/users/userA` with `uid: "userB"` (Identity spoofing).
4. Authenticated user `userA` creating `/users/userA` with an extra shadow field `isAdmin: true`.
5. Authenticated user `userA` creating `/users/userA` with `name` exceeding 80 chars or empty `""`.
6. Authenticated user `userA` creating `/users/userA` with spoofed `createdAt` (not `request.time`).
7. Authenticated user `userA` updating `/users/userA` attempting to change `uid` or `createdAt`.
8. Authenticated user `userA` updating `/users/userA` with `name` of 1MB size (Denial of Wallet).
9. Authenticated user `userB` updating `/forms/formOfA` (Unauthorized mutation).
10. Authenticated user `userB` reading `/forms/draftOfA` while `status == 'Draft'`.
11. Authenticated user `userC` listing `/submissions` without ownership or submitter match.
12. Creating `/submissions/sub1` referencing a non-existent or `Closed` form.

## 3. Phase 5 — Standalone Take Item Invariants & Adversarial Payloads
1. **Owner-Only List & Item Management**: Only the verified owner of `/takeItemLists/{listId}` can update list metadata, create items, edit item text/order, or delete unclaimed items.
2. **No Unauthorized List Scraping**: Listing `/takeItemLists` is strictly enforced by `resource.data.ownerId == request.auth.uid` so users cannot enumerate other creators' Take Item lists.
3. **Exclusive Claim & Duration Integrity**:
   - When `reservationDurationMinutes == 0` ("Tidak ada"), taking an item sets `takenUntil == null`, preventing expiration.
   - When `reservationDurationMinutes > 0`, taking an item requires `takenUntil > request.time` and expired items (`takenUntil < request.time`) can be taken cleanly.
   - Once `status == 'claimed'` via form submission, NO respondent can reserve, release, or re-claim that item.
4. **Atomic Claim-Submission Sync**: Claiming item(s) (`status == 'claimed'`) requires `existsAfter` and `getAfter` verifying `/submissions/{submissionId}` is created atomically in the same transaction by `request.auth.uid` matching `takeItemListId == listId`.
5. **Owner-Verified Form Integration**: Linking a `takeItemListId` on `/forms/{formId}` verifies the linked list exists and is owned by `request.auth.uid`.
6. **Adversarial Payloads**:
   - Respondent attempting to update `label` of a Take Item -> `PERMISSION_DENIED`.
   - Respondent attempting to reserve an already `claimed` item -> `PERMISSION_DENIED`.
   - Respondent attempting to steal another user's active reservation (`takenUntil == null` or `takenUntil > request.time`) -> `PERMISSION_DENIED`.
   - Respondent attempting to set `takenUntil: null` when the list has `reservationDurationMinutes > 0` -> `PERMISSION_DENIED`.
   - Form owner attempting to link another creator's `takeItemListId` to their form -> `PERMISSION_DENIED`.

## 4. Phase 6 — Live Sheet Submission Deletion & Atomic Take Item Return
1. **Creator-Only Deletion**: Only the verified form owner (`existing().formOwnerId == request.auth.uid`) may delete a `/submissions/{submissionId}` record. Submitters and shared Live Sheet viewers are strictly forbidden from deleting submissions.
2. **Atomic Take Item Return**: When deleting a submission that claimed Take Item(s), the claimed item(s) must atomically revert to `status: 'available'` (`takenBy: null`, `takenByName: null`, `takenUntil: null`, `submissionId: null`, `claimedAt: null`) in the same transaction (`!existsAfter(/submissions/{submissionId})` and `getAfter(.../items/{itemId}).data.status == 'available'`).
3. **Form Response Count Sync**: Deleting a submission atomically decrements `forms/{formId}.responseCount` by 1 when the parent form exists and `responseCount > 0`.
4. **Adversarial Payloads**:
   - Respondent (`userId == request.auth.uid`, `formOwnerId != request.auth.uid`) attempting to delete their own submission -> `PERMISSION_DENIED`.
   - Shared Live Sheet viewer attempting to delete a submission -> `PERMISSION_DENIED`.
   - List/Form owner attempting to release a `claimed` Take Item back to `available` without deleting the referenced submission -> `PERMISSION_DENIED`.
   - Form owner attempting to delete a submission while leaving its claimed Take Item in `claimed` state -> `PERMISSION_DENIED`.

## 5. Phase 7 — Form Response Limit & Quota Restoration
1. **Owner-Controlled Limit**: Only the verified form owner (`existing().ownerId == request.auth.uid`) may set, update, or clear (`null`) `responseLimit` on `/forms/{formId}` while `status != 'Closed'`. Valid values are `null` or integers in `1..100000`.
2. **Atomic Quota Enforcement**: Creating `/submissions/{submissionId}` and incrementing `/forms/{formId}.responseCount` by `+1` both enforce `responseLimit == null || responseCount < responseLimit` inside the same Firestore transaction.
3. **Automatic Quota Restoration**: Deleting a submission by the form owner atomically decrements `responseCount` by `-1`, immediately restoring 1 available quota slot when `responseCount` drops below `responseLimit`.
4. **Adversarial Payloads**:
   - Non-owner attempting to modify `forms/{formId}.responseLimit` -> `PERMISSION_DENIED`.
   - Respondent creating a submission when `responseCount >= responseLimit` -> `PERMISSION_DENIED`.
   - Respondent setting `responseLimit: 0` or `-1` or `100001` -> `PERMISSION_DENIED`.
   - Owner modifying `responseLimit` after `status == 'Closed'` -> `PERMISSION_DENIED`.

## 6. Phase 8 — Live Sheet Share Access Mode (Authenticated vs Public)
1. **Explicit Access Mode**: `liveSheetSecrets/{formId}` and `liveSheetShares/{shareToken}` support `accessMode` in `['authenticated', 'public']`. When omitted on legacy shares, access defaults to `'authenticated'` (requiring verified Google login and a `liveSheetViewers` record).
2. **Public Read-Only Boundary**: Unauthenticated read access to `forms/{formId}`, `forms/{formId}/questions`, `submissions`, and linked `takeItemLists/{listId}` / `items` is strictly gated by `liveSheetSecrets/{formId}.active == true && liveSheetSecrets/{formId}.accessMode == 'public'`. Disabling sharing or switching `accessMode` back to `'authenticated'` immediately revokes unauthenticated access.
3. **No Public Mutations**: Public Live Sheet mode never grants write (`create`, `update`, `delete`) access on any collection.
4. **Adversarial Payloads**:
   - Unauthenticated user reading `submissions` when `accessMode == 'authenticated'` or `active == false` -> `PERMISSION_DENIED`.
   - Non-owner attempting to toggle `liveSheetSecrets/{formId}.accessMode` to `'public'` -> `PERMISSION_DENIED`.
   - Unauthenticated user attempting to write `publicTakeItemLinks/{listId}` or `liveSheetViewers/{viewerId}` -> `PERMISSION_DENIED`.

## 7. Phase 9 — Form Batches & Unified Live Sheet Sharing
1. **Owner-Only Batch Creation & Grouping**: Only the verified owner of the source form/group can create a duplicated batch form with `batchGroupId` pointing to their own form or `batchGroups/{groupId}`, and only the owner can create, update, or delete `batchGroups/{groupId}`.
2. **Batch Group Read Boundary**: Reading `batchGroups/{groupId}` is strictly restricted to the verified owner, verified `liveSheetViewers` holding the active share token for `groupId`, or public Live Sheet viewers when `liveSheetSecrets/{groupId}.active == true && accessMode == 'public'`.
3. **Unified Batch Live Sheet Access**: Shared Live Sheet viewers (authenticated or public) authorized for `groupId` can read all member forms, questions, submissions, and linked public Take Item lists whose `batchGroupId == groupId`.
4. **Adversarial Payloads**:
   - Non-owner creating a form with `batchGroupId` pointing to another user's form -> `PERMISSION_DENIED`.
   - Non-owner creating or modifying `batchGroups/{groupId}` -> `PERMISSION_DENIED`.
   - Unauthenticated user reading `batchGroups/{groupId}` when `accessMode != 'public'` or `active == false` -> `PERMISSION_DENIED`.
   - Authenticated non-viewer reading a `Draft` batch form via `batchGroups` without a `liveSheetViewers` record -> `PERMISSION_DENIED`.

## 8. Phase 10 — Account Tiers, Team Invites, Payment Isolation & Choice Team
1. **Account Tier Integrity**: Users can update `accountType` on their own `/users/{uid}` document only to `'standard'`, `'creator'`, or `'team'` with `upgradedAt == request.time`, while keeping `uid`, `email`, and `createdAt` immutable.
2. **Payment Info PII Isolation**: `/paymentInfos/{uid}` has `allow list: if false` and `allow get` strictly restricted to the owner (`request.auth.uid == uid`) or a Kreator who holds an active connection document at `/teamConnections/{request.auth.uid}_{uid}` with `status == 'active'`. Revoking or removing the connection synchronously revokes payment read access.
3. **Invite & Connection Atomicity & Role Eligibility**: Creating `/teamInvites/{inviteId}` requires the inviter's `/users/{uid}.accountType == 'creator'` and `status == 'pending'`. Accepting an `'email'` invite atomically transitions `/teamInvites/{inviteId}.status` to `'accepted'` (`acceptedByUid == request.auth.uid`) and writes `/teamConnections/{inviterId}_{memberId}` with `status == 'active'` in the same batch (promoting an existing `'member'` connection to `'partner'` upon recipient confirmation). Active `'link'` invites (`status == 'pending'`) remain reusable for multiple verified recipients until revoked or deleted by the inviter. Accepting a `'partner'` connection is open to any verified account tier (`standard`, `team`, or `creator`) provided `memberAccountType` matches `/users/{uid}.accountType` and `teamName == users/{uid}.name`; accepting a `'member'` connection requires `/users/{uid}.accountType != 'creator'`. The inviter may also downgrade an active non-creator `'partner'` connection back to `'member'` (`affectedKeys().hasOnly(['relationType', 'updatedAt'])`).
4. **No Cross-User Scraping**: `/teamInvites` and `/teamConnections` `allow list` rules strictly evaluate `resource.data` against `request.auth.uid` or `request.auth.token.email`.
5. **Adversarial Payloads**:
   - Uninvited user or removed Kreator reading `/paymentInfos/{targetUid}` -> `PERMISSION_DENIED`.
   - Non-creator (`standard` or `team`) creating `/teamInvites/{id}` -> `PERMISSION_DENIED`.
   - User creating or accepting a `/teamConnections/{inviterId}_{uid}` with a spoofed `memberAccountType` or mismatched `teamName` -> `PERMISSION_DENIED`.
   - Creator user creating or accepting a `'member'` `/teamConnections/{inviterId}_{uid}` -> `PERMISSION_DENIED`.
   - Inviter attempting to promote an existing `'member'` directly to `'partner'` without recipient confirmation (`teamInvites` acceptance) -> `PERMISSION_DENIED`.
   - User forging `/teamConnections/{inviterId}_{uid}` without a matching pending `teamInvites` document -> `PERMISSION_DENIED`.
   - User modifying another user's `/paymentInfos/{uid}` -> `PERMISSION_DENIED`.
   - Updating a `choice_team` question with > 30 teams or shadow fields -> `PERMISSION_DENIED`.

## 9. Phase 11 — Multiple Payment Methods & Active Display Selection
1. **Owner-Only Payment Methods Vault**: `/users/{uid}/paymentMethods/{methodId}` is strictly restricted (`get`, `list`, `create`, `update`, `delete`) to the verified owner (`isOwner(uid)`). Team inviters/Kreators can NEVER list or read unselected saved payment methods.
2. **Active Display Isolation**: Only the single payment method selected by the owner is mirrored to `/paymentInfos/{uid}` (with optional `activeMethodId`). Unselected payment accounts stay isolated in `/users/{uid}/paymentMethods`.
3. **Adversarial Payloads**:
   - Active Kreator attempting to read `/users/{memberUid}/paymentMethods/{methodId}` -> `PERMISSION_DENIED`.
   - Owner attempting to create a payment method with `uid != request.auth.uid` or `id != methodId` -> `PERMISSION_DENIED`.
   - Owner attempting to mutate immutable `id`, `uid`, or `createdAt` on `/users/{uid}/paymentMethods/{methodId}` -> `PERMISSION_DENIED`.

## 10. Phase 12 — Recap Sharing with Partners, Fee & Payment Status Boundaries
1. **Owner-Only Recap Lifecycle**: Only the verified owner (`ownerId == request.auth.uid`) can create or delete `/recaps/{recapId}` or update the owner's `feeConfig` and `paymentStatuses`.
2. **Partner-Verified Share Creation**: Only the recap owner can create `/recapShares/{recapId}_{partnerId}`, and only when an active `'partner'` connection exists in `/teamConnections/{connectionId}` between `request.auth.uid` and `partnerId`. Initial status must be `'pending'`.
3. **Confirmation Before Read Access**: Partners cannot read `/recaps/{recapId}` while their share status is `'pending'` or `'declined'`. Full read access (`allow get`) is unlocked only when `/recapShares/{recapId}_{request.auth.uid}.status == 'accepted'`.
4. **Recipient Capability Boundary**: Accepted partners can update ONLY `feeConfig`, `paymentStatuses`, and `updatedAt` on their own `/recapShares/{shareId}` document. Recipients cannot share the recap (`create` on `recapShares`), delete the recap (`delete` on `recaps` or `recapShares`), or mutate `summaryData`, `title`, or `ownerId`.
5. **Adversarial Payloads**:
   - Non-partner user attempting to read `/recaps/{recapId}` -> `PERMISSION_DENIED`.
   - Partner with `status == 'pending'` attempting to read `/recaps/{recapId}` before accepting -> `PERMISSION_DENIED`.
   - Accepted partner attempting to delete `/recaps/{recapId}` or create a new `/recapShares/{recapId}_{otherUid}` -> `PERMISSION_DENIED`.
   - Owner attempting to share a recap with a user who has no active `'partner'` `teamConnections` record -> `PERMISSION_DENIED`.
   - Accepted partner attempting to mutate `status`, `ownerId`, or `recapId` on `/recapShares/{shareId}` -> `PERMISSION_DENIED`.

