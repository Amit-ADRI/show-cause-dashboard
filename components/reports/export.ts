/**
 * Client-side report export: Excel (one sheet per report), CSV and PDF (jsPDF + autoTable).
 * Libraries are imported on demand so they only load when someone downloads.
 */
import { ORG } from "@/lib/constants";
import { formatDate, formatDateTime, formatRupees } from "@/lib/utils";
import type { Cell, ReportBundle, ReportColumn, ReportRow, ReportSection, ReportSummary } from "@/lib/reports";

/** Display text for a cell (also used in PDF and CSV). */
export function formatCell(value: Cell | undefined, type: ReportColumn["type"]): string {
  if (value === null || value === undefined || value === "") return "-";
  switch (type) {
    case "date":
      return formatDate(String(value));
    case "percent":
      return `${value}%`;
    case "currency":
      return formatRupees(Number(value));
    case "number":
    case "days":
      return Number(value).toLocaleString("en-IN");
    default:
      return String(value);
  }
}

/** Typed value for Excel: real numbers stay numbers so officers can sum/filter. */
function excelValue(value: Cell | undefined, type: ReportColumn["type"]): string | number {
  if (value === null || value === undefined || value === "") return "";
  if (type === "number" || type === "days" || type === "percent" || type === "currency") return Number(value);
  if (type === "date") return formatDate(String(value));
  return String(value);
}

export function summaryRows(s: ReportSummary): [string, string][] {
  const n = (v: number | null, unit = "") => (v === null ? "-" : `${v.toLocaleString("en-IN")}${unit}`);
  return [
    ["Total cases", n(s.total)],
    ["Hospitals", n(s.hospitals)],
    ["Districts", n(s.districts)],
    ["Open cases", n(s.open)],
    ["Closed cases", n(s.closed)],
    ["  closed after action", n(s.closedWithAction)],
    ["  closed without action", n(s.closedWithoutAction)],
    ["Replies recorded", n(s.replyRecorded)],
    ["  reply received", n(s.replyReceived)],
    ["  no reply", n(s.noReply)],
    ["Reply rate", n(s.replyRate, "%")],
    ["Replies overdue", n(s.overdueReplies)],
    ["Referred to committee", n(s.committeeReferred)],
    ["Direct action", n(s.directAction)],
    ["Action orders issued", n(s.actionOrders)],
    ["Total penalty imposed", formatRupees(s.totalPenalty)],
    ["Avg. days: letter to reply", n(s.avgDaysToReply)],
    ["Avg. days: letter to first action", n(s.avgDaysToAction)],
    ["Avg. days: letter to closure", n(s.avgDaysToClose)],
  ];
}

const stamp = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function headerLines(bundle: ReportBundle, title: string): string[][] {
  return [
    [`${ORG.department} – ${ORG.system}`],
    [title],
    ...bundle.filterText.map((f) => [f]),
    [`Generated: ${formatDateTime(bundle.generatedAt)}`],
    ...(bundle.truncated ? [["Note: record limit reached; figures are partial."]] : []),
    [],
  ];
}

function sectionAoa(section: ReportSection): (string | number)[][] {
  const head = section.columns.map((c) => c.label);
  const body = section.rows.map((r) => section.columns.map((c) => excelValue(r[c.key], c.type)));
  const totals = section.totals ? [section.columns.map((c) => excelValue(section.totals![c.key], c.type))] : [];
  return [head, ...body, ...totals];
}

/* ------------------------------------------------------------------ */
/* Excel                                                               */
/* ------------------------------------------------------------------ */

