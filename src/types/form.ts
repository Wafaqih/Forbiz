import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';
import type { SocialMediaQuestionSettings, SocialMediaAnswer } from '@/src/types/socialMedia';

export type FormStatus = 'Draft' | 'Published' | 'Closed';

export type QuestionType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'date'
  | 'choice'
  | 'dropdown'
  | 'checkbox'
  | 'upload_file'
  | 'metrics_row'
  | 'consent'
  | 'whatsapp'
  | 'choice_team'
  | 'social_media'
  | 'read_only_text'
  | 'content_block'
  | 'image'
  | 'copy_snippet'
  | 'file_attachment'
  | 'video_embed'
  | 'link_card'
  | 'section'
  | 'separator'
  | 'page_break';

export const NON_INPUT_QUESTION_TYPES: ReadonlySet<QuestionType> = new Set<QuestionType>([
  'read_only_text',
  'content_block',
  'image',
  'copy_snippet',
  'file_attachment',
  'video_embed',
  'link_card',
  'section',
  'separator',
  'page_break',
]);

export function isNonInputQuestionType(type: string): boolean {
  return NON_INPUT_QUESTION_TYPES.has(type as QuestionType);
}

export type UploadFileCategory =
  | 'any'
  | 'image'
  | 'pdf'
  | 'document'
  | 'spreadsheet';

export type TextDisplaySize = 'sm' | 'base' | 'lg' | 'xl';
export type TextDisplayStyle = 'paragraph' | 'bullet' | 'numbered';

export interface ReadOnlyTextSettings {
  text: string;
  html?: string;
  fontSize: TextDisplaySize;
  isBold: boolean;
  isItalic: boolean;
  displayStyle: TextDisplayStyle;
}

export type ContentBlockVariant = 'default' | 'info' | 'warning' | 'success';

export interface ContentBlockStep {
  id: string;
  title: string;
  html?: string;
  text?: string;
  imageUrl?: string;
}

export interface ContentBlockSettings {
  title?: string;
  html?: string;
  text?: string;
  variant: ContentBlockVariant;
  imageUrl?: string;
  stepsEnabled: boolean;
  steps: ContentBlockStep[];
}

export type ImageDisplaySize = 'sm' | 'md' | 'full';
export type ImageAlignment = 'left' | 'center' | 'right';

export interface ImageContentSettings {
  imageUrl: string;
  caption?: string;
  altText?: string;
  size: ImageDisplaySize;
  alignment: ImageAlignment;
  allowZoom?: boolean;
}

export interface CopySnippetSettings {
  title?: string;
  content: string;
  buttonLabel?: string;
  helperText?: string;
  monospace?: boolean;
}

export interface FileAttachmentItem {
  id?: string;
  fileName: string;
  fileUrl: string;
  fileSize?: number;
  contentType?: string;
}

export interface FileAttachmentSettings {
  title?: string;
  description?: string;
  fileName: string;
  fileUrl: string;
  fileSize?: number;
  contentType?: string;
  files?: FileAttachmentItem[];
  buttonLabel?: string;
}

export type VideoAspectRatio = '16:9' | '9:16' | '4:3';

export interface VideoEmbedSettings {
  title?: string;
  caption?: string;
  videoUrl: string;
  aspectRatio: VideoAspectRatio;
}

export type LinkCardIconKind =
  | 'link'
  | 'whatsapp'
  | 'drive'
  | 'document'
  | 'video'
  | 'globe';

export interface LinkCardSettings {
  title: string;
  description?: string;
  url: string;
  buttonLabel?: string;
  iconKind?: LinkCardIconKind;
}

export interface SectionSettings {
  collapsible: boolean;
  defaultOpen: boolean;
  showDivider?: boolean;
}

export type PageBreakMode = 'pagination' | 'stage';
export type StageGateCondition = 'none' | 'submitted' | 'approved';

export interface PageBreakSettings {
  mode: PageBreakMode;
  stageId?: string;
  gateCondition?: StageGateCondition;
  allowSkipNextTime?: boolean;
  approvementEnabled?: boolean;
  approvementRoles?: ApprovementRole[];
  openAt?: string | null;
  closeAt?: string | null;
  nextButtonLabel?: string;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
  bannerUrl?: string;
}

