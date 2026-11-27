"use client";

/**
 * Browser-side spreadsheet helpers for bulk upload. `xlsx` is loaded on demand so it
 * only ships to users who actually open the upload page.
 */
import {
  IMPORT_COLUMNS,
  MAX_IMPORT_ROWS,
  mapHeaders,
  type HeaderMapping,
  type ImportRow,
  type RowResult,
} from "@/lib/bulk-import";

export interface ParsedFile {
  fileName: string;
  sheetName: string;
  mapping: HeaderMapping;
  rows: ImportRow[];
  /** Data rows beyond MAX_IMPORT_ROWS that were dropped */
  truncated: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

function cellToText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    // Excel dates can come back a few seconds before local midnight; nudge to mid-day first.
    const d = new Date(v.getTime() + 12 * 3600 * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return String(v).trim();
}

export async function parseSpreadsheet(file: File): Promise<ParsedFile> {
  const XLSX = await import("xlsx");
  const isCsv = /\.csv$/i.test(file.name) || file.type === "text/csv";

  // CSV is read as plain text with no value guessing: keeps "03/04/2026" day-first and
  // leading zeros in IDs. Excel files keep real date cells as dates.
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });

  // Use the sheet whose header row matches our columns best (templates have a help sheet too).
  let best: { name: string; grid: unknown[][]; headerIdx: number; mapping: HeaderMapping } | null = null;
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1,
      raw: true,
      defval: "",
      blankrows: true,
    });
    const headerIdx = grid.findIndex((r) => r.some((c) => cellToText(c) !== ""));
    if (headerIdx < 0) continue;
    const mapping = mapHeaders(grid[headerIdx].map(cellToText));
    if (!best || mapping.mapped.length > best.mapping.mapped.length) {
      best = { name, grid, headerIdx, mapping };
    }
  }
  if (!best) throw new Error("The file is empty.");

  const headers = best.grid[best.headerIdx].map(cellToText);
  const colIndex = new Map(best.mapping.mapped.map((m) => [m.field, headers.indexOf(m.header)]));

  const rows: ImportRow[] = [];
  let truncated = 0;
  for (let i = best.headerIdx + 1; i < best.grid.length; i++) {
    const r = best.grid[i];
    if (!r.some((c) => cellToText(c) !== "")) continue; // skip blank lines
    if (rows.length >= MAX_IMPORT_ROWS) {
      truncated++;
      continue;
    }
    const row: ImportRow = { rowNumber: i + 1 }; // 1-based, as shown in Excel
    for (const [field, idx] of colIndex) row[field] = cellToText(r[idx]);
    rows.push(row);
  }

  return { fileName: file.name, sheetName: best.name, mapping: best.mapping, rows, truncated };
}

export async function downloadTemplate(format: "xlsx" | "csv") {
  const XLSX = await import("xlsx");
  const headers = IMPORT_COLUMNS.map((c) => c.header);
  const example = IMPORT_COLUMNS.map((c) => c.example);

  if (format === "csv") {
    const csv = [headers, example].map((r) => r.map(csvEscape).join(",")).join("\r\n");
    saveBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), "records-upload-template.csv");
    return;
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, example]);
  ws["!cols"] = headers.map((h) => ({ wch: Math.max(h.length + 2, 20) }));
  XLSX.utils.book_append_sheet(wb, ws, "Records");

  const help = XLSX.utils.aoa_to_sheet([
    ["Column", "Required", "Accepted values / format"],
    ...IMPORT_COLUMNS.map((c) => [c.header, c.required ? "Yes" : "No", c.help]),
    [],
    ["Delete the example row before uploading. One record per row; up to " + MAX_IMPORT_ROWS + " rows per file."],
  ]);
  help["!cols"] = [{ wch: 26 }, { wch: 10 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, help, "Instructions");

  XLSX.writeFile(wb, "records-upload-template.xlsx");
}

/** Rows that were not imported, with the reason, so they can be fixed and re-uploaded. */
export function downloadProblemRows(rows: ImportRow[], results: Map<number, RowResult>, fileName: string) {
  const headers = ["File Row", ...IMPORT_COLUMNS.map((c) => c.header), "Problem"];
  const lines = rows
    .filter((r) => !results.get(r.rowNumber)?.createdId)
    .map((r) => {
      const res = results.get(r.rowNumber);
      const problem = res?.errors.length
        ? res.errors.join("; ")
        : res?.duplicate === "db"
          ? "Skipped: matches an existing record"
          : "Not imported";
      return [String(r.rowNumber), ...IMPORT_COLUMNS.map((c) => r[c.field] ?? ""), problem];
    });
  const csv = [headers, ...lines].map((r) => r.map(csvEscape).join(",")).join("\r\n");
  const base = fileName.replace(/\.[^.]+$/, "");
  saveBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), `${base}-not-imported.csv`);
}

function csvEscape(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
