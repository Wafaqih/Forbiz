import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { PdfWatermarkConfig } from '../config/plans.ts';
import type { FirstPageSettings } from '../types/form.ts';

// ============================================================================
// Billing & Subscriptions (Existing - Preserved Verbatim)
// ============================================================================

export const userSubscriptions = pgTable(
  'user_subscriptions',
  {
    uid: text('uid').primaryKey(),
    email: text('email').notNull(),
    planTier: text('plan_tier').notNull().default('starter'),
    isPermanentAgency: boolean('is_permanent_agency').notNull().default(false),
    planExpiresAt: timestamp('plan_expires_at', { withTimezone: true }),
    formsCreatedTotal: integer('forms_created_total').notNull().default(0),
    formsCreatedMonthly: integer('forms_created_monthly').notNull().default(0),
    formsQuotaMonthKey: text('forms_quota_month_key'),
    referralCode: text('referral_code'),
    referredByUid: text('referred_by_uid'),
    creditBalanceIdr: integer('credit_balance_idr').notNull().default(0),
    creditExpiresAt: timestamp('credit_expires_at', { withTimezone: true }),
    extraFormsQuota: integer('extra_forms_quota').notNull().default(0),
    extraRecapsQuota: integer('extra_recaps_quota').notNull().default(0),
    extraTakeItemListsQuota: integer('extra_take_item_lists_quota').notNull().default(0),
    extraMembersQuota: integer('extra_members_quota').notNull().default(0),
    extraPartnersQuota: integer('extra_partners_quota').notNull().default(0),
    vaultAddonExpiresAt: timestamp('vault_addon_expires_at', { withTimezone: true }),
    multipageAddonExpiresAt: timestamp('multipage_addon_expires_at', { withTimezone: true }),
    cleanPdfAddonExpiresAt: timestamp('clean_pdf_addon_expires_at', { withTimezone: true }),
    customPdfLogoAddonExpiresAt: timestamp('custom_pdf_logo_addon_expires_at', { withTimezone: true }),
    componentAddonsExpiresAt: jsonb('component_addons_expires_at').$type<Record<string, number>>(),
    pdfWatermarkConfig: jsonb('pdf_watermark_config').$type<PdfWatermarkConfig | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_subscriptions_referral_code_unique').on(table.referralCode),
  ],
);