export interface FirstPageSettings {
  title?: string;
  description?: string;
  mode?: PageBreakMode;
  gateCondition?: StageGateCondition;
  allowSkipNextTime?: boolean;
  approvementEnabled?: boolean;
  approvementRoles?: ApprovementRole[];
  openAt?: string | null;
  closeAt?: string | null;
  nextButtonLabel?: string;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
}

export interface ChoiceSettings {
  allowMultiple: boolean;
  options: string[];
  allowOther?: boolean;
}

export interface UploadSettings {
  acceptedTypes: UploadFileCategory[];
  maxSizeMB: number;
  isSensitive?: boolean;
  allowMultiple?: boolean;
  maxFiles?: number;
}

export type NumberMode = 'number' | 'currency';

export interface NumberQuestionSettings {
  mode: NumberMode;
  min?: number | null;
  max?: number | null;
  allowDecimal?: boolean;
  unit?: string;
}

export interface DateQuestionSettings {
  includeTime: boolean;
}

export type MetricsFieldType = 'text' | 'number' | 'currency';

export interface MetricsRowField {
  id: string;
  label: string;
  type: MetricsFieldType;
  unit?: string;
  required?: boolean;
}

export interface MetricsRowSettings {
  fields: MetricsRowField[];
}

export interface ConsentQuestionSettings {
  statement: string;
  checkboxLabel: string;
}

export interface WhatsAppQuestionSettings {
  defaultCountryCode?: string;
}

export interface TeamChoiceOption {
  connectionId: string;
  memberId: string;
  teamName: string;
}

export interface TeamChoiceSettings {
  teams: TeamChoiceOption[];
  allowOther?: boolean;
}

