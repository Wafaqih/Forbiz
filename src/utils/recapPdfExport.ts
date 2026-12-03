import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import type { RecapBasis } from '@/src/types/recap';

export interface RecapPdfExportInput {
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
    count: number;
    unitFee: number;
    subtotal: number;
    paymentStatusText?: string;
  }>;
  totalMatches: number;
  includePayment: boolean;
  includePaymentStatus?: boolean;
  paymentSummaryText?: string;
  grandTotalPayment: number;
  watermark?: boolean;
}

function formatRupiahPlain(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatNumberPlain(amount: number): string {
  return new Intl.NumberFormat('id-ID').format(amount);
}

async function loadLogoPngDataUrl(
  src: string,
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Gagal memuat logo'));
      img.src = src;
    });

    const targetSize = 128;
    const aspect = img.naturalWidth > 0 && img.naturalHeight > 0
      ? img.naturalWidth / img.naturalHeight
      : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(targetSize * aspect);
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return null;
  }
}

export async function exportRecapToPdf(
  input: RecapPdfExportInput,
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const logo = await loadLogoPngDataUrl('/assets/logo/Forbuz-logo-new.png');

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = 14;

  // Brand header with Forbuz logo
  if (logo) {
    const logoHeightMm = 7.5;
    const logoWidthMm = logoHeightMm * (logo.width / logo.height);
    doc.addImage(logo.dataUrl, 'PNG', margin, cursorY - 1, logoWidthMm, logoHeightMm);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(109, 40, 217);
    doc.text('LAPORAN REKAPITULASI', pageWidth - margin, cursorY + 4, { align: 'right' });
    cursorY += 12;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(109, 40, 217);
    doc.text('FORBUZ · LAPORAN REKAPITULASI', margin, cursorY);
    cursorY += 6;
  }

  // Recap Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(input.title || 'Rekapitulasi', contentWidth);
  doc.text(titleLines, margin, cursorY);
  cursorY += titleLines.length * 6.5;

  // Recap Date (+ optional owner if shared)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const metaParts = [`Tanggal Rekap: ${input.createdAtText}`];
  if (input.ownerName) {
    metaParts.push(`Dibagikan oleh: ${input.ownerName}`);
  }
  doc.text(metaParts.join('   ·   '), margin, cursorY);
  cursorY += 5;

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 6;

  // Summary Metrics Boxes (Total Formulir Direkap & Total Seluruh Jawaban)
  const boxGap = 4;
  const boxWidth = (contentWidth - boxGap) / 2;
  const boxHeight = 17;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, cursorY, boxWidth, boxHeight, 2, 2, 'FD');
  doc.roundedRect(margin + boxWidth + boxGap, cursorY, boxWidth, boxHeight, 2, 2, 'FD');

  const isQuotaBasis = input.recapBasis === 'quota';
  const secondaryMetricLabel = isQuotaBasis
    ? 'TOTAL KUOTA DIREKAP'
    : 'TOTAL SELURUH JAWABAN';
  const secondaryMetricValue = isQuotaBasis
    ? (input.totalQuota ?? input.totalSubmissions)
    : input.totalSubmissions;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('TOTAL FORMULIR DIREKAP', margin + 4, cursorY + 5.5);
  doc.text(secondaryMetricLabel, margin + boxWidth + boxGap + 4, cursorY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(formatNumberPlain(input.totalForms), margin + 4, cursorY + 13);
  doc.text(
    formatNumberPlain(secondaryMetricValue),
    margin + boxWidth + boxGap + 4,
    cursorY + 13,
  );

  cursorY += boxHeight + 7;

  // Form Titles Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Formulir yang Direkap', margin, cursorY);
  cursorY += 3;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [
      isQuotaBasis
        ? ['No', 'Judul Formulir', 'Kuota', 'Respons']
        : ['No', 'Judul Formulir', 'Jumlah Jawaban'],
    ],
    body: input.formsBreakdown.map((item, idx) =>
      isQuotaBasis
        ? [
            String(idx + 1),
            item.formTitle || 'Formulir',
            formatNumberPlain(item.quota ?? item.count),
            formatNumberPlain(item.count),
          ]
        : [
            String(idx + 1),
            item.formTitle || 'Formulir',
            formatNumberPlain(item.count),
          ],
    ),
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.2, right: 3, bottom: 2.2, left: 3 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
    },
    columnStyles: isQuotaBasis
      ? {
          0: { halign: 'center', cellWidth: 12 },
          1: { halign: 'left' },
          2: { halign: 'right', cellWidth: 26 },
          3: { halign: 'right', cellWidth: 26 },
        }
      : {
          0: { halign: 'center', cellWidth: 12 },
          1: { halign: 'left' },
          2: { halign: 'right', cellWidth: 34 },
        },
    theme: 'grid',
  });

  const afterFormsY = (doc as unknown as { lastAutoTable?: { finalY: number } })
    .lastAutoTable?.finalY;
  cursorY = (afterFormsY ?? cursorY + 15) + 8;

  // Detail Rekap Section Header
  if (cursorY > 250) {
    doc.addPage();
    cursorY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const detailHeading = input.teamFilterLabel
    ? `Detail Rekap · ${input.groupByLabel} (Filter: ${input.teamFilterLabel})`
    : `Detail Rekap · ${input.groupByLabel}`;
  const detailHeadingLines = doc.splitTextToSize(detailHeading, contentWidth);
  doc.text(detailHeadingLines, margin, cursorY);
  cursorY += detailHeadingLines.length * 4.5 + 1;

  // Detail Table (NO payment icons)
  const showStatusCol = Boolean(input.includePaymentStatus);
  const headColumns = [input.groupByLabel, 'Total'];
  if (input.includePayment) {
    headColumns.push('Fee Satuan', 'Subtotal Payment');
  }
  if (showStatusCol) {
    headColumns.push('Status Payment');
  }

  const bodyRows = input.rows.map((row) => {
    const cells = [row.label, formatNumberPlain(row.count)];
    if (input.includePayment) {
      cells.push(formatRupiahPlain(row.unitFee), formatRupiahPlain(row.subtotal));
    }
    if (showStatusCol) {
      cells.push(row.paymentStatusText || 'Belum Dibayar');
    }
    return cells;
  });

  const footCells = [
    `Total (${input.rows.length} kelompok)`,
    formatNumberPlain(input.totalMatches),
  ];
  if (input.includePayment) {
    footCells.push('Grand Total', formatRupiahPlain(input.grandTotalPayment));
  }
  if (showStatusCol) {
    footCells.push(input.paymentSummaryText || '');
  }

  const columnStyles: Record<
    number,
    { halign?: 'left' | 'right' | 'center'; cellWidth?: number }
  > =
    input.includePayment && showStatusCol
      ? {
          0: { halign: 'left' },
          1: { halign: 'right', cellWidth: 18 },
          2: { halign: 'right', cellWidth: 30 },
          3: { halign: 'right', cellWidth: 34 },
          4: { halign: 'left', cellWidth: 42 },
        }
      : input.includePayment
        ? {
            0: { halign: 'left' },
            1: { halign: 'right', cellWidth: 22 },
            2: { halign: 'right', cellWidth: 36 },
            3: { halign: 'right', cellWidth: 42 },
          }
        : showStatusCol
          ? {
              0: { halign: 'left' },
              1: { halign: 'right', cellWidth: 22 },
              2: { halign: 'left', cellWidth: 50 },
            }
          : {
              0: { halign: 'left' },
              1: { halign: 'right', cellWidth: 32 },
            };

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    head: [headColumns],
    body: bodyRows,
    foot: [footCells],
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.6, right: 3, bottom: 2.6, left: 3 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles,
    theme: 'grid',
  });

  // Page numbers & export timestamp footer on every page
  const totalPages = doc.getNumberOfPages();
  const exportTimeText = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Diekspor ${exportTimeText}`, margin, pageHeight - 8);
    if (input.watermark !== false) {
      doc.text('Dibuat dengan Forbuz', pageWidth / 2, pageHeight - 8, {
        align: 'center',
      });
    }
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' },
    );
  }

  const safeFileName = (input.title.trim() || 'rekap-forbuz')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  doc.save(`${safeFileName || 'rekap-forbuz'}.pdf`);
}
