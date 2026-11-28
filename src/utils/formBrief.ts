import type { LiveSheetSecret } from '@/src/services/liveSheetShareService';
import type { FormSummary } from '@/src/types/form';
import { formatIndonesianDayDate } from '@/src/utils/date';
import { buildShareUrl } from '@/src/utils/shareUrl';

export interface FormBriefData {
  fullTitle: string;
  dayDate: string;
  quotaLabel: string;
  feeLabel: string;
  description: string;
  takeItemUrl: string | null;
  formFillUrl: string;
  liveSheetUrl: string;
  isLiveSheetShared: boolean;
  formattedText: string;
}

export function extractFormBriefData(input: {
  form: FormSummary;
  fee: number;
  shareSecret: LiveSheetSecret | null;
}): FormBriefData {
  const { form, fee, shareSecret } = input;

  const baseTitle = form.title.trim() || 'Formulir Tanpa Judul';
  const fullTitle =
    typeof form.batchNumber === 'number' && form.batchNumber >= 1
      ? `${baseTitle} (Sheet ${form.batchNumber})`
      : baseTitle;

  const dateTimestamp = form.publishedAt ?? form.createdAt ?? form.updatedAt ?? null;
  const dayDate = formatIndonesianDayDate(dateTimestamp, new Date());

  const quotaLabel =
    typeof form.responseLimit === 'number' && form.responseLimit >= 1
      ? `${form.responseLimit}`
      : 'Tanpa batas';

  const feeLabel =
    typeof fee === 'number' && fee > 0
      ? `Rp ${new Intl.NumberFormat('id-ID').format(fee)}`
      : '-';

  const description = form.description?.trim() || '-';

  const takeItemUrl = form.takeItemListId
    ? buildShareUrl(`/take/${form.takeItemListId}`)
    : null;

  const formFillUrl = buildShareUrl(`/f/${form.id}`);

  const isLiveSheetShared = Boolean(
    shareSecret?.active && shareSecret.activeShareToken,
  );
  const liveSheetUrl = isLiveSheetShared
    ? buildShareUrl(`/share/${shareSecret!.activeShareToken}`)
    : buildShareUrl(`/forms/${form.id}/sheet`);

  const lines: string[] = [
    `*${fullTitle}*`,
    `*Hari/Tanggal:* ${dayDate}`,
    `*Kuota:* ${quotaLabel}`,
    `*Fee:* ${feeLabel}`,
    '',
    '*Deskripsi:*',
    description,
  ];

  if (takeItemUrl) {
    lines.push('', '*Link Ambil Item:*', takeItemUrl);
  }

  lines.push(
    '',
    '*Link Pengisian Formulir:*',
    formFillUrl,
    '',
    '*Link Live Sheet:*',
    liveSheetUrl,
  );

  return {
    fullTitle,
    dayDate,
    quotaLabel,
    feeLabel,
    description,
    takeItemUrl,
    formFillUrl,
    liveSheetUrl,
    isLiveSheetShared,
    formattedText: lines.join('\n'),
  };
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildTelegramShareUrl(text: string, fallbackUrl: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(fallbackUrl)}&text=${encodeURIComponent(text)}`;
}