export interface FormQuestion {
  id: string;
  type: QuestionType;
  title: string;
  description: string;
  required: boolean;
  order: number;
  choiceSettings?: ChoiceSettings;
  uploadSettings?: UploadSettings;
  numberSettings?: NumberQuestionSettings;
  dateSettings?: DateQuestionSettings;
  metricsSettings?: MetricsRowSettings;
  consentSettings?: ConsentQuestionSettings;
  whatsappSettings?: WhatsAppQuestionSettings;
  teamChoiceSettings?: TeamChoiceSettings;
  socialMediaSettings?: SocialMediaQuestionSettings;
  readOnlyTextSettings?: ReadOnlyTextSettings;
  contentBlockSettings?: ContentBlockSettings;
  imageSettings?: ImageContentSettings;
  copySnippetSettings?: CopySnippetSettings;
  fileAttachmentSettings?: FileAttachmentSettings;
  videoEmbedSettings?: VideoEmbedSettings;
  linkCardSettings?: LinkCardSettings;
  sectionSettings?: SectionSettings;
  pageBreakSettings?: PageBreakSettings;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type TakeItemSelectionMode = 'single' | 'custom' | 'unlimited';

export type ApprovementRole = 'owner' | 'partner' | 'client';
export type ApprovalStatus = 'pending' | 'approved' | 'revision' | 'rejected';

export type CustomConditionTone =
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'red'
  | 'violet'
  | 'teal'
  | 'rose'
  | 'slate';

export interface CustomConditionDefinition {
  id: string;
  label: string;
  tone: CustomConditionTone;
  description?: string;
}

export interface FormSummary {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  status: FormStatus;
  isArchived?: boolean;
  archivedAt?: Timestamp | null;
  currentVersion: number;
  responseCount: number;
  responseLimit?: number | null;
  perUserResponseLimit?: number | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  publishedAt?: Timestamp;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
  takeItemRequired?: boolean;
  takeItemSelectionMode?: TakeItemSelectionMode;
  takeItemMaxCount?: number;
  batchGroupId?: string | null;
  batchNumber?: number | null;
  submissionOpenAt?: Timestamp | null;
  submissionCloseAt?: Timestamp | null;
  approvementEnabled?: boolean;
  approvementRoles?: ApprovementRole[];
  customConditions?: CustomConditionDefinition[];
  submissionTargetEnabled?: boolean;
  submissionTargetDescription?: string;
  submissionTargetDeadlineEnabled?: boolean;
  submissionTargetDeadlineMode?: SubmissionTargetDeadlineMode;
  submissionTargetFixedDeadlineAt?: Timestamp | null;
  hasSensitiveVaultPassword?: boolean;
  sensitiveVaultUpdatedAt?: Timestamp | null;
  bannerUrl?: string;
  firstPageSettings?: FirstPageSettings | null;
  stageCount?: number;
  hasStageApprovement?: boolean;
}

export type SubmissionTargetDeadlineMode = 'respondent' | 'owner';

export type SubmissionTargetStatus =
  | 'in_progress'
  | 'completed'
  | 'overdue'
  | 'completed_late'
  | 'cancelled';

export interface SubmissionTargetHistoryEntry {
  at: string;
  action: 'created' | 'updated' | 'overdue' | 'completed' | 'completed_late' | 'cancelled';
  targetQuantity?: number;
  deadlineAt?: string | null;
  note?: string;
}

export interface SubmissionTargetRecord {
  id: string;
  formId: string;
  formTitle?: string;
  formOwnerId?: string;
  formOwnerName?: string;
  formStatus?: FormStatus;
  formIsArchived?: boolean;
  submissionTargetDeadlineEnabled?: boolean;
  submissionTargetDeadlineMode?: SubmissionTargetDeadlineMode;
  submissionTargetFixedDeadlineAt?: Timestamp | null;
  userId: string;
  userName: string;
  targetQuantity: number;
  completedQuantity: number;
  remainingQuantity: number;
  progressPercent: number;
  deadlineAt: Timestamp | null;
  status: SubmissionTargetStatus;
  wasEverOverdue: boolean;
  history: SubmissionTargetHistoryEntry[];
  completedAt: Timestamp | null;
  cancelledAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BatchGroupItem {
  formId: string;
  batchNumber: number;
  status?: FormStatus;
  title?: string;
}

export interface BatchGroup {
  groupId: string;
  ownerId: string;
  title: string;
  items: BatchGroupItem[];
  updatedAt?: Timestamp;
}

export interface UploadedFileAnswer {
  fileName: string;
  fileSize: number;
  contentType: string;
  storagePath: string;
  downloadURL: string;
  isSensitive?: boolean;
  locked?: boolean;
  storageProvider?: 'cloudinary' | 'r2' | 'vault';
}

export interface TeamChoiceAnswer {
  connectionId: string;
  memberId: string;
  teamName: string;
}

export interface MetricsRowAnswer {
  kind: 'metrics_row';
  values: Record<string, string | number>;
}

export interface ConsentAnswer {
  kind: 'consent';
  agreed: boolean;
  agreedAt?: string;
}

export type QuestionAnswerValue =
  | string
  | number
  | string[]
  | UploadedFileAnswer
  | UploadedFileAnswer[]
  | TeamChoiceAnswer
  | MetricsRowAnswer
  | ConsentAnswer
  | SocialMediaAnswer;

export interface QuestionSnapshot {
  id: string;
  title: string;
  type: QuestionType;
  order: number;
}

export interface SubmissionStageState {
  stageId: string;
  stageIndex: number;
  stageTitle: string;
  status: 'submitted';
  submittedAt: string;
  questionSnapshots?: QuestionSnapshot[];
  approvementEnabled?: boolean;
  approvalStatus: ApprovalStatus;
  approvalNote?: string;
  approvalByRole?: ApprovementRole | null;
  approvalByUid?: string | null;
  approvalByName?: string | null;
  approvalUpdatedAt?: string | null;
  revisionSubmittedAt?: string | null;
}

export interface SubmissionSummary {
  id: string;
  formId: string;
  formTitle: string;
  formOwnerId: string;
  formOwnerName: string;
  formVersion: number;
  userId: string;
  userName: string;
  submittedAt: Timestamp;
  approvementEnabled?: boolean;
  approvalStatus?: ApprovalStatus;
  approvalNote?: string;
  approvalByRole?: ApprovementRole | null;
  approvalByUid?: string | null;
  approvalByName?: string | null;
  approvalUpdatedAt?: Timestamp | null;
  revisionSubmittedAt?: Timestamp | null;
  customConditionId?: string | null;
  customConditionLabel?: string | null;
  customConditionTone?: CustomConditionTone | null;
  customConditionNote?: string;
  customConditionUpdatedAt?: Timestamp | null;
  customConditionUpdatedByName?: string | null;
  submissionTargetId?: string | null;
  stageStates?: Record<string, SubmissionStageState>;
}

export type TakeItemStatus = 'available' | 'reserved' | 'claimed';

export interface TakeItemList {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  listMode: 'exclusive' | 'multi_claim';
  reservationDurationMinutes: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TakeItemClaim {
  userId: string;
  userName: string;
  quantity: number;
  claimedAt: string;
}

export interface TakeItem {
  id: string;
  listId: string;
  label: string;
  status: TakeItemStatus;
  takenBy: string | null;
  takenByName: string | null;
  takenUntil: Timestamp | null;
  submissionId: string | null;
  claimedAt: Timestamp | null;
  totalStock: number | null;
  maxPerUser: number | null;
  claims?: TakeItemClaim[];
  order: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClaimedTakeItem {
  listId: string;
  listTitle: string;
  itemId: string;
  label: string;
}

export interface SubmissionRecord extends SubmissionSummary {
  answers: Record<string, QuestionAnswerValue>;
  questionSnapshots: QuestionSnapshot[];
  takeItemListId?: string | null;
  takeItems?: ClaimedTakeItem[];
  takeSlots?: unknown[];
}

export interface FormTemplateQuestionSnapshot {
  type: QuestionType;
  title: string;
  description: string;
  required: boolean;
  order: number;
  choiceSettings?: ChoiceSettings;
  uploadSettings?: UploadSettings;
  numberSettings?: NumberQuestionSettings;
  dateSettings?: DateQuestionSettings;
  metricsSettings?: MetricsRowSettings;
  consentSettings?: ConsentQuestionSettings;
  whatsappSettings?: WhatsAppQuestionSettings;
  teamChoiceSettings?: TeamChoiceSettings;
  socialMediaSettings?: SocialMediaQuestionSettings;
  readOnlyTextSettings?: ReadOnlyTextSettings;
  contentBlockSettings?: ContentBlockSettings;
  imageSettings?: ImageContentSettings;
  copySnippetSettings?: CopySnippetSettings;
  fileAttachmentSettings?: FileAttachmentSettings;
  videoEmbedSettings?: VideoEmbedSettings;
  linkCardSettings?: LinkCardSettings;
  sectionSettings?: SectionSettings;
  pageBreakSettings?: PageBreakSettings;
}

export interface FormTemplateSettingsSnapshot {
  responseLimit?: number | null;
  perUserResponseLimit?: number | null;
  takeItemListId?: string | null;
  takeItemListTitle?: string | null;
  fee?: number;
  submissionOpenAt?: string | null;
  submissionCloseAt?: string | null;
  approvementEnabled?: boolean;
  approvementRoles?: ApprovementRole[];
  submissionTargetEnabled?: boolean;
  submissionTargetDescription?: string;
  submissionTargetDeadlineEnabled?: boolean;
  submissionTargetDeadlineMode?: SubmissionTargetDeadlineMode;
  submissionTargetFixedDeadlineAt?: string | null;
  bannerUrl?: string;
  firstPageSettings?: FirstPageSettings | null;
}

export interface FormTemplateSummary {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  sourceFormId?: string | null;
  sourceFormStatus?: string | null;
  questionCount: number;
  usageCount: number;
  settings: FormTemplateSettingsSnapshot;
  questions: FormTemplateQuestionSnapshot[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SharedFormRecord {
  id: string;
  formId: string;
  formTitle: string;
  formDescription: string;
  formOwnerId?: string;
  ownerId: string;
  ownerName: string;
  recipientId: string;
  recipientName: string;
  connectionId: string | null;
  mySubmissionCount?: number;
  createdAt?: Timestamp;
}