export const billingTransactions = pgTable('billing_transactions', {
  id: serial('id').primaryKey(),
  referenceId: text('reference_id').notNull().unique(),
  uid: text('uid')
    .notNull()
    .references(() => userSubscriptions.uid),
  itemKind: text('item_kind').notNull().default('pass'),
  paygItemId: text('payg_item_id'),
  planTier: text('plan_tier').notNull(),
  durationDays: integer('duration_days').notNull().default(30),
  baseAmount: integer('base_amount'),
  amount: integer('amount').notNull(),
  referralCodeUsed: text('referral_code_used'),
  referrerUid: text('referrer_uid'),
  referralDiscountIdr: integer('referral_discount_idr').notNull().default(0),
  creditUsedIdr: integer('credit_used_idr').notNull().default(0),
  referralRewardCreditedAt: timestamp('referral_reward_credited_at', {
    withTimezone: true,
  }),
  creditDeductedAt: timestamp('credit_deducted_at', { withTimezone: true }),
  channelCode: text('channel_code').notNull().default('qris'),
  trxId: text('trx_id'),
  status: text('status').notNull().default('pending'),
  qrString: text('qr_string'),
  payUrl: text('pay_url'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  appliedAt: timestamp('applied_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: text('id').primaryKey(),
    uid: text('uid')
      .notNull()
      .references(() => userSubscriptions.uid, { onDelete: 'cascade' }),
    entryType: text('entry_type').notNull(),
    amountIdr: integer('amount_idr').notNull(),
    balanceAfterIdr: integer('balance_after_idr').notNull(),
    referenceId: text('reference_id'),
    description: text('description').notNull().default(''),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('credit_ledger_uid_idx').on(table.uid, table.createdAt),
    index('credit_ledger_ref_idx').on(table.referenceId),
  ],
);

export const userSubscriptionsRelations = relations(
  userSubscriptions,
  ({ many }) => ({
    transactions: many(billingTransactions),
    creditLedgerEntries: many(creditLedger),
  }),
);

export const billingTransactionsRelations = relations(
  billingTransactions,
  ({ one }) => ({
    subscription: one(userSubscriptions, {
      fields: [billingTransactions.uid],
      references: [userSubscriptions.uid],
    }),
  }),
);

export const creditLedgerRelations = relations(creditLedger, ({ one }) => ({
  subscription: one(userSubscriptions, {
    fields: [creditLedger.uid],
    references: [userSubscriptions.uid],
  }),
}));

// ============================================================================
// Core App Entities (PostgreSQL)
// ============================================================================

export const users = pgTable(
  'users',
  {
    uid: text('uid').primaryKey(),
    name: text('name').notNull(),
    username: text('username'),
    email: text('email').notNull().default(''),
    passwordHash: text('password_hash'),
    googleUid: text('google_uid'),
    googleEmail: text('google_email'),
    tokenVersion: integer('token_version').notNull().default(1),
    photoUrl: text('photo_url').notNull().default(''),
    accountType: text('account_type').notNull().default('standard'),
    themePreference: text('theme_preference').notNull().default('light'),
    whatsapp: text('whatsapp').notNull().default(''),
    telegram: text('telegram').notNull().default(''),
    contactVisibility: text('contact_visibility').notNull().default('team'),
    paymentVisibility: text('payment_visibility').notNull().default('team'),
    otherInfoVisibility: text('other_info_visibility').notNull().default('team'),
    upgradedAt: timestamp('upgraded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_username_unique').on(table.username),
    uniqueIndex('users_google_uid_unique').on(table.googleUid),
  ],
);

export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: text('id').primaryKey(),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    providerName: text('provider_name').notNull(),
    accountNumber: text('account_number').notNull(),
    accountHolder: text('account_holder').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('payment_methods_uid_idx').on(table.uid)],
);

