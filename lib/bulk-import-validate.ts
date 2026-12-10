import type { z } from "zod";
import { importRowSchema } from "@/lib/validations/showcause";
import { SHOW_CAUSE } from "@/lib/constants";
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
  data?: z.infer<typeof importRowSchema> & { actionTaken: string };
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

  const letterDate = parseImportDate(row.letterDate);
  if (row.letterDate?.trim() && !letterDate)
    errors.push(`Invalid letter date “${row.letterDate}” (use DD-MM-YYYY)`);
  else if (letterDate && letterDate > todayInputValue()) errors.push("Letter date is in the future");

  const parsed = importRowSchema.safeParse({
    hospitalName: row.hospitalName ?? "",
    hospitalId: row.hospitalId ?? "",
    district: row.district ?? "",
    remarks: (row.remarks ?? "").trim(),
    requiredDocuments: splitDocuments(row.requiredDocuments),
    // Unknown values were reported above; leave them out so they aren't reported twice.
    actionTaken: action ?? SHOW_CAUSE,
    complaintSource: source ?? "",
    complaintSourceOther: other,
    complaintDate: complaintDate ?? "",
    letterNumber: row.letterNumber ?? "",
    letterDate: letterDate ?? "",
    replyDueDays: row.replyDueDays?.trim() || undefined,
    submittedAt,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "");
      // Skip the generic messages for values we already explained above.
      if (field === "complaintDate" && complaintDate) continue;
      if (field === "letterDate" && letterDate) continue;
      if (!errors.includes(issue.message)) errors.push(issue.message);
    }
  }

  if (errors.length || !parsed.success) return { row, result };

  result.ok = true;
  const actionTaken = parsed.data.actionTaken || SHOW_CAUSE;
  return {
    row,
    result,
    data: { ...parsed.data, actionTaken },
    key: duplicateKey(parsed.data.hospitalId, complaintDate ?? "", actionTaken),
  };
}

