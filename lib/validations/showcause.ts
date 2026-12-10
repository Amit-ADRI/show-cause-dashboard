import { z } from "zod";
import { normalizeDistrict } from "@/lib/utils";
import {
  ACTION_VALUES,
  PENALTY,
  REPLY_DUE_DAYS,
  COMPLAINT_SOURCE_OPTIONS,
  COMPLAINT_SOURCE_VALUES,
} from "@/lib/constants";

/**
 * Accepts either the stored value ("nafu_triggers") or the display label
 * ("NAFU Triggers") so Google Form answers map cleanly.
 */
function normaliseComplaintSource(val: unknown): unknown {
  if (typeof val !== "string") return val;
  const v = val.trim();
  if (!v) return undefined;
  const match = COMPLAINT_SOURCE_OPTIONS.find(
    (o) =>
      o.value === v.toLowerCase() || o.label.toLowerCase() === v.toLowerCase()
  );
  return match ? match.value : v;
}

const complaintSourceField = z.preprocess(
  normaliseComplaintSource,
  z.enum(COMPLAINT_SOURCE_VALUES, { error: "Select a valid complaint source" })
);

/** Field length limits (also used as maxLength on the form inputs). */
export const LIMITS = {
  name: 200,
  hospitalId: 50,
  district: 100,
  letterNumber: 100,
  text: 5000,
  document: 200,
  documents: 50,
} as const;

/** Dates before this are almost certainly typos (e.g. year 0202 for 2026). */
export const MIN_DATE = "2000-01-01";

const dateField = z
  .string()
  .or(z.date())
  .transform((val) => new Date(val))
  .refine((d) => !isNaN(d.getTime()), "Invalid date")
  .refine((d) => d.getTime() >= new Date(MIN_DATE).getTime(), "Date is too far in the past. Check the year.");

const text = (max: number = LIMITS.text) =>
  z.string().trim().max(max, `Must be ${max.toLocaleString("en-IN")} characters or fewer`);

/** Empty string / null -> undefined, so optional date inputs can be left blank. */
const optionalDate = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  dateField.optional()
);

const notFuture = (d: Date | undefined) => !d || d.getTime() <= Date.now() + 24 * 60 * 60 * 1000;

const requiredDate = (label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z
      .custom<unknown>((v) => v !== undefined, `${label} is required`)
      .pipe(dateField.refine(notFuture, `${label} cannot be in the future`))
  );

