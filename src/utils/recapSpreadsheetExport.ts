import * as XLSX from 'xlsx';

import type { RecapBasis } from '@/src/types/recap';

export interface RecapSpreadsheetExportInput {
  title: string;
  createdAtText: string;
  ownerName?: string;
  recapBasis?: RecapBasis;
  totalForms: number;
  totalSubmissions: number;
  totalQuota?: number;
  formsBreakdown: Array<{ formTitle: string; count: number; quota?: number | null }>;
  groupByLabel: string;
  teamFilterLabel?: string;
  rows: Array<{
    label: string;
    supportingText?: string;
    count: number;
    unitFee: number;
    subtotal: number;
    paymentStatusText?: string;
  }>;
  totalMatches: number;
  includePayment: boolean;
  grandTotalPayment: number;
}

export function exportRecapToSpreadsheet(
  input: RecapSpreadsheetExportInput,
  format: 'xlsx' | 'csv',
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan & Detail
  const wsData: Array<Array<string | number>> = [];

  wsData.push(['LAPORAN REKAPITULASI FORBUZ']);
  wsData.push([input.title]);
  wsData.push([`Tanggal Rekap: ${input.createdAtText}`]);
  if (input.ownerName) {
    wsData.push([`Dibagikan oleh: ${input.ownerName}`]);
  }
  if (input.teamFilterLabel) {
    wsData.push([`Filter: ${input.teamFilterLabel}`]);
  }
  wsData.push([]);

  const isQuotaBasis = input.recapBasis === 'quota';

  // Summary Metrics
  wsData.push(['Ringkasan Umum', '']);
  wsData.push(['Total Formulir Direkap', input.totalForms]);
  if (isQuotaBasis) {
    wsData.push(['Total Kuota Direkap', input.totalQuota ?? input.totalSubmissions]);
    wsData.push(['Total Respons Masuk', input.totalSubmissions]);
  } else {
    wsData.push(['Total Seluruh Jawaban', input.totalSubmissions]);
  }
  wsData.push([]);

  // Forms Breakdown
  wsData.push(['Formulir yang Direkap']);
  wsData.push(
    isQuotaBasis
      ? ['No', 'Judul Formulir', 'Kuota', 'Respons']
      : ['No', 'Judul Formulir', 'Jumlah Jawaban'],
  );
  input.formsBreakdown.forEach((item, idx) => {
    if (isQuotaBasis) {
      wsData.push([
        idx + 1,
        item.formTitle || 'Formulir',
        item.quota ?? item.count,
        item.count,
      ]);
    } else {
      wsData.push([idx + 1, item.formTitle || 'Formulir', item.count]);
    }
  });
  wsData.push([]);

  // Detail Table Header
  wsData.push([`Detail Rekap · ${input.groupByLabel}`]);
  const headerRow = [input.groupByLabel, 'Total'];
  if (input.includePayment) {
    headerRow.push('Fee Satuan (Rp)', 'Subtotal Payment (Rp)', 'Status Payment');
  }
  wsData.push(headerRow);

  // Detail Rows
  input.rows.forEach((row) => {
    const labelCell = row.supportingText
      ? `${row.label} (${row.supportingText})`
      : row.label;
    const r: Array<string | number> = [labelCell, row.count];
    if (input.includePayment) {
      r.push(row.unitFee, row.subtotal, row.paymentStatusText || 'Belum Dibayar');
    }
    wsData.push(r);
  });

  // Footer / Total
  const footerRow = [`Total (${input.rows.length} kelompok)`, input.totalMatches];
  if (input.includePayment) {
    footerRow.push('Grand Total', input.grandTotalPayment, '');
  }
  wsData.push(footerRow);

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Rekapitulasi');

  const safeFileName = (input.title.trim() || 'rekap-forbuz')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (format === 'csv') {
    XLSX.writeFile(wb, `${safeFileName || 'rekap-forbuz'}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, `${safeFileName || 'rekap-forbuz'}.xlsx`, { bookType: 'xlsx' });
  }
}
