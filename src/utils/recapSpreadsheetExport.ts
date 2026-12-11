import * as XLSX from 'xlsx';

import type { RecapBasis } from '@/src/types/recap';
import type { PivotAggregation, PivotMatrixResult } from '@/src/utils/recapPivot';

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

export interface PivotSpreadsheetExportInput {
  title: string;
  createdAtText: string;
  ownerName?: string;
  slicerSummary?: string;
  aggregation: PivotAggregation;
  matrix: PivotMatrixResult;
}

function getSpreadsheetCellValue(
  cell: { count: number; numericCount: number; displayValue: number; formattedValue: string },
  aggregation: PivotAggregation,
  isCountMetric: boolean,
): string | number {
  const hasValue = isCountMetric ? cell.count > 0 : cell.numericCount > 0;
  if (!hasValue) return 0;
  if (
    aggregation === 'pct_total' ||
    aggregation === 'pct_row' ||
    aggregation === 'pct_col'
  ) {
    return cell.formattedValue;
  }
  return Number.isInteger(cell.displayValue)
    ? cell.displayValue
    : Number(cell.displayValue.toFixed(2));
}

export function exportPivotToSpreadsheet(
  input: PivotSpreadsheetExportInput,
  format: 'xlsx' | 'csv',
): void {
  const { matrix, aggregation } = input;
  const isCountMetric = matrix.metricLabel === 'Jumlah Jawaban';
  const wb = XLSX.utils.book_new();
  const wsData: Array<Array<string | number>> = [];

  wsData.push(['TABEL PIVOT REKAPITULASI FORBUZ']);
  wsData.push([input.title]);
  wsData.push([`Tanggal Rekap: ${input.createdAtText}`]);
  if (input.ownerName) {
    wsData.push([`Dibagikan oleh: ${input.ownerName}`]);
  }
  wsData.push([
    `Konfigurasi Pivot: Baris (${matrix.rowDimensionLabel}) × Kolom (${matrix.colDimensionLabel}) · Nilai: ${matrix.metricLabel} (${matrix.aggregationLabel})`,
  ]);
  if (input.slicerSummary) {
    wsData.push([`Filter Slicer: ${input.slicerSummary}`]);
  }
  wsData.push([]);

  const headerRow: string[] = [matrix.rowDimensionLabel];
  if (matrix.hasColumnAxis) {
    for (const col of matrix.columns) {
      headerRow.push(col.label);
    }
    headerRow.push('Total Baris');
  } else {
    headerRow.push(`${matrix.metricLabel} (${matrix.aggregationLabel})`);
  }
  wsData.push(headerRow);

  for (const row of matrix.rows) {
    const r: Array<string | number> = [row.bucket.label];
    if (matrix.hasColumnAxis) {
      for (const col of matrix.columns) {
        const cell = row.cells[col.key];
        r.push(
          cell
            ? getSpreadsheetCellValue(cell, aggregation, isCountMetric)
            : 0,
        );
      }
    }
    r.push(getSpreadsheetCellValue(row.total, aggregation, isCountMetric));
    wsData.push(r);
  }

  const footerRow: Array<string | number> = [
    `Grand Total (${matrix.rows.length} baris)`,
  ];
  if (matrix.hasColumnAxis) {
    for (const col of matrix.columns) {
      const colTotal = matrix.colTotals[col.key];
      footerRow.push(
        colTotal
          ? getSpreadsheetCellValue(colTotal, aggregation, isCountMetric)
          : 0,
      );
    }
  }
  footerRow.push(
    getSpreadsheetCellValue(matrix.grandTotal, aggregation, isCountMetric),
  );
  wsData.push(footerRow);

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Tabel Pivot');

  const safeFileName = (input.title.trim() || 'pivot-forbuz')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (format === 'csv') {
    XLSX.writeFile(wb, `${safeFileName || 'pivot-forbuz'}-pivot.csv`, {
      bookType: 'csv',
    });
  } else {
    XLSX.writeFile(wb, `${safeFileName || 'pivot-forbuz'}-pivot.xlsx`, {
      bookType: 'xlsx',
    });
  }
}

