import { formatDisplayDate } from './pureCalculations';
import { loadXLSX } from './xlsxLoader';
import { SheetRecord, VirtualColumnDataContext } from '../types';

function sanitizeSheetName(name: string): string {
  const cleaned = String(name || 'Inventario')
    .replace(/[\\/?*[\]:]/g, ' ')
    .trim();
  return (cleaned || 'Inventario').slice(0, 31);
}

function sanitizeFilename(name: string): string {
  const base = String(name || 'exportacion')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  const safeBase = base || 'exportacion';
  return safeBase.toLowerCase().endsWith('.xlsx') ? safeBase : `${safeBase}.xlsx`;
}

function normalizeCellValue(val: unknown): string | number | boolean {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return formatDisplayDate(val);
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

/**
 * Universal, clean Excel exporter with automatic column width calculation
 * and sanitized formatting for dates and numbers.
 */
export async function exportToExcel(
  filename: string,
  headers: string[],
  items: SheetRecord[],
  sheetName = 'Inventario',
  _virtualColumns?: unknown[],
  _allData?: VirtualColumnDataContext,
  columnLabelsMap?: Record<string, string>
): Promise<boolean> {
  if (!items || !items.length) return false;

  const XLSX = await loadXLSX();

  const exportHeaders = headers.filter((h) => Boolean(h));
  if (!exportHeaders.length) return false;

  // Display labels for Excel header row (Row 1)
  const displayHeaderNames = exportHeaders.map(colId => {
    if (columnLabelsMap && columnLabelsMap[colId]) {
      return columnLabelsMap[colId];
    }
    return colId;
  });

  // Format headers and rows according to exact visible column order
  const worksheetData = [
    displayHeaderNames,
    ...items.map(item => exportHeaders.map(colId => {
      let val: unknown = item[colId];
      if ((val === undefined || val === null) && columnLabelsMap && columnLabelsMap[colId]) {
        val = item[columnLabelsMap[colId]];
      }
      return normalizeCellValue(val);
    }))
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);

  // Auto-calculate column widths
  const colWidths = displayHeaderNames.map((headerLabel, colIndex) => {
    let maxLen = String(headerLabel || '').length;
    for (let rowIndex = 1; rowIndex < worksheetData.length; rowIndex++) {
      const cellVal = String(worksheetData[rowIndex][colIndex] ?? '');
      if (cellVal.length > maxLen) {
        maxLen = cellVal.length;
      }
    }
    return { wch: Math.min(Math.max(maxLen + 3, 10), 60) };
  });

  worksheet['!cols'] = colWidths;

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeSheetName(sheetName));

  const cleanFilename = sanitizeFilename(filename);

  if (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = cleanFilename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  }

  XLSX.writeFile(workbook, cleanFilename);
  return true;
}
/**
 * Universal safe clipboard copy with fallback
 */
export function copyTextToClipboard(text: string): boolean {
  if (navigator?.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      // Fallback
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(textarea);
    });
    return true;
  }
  return false;
}

