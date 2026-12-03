export type DashboardPerformanceContext = 'managed' | 'assigned';

export interface DashboardTargetSummary {
  totalTargets: number;
  inProgress: number;
  completed: number;
  completedLate: number;
  overdue: number;
  totalQuantity: number;
  completedQuantity: number;
  quantityPercent: number;
}

export interface DashboardRoleSummary {
  formsTotal: number;
  formsPublished: number;
  formsDraft: number;
  formsClosed: number;
  submissionsTotal: number;
  completedCount: number;
  pendingReviewCount: number;
  revisionCount: number;
  rejectedCount: number;
  completionRatePercent: number;
  avgReviewMinutes: number | null;
  targets: DashboardTargetSummary;
}

export interface DashboardPerformanceSummary {
  includeArchived: boolean;
  archivedFormsCount: number;
  generatedAt: string;
  managed: DashboardRoleSummary;
  assigned: DashboardRoleSummary;
}
