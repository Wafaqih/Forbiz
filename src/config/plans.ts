export type PlanTier = 'starter' | 'pic' | 'creator' | 'agency';

export type PaidPlanTier = 'pic' | 'creator' | 'agency';

export const PLAN_TIER_RANK: Record<PlanTier, number> = {
  starter: 0,
  pic: 1,
  creator: 2,
  agency: 3,
};

export interface PlanLimits {
  maxFormsTotal: number | null;
  maxResponsesPerForm: number;
  maxTakeItemLists: number | null;
  maxItemsPerTakeList: number;
  allowTakeItemImport: boolean;
  maxBatchesPerGroup: number;
  maxUploadSizeMB: number;
  allowLiveSheetShare: boolean;
  maxMembers: number | null;
  maxPartners: number | null;
  maxRecaps: number | null;
  maxFormsPerRecap: number;
  pdfWatermark: boolean;
}

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  tagline: string;
  durationDays: number | null;
  promoPriceIdr: number;
  normalPriceIdr: number | null;
  limits: PlanLimits;
  highlights: string[];
}

export const PLAN_DEFINITIONS: Record<PlanTier, PlanDefinition> = {
  starter: {
    tier: 'starter',
    name: 'Starter',
    tagline: 'Gratis untuk responden, anggota, partner, dan uji coba awal.',
    durationDays: null,
    promoPriceIdr: 0,
    normalPriceIdr: null,
    limits: {
      maxFormsTotal: 2,
      maxResponsesPerForm: 100,
      maxTakeItemLists: 1,
      maxItemsPerTakeList: 50,
      allowTakeItemImport: false,
      maxBatchesPerGroup: 0,
      maxUploadSizeMB: 2,
      allowLiveSheetShare: false,
      maxMembers: 10,
      maxPartners: 0,
      maxRecaps: 0,
      maxFormsPerRecap: 0,
      pdfWatermark: true,
    },
    highlights: [
      '2 formulir percobaan (total)',
      'Maks. 100 respons per formulir',
      '1 daftar item (maks. 50 item)',
      'Upload file maks. 2 MB per file',
      'Maks. 10 Anggota (Tidak dapat mengundang partner)',
    ],
  },
  pic: {
    tier: 'pic',
    name: 'PIC Pass',
    tagline: 'Pass 30 hari tanpa auto-debit untuk PIC acara & koordinasi tim.',
    durationDays: 30,
    promoPriceIdr: 4900,
    normalPriceIdr: 19000,
    limits: {
      maxFormsTotal: 10,
      maxResponsesPerForm: 500,
      maxTakeItemLists: 5,
      maxItemsPerTakeList: 150,
      allowTakeItemImport: true,
      maxBatchesPerGroup: 3,
      maxUploadSizeMB: 5,
      allowLiveSheetShare: true,
      maxMembers: 150,
      maxPartners: 5,
      maxRecaps: 3,
      maxFormsPerRecap: 5,
      pdfWatermark: true,
    },
    highlights: [
      'Maks. 10 formulir & 500 respons/form',
      '5 daftar item (150 item/daftar) + Import Spreadsheet',
      'Duplikasi hingga 3 sheet per grup',
      'Upload file hingga 5 MB + Share Live Sheet',
      'Hingga 150 Anggota & 5 Partner/Tim',
      'Maks. 3 Rekap (hingga 5 form/rekap) & Fee',
    ],
  },
  creator: {
    tier: 'creator',
    name: 'Kreator Pass',
    tagline: 'Pass 30 hari tanpa auto-debit untuk koordinator proyek.',
    durationDays: 30,
    promoPriceIdr: 15000,
    normalPriceIdr: 49000,
    limits: {
      maxFormsTotal: 50,
      maxResponsesPerForm: 5000,
      maxTakeItemLists: 20,
      maxItemsPerTakeList: 500,
      allowTakeItemImport: true,
      maxBatchesPerGroup: 15,
      maxUploadSizeMB: 10,
      allowLiveSheetShare: true,
      maxMembers: 500,
      maxPartners: 50,
      maxRecaps: 10,
      maxFormsPerRecap: 15,
      pdfWatermark: true,
    },
    highlights: [
      'Maks. 50 formulir & 5.000 respons/form',
      '20 daftar item (500 item/daftar) + Import Spreadsheet',
      'Duplikasi hingga 15 sheet per grup',
      'Upload file hingga 10 MB + Share Live Sheet',
      'Hingga 500 Anggota & 50 Partner/Tim',
      'Maks. 10 Rekap (hingga 15 form/rekap) & Fee',
    ],
  },
  agency: {
    tier: 'agency',
    name: 'Agensi Pass',
    tagline: 'Pass 30 hari tanpa auto-debit untuk vendor & tim skala besar.',
    durationDays: 30,
    promoPriceIdr: 39000,
    normalPriceIdr: 129000,
    limits: {
      maxFormsTotal: null,
      maxResponsesPerForm: 100000,
      maxTakeItemLists: null,
      maxItemsPerTakeList: 5000,
      allowTakeItemImport: true,
      maxBatchesPerGroup: 50,
      maxUploadSizeMB: 25,
      allowLiveSheetShare: true,
      maxMembers: null,
      maxPartners: null,
      maxRecaps: null,
      maxFormsPerRecap: 50,
      pdfWatermark: false,
    },
    highlights: [
      'Unlimited formulir & hingga 100.000 respons/form',
      'Unlimited daftar item & hingga 50 sheet per grup',
      'Upload file penuh hingga 25 MB + Share Live Sheet',
      'Unlimited Anggota & Unlimited Partner/Tim',
      'Unlimited Rekap (hingga 50 form/rekap) & PDF tanpa watermark',
    ],
  },
};

export function getNextUpgradeTier(effectiveTier: PlanTier): PaidPlanTier {
  if (effectiveTier === 'starter') return 'pic';
  if (effectiveTier === 'pic') return 'creator';
  return 'agency';
}

export function resolveEffectiveTier(
  planTier: PlanTier,
  planExpiresAtMs: number | null,
  nowMs = Date.now(),
  isPermanentAgency = false,
): {
  effectiveTier: PlanTier;
  isActivePass: boolean;
  isExpired: boolean;
  isPermanent: boolean;
} {
  if (isPermanentAgency) {
    return {
      effectiveTier: 'agency',
      isActivePass: true,
      isExpired: false,
      isPermanent: true,
    };
  }

  if (planTier === 'starter') {
    return {
      effectiveTier: 'starter',
      isActivePass: false,
      isExpired: false,
      isPermanent: false,
    };
  }

  if (planExpiresAtMs !== null && planExpiresAtMs > nowMs) {
    return {
      effectiveTier: planTier,
      isActivePass: true,
      isExpired: false,
      isPermanent: false,
    };
  }

  return {
    effectiveTier: 'starter',
    isActivePass: false,
    isExpired: true,
    isPermanent: false,
  };
}

export function formatIdrCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
