export type PlanTier = 'starter' | 'pic' | 'creator' | 'agency';

export type PaidPlanTier = 'pic' | 'creator' | 'agency';

export const PLAN_TIER_RANK: Record<PlanTier, number> = {
  starter: 0,
  pic: 1,
  creator: 2,
  agency: 3,
};

export const PREMIUM_COMPONENT_TYPES = [
  'metrics_row',
  'whatsapp',
  'social_media',
  'content_block',
  'copy_snippet',
  'file_attachment',
  'video_embed',
  'page_break',
] as const;

export type PremiumComponentType = (typeof PREMIUM_COMPONENT_TYPES)[number];

export const PREMIUM_COMPONENT_LABELS: Record<PremiumComponentType, string> = {
  metrics_row: 'Baris Metrik',
  whatsapp: 'WhatsApp',
  social_media: 'Media Sosial',
  content_block: 'Content Block',
  copy_snippet: 'Teks Salin Cepat',
  file_attachment: 'File Unduhan',
  video_embed: 'Video / Media',
  page_break: 'Halaman Baru',
};

export function isPremiumComponentType(
  value: string,
): value is PremiumComponentType {
  return (PREMIUM_COMPONENT_TYPES as readonly string[]).includes(value);
}

export type PdfWatermarkStyle = 'diagonal' | 'footer';

export interface PdfWatermarkConfig {
  enabled: boolean;
  text: string;
  logoUrl: string;
  style: PdfWatermarkStyle;
}

export const DEFAULT_PDF_WATERMARK_CONFIG: PdfWatermarkConfig = {
  enabled: false,
  text: '',
  logoUrl: '',
  style: 'diagonal',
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
  allowCustomPdfWatermark: boolean;
  allowSensitiveVault: boolean;
  allowPaymentProofs: boolean;
  maxPaymentProofsGeneral: number | null;
  maxPaymentProofsPerRow: number | null;
  maxPageBreaksPerForm: number | null;
  unlockedPremiumComponents: PremiumComponentType[];
}

