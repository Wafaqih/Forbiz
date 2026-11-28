import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';
import type { SocialMediaQuestionSettings, SocialMediaAnswer } from '@/src/types/socialMedia';

export type FormStatus = 'Draft' | 'Published' | 'Closed';

export type QuestionType =
  | 'short_text'
  | 'long_text'
  | 'choice'
  | 'upload_file'
  | 'choice_team'
  | 'social_media';

export type UploadFileCategory =
  | 'any'
  | 'image'
  | 'pdf'
  | 'document'
  | 'spreadsheet';

export interface ChoiceSettings {
  allowMultiple: boolean;
  options: string[];
  allowOther?: boolean;
}

export interface UploadSettings {
  acceptedTypes: UploadFileCategory[];
  maxSizeMB: number;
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
  teamChoiceSettings?: TeamChoiceSettings;
  socialMediaSettings?: SocialMediaQuestionSettings;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type TakeItemSelectionMode = 'single' | 'custom' | 'unlimited';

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
}

export interface TeamChoiceAnswer {
  connectionId: string;
  memberId: string;
  teamName: string;
}

export type QuestionAnswerValue =
  | string
  | string[]
  | UploadedFileAnswer
  | TeamChoiceAnswer
  | SocialMediaAnswer;

export interface QuestionSnapshot {
  id: string;
  title: string;
  type: QuestionType;
  order: number;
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
}

export type TakeItemStatus = 'available' | 'reserved' | 'claimed';

export interface TakeItemList {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  reservationDurationMinutes: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
