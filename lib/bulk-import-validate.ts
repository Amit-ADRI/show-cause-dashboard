import type { z } from "zod";
import { dashboardSubmitSchema } from "@/lib/validations/showcause";
import { todayInputValue } from "@/lib/utils";
import {
  duplicateKey,
  normaliseAction,
  normaliseSource,
  parseImportDate,
  splitDocuments,
  type ImportRow,
  type RowResult,
} from "@/lib/bulk-import";

/** Server-side validation of one uploaded row (no database access). */
export type Prepared = {
  row: ImportRow;
  result: RowResult;
  data?: z.infer<typeof dashboardSubmitSchema>;
  key?: string;
};

/** Convert one row of spreadsheet text into a validated record (or a list of errors). */
export function prepareImportRow(row: ImportRow, submittedAt: Date): Prepared {
  const errors: string[] = [];
  const result: RowResult = { rowNumber: row.rowNumber, ok: false, errors };

  const action = normaliseAction(row.actionTaken);
  if (row.actionTaken?.trim() && !action) errors.push(`Unknown action “${row.actionTaken}”`);

  const { source, other } = normaliseSource(row.complaintSource, row.complaintSourceOther);
  if (row.complaintSource?.trim() && !source) errors.push(`Unknown complaint source “${row.complaintSource}”`);

  const complaintDate = parseImportDate(row.complaintDate);
  if (row.complaintDate?.trim() && !complaintDate)
    errors.push(`Invalid complaint date “${row.complaintDate}” (use DD-MM-YYYY)`);
  else if (complaintDate && complaintDate > todayInputValue()) errors.push("Complaint date is in the future");

  const parsed = dashboardSubmitSchema.safeParse({
    hospitalName: row.hospitalName ?? "",
    hospitalId: row.hospitalId ?? "",
    district: row.district ?? "",
    remarks: (row.remarks ?? "").trim(),
    requiredDocuments: splitDocuments(row.requiredDocuments),
    // Unknown values were reported above; pass the raw text so "missing" is still detected.
    actionTaken: action ?? (row.actionTaken ? "_invalid" : ""),
    complaintSource: source ?? (row.complaintSource?.trim() ? "_invalid" : ""),
    complaintSourceOther: other,
    complaintDate: complaintDate ?? (row.complaintDate?.trim() ? "_invalid" : ""),
    submittedAt,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "");
      // Skip the generic messages for values we already explained above.
      if (field === "actionTaken" && row.actionTaken?.trim()) continue;
      if (field === "complaintSource" && row.complaintSource?.trim()) continue;
      if (field === "complaintDate" && row.complaintDate?.trim()) continue;
      const msg =
        field === "complaintDate" ? "Complaint date is required" :
        field === "complaintSource" ? "Complaint source is required" :
        issue.message;
      if (!errors.includes(msg)) errors.push(msg);
    }
  }

  if (errors.length || !parsed.success) return { row, result };

  result.ok = true;
  return {
    row,
    result,
    data: parsed.data,
    key: duplicateKey(parsed.data.hospitalId, complaintDate!, parsed.data.actionTaken),
  };
}