export function isComponentUnlockedByLimits(
  type: string,
  limits: PlanLimits,
): boolean {
  if (!isPremiumComponentType(type)) return true;
  if (limits.unlockedPremiumComponents.includes(type)) return true;
  if (
    type === 'page_break' &&
    (limits.maxPageBreaksPerForm === null || limits.maxPageBreaksPerForm > 0)
  ) {
    return true;
  }
  return false;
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
      maxFormsTotal: 3,
      maxResponsesPerForm: 50,
      maxTakeItemLists: 1,
      maxItemsPerTakeList: 50,
      allowTakeItemImport: false,
      maxBatchesPerGroup: 0,
      maxUploadSizeMB: 2,
      allowLiveSheetShare: false,
      maxMembers: 10,
      maxPartners: 2,
      maxRecaps: 0,
      maxFormsPerRecap: 0,
      pdfWatermark: true,
      allowCustomPdfWatermark: false,
      allowSensitiveVault: false,
      allowPaymentProofs: false,
      maxPaymentProofsGeneral: 0,
      maxPaymentProofsPerRow: 0,
      maxPageBreaksPerForm: 0,
      unlockedPremiumComponents: [],
    },
    highlights: [
      '3 formulir gratis setiap bulan',
      'Maks. 50 respons per formulir',
      '1 daftar item (maks. 50 item)',
      'Upload file maks. 2 MB per file',
      'Undang hingga 10 Anggota & 2 Partner',
    ],
  },
  pic: {
    tier: 'pic',
    name: 'Plus',
    tagline: 'Paket 30 hari tanpa auto-debit untuk kebutuhan tim kecil & operasional.',
    durationDays: 30,
    promoPriceIdr: 7500,
    normalPriceIdr: 17500,
    limits: {
      maxFormsTotal: 10,
      maxResponsesPerForm: 350,
      maxTakeItemLists: 5,
      maxItemsPerTakeList: 150,
      allowTakeItemImport: true,
      maxBatchesPerGroup: 3,
      maxUploadSizeMB: 5,
      allowLiveSheetShare: true,
      maxMembers: 150,
      maxPartners: 5,
      maxRecaps: 5,
      maxFormsPerRecap: 5,
      pdfWatermark: true,
      allowCustomPdfWatermark: false,
      allowSensitiveVault: false,
      allowPaymentProofs: true,
      maxPaymentProofsGeneral: 5,
      maxPaymentProofsPerRow: 2,
      maxPageBreaksPerForm: 2,
      unlockedPremiumComponents: [...PREMIUM_COMPONENT_TYPES],
    },
    highlights: [
      'Semua komponen formulir premium terbuka',
      'Maks. 10 formulir & 350 respons/form',
      '5 daftar item (150 item/daftar) + Import Spreadsheet',
      'Hingga 2 Halaman Baru (3 halaman/form) & 3 sheet/grup',
      'Upload file hingga 5 MB + Share Live Sheet',
      'Hingga 150 Anggota, 5 Partner & 5 Rekap (5 form/rekap)',
      'Bukti Pembayaran (maks. 5 umum & 2/penerima)',
    ],
  },
  creator: {
    tier: 'creator',
    name: 'Pro',
    tagline: 'Paket 30 hari tanpa auto-debit untuk proyek menengah & fitur profesional.',
    durationDays: 30,
    promoPriceIdr: 19500,
    normalPriceIdr: 37500,
    limits: {
      maxFormsTotal: 65,
      maxResponsesPerForm: 1000,
      maxTakeItemLists: 20,
      maxItemsPerTakeList: 500,
      allowTakeItemImport: true,
      maxBatchesPerGroup: 10,
      maxUploadSizeMB: 10,
      allowLiveSheetShare: true,
      maxMembers: 500,
      maxPartners: 50,
      maxRecaps: 10,
      maxFormsPerRecap: 15,
      pdfWatermark: true,
      allowCustomPdfWatermark: true,
      allowSensitiveVault: true,
      allowPaymentProofs: true,
      maxPaymentProofsGeneral: 15,
      maxPaymentProofsPerRow: 5,
      maxPageBreaksPerForm: 5,
      unlockedPremiumComponents: [...PREMIUM_COMPONENT_TYPES],
    },
    highlights: [
      'Semua komponen formulir premium terbuka',
      'Maks. 65 formulir & 1.000 respons/form',
      '20 daftar item (500 item/daftar) + Import Spreadsheet',
      'Duplikasi hingga 10 sheet/grup & maks. 5 Halaman Baru',
      'Brankas Sensitif aktif + Upload file hingga 10 MB',
      'Hingga 500 Anggota, 50 Partner & 10 Rekap (15 form/rekap)',
      'Bukti Pembayaran (maks. 15 umum & 5/penerima)',
    ],
  },
  agency: {
    tier: 'agency',
    name: 'Business',
    tagline: 'Paket 30 hari tanpa auto-debit untuk organisasi & tim skala besar.',
    durationDays: 30,
    promoPriceIdr: 39000,
    normalPriceIdr: 87500,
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
      allowCustomPdfWatermark: true,
      allowSensitiveVault: true,
      allowPaymentProofs: true,
      maxPaymentProofsGeneral: null,
      maxPaymentProofsPerRow: null,
      maxPageBreaksPerForm: null,
      unlockedPremiumComponents: [...PREMIUM_COMPONENT_TYPES],
    },
    highlights: [
      'Semua komponen formulir premium terbuka',
      'Unlimited formulir & hingga 100.000 respons/form',
      'Unlimited daftar item, Halaman Baru & 50 sheet/grup',
      'Brankas Sensitif aktif + Upload file hingga 25 MB',
      'Unlimited Anggota, Partner & Rekap + PDF bersih',
      'Bukti Pembayaran unlimited (umum & per penerima)',
    ],
  },
};

export function getNextUpgradeTier(effectiveTier: PlanTier): PaidPlanTier {
  if (effectiveTier === 'starter') return 'pic';
  if (effectiveTier === 'pic') return 'creator';
  return 'agency';
}

export type PassDurationDays = 30 | 90 | 180;

export interface PassDurationOption {
  days: PassDurationDays;
  label: string;
  discountLabel: string | null;
}

export const PASS_DURATION_OPTIONS: PassDurationOption[] = [
  { days: 30, label: '30 Hari', discountLabel: null },
  { days: 90, label: '90 Hari', discountLabel: 'Hemat 15%' },
  { days: 180, label: '180 Hari', discountLabel: 'Hemat 25%' },
];

export const PASS_DURATION_PRICES_IDR: Record<
  PaidPlanTier,
  Record<PassDurationDays, number>
> = {
  pic: {
    30: 17500,
    90: 44500,
    180: 79000,
  },
  creator: {
    30: 37500,
    90: 95500,
    180: 169000,
  },
  agency: {
    30: 87500,
    90: 223000,
    180: 394000,
  },
};

export function isValidPassDurationDays(value: unknown): value is PassDurationDays {
  return value === 30 || value === 90 || value === 180;
}

export function getPlanDurationPrice(
  tier: PaidPlanTier,
  durationDays: PassDurationDays,
  isFirstTimeBuyer = false,
): number {
  if (isFirstTimeBuyer && durationDays === 30) {
    return PLAN_DEFINITIONS[tier].promoPriceIdr;
  }
  return PASS_DURATION_PRICES_IDR[tier][durationDays];
}

