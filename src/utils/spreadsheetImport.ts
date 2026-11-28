import * as XLSX from 'xlsx';

export interface ParsedSheet {
  name: string;
  rows: string[][];
}

export interface DetectedColumn {
  index: number;
  label: string;
  sample: string;
  nonEmptyCount: number;
}

export interface SheetAnalysis {
  columns: DetectedColumn[];
  defaultColumnIndex: number;
  defaultHasHeader: boolean;
}

const KNOWN_HEADER_PATTERN =
  /^(no\.?|nomor|nomer|number|num|#|kode|code|item|nama(\s+item)?|label|daftar|list|id|sku|nik|nis|nim|hp|telp|telepon|wa|whatsapp|keterangan|catatan|deskripsi|notes?|status)$/i;

const TARGET_HEADER_PATTERN =
  /^(nomor|nomer|number|kode|code|item|nama(\s+item)?|label|daftar|list|sku|id|nik|nis|nim|hp|telp|telepon|wa|whatsapp|nomor\s+.+|no\.?\s+.+)$/i;

const ROW_INDEX_HEADER_PATTERN = /^(no\.?|#|urut|no\.?\s*urut)$/i;

const SECONDARY_HEADER_PATTERN =
  /^(keterangan|ket\.?|catatan|deskripsi|notes?|status|remarks?)$/i;

function detectCsvDelimiter(text: string): string {
  const candidates = [',', ';', '\t'];
  const sampleLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 5);

  if (sampleLines.length === 0) return ',';

  let bestDelimiter = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delim && !inQuotes) {
          count++;
        }
      }
      return count;
    });

    const minCount = Math.min(...counts);
    const totalCount = counts.reduce((sum, c) => sum + c, 0);
    if (totalCount === 0) continue;

    // Prefer delimiters that appear consistently across sample lines
    const score = minCount > 0 ? totalCount + 100 : totalCount;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheet[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    const rows = parseCsvRows(text);
    return [{ name: 'CSV', rows }];
  }

  if (
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.ods')
  ) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheets: ParsedSheet[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });
      const rows = rawRows
        .map((row) =>
          Array.isArray(row)
            ? row.map((cell) => String(cell ?? '').trim())
            : [],
        )
        .filter((row) => row.some((cell) => cell.length > 0));

      if (rows.length > 0) {
        sheets.push({ name: sheetName, rows });
      }
    }

    return sheets;
  }

  throw new Error('Format file tidak didukung. Gunakan file .csv, .xlsx, atau .xls.');
}

function getColumnLetter(index: number): string {
  let n = index;
  let letter = '';
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function isNumericLike(value: string): boolean {
  return /^[+]?\d+([.,/-]\d+)*$/.test(value.trim());
}

export function analyzeSheetRows(rows: string[][]): SheetAnalysis {
  if (rows.length === 0) {
    return { columns: [], defaultColumnIndex: 0, defaultHasHeader: false };
  }

  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const firstRow = rows[0] ?? [];

  let headerVote = 0;
  if (rows.length >= 2) {
    for (let c = 0; c < maxCols; c++) {
      const firstCell = (firstRow[c] ?? '').trim();
      if (!firstCell || /\d/.test(firstCell)) continue;
      if (
        KNOWN_HEADER_PATTERN.test(firstCell) ||
        TARGET_HEADER_PATTERN.test(firstCell)
      ) {
        headerVote += 2;
      } else {
        const dataCells = rows
          .slice(1, 8)
          .map((r) => (r[c] ?? '').trim())
          .filter(Boolean);
        if (
          dataCells.length >= 2 &&
          !isNumericLike(firstCell) &&
          dataCells.every((v) => isNumericLike(v))
        ) {
          headerVote += 1;
        }
      }
    }
  }

  const defaultHasHeader = headerVote > 0;

  const columns: DetectedColumn[] = [];
  let bestColIndex = 0;
  let bestScore = -Infinity;

  for (let c = 0; c < maxCols; c++) {
    const allCells = rows.map((r) => (r[c] ?? '').trim());
    const nonEmptyCells = allCells.filter(Boolean);
    if (nonEmptyCells.length === 0) continue;

    const firstCell = allCells[0] ?? '';
    const dataCells = (defaultHasHeader ? allCells.slice(1) : allCells).filter(
      Boolean,
    );

    const isSequentialIndex =
      dataCells.length >= 2 &&
      dataCells.every((val, idx) => val === String(idx + 1));

    const headerLabel =
      defaultHasHeader && firstCell
        ? firstCell
        : `Kolom ${getColumnLetter(c)}`;
    const sample = dataCells[0] ?? nonEmptyCells[0] ?? '';

    columns.push({
      index: c,
      label: headerLabel,
      sample,
      nonEmptyCount: dataCells.length > 0 ? dataCells.length : nonEmptyCells.length,
    });

    let score = dataCells.length;
    if (defaultHasHeader && firstCell) {
      if (TARGET_HEADER_PATTERN.test(firstCell)) {
        score += 50;
      } else if (ROW_INDEX_HEADER_PATTERN.test(firstCell)) {
        score -= 20;
      } else if (SECONDARY_HEADER_PATTERN.test(firstCell)) {
        score -= 15;
      }
    }

    if (isSequentialIndex) {
      score -= 30;
    }

    if (score > bestScore) {
      bestScore = score;
      bestColIndex = c;
    }
  }

  if (columns.length > 0 && !columns.some((col) => col.index === bestColIndex)) {
    bestColIndex = columns[0].index;
  }

  return {
    columns,
    defaultColumnIndex: bestColIndex,
    defaultHasHeader,
  };
}

export function extractItemsFromSheet(
  rows: string[][],
  columnIndex: number,
  skipHeader: boolean,
  maxLength: number,
): string[] {
  const startRow = skipHeader ? 1 : 0;
  const items: string[] = [];

  for (let i = startRow; i < rows.length; i++) {
    const raw = (rows[i]?.[columnIndex] ?? '').trim();
    if (!raw) continue;
    items.push(raw.slice(0, maxLength));
  }

  return items;
}
