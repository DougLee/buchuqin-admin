export type XlsxCellValue = string | number | boolean | null | undefined;

export interface ExportXlsxOptions {
  headers: string[];
  rows: XlsxCellValue[][];
  sheetName: string;
  fileName: string;
  /** Optional explicit per-column character widths; defaults to auto-sized widths. */
  colWidths?: number[];
  /** Minimum auto-sized column width (default 10). */
  minColWidth?: number;
  /** Maximum auto-sized column width (default 40). */
  maxColWidth?: number;
}

function displayWidth(value: XlsxCellValue): number {
  if (value === null || value === undefined) return 0;
  const text = String(value);
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? 2 : 1;
  }
  return width;
}

function autoColWidths(
  headers: string[],
  rows: XlsxCellValue[][],
  minWidth: number,
  maxWidth: number,
): Array<{ wch: number }> {
  return headers.map((header, colIdx) => {
    let best = displayWidth(header);
    for (let i = 0; i < rows.length; i += 1) {
      const w = displayWidth(rows[i]?.[colIdx]);
      if (w > best) best = w;
      if (best >= maxWidth) break;
    }
    return { wch: Math.max(minWidth, Math.min(maxWidth, best + 2)) };
  });
}

/**
 * Dynamically load SheetJS (`xlsx`) on demand and trigger a workbook download.
 * Keeps `vendor-xlsx` completely out of the initial admin bundle.
 */
export async function exportXlsx(options: ExportXlsxOptions): Promise<void> {
  const {
    headers,
    rows,
    sheetName,
    fileName,
    colWidths,
    minColWidth = 10,
    maxColWidth = 40,
  } = options;
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet["!cols"] = colWidths
    ? colWidths.map((wch) => ({ wch }))
    : autoColWidths(headers, rows, minColWidth, maxColWidth);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  const normalizedName = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(book, normalizedName);
}