export async function exportExcel(bundle: ReportBundle, sections: ReportSection[], title: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const sheetName = (t: string) => {
    // Excel: max 31 chars, no []:*?/\ and unique.
    const base = t.replace(/[[\]:*?/\\]/g, "").slice(0, 31);
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base.slice(0, 28)} ${i}`;
    used.add(name);
    return name;
  };

  if (sections.length > 1) {
    const ws = XLSX.utils.aoa_to_sheet([...headerLines(bundle, title), ["Indicator", "Value"], ...summaryRows(bundle.summary)]);
    ws["!cols"] = [{ wch: 36 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, sheetName("Summary"));
  }

  for (const s of sections) {
    const top = headerLines(bundle, s.title);
    const aoa = [...top, ...sectionAoa(s)];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = s.columns.map((c) => {
      const longest = Math.max(c.label.length, ...s.rows.slice(0, 300).map((r) => formatCell(r[c.key], c.type).length));
      return { wch: Math.min(60, Math.max(10, longest + 2)) };
    });
    // Let officers filter/sort the table straight away.
    const headRow = top.length;
    const lastCol = XLSX.utils.encode_col(s.columns.length - 1);
    ws["!autofilter"] = { ref: `A${headRow + 1}:${lastCol}${headRow + 1 + s.rows.length}` };
    XLSX.utils.book_append_sheet(wb, ws, sheetName(s.title));
  }
  XLSX.writeFile(wb, `${slug(title)}-${stamp()}.xlsx`);
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // keep spreadsheet formulas inert
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(bundle: ReportBundle, section: ReportSection) {
  const lines = [...headerLines(bundle, section.title), ...sectionAoa(section)].map((r) => r.map(csvCell).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${slug(section.title)}-${stamp()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ------------------------------------------------------------------ */
/* PDF                                                                 */
/* ------------------------------------------------------------------ */

const NAVY: [number, number, number] = [11, 61, 145];

/** PDF fonts are Latin-1: swap characters it can't draw. */
const pdfText = (s: string) => s.replace(/₹/g, "Rs. ").replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

export async function exportPdf(bundle: ReportBundle, sections: ReportSection[], title: string) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 32;

  /** Title block at the top of a page; returns the y where content starts. */
  const pageHeader = (heading: string, description?: string) => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, W, 6, "F");
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(90);
    doc.text(pdfText(`${ORG.department} - ${ORG.system}`), M, 24);
    doc.setFontSize(15).setTextColor(...NAVY);
    doc.text(pdfText(heading), M, 44);
    let y = 58;
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(80);
    if (description) {
      doc.text(pdfText(description), M, y);
      y += 12;
    }
    doc.text(pdfText(bundle.filterText.join("   |   ")), M, y);
    return y + 14;
  };

  let first = true;
  const newPage = () => {
    if (!first) doc.addPage();
    first = false;
  };

  if (sections.length > 1) {
    newPage();
    const y = pageHeader(title, `Generated ${formatDateTime(bundle.generatedAt)}`);
    autoTable(doc, {
      startY: y,
      head: [["Indicator", "Value"]],
      body: summaryRows(bundle.summary).map(([k, v]) => [pdfText(k), v]),
      theme: "grid",
      tableWidth: 360,
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fillColor: NAVY },
      columnStyles: { 1: { halign: "right" } },
      margin: { left: M, right: M },
    });
  }

  for (const s of sections) {
    newPage();
    const y = pageHeader(s.title, s.description);
    const wide = s.columns.length > 10;
    const numeric = (c: ReportColumn) => c.type === "number" || c.type === "days" || c.type === "percent" || c.type === "currency";
    autoTable(doc, {
      startY: y,
      head: [s.columns.map((c) => pdfText(c.label))],
      body: s.rows.length
        ? s.rows.map((r) => s.columns.map((c) => pdfText(formatCell(r[c.key], c.type))))
        : [[{ content: "No records for the selected filters", colSpan: s.columns.length, styles: { halign: "center" } }]],
      // Per-cell alignment: columnStyles don't reach the footer, so totals would sit left of their column.
      foot: s.totals
        ? [
            s.columns.map((c) => ({
              content: s.totals![c.key] === undefined ? "" : pdfText(formatCell(s.totals![c.key], c.type)),
              styles: { halign: numeric(c) ? ("right" as const) : ("left" as const) },
            })),
          ]
        : undefined,
      showFoot: "lastPage",
      theme: "grid",
      styles: { fontSize: wide ? 6.5 : 8, cellPadding: wide ? 2.5 : 3.5, overflow: "linebreak", valign: "top" },
      headStyles: { fillColor: NAVY, fontSize: wide ? 6.5 : 8 },
      footStyles: { fillColor: [232, 237, 245], textColor: 20, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [247, 249, 252] },
      columnStyles: Object.fromEntries(s.columns.map((c, i) => [i, numeric(c) ? { halign: "right" } : {}])),
      margin: { left: M, right: M, top: 40, bottom: 34 },
      didDrawPage: () => {
        // Repeat a slim heading on continuation pages.
        doc.setFillColor(...NAVY);
        doc.rect(0, 0, W, 6, "F");
      },
    });
  }

  // Footer with page numbers on every page.
  // The installed @types/jspdf predates getNumberOfPages; jspdf itself has it.
  const pages = (doc as unknown as { getNumberOfPages(): number }).getNumberOfPages();
  const H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(120);
    doc.text(pdfText(ORG.footerNote), M, H - 16);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 16, { align: "right" });
  }
  doc.save(`${slug(title)}-${stamp()}.pdf`);
}

/** Rows sorted by a column (numbers numerically, text naturally, blanks last). */
export function sortRows(rows: ReportRow[], key: string, dir: "asc" | "desc"): ReportRow[] {
  const f = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === null || x === "" || x === undefined) return 1;
    if (y === null || y === "" || y === undefined) return -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * f;
    return String(x).localeCompare(String(y), "en", { numeric: true }) * f;
  });
}
