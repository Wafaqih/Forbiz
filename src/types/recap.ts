import type { CompatTimestamp as Timestamp } from '@/src/types/timestamp';

import type { ApprovalStatus, ApprovementRole } from '@/src/types/form';

export type RecapApprovalFilter =
  | 'all'
  | 'approved'
  | 'not_rejected'
  | 'pending'
  | 'revision'
  | 'rejected';

export interface RecapSubmissionItem {
  submissionId: string;
  formId: string;
  formTitle: string;
  userId: string;
  userName: string;
  submittedAt: Timestamp | any;
  answers: Record<string, any>;
  approvalStatus?: ApprovalStatus;
  approvalNote?: string;
  approvalByRole?: ApprovementRole | null;
  approvalByName?: string | null;
  questionSnapshots?: Array<{
    id: string;
    title: string;
    type: string;
    order: number;
  }>;
  takeItems?: Array<{
    listId: string;
    listTitle: string;
    itemId: string;
    label: string;
  }>;
}

export interface RecapSummaryRow {
  key: string;
  label: string;
  count: number;
  isEmpty?: boolean;
}

export interface RecapFeeConfig {
  baseFee?: number;
  baseFeeLocked?: boolean;
  defaultFee: number;
  rowFees: Record<string, number>;
  groupBy?: string;
  rowCounts?: Record<string, number>;
  rowUserIds?: Record<string, string>;
  feesByGroup?: Record<string, Record<string, number>>;
  lockedRowsByGroup?: Record<string, string[]>;
  rowCountsByGroup?: Record<string, Record<string, number>>;
  rowUserIdsByGroup?: Record<string, Record<string, string>>;
  partnerSubmitted?: boolean;
}

export type RecapPaymentStatus =
  | 'unpaid'
  | 'paid'
  | 'hold'
  | 'issue'
  | 'cancelled';

export interface RecapPaymentStatusEntry {
  status: RecapPaymentStatus;
  note?: string;
  updatedAtMs?: number;
}

export type RecapBasis = 'responses' | 'quota';

export interface RecapRecord {
  id: string;
  ownerId: string;
  ownerName?: string;
  title: string;
  selectedFormIds: string[];
  summaryData: {
    recapBasis?: RecapBasis;
    hasApprovement?: boolean;
    approvalFilter?: RecapApprovalFilter;
    totalForms: number;
    totalSubmissions: number;
    totalQuota?: number;
    submissionsByForm: Record<
      string,
      { formTitle: string; count: number; quota?: number | null }
    >;
    submissions: RecapSubmissionItem[];
  };
  feeConfig?: RecapFeeConfig;
  paymentStatuses?: Record<string, RecapPaymentStatusEntry>;
  isCompleted?: boolean;
  completedAt?: Timestamp | any;
  inFinance?: boolean;
  inFinanceAt?: Timestamp | any;
  createdAt: Timestamp | any;
  updatedAt?: Timestamp | any;
}

export type RecapShareStatus = 'pending' | 'accepted' | 'declined';

export interface RecapShareRecord {
  id: string;
  shareId: string;
  recapId: string;
  recapTitle: string;
  ownerId: string;
  ownerName: string;
  partnerId: string;
  partnerName: string;
  connectionId: string;
  totalForms: number;
  totalSubmissions: number;
  recapCreatedAt?: Timestamp | any;
  status: RecapShareStatus;
  feeConfig?: RecapFeeConfig;
  paymentStatuses?: Record<string, RecapPaymentStatusEntry>;
  isCompleted?: boolean;
  completedAt?: Timestamp | any;
  inFinance?: boolean;
  inFinanceAt?: Timestamp | any;
  createdAt: Timestamp | any;
  updatedAt: Timestamp | any;
}

export interface PartnerOption {
  partnerId: string;
  partnerName: string;
  partnerEmail: string;
  connectionId: string;
}

export type PersonalPaymentCategory =
  | 'bonus'
  | 'reward'
  | 'compensation'
  | 'reimbursement'
  | 'other';

export type PersonalPaymentMode = 'single' | 'bulk';

export type PersonalPaymentRecipientType = 'member' | 'partner' | 'other';

export interface PersonalPaymentRecipient {
  id: string;
  recipientUid: string | null;
  recipientName: string;
  relationType: PersonalPaymentRecipientType;
  teamName?: string;
  amount: number;
  status: RecapPaymentStatus;
  note?: string;
  paidAtMs?: number | null;
  updatedAtMs?: number;
}

export interface PersonalPaymentRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  category: PersonalPaymentCategory;
  note: string;
  paymentMode: PersonalPaymentMode;
  recipients: PersonalPaymentRecipient[];
  isCompleted: boolean;
  completedAt?: Timestamp | any;
  createdAt: Timestamp | any;
  updatedAt?: Timestamp | any;
}

export interface EarningsLedgerItem {
  id: string;
  role: 'owner' | 'partner' | 'personal';
  sourceId: string;
  sourceTitle: string;
  ownerName?: string;
  amount: number;
  isRecapDeleted: boolean;
  updatedAt: Timestamp | any;
}

export interface EarningsSummaryResponse {
  totalEarnings: number;
  items: EarningsLedgerItem[];
}
