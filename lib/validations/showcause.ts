import { z } from "zod";
import {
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

const dateField = z
  .string()
  .or(z.date())
  .transform((val) => new Date(val))
  .refine((d) => !isNaN(d.getTime()), "Invalid date");

const baseCreateSchema = z.object({
  hospitalName: z.string().trim().min(1, "Hospital name is required"),
  hospitalId: z.string().trim().min(1, "Hospital ID is required"),
  district: z.string().trim().min(1, "District is required"),
  remarks: z.string().min(1, "Remarks are required"),
  requiredDocuments: z
    .union([z.array(z.string()), z.string()])
    .transform((val) =>
      typeof val === "string"
        ? val
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : val
    )
    .optional()
    .default([]),
  actionTaken: z.string().min(1, "Action taken is required"),
  complaintSourceOther: z.string().trim().optional().default(""),
  sourceId: z.string().optional().default(""),
  submittedAt: dateField,
});

/** Used by the Google Form integration: new fields optional for backward compatibility. */
export const createShowcauseSchema = baseCreateSchema.extend({
  complaintSource: complaintSourceField.optional(),
  complaintDate: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    dateField.optional()
  ),
});

/** Used by the dashboard submit form: complaint source + date are mandatory. */
export const dashboardSubmitSchema = baseCreateSchema
  .extend({
    complaintSource: complaintSourceField,
    complaintDate: dateField,
  })
  .refine(
    (d) => d.complaintSource !== "others" || d.complaintSourceOther.length > 0,
    {
      message: "Please specify the complaint source",
      path: ["complaintSourceOther"],
    }
  );

export const updateShowcauseSchema = z.object({
  actionTaken: z.string().min(1).optional(),
  remarks: z.string().optional(),
  auditNote: z.string().optional(),
  /** Date the action change actually took effect. Defaults to now. */
  eventDate: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    dateField.optional()
  ),
});

export const showcauseQuerySchema = z.object({
  search: z.string().optional(),
  actionTaken: z.string().optional(),
  complaintSource: z.string().optional(),
  district: z.string().optional(),
  hospitalId: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sortBy: z
    .enum([
      "createdAt",
      "updatedAt",
      "submittedAt",
      "complaintDate",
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