export function getPlanDurationBaselinePrice(
  tier: PaidPlanTier,
  durationDays: PassDurationDays,
  isFirstTimeBuyer = false,
): number | null {
  const normalMonthly = PASS_DURATION_PRICES_IDR[tier][30];
  if (durationDays === 30) {
    return isFirstTimeBuyer ? normalMonthly : null;
  }
  const months = durationDays === 90 ? 3 : 6;
  return normalMonthly * months;
}

export type PaygItemId =
  | 'extra_forms_5'
  | 'extra_recaps_3'
  | 'extra_take_items_3'
  | 'extra_members_25'
  | 'extra_partners_3'
  | 'feature_multipage_30d'
  | 'feature_vault_30d'
  | 'clean_pdf_30d'
  | 'custom_pdf_logo_30d'
  | 'comp_metrics_row_30d'
  | 'comp_whatsapp_30d'
  | 'comp_social_media_30d'
  | 'comp_content_block_30d'
  | 'comp_copy_snippet_30d'
  | 'comp_file_attachment_30d'
  | 'comp_video_embed_30d';

export interface PaygItemDefinition {
  id: PaygItemId;
  name: string;
  description: string;
  priceIdr: number;
  durationDays: number | null;
  category: 'quota' | 'feature';
  componentType?: PremiumComponentType;
}

export const PAYG_ITEMS: Record<PaygItemId, PaygItemDefinition> = {
  extra_forms_5: {
    id: 'extra_forms_5',
    name: '+5 Kuota Formulir',
    description: 'Tambah 5 slot formulir permanen ke akun Anda.',
    priceIdr: 6000,
    durationDays: null,
    category: 'quota',
  },
  extra_recaps_3: {
    id: 'extra_recaps_3',
    name: '+3 Kuota Rekapitulasi',
    description: 'Tambah 3 slot rekap permanen (aktif meski di Starter).',
    priceIdr: 7500,
    durationDays: null,
    category: 'quota',
  },
  extra_take_items_3: {
    id: 'extra_take_items_3',
    name: '+3 Daftar Item',
    description: 'Tambah 3 slot daftar item permanen ke akun Anda.',
    priceIdr: 6000,
    durationDays: null,
    category: 'quota',
  },
  extra_members_25: {
    id: 'extra_members_25',
    name: '+10 Slot Anggota',
    description: 'Tambah 10 kapasitas anggota tim secara permanen.',
    priceIdr: 6000,
    durationDays: null,
    category: 'quota',
  },
  extra_partners_3: {
    id: 'extra_partners_3',
    name: '+3 Slot Partner',
    description: 'Tambah 3 slot partner/tim permanen tanpa perlu upgrade paket.',
    priceIdr: 7500,
    durationDays: null,
    category: 'quota',
  },
  feature_multipage_30d: {
    id: 'feature_multipage_30d',
    name: 'Komponen Halaman Baru',
    description: 'Aktifkan Halaman Baru & Submit Bertahap (hingga 10 halaman/form) selama 30 hari.',
    priceIdr: 8000,
    durationDays: 30,
    category: 'feature',
    componentType: 'page_break',
  },
  feature_vault_30d: {
    id: 'feature_vault_30d',
    name: 'Brankas Sensitif',
    description: 'Aktifkan enkripsi file sensitif dengan password brankas selama 30 hari.',
    priceIdr: 10000,
    durationDays: 30,
    category: 'feature',
  },
  clean_pdf_30d: {
    id: 'clean_pdf_30d',
    name: 'PDF Tanpa Watermark',
    description: 'Hilangkan footer watermark Forbuz saat ekspor PDF rekap dan pembayaran selama 30 hari.',
    priceIdr: 7500,
    durationDays: 30,
    category: 'feature',
  },
  custom_pdf_logo_30d: {
    id: 'custom_pdf_logo_30d',
    name: 'Custom Logo PDF',
    description: 'Pasang logo & watermark brand sendiri sekaligus tanpa footer Forbuz di setiap ekspor PDF selama 30 hari.',
    priceIdr: 12000,
    durationDays: 30,
    category: 'feature',
  },
  comp_metrics_row_30d: {
    id: 'comp_metrics_row_30d',
    name: 'Komponen Baris Metrik',
    description: 'Publikasikan formulir dengan kolom metrik angka & nominal selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'metrics_row',
  },
  comp_whatsapp_30d: {
    id: 'comp_whatsapp_30d',
    name: 'Komponen WhatsApp',
    description: 'Publikasikan formulir dengan input WhatsApp terformat otomatis selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'whatsapp',
  },
  comp_social_media_30d: {
    id: 'comp_social_media_30d',
    name: 'Komponen Media Sosial',
    description: 'Publikasikan formulir dengan input akun & tautan media sosial selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'social_media',
  },
  comp_content_block_30d: {
    id: 'comp_content_block_30d',
    name: 'Komponen Content Block',
    description: 'Publikasikan formulir dengan blok panduan & langkah visual selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'content_block',
  },
  comp_copy_snippet_30d: {
    id: 'comp_copy_snippet_30d',
    name: 'Komponen Teks Salin Cepat',
    description: 'Publikasikan formulir dengan blok teks siap salin satu klik selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'copy_snippet',
  },
  comp_file_attachment_30d: {
    id: 'comp_file_attachment_30d',
    name: 'Komponen File Unduhan',
    description: 'Publikasikan formulir dengan lampiran file brief untuk diunduh selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'file_attachment',
  },
  comp_video_embed_30d: {
    id: 'comp_video_embed_30d',
    name: 'Komponen Video / Media',
    description: 'Publikasikan formulir dengan sematan video panduan YouTube/TikTok selama 30 hari.',
    priceIdr: 5000,
    durationDays: 30,
    category: 'feature',
    componentType: 'video_embed',
  },
};

