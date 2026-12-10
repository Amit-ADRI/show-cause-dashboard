/**
 * Shared (client + server) definitions for bulk upload of records from CSV / Excel.
 * The browser parses the file and maps columns; the server validates and saves.
 */
import {
  ALL_ACTION_OPTIONS,
  COMPLAINT_SOURCE_OPTIONS,
} from "@/lib/constants";

export const MAX_IMPORT_ROWS = 2000;
/** Rows sent per request (validation and saving are chunked). */
export const IMPORT_CHUNK_SIZE = 500;
export const MAX_IMPORT_FILE_MB = 5;

export type ImportField =
  | "hospitalName"
  | "hospitalId"
  | "district"
  | "complaintSource"
  | "complaintSourceOther"
  | "complaintDate"
  | "letterNumber"
  | "letterDate"
  | "replyDueDays"
  | "actionTaken"
  | "remarks"
  | "requiredDocuments";

export interface ImportColumn {
  field: ImportField;
  /** Header used in the downloadable template. */
  header: string;
  required: boolean;
  /** Help text shown in the column guide and template. */
  help: string;
  example: string;
  /** Other header spellings we accept (compared after normalising). */
  aliases: string[];
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { field: "hospitalName", header: "Hospital Name", required: true, help: "Full name of the hospital", example: "District Hospital Patna", aliases: ["hospital", "nameofhospital", "hospitalname"] },
  { field: "hospitalId", header: "Hospital ID", required: true, help: "Empanelment / hospital code", example: "HOS-001", aliases: ["hospitalcode", "hospid", "hospitalid"] },
  { field: "district", header: "District", required: true, help: "District of the hospital", example: "Patna", aliases: ["districtname"] },
  { field: "letterNumber", header: "Letter Number", required: false, help: "Show cause letter number", example: "SHA/GRV/2026/101", aliases: ["letterno", "showcauseletterno", "letter", "refno"] },
  { field: "letterDate", header: "Letter Date", required: false, help: "Show cause letter date: DD-MM-YYYY, DD/MM/YYYY or YYYY-MM-DD", example: "20-03-2026", aliases: ["dateofletter", "showcausedate", "letterdated"] },
  { field: "replyDueDays", header: "Reply Days", required: false, help: "Days allowed for the reply (1-365); blank = 15", example: "15", aliases: ["replywithin", "replydays", "replyduedays", "daysforreply"] },
  { field: "complaintSource", header: "Complaint Source", required: false, help: COMPLAINT_SOURCE_OPTIONS.map((o) => o.label).join(", "), example: "Grievance", aliases: ["source", "sourceofcomplaint"] },
  { field: "complaintSourceOther", header: "Complaint Source (Other)", required: false, help: "Required only when Complaint Source is Others", example: "", aliases: ["othersource", "specifysource", "sourceother", "complaintsourceother"] },
  { field: "complaintDate", header: "Complaint Date", required: false, help: "DD-MM-YYYY, DD/MM/YYYY or YYYY-MM-DD; not in the future", example: "15-03-2026", aliases: ["dateofcomplaint", "date"] },
  { field: "actionTaken", header: "Action Taken", required: false, help: `Blank = Show Cause. One of: ${ALL_ACTION_OPTIONS.map((o) => o.label).join(", ")}`, example: "Show Cause", aliases: ["action"] },
  { field: "remarks", header: "Remarks", required: false, help: "Action / remarks: grounds or description of the issue", example: "Excess billing found during audit", aliases: ["remark", "description", "grounds", "details", "actionremarks"] },
  { field: "requiredDocuments", header: "Required Documents", required: false, help: "Separate multiple documents with , or ;", example: "Inspection Report; License Copy", aliases: ["documents", "documentsrequired"] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const HEADER_LOOKUP: Record<string, ImportField> = {};
for (const c of IMPORT_COLUMNS) {
  HEADER_LOOKUP[norm(c.header)] = c.field;
  HEADER_LOOKUP[norm(c.field)] = c.field;
  for (const a of c.aliases) HEADER_LOOKUP[norm(a)] = c.field;
}

export interface HeaderMapping {
  /** file header -> field */
  mapped: { header: string; field: ImportField }[];
  /** headers we don't recognise (ignored on import) */
  ignored: string[];
  /** required fields with no matching column */
  missingRequired: ImportColumn[];
}

export function mapHeaders(headers: string[]): HeaderMapping {
  const used = new Set<ImportField>();
  const mapped: HeaderMapping["mapped"] = [];
  const ignored: string[] = [];
  for (const h of headers) {
    const field = HEADER_LOOKUP[norm(h)];
    if (field && !used.has(field)) {
      used.add(field);
      mapped.push({ header: h, field });
    } else if (h.trim()) {
      ignored.push(h);
    }
  }
  const missingRequired = IMPORT_COLUMNS.filter((c) => c.required && !used.has(c.field));
  return { mapped, ignored, missingRequired };
}

/** One spreadsheet row, as text, keyed by field. `rowNumber` is the line in the file (header = 1). */
export type ImportRow = { rowNumber: number } & Partial<Record<ImportField, string>>;

export interface RowResult {
  rowNumber: number;
  ok: boolean;
  errors: string[];
  /** "file": repeated earlier in this upload; "db": a matching record already exists */
  duplicate?: "file" | "db";
  existingId?: string;
  /** Set after saving */
  createdId?: string;
}

export interface ImportResponse {
  results: RowResult[];
}

/* ------------------------------------------------------------------ */
/* Value normalisers (labels or codes, forgiving about case/spacing)   */
/* ------------------------------------------------------------------ */

function matchOption(
  options: readonly { value: string; label: string }[],
  raw: string
): string | undefined {
  const v = norm(raw);
  if (!v) return undefined;
  return options.find((o) => norm(o.value) === v || norm(o.label) === v)?.value;
}

export function normaliseAction(raw = ""): string | undefined {
  // Old spellings of de-empanelled ("Di Empaneled", "De-empaneled", ...).
  if (/^d[ei][\s_-]*empane?ll?e?d$/i.test(raw.trim())) return "de_empanelled";
  return matchOption(ALL_ACTION_OPTIONS, raw);
}

/**
 * Accepts a source label/code. Also understands the export format "Others – Media report",
 * so an exported file can be corrected and re-uploaded.
 */
export function normaliseSource(raw = "", other = ""): { source?: string; other: string } {
  const m = raw.match(/^\s*others?\s*[–—:-]\s*(.+)$/i);
  if (m) return { source: "others", other: other.trim() || m[1].trim() };
  return { source: matchOption(COMPLAINT_SOURCE_OPTIONS, raw), other: other.trim() };
}

/**
 * Parse a date typed in a spreadsheet. Day-first, as used in India.
 * Returns YYYY-MM-DD, or undefined if it isn't a valid date.
 */
export function parseImportDate(raw = ""): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  const build = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
    return `${y}-${pad(m)}-${pad(d)}`;
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return build(+m[3], +m[2], +m[1]);
  // "15 Mar 2026" / "15-Mar-2026"
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s,]+(\d{4})$/);
  if (m) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      m[2].slice(0, 3).toLowerCase()
    );
    if (month >= 0) return build(+m[3], month + 1, +m[1]);
  }
  return undefined;
}

export function splitDocuments(raw = ""): string[] {
  return raw
    .split(/[;,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Key used to spot the same record twice (within a file or against the database). */
export function duplicateKey(hospitalId: string, complaintDate: string, actionTaken: string): string {
  return `${hospitalId.trim().toLowerCase()}|${complaintDate}|${actionTaken}`;
}