const requiredText = (message: string, max: number = LIMITS.text) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Must be ${max.toLocaleString("en-IN")} characters or fewer`);

const baseCreateSchema = z.object({
  hospitalName: requiredText("Hospital name is required", LIMITS.name),
  // "%" would be decoded again in the hospital page URL and point to a different hospital.
  hospitalId: requiredText("Hospital ID is required", LIMITS.hospitalId).refine(
    (v) => !v.includes("%"),
    "Hospital ID cannot contain %"
  ),
  district: requiredText("District is required", LIMITS.district).transform(normalizeDistrict),
  remarks: text().optional().default(""),
  requiredDocuments: z
    .union([z.array(z.string()), z.string()])
    .transform((val) =>
      (typeof val === "string" ? val.split(",") : val).map((s) => s.trim()).filter(Boolean)
    )
    .pipe(
      z
        .array(z.string().max(LIMITS.document, `Each document name must be ${LIMITS.document} characters or fewer`))
        .max(LIMITS.documents, `At most ${LIMITS.documents} documents`)
    )
    .optional()
    .default([]),
  complaintSource: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    complaintSourceField.optional()
  ),
  complaintSourceOther: text(LIMITS.name).optional().default(""),
  complaintDate: optionalDate.refine(notFuture, "Complaint date cannot be in the future"),
  letterNumber: text(LIMITS.letterNumber).optional().default(""),
  letterDate: optionalDate.refine(notFuture, "Letter date cannot be in the future"),
  replyDueDays: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce
      .number({ error: "Enter the number of days" })
      .int("Enter whole days")
      .min(1, "At least 1 day")
      .max(365, "At most 365 days")
      .optional()
      .default(REPLY_DUE_DAYS)
  ),
  sourceId: z.string().max(LIMITS.name).optional().default(""),
  submittedAt: dateField,
});

/** A complaint is received before the show cause letter is issued for it. */
const complaintBeforeLetter = <T extends { complaintDate?: Date; letterDate?: Date }>(d: T) =>
  !d.complaintDate || !d.letterDate || d.complaintDate.getTime() <= d.letterDate.getTime();
const complaintBeforeLetterIssue = {
  message: "Complaint date cannot be after the letter date",
  path: ["complaintDate"],
};

const otherSourceRule = <T extends { complaintSource?: string; complaintSourceOther: string }>(d: T) =>
  d.complaintSource !== "others" || d.complaintSourceOther.length > 0;
const otherSourceIssue = {
  message: "Please specify the complaint source",
  path: ["complaintSourceOther"],
};

/** Used by the Google Form integration. Any action text is kept as-is for backward compatibility. */
export const createShowcauseSchema = baseCreateSchema.extend({
  actionTaken: z.string().trim().optional(),
});

/** Bulk upload: like the dashboard form, but the letter is optional and a known action may be given. */
export const importRowSchema = baseCreateSchema
  .extend({ actionTaken: z.string().optional() })
  .refine(otherSourceRule, otherSourceIssue)
  .refine(complaintBeforeLetter, complaintBeforeLetterIssue);

/**
 * Dashboard "Add Record" form. A new record always starts as a show cause,
 * so the show cause letter number and date are mandatory.
 */
export const dashboardSubmitSchema = baseCreateSchema
  .extend({
    letterNumber: requiredText("Letter number is required", LIMITS.letterNumber),
    letterDate: requiredDate("Letter date"),
  })
  .refine(otherSourceRule, otherSourceIssue)
  .refine(complaintBeforeLetter, complaintBeforeLetterIssue);

/* ------------------------------------------------------------------ */
/* Workflow updates (PATCH /api/showcauses/:id)                        */
/* ------------------------------------------------------------------ */

const actionOrderFields = {
  actions: z
    .array(z.enum(ACTION_VALUES, { error: "Select a valid action" }))
    .min(1, "Select at least one action")
    .transform((a) => [...new Set(a)]),
  letterNumber: requiredText("Letter number is required", LIMITS.letterNumber),
  letterDate: requiredDate("Letter date"),
  remarks: text().optional().default(""),
  penaltyAmount: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.coerce
      .number({ error: "Enter the penalty amount" })
      .positive("Penalty amount must be more than 0")
      .max(1_000_000_000, "Amount is too large")
      .optional()
  ),
};

/** A penalty must state its amount; the amount means nothing without a penalty. */
const penaltyRule = <T extends { actions: string[]; penaltyAmount?: number }>(d: T) =>
  !d.actions.includes(PENALTY) || (d.penaltyAmount ?? 0) > 0;
const penaltyIssue = { message: "Enter the penalty amount", path: ["penaltyAmount"] };

export const updateShowcauseSchema = z.discriminatedUnion("step", [
  /** Was a reply to the show cause received? */
  z
    .object({
      step: z.literal("reply"),
      received: z.boolean({ error: "Select whether a reply was received" }),
      replyDate: optionalDate.refine(notFuture, "Reply date cannot be in the future"),
      remarks: text().optional().default(""),
    })
    .refine((d) => !d.received || d.remarks.length > 0, {
      message: "Enter the explanation / remarks from the reply",
      path: ["remarks"],
    }),
  /** Decision: act directly. */
  z.object({ step: z.literal("direct_action"), ...actionOrderFields }).refine(penaltyRule, penaltyIssue),
  /** Decision: refer to committee, with its findings. */
  z.object({
    step: z.literal("committee_review"),
    committeeName: requiredText("Committee name is required", LIMITS.name),
    findings: requiredText("Committee findings are required"),
    reviewDate: requiredDate("Review date"),
  }),
  /** Action after committee review, or a further action on a closed case. */
  z.object({ step: z.literal("action"), ...actionOrderFields }).refine(penaltyRule, penaltyIssue),
  /** Close the case (from any open stage). */
  z.object({
    step: z.literal("close"),
    remarks: requiredText("Closure remarks are required"),
  }),
  /** Reopen a closed case; it returns to the stage it was closed from. */
  z.object({
    step: z.literal("reopen"),
    remarks: requiredText("Reason for reopening is required"),
  }),
  /** Free-text note at any stage. */
  z.object({
    step: z.literal("note"),
    note: requiredText("Enter a note"),
    eventDate: optionalDate.refine(notFuture, "Date cannot be in the future"),
  }),
]);

export const showcauseQuerySchema = z.object({
  search: z.string().max(200).optional(),
  actionTaken: z.string().optional(),
  stage: z.string().optional(),
  complaintSource: z.string().optional(),
  district: z.string().optional(),
  hospitalId: z.string().optional(),
  startDate: z.string().optional(),
  overdue: z.string().optional(),
  endDate: z.string().optional(),
  sortBy: z
    .enum([
      "createdAt",
      "updatedAt",
      "submittedAt",
      "complaintDate",
      "letterDate",
      "complaintSource",
      "hospitalName",
      "district",
    ])
    .catch("createdAt")
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

export type CreateShowcauseInput = z.infer<typeof createShowcauseSchema>;
export type UpdateShowcauseInput = z.infer<typeof updateShowcauseSchema>;
export type ShowcauseQuery = z.infer<typeof showcauseQuerySchema>;