export const PAYG_ITEM_LIST: PaygItemDefinition[] = [
  PAYG_ITEMS.extra_forms_5,
  PAYG_ITEMS.extra_recaps_3,
  PAYG_ITEMS.extra_take_items_3,
  PAYG_ITEMS.extra_members_25,
  PAYG_ITEMS.extra_partners_3,
  PAYG_ITEMS.feature_multipage_30d,
  PAYG_ITEMS.feature_vault_30d,
  PAYG_ITEMS.clean_pdf_30d,
  PAYG_ITEMS.custom_pdf_logo_30d,
  PAYG_ITEMS.comp_metrics_row_30d,
  PAYG_ITEMS.comp_whatsapp_30d,
  PAYG_ITEMS.comp_social_media_30d,
  PAYG_ITEMS.comp_content_block_30d,
  PAYG_ITEMS.comp_copy_snippet_30d,
  PAYG_ITEMS.comp_file_attachment_30d,
  PAYG_ITEMS.comp_video_embed_30d,
];

export const PREMIUM_COMPONENT_TO_KETENGAN_ID: Record<
  PremiumComponentType,
  PaygItemId
> = {
  metrics_row: 'comp_metrics_row_30d',
  whatsapp: 'comp_whatsapp_30d',
  social_media: 'comp_social_media_30d',
  content_block: 'comp_content_block_30d',
  copy_snippet: 'comp_copy_snippet_30d',
  file_attachment: 'comp_file_attachment_30d',
  video_embed: 'comp_video_embed_30d',
  page_break: 'feature_multipage_30d',
};

export function isValidPaygItemId(value: unknown): value is PaygItemId {
  return typeof value === 'string' && value in PAYG_ITEMS;
}

export const CREDIT_VALIDITY_DAYS = 180;
export const REFERRAL_RECEIVER_DISCOUNT_PERCENT = 10;
export const REFERRAL_OWNER_REWARD_PERCENT = 15;
export const MIN_QRIS_PAYABLE_IDR = 5000;

export function computeReferralDiscountIdr(baseAmountIdr: number): number {
  if (baseAmountIdr <= MIN_QRIS_PAYABLE_IDR) return 0;
  const raw = Math.round((baseAmountIdr * REFERRAL_RECEIVER_DISCOUNT_PERCENT) / 100 / 100) * 100;
  const maxAllowed = Math.max(0, baseAmountIdr - MIN_QRIS_PAYABLE_IDR);
  return Math.max(0, Math.min(raw, maxAllowed));
}

export function computeCreditUsageIdr(
  subtotalAfterReferralIdr: number,
  availableCreditIdr: number,
): number {
  const subtotal = Math.max(0, Math.floor(subtotalAfterReferralIdr));
  const credit = Math.max(0, Math.floor(availableCreditIdr));
  if (credit <= 0 || subtotal <= 0) {
    return 0;
  }
  if (credit >= subtotal) {
    return subtotal;
  }
  if (subtotal <= MIN_QRIS_PAYABLE_IDR) {
    return 0;
  }
  const maxAboveFloor = Math.max(0, subtotal - MIN_QRIS_PAYABLE_IDR);
  return Math.max(0, Math.min(credit, maxAboveFloor));
}

export function computeReferralRewardIdr(netPaidAmountIdr: number): number {
  if (netPaidAmountIdr <= 0) return 0;
  const raw = Math.round((netPaidAmountIdr * REFERRAL_OWNER_REWARD_PERCENT) / 100 / 100) * 100;
  return Math.max(500, raw);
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