export const paymentInfos = pgTable('payment_infos', {
  uid: text('uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  providerName: text('provider_name').notNull(),
  accountNumber: text('account_number').notNull(),
  accountHolder: text('account_holder').notNull(),
  activeMethodId: text('active_method_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const socialAccounts = pgTable(
  'social_accounts',
  {
    id: text('id').primaryKey(),
    uid: text('uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    username: text('username').notNull(),
    accountUrl: text('account_url').notNull().default(''),
    followersCount: integer('followers_count'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('social_accounts_uid_idx').on(table.uid)],
);

export const teamInvites = pgTable(
  'team_invites',
  {
    id: text('id').primaryKey(),
    inviteToken: text('invite_token').notNull().unique(),
    inviterId: text('inviter_id').notNull(),
    inviterName: text('inviter_name').notNull(),
    relationType: text('relation_type').notNull(),
    teamLabel: text('team_label').notNull().default(''),
    inviteMode: text('invite_mode').notNull(),
    targetEmail: text('target_email').notNull().default(''),
    targetUid: text('target_uid'),
    status: text('status').notNull().default('pending'),
    acceptedByUid: text('accepted_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('team_invites_inviter_idx').on(table.inviterId),
    index('team_invites_target_email_idx').on(table.targetEmail),
  ],
);

export const teamConnections = pgTable(
  'team_connections',
  {
    connectionId: text('connection_id').primaryKey(),
    inviterId: text('inviter_id').notNull(),
    inviterName: text('inviter_name').notNull(),
    memberId: text('member_id').notNull(),
    memberName: text('member_name').notNull(),
    memberEmail: text('member_email').notNull(),
    memberAccountType: text('member_account_type').notNull().default('standard'),
    relationType: text('relation_type').notNull(),
    teamName: text('team_name').notNull(),
    inviteId: text('invite_id').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('team_connections_inviter_idx').on(table.inviterId),
    index('team_connections_member_idx').on(table.memberId),
  ],
);

export const takeItemLists = pgTable(
  'take_item_lists',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull(),
    listMode: text('list_mode').notNull().default('exclusive'),
    reservationDurationMinutes: integer('reservation_duration_minutes')
      .notNull()
      .default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('take_item_lists_owner_idx').on(table.ownerId)],
);

export const takeItems = pgTable(
  'take_items',
  {
    id: text('id').primaryKey(),
    listId: text('list_id')
      .notNull()
      .references(() => takeItemLists.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    status: text('status').notNull().default('available'),
    takenBy: text('taken_by'),
    takenByName: text('taken_by_name'),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    submissionId: text('submission_id'),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    totalStock: integer('total_stock'),
    maxPerUser: integer('max_per_user'),
    order: integer('order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('take_items_list_idx').on(table.listId)],
);

export const takeItemClaims = pgTable(
  'take_item_claims',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id')
      .notNull()
      .references(() => takeItems.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    quantity: integer('quantity').notNull().default(1),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('take_item_claims_item_idx').on(table.itemId),
    index('take_item_claims_user_idx').on(table.userId),
    uniqueIndex('take_item_claims_item_user_unique').on(table.itemId, table.userId),
  ],
);

export const batchGroups = pgTable(
  'batch_groups',
  {
    groupId: text('group_id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    title: text('title').notNull().default('Grup Batch'),
    items: jsonb('items')
      .$type<Array<{ formId: string; batchNumber: number }>>()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('batch_groups_owner_idx').on(table.ownerId)],
);

export const forms = pgTable(
  'forms',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull(),
    status: text('status').notNull().default('Draft'),
    isArchived: boolean('is_archived').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    currentVersion: integer('current_version').notNull().default(1),
    responseCount: integer('response_count').notNull().default(0),
    responseLimit: integer('response_limit'),
    perUserResponseLimit: integer('per_user_response_limit'),
    takeItemListId: text('take_item_list_id'),
    takeItemListTitle: text('take_item_list_title'),
    batchGroupId: text('batch_group_id'),
    batchNumber: integer('batch_number'),
    fee: integer('fee').notNull().default(0),
    submissionOpenAt: timestamp('submission_open_at', { withTimezone: true }),
    submissionCloseAt: timestamp('submission_close_at', { withTimezone: true }),
    approvementEnabled: boolean('approvement_enabled').notNull().default(false),
    approvementRoles: jsonb('approvement_roles')
      .$type<Array<'owner' | 'partner' | 'client'>>()
      .notNull()
      .default(['owner']),
    customConditions: jsonb('custom_conditions')
      .$type<
        Array<{
          id: string;
          label: string;
          tone:
            | 'blue'
            | 'emerald'
            | 'amber'
            | 'red'
            | 'violet'
            | 'teal'
            | 'rose'
            | 'slate';
          description?: string;
        }>
      >()
      .notNull()
      .default([]),
    submissionTargetEnabled: boolean('submission_target_enabled')
      .notNull()
      .default(false),
    submissionTargetDescription: text('submission_target_description')
      .notNull()
      .default(''),
    submissionTargetDeadlineEnabled: boolean('submission_target_deadline_enabled')
      .notNull()
      .default(false),
    submissionTargetDeadlineMode: text('submission_target_deadline_mode')
      .notNull()
      .default('respondent'),
    submissionTargetFixedDeadlineAt: timestamp('submission_target_fixed_deadline_at', {
      withTimezone: true,
    }),
    sensitiveVaultPasswordHash: text('sensitive_vault_password_hash'),
    sensitiveVaultVersion: integer('sensitive_vault_version').notNull().default(1),
    sensitiveVaultUpdatedAt: timestamp('sensitive_vault_updated_at', {
      withTimezone: true,
    }),
    allowEditAnswers: boolean('allow_edit_answers').notNull().default(false),
    bannerUrl: text('banner_url').notNull().default(''),
    firstPageSettings: jsonb('first_page_settings').$type<FirstPageSettings | null>(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('forms_owner_idx').on(table.ownerId),
    index('forms_owner_archived_idx').on(table.ownerId, table.isArchived),
    index('forms_batch_group_idx').on(table.batchGroupId),
  ],
);

export const sensitiveFileAccessLogs = pgTable(
  'sensitive_file_access_logs',
  {
    id: text('id').primaryKey(),
    formId: text('form_id')
      .notNull()
      .references(() => forms.id, { onDelete: 'cascade' }),
    submissionId: text('submission_id').notNull().default(''),
    questionId: text('question_id').notNull().default(''),
    fileName: text('file_name').notNull().default(''),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull().default(''),
    action: text('action').notNull(),
    ipAddress: text('ip_address').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sensitive_logs_form_idx').on(table.formId, table.createdAt),
    index('sensitive_logs_sub_idx').on(table.submissionId),
  ],
);

export const formQuestions = pgTable(
  'form_questions',
  {
    id: text('id').primaryKey(),
    formId: text('form_id')
      .notNull()
      .references(() => forms.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    required: boolean('required').notNull().default(false),
    order: integer('order').notNull().default(0),
    choiceSettings: jsonb('choice_settings'),
    uploadSettings: jsonb('upload_settings'),
    numberSettings: jsonb('number_settings'),
    dateSettings: jsonb('date_settings'),
    metricsSettings: jsonb('metrics_settings'),
    consentSettings: jsonb('consent_settings'),
    whatsappSettings: jsonb('whatsapp_settings'),
    teamChoiceSettings: jsonb('team_choice_settings'),
    socialMediaSettings: jsonb('social_media_settings'),
    readOnlyTextSettings: jsonb('read_only_text_settings'),
    contentBlockSettings: jsonb('content_block_settings'),
    imageSettings: jsonb('image_settings'),
    copySnippetSettings: jsonb('copy_snippet_settings'),
    fileAttachmentSettings: jsonb('file_attachment_settings'),
    videoEmbedSettings: jsonb('video_embed_settings'),
    linkCardSettings: jsonb('link_card_settings'),
    sectionSettings: jsonb('section_settings'),
    pageBreakSettings: jsonb('page_break_settings'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('form_questions_form_idx').on(table.formId)],
);

export interface FormTemplateSettingsSnapshot {
  responseLimit?: number | null;
  perUserResponseLimit?: number | null;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
  fee?: number;
  submissionOpenAt?: string | null;
  submissionCloseAt?: string | null;
  approvementEnabled?: boolean;
  approvementRoles?: Array<'owner' | 'partner' | 'client'>;
  submissionTargetEnabled?: boolean;
  submissionTargetDescription?: string;
  submissionTargetDeadlineEnabled?: boolean;
  submissionTargetDeadlineMode?: 'respondent' | 'owner';
  submissionTargetFixedDeadlineAt?: string | null;
  bannerUrl?: string;
  firstPageSettings?: FirstPageSettings | null;
}

export interface FormTemplateQuestionSnapshot {
  type: string;
  title: string;
  description: string;
  required: boolean;
  order: number;
  choiceSettings?: unknown;
  uploadSettings?: unknown;
  numberSettings?: unknown;
  dateSettings?: unknown;
  metricsSettings?: unknown;
  consentSettings?: unknown;
  whatsappSettings?: unknown;
  teamChoiceSettings?: unknown;
  socialMediaSettings?: unknown;
  readOnlyTextSettings?: unknown;
  contentBlockSettings?: unknown;
  imageSettings?: unknown;
  copySnippetSettings?: unknown;
  fileAttachmentSettings?: unknown;
  videoEmbedSettings?: unknown;
  linkCardSettings?: unknown;
  sectionSettings?: unknown;
  pageBreakSettings?: unknown;
}

export const formTemplates = pgTable(
  'form_templates',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sourceFormId: text('source_form_id'),
    sourceFormStatus: text('source_form_status'),
    settings: jsonb('settings')
      .$type<FormTemplateSettingsSnapshot>()
      .notNull(),
    questions: jsonb('questions')
      .$type<FormTemplateQuestionSnapshot[]>()
      .notNull(),
    usageCount: integer('usage_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('form_templates_owner_idx').on(table.ownerId)],
);

export const submissions = pgTable(
  'submissions',
  {
    id: text('id').primaryKey(),
    formId: text('form_id').notNull(),
    formTitle: text('form_title').notNull(),
    formOwnerId: text('form_owner_id').notNull(),
    formOwnerName: text('form_owner_name').notNull(),
    formVersion: integer('form_version').notNull().default(1),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    answers: jsonb('answers').notNull(),
    questionSnapshots: jsonb('question_snapshots').notNull(),
    takeItemListId: text('take_item_list_id'),
    takeItems: jsonb('take_items').notNull(),
    approvalStatus: text('approval_status').notNull().default('pending'),
    approvalNote: text('approval_note').notNull().default(''),
    approvalByRole: text('approval_by_role'),
    approvalByUid: text('approval_by_uid'),
    approvalByName: text('approval_by_name'),
    approvalUpdatedAt: timestamp('approval_updated_at', { withTimezone: true }),
    revisionSubmittedAt: timestamp('revision_submitted_at', { withTimezone: true }),
    customConditionId: text('custom_condition_id'),
    customConditionLabel: text('custom_condition_label'),
    customConditionTone: text('custom_condition_tone'),
    customConditionNote: text('custom_condition_note').notNull().default(''),
    customConditionUpdatedAt: timestamp('custom_condition_updated_at', {
      withTimezone: true,
    }),
    customConditionUpdatedByUid: text('custom_condition_updated_by_uid'),
    customConditionUpdatedByName: text('custom_condition_updated_by_name'),
    submissionTargetId: text('submission_target_id'),
    stageStates: jsonb('stage_states').$type<Record<string, unknown>>(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('submissions_form_idx').on(table.formId),
    index('submissions_owner_idx').on(table.formOwnerId),
    index('submissions_user_idx').on(table.userId),
    index('submissions_form_approval_idx').on(table.formId, table.approvalStatus),
    index('submissions_target_idx').on(table.submissionTargetId),
  ],
);

export interface SubmissionTargetHistoryEntry {
  at: string;
  action: 'created' | 'updated' | 'overdue' | 'completed' | 'completed_late' | 'cancelled';
  targetQuantity?: number;
  deadlineAt?: string | null;
  note?: string;
}

export const submissionTargets = pgTable(
  'submission_targets',
  {
    id: text('id').primaryKey(),
    formId: text('form_id')
      .notNull()
      .references(() => forms.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    targetQuantity: integer('target_quantity').notNull(),
    completedQuantity: integer('completed_quantity').notNull().default(0),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    status: text('status').notNull().default('in_progress'),
    wasEverOverdue: boolean('was_ever_overdue').notNull().default(false),
    history: jsonb('history')
      .$type<SubmissionTargetHistoryEntry[]>()
      .notNull()
      .default([]),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('submission_targets_form_idx').on(table.formId),
    index('submission_targets_user_idx').on(table.userId),
    index('submission_targets_form_user_idx').on(table.formId, table.userId),
  ],
);

export const liveSheetShares = pgTable(
  'live_sheet_shares',
  {
    formId: text('form_id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    activeShareToken: text('active_share_token').notNull().unique(),
    clientShareToken: text('client_share_token'),
    partnerShareToken: text('partner_share_token'),
    formTitle: text('form_title').notNull(),
    active: boolean('active').notNull().default(true),
    clientActive: boolean('client_active').notNull().default(false),
    partnerActive: boolean('partner_active').notNull().default(false),
    accessMode: text('access_mode').notNull().default('public'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('live_sheet_shares_owner_idx').on(table.ownerId),
    index('live_sheet_shares_client_token_idx').on(table.clientShareToken),
    index('live_sheet_shares_partner_token_idx').on(table.partnerShareToken),
  ],
);

export const liveSheetViewers = pgTable(
  'live_sheet_viewers',
  {
    viewerId: text('viewer_id').primaryKey(),
    formId: text('form_id').notNull(),
    uid: text('uid').notNull(),
    shareToken: text('share_token').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('live_sheet_viewers_form_idx').on(table.formId),
    index('live_sheet_viewers_uid_idx').on(table.uid),
  ],
);

export const recaps = pgTable(
  'recaps',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull().default(''),
    title: text('title').notNull(),
    selectedFormIds: jsonb('selected_form_ids').$type<string[]>().notNull(),
    summaryData: jsonb('summary_data').notNull(),
    feeConfig: jsonb('fee_config'),
    paymentStatuses: jsonb('payment_statuses'),
    isCompleted: boolean('is_completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    inFinance: boolean('in_finance').notNull().default(false),
    inFinanceAt: timestamp('in_finance_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('recaps_owner_idx').on(table.ownerId)],
);

export const recapShares = pgTable(
  'recap_shares',
  {
    shareId: text('share_id').primaryKey(),
    recapId: text('recap_id')
      .notNull()
      .references(() => recaps.id, { onDelete: 'cascade' }),
    recapTitle: text('recap_title').notNull(),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull(),
    partnerId: text('partner_id').notNull(),
    partnerName: text('partner_name').notNull(),
    connectionId: text('connection_id').notNull(),
    totalForms: integer('total_forms').notNull().default(0),
    totalSubmissions: integer('total_submissions').notNull().default(0),
    recapCreatedAt: timestamp('recap_created_at', { withTimezone: true }),
    status: text('status').notNull().default('pending'),
    feeConfig: jsonb('fee_config'),
    paymentStatuses: jsonb('payment_statuses'),
    isCompleted: boolean('is_completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    inFinance: boolean('in_finance').notNull().default(false),
    inFinanceAt: timestamp('in_finance_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recap_shares_recap_idx').on(table.recapId),
    index('recap_shares_owner_idx').on(table.ownerId),
    index('recap_shares_partner_idx').on(table.partnerId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    category: text('category').notNull(),
    eventKey: text('event_key'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    link: text('link').notNull().default('/'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_idx').on(table.userId),
    index('notifications_user_read_idx').on(table.userId, table.isRead),
    index('notifications_event_key_idx').on(table.userId, table.eventKey),
  ],
);

export const earningsLedger = pgTable(
  'earnings_ledger',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    role: text('role').notNull(),
    sourceId: text('source_id').notNull(),
    sourceTitle: text('source_title').notNull().default(''),
    amount: integer('amount').notNull().default(0),
    isRecapDeleted: boolean('is_recap_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('earnings_ledger_user_idx').on(table.userId),
    index('earnings_ledger_source_idx').on(table.sourceId),
  ],
);

export const personalPayments = pgTable(
  'personal_payments',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull().default(''),
    title: text('title').notNull(),
    category: text('category').notNull().default('bonus'),
    note: text('note').notNull().default(''),
    paymentMode: text('payment_mode').notNull().default('single'),
    recipients: jsonb('recipients').notNull(),
    isCompleted: boolean('is_completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('personal_payments_owner_idx').on(table.ownerId)],
);

export const paymentProofs = pgTable(
  'payment_proofs',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull().default(''),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    scope: text('scope').notNull().default('general'),
    rowKey: text('row_key'),
    groupBy: text('group_by'),
    rowLabel: text('row_label'),
    targetUid: text('target_uid'),
    sharedWithRecipient: boolean('shared_with_recipient').notNull().default(true),
    caption: text('caption').notNull().default(''),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    storagePath: text('storage_path').notNull(),
    storageProvider: text('storage_provider').notNull().default('vault'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('payment_proofs_source_idx').on(table.sourceType, table.sourceId),
    index('payment_proofs_owner_idx').on(table.ownerId),
    index('payment_proofs_target_idx').on(table.targetUid),
  ],
);

export const maintenanceSettings = pgTable('maintenance_settings', {
  id: text('id').primaryKey(),
  mode: text('mode').notNull().default('normal'),
  lockAt: timestamp('lock_at', { withTimezone: true }),
  message: text('message').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  paymentInfo: one(paymentInfos, {
    fields: [users.uid],
    references: [paymentInfos.uid],
  }),
  paymentMethods: many(paymentMethods),
  socialAccounts: many(socialAccounts),
}));

export const paymentMethodsRelations = relations(paymentMethods, ({ one }) => ({
  user: one(users, {
    fields: [paymentMethods.uid],
    references: [users.uid],
  }),
}));

export const paymentInfosRelations = relations(paymentInfos, ({ one }) => ({
  user: one(users, {
    fields: [paymentInfos.uid],
    references: [users.uid],
  }),
}));

export const socialAccountsRelations = relations(socialAccounts, ({ one }) => ({
  user: one(users, {
    fields: [socialAccounts.uid],
    references: [users.uid],
  }),
}));

export const takeItemListsRelations = relations(takeItemLists, ({ many }) => ({
  items: many(takeItems),
}));

export const takeItemsRelations = relations(takeItems, ({ one }) => ({
  list: one(takeItemLists, {
    fields: [takeItems.listId],
    references: [takeItemLists.id],
  }),
}));

export const formsRelations = relations(forms, ({ many }) => ({
  questions: many(formQuestions),
  submissionTargets: many(submissionTargets),
}));

export const submissionTargetsRelations = relations(
  submissionTargets,
  ({ one }) => ({
    form: one(forms, {
      fields: [submissionTargets.formId],
      references: [forms.id],
    }),
  }),
);

export const formQuestionsRelations = relations(formQuestions, ({ one }) => ({
  form: one(forms, {
    fields: [formQuestions.formId],
    references: [forms.id],
  }),
}));

export const recapsRelations = relations(recaps, ({ many }) => ({
  shares: many(recapShares),
}));

export const recapSharesRelations = relations(recapShares, ({ one }) => ({
  recap: one(recaps, {
    fields: [recapShares.recapId],
    references: [recaps.id],
  }),
}));

export const formDistributions = pgTable(
  'form_distributions',
  {
    id: text('id').primaryKey(),
    formId: text('form_id').notNull(),
    formTitle: text('form_title').notNull(),
    formDescription: text('form_description').notNull().default(''),
    ownerId: text('owner_id').notNull(),
    ownerName: text('owner_name').notNull().default(''),
    recipientId: text('recipient_id').notNull(),
    recipientName: text('recipient_name').notNull().default(''),
    connectionId: text('connection_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('form_distributions_form_idx').on(table.formId),
    index('form_distributions_recipient_idx').on(table.recipientId),
    index('form_distributions_owner_idx').on(table.ownerId),
  ],
);

export const passwordResetOtps = pgTable(
  'password_reset_otps',
  {
    id: text('id').primaryKey(),
    purpose: text('purpose').notNull(),
    uid: text('uid').notNull(),
    scopeId: text('scope_id').notNull().default(''),
    targetEmail: text('target_email').notNull(),
    otpSalt: text('otp_salt').notNull(),
    otpHash: text('otp_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    requestIp: text('request_ip').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('password_reset_otps_lookup_idx').on(
      table.purpose,
      table.uid,
      table.scopeId,
      table.createdAt,
    ),
    index('password_reset_otps_email_idx').on(
      table.purpose,
      table.targetEmail,
      table.createdAt,
    ),
  ],
);


