import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { buildReport, isoDay, periodRange, PERIOD_OPTIONS, type ReportRecord } from "@/lib/reports";
import { ACTION_LABELS, COMPLAINT_SOURCE_LABELS, STAGE_LABELS } from "@/lib/constants";
import { escapeRegex, formatDate } from "@/lib/utils";

/** Reports are computed in memory; beyond this the caller is told the figures are partial. */
const MAX_RECORDS = 50_000;

const BASIS = {
  letterDate: "Show cause letter date",
  complaintDate: "Complaint date",
  createdAt: "Date entered",
} as const;

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const reportQuerySchema = z.object({
  period: z.enum(PERIOD_OPTIONS.map((p) => p.value) as [string, ...string[]]).catch("all").default("all"),
  from: ymd,
  to: ymd,
  basis: z.enum(["letterDate", "complaintDate", "createdAt"]).catch("letterDate").default("letterDate"),
  district: z.string().trim().max(100).optional(),
  hospital: z.string().trim().max(200).optional(),
  stage: z.string().max(50).optional(),
  action: z.string().max(50).optional(),
  source: z.string().max(50).optional(),
  replyDueDays: z.coerce.number().int().min(1).max(365).catch(15).default(15),
});

export async function GET(request: NextRequest) {
  try {
    const q = reportQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const today = isoDay(new Date())!;
    const range = q.period === "custom" ? { from: q.from, to: q.to } : periodRange(q.period, today);

    const filter: Record<string, unknown> = {};
    const filterText: string[] = [];

    if (range && (range.from || range.to)) {
      const d: Record<string, Date> = {};
      // Dates are compared in IST: "1 Apr" means from 00:00 IST.
      if (range.from) d.$gte = new Date(`${range.from}T00:00:00+05:30`);
      if (range.to) d.$lte = new Date(`${range.to}T23:59:59.999+05:30`);
      filter[q.basis] = d;
      const periodLabel = PERIOD_OPTIONS.find((p) => p.value === q.period)?.label;
      filterText.push(
        `${BASIS[q.basis]}: ${range.from ? formatDate(range.from) : "start"} to ${range.to ? formatDate(range.to) : "today"}` +
          (q.period !== "custom" && periodLabel ? ` (${periodLabel})` : "")
      );
    } else {
      filterText.push("Period: all time");
    }
    if (q.district) {
      filter.district = { $regex: `^\\s*${escapeRegex(q.district)}\\s*$`, $options: "i" };
      filterText.push(`District: ${q.district}`);
    }
    if (q.hospital) {
      const re = { $regex: escapeRegex(q.hospital), $options: "i" };
      filter.$or = [{ hospitalName: re }, { hospitalId: re }];
      filterText.push(`Hospital: ${q.hospital}`);
    }
    if (q.stage) {
      filter.stage = q.stage;
      filterText.push(`Stage: ${STAGE_LABELS[q.stage] ?? q.stage}`);
    }
    if (q.action) {
      // Any case that ever had this action ordered, or has it in force.
      const actionFilter = { $or: [{ actionTaken: q.action }, { "actionOrders.actions": q.action }] };
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, actionFilter];
        delete filter.$or;
      } else Object.assign(filter, actionFilter);
      filterText.push(`Action: ${ACTION_LABELS[q.action] ?? q.action}`);
    }
    if (q.source) {
      filter.complaintSource = q.source === "unspecified" ? { $in: ["", null] } : q.source;
      filterText.push(`Source: ${q.source === "unspecified" ? "Not specified" : COMPLAINT_SOURCE_LABELS[q.source] ?? q.source}`);
    }

    await connectDB();
    const records = await Showcause.find(filter)
      .select({
        hospitalName: 1, hospitalId: 1, district: 1, letterNumber: 1, letterDate: 1,
        complaintSource: 1, complaintSourceOther: 1, complaintDate: 1, remarks: 1,
        actionTaken: 1, stage: 1, reply: 1, decision: 1, committeeReview: 1,
        actionOrders: 1, closure: 1, createdAt: 1,
        "auditLog.action": 1, "auditLog.eventDate": 1, "auditLog.timestamp": 1,
      })
      .sort({ letterDate: -1, createdAt: -1 })
      .limit(MAX_RECORDS + 1)
      .lean();

    const truncated = records.length > MAX_RECORDS;
    const report = buildReport(
      (truncated ? records.slice(0, MAX_RECORDS) : records) as unknown as ReportRecord[],
      { replyDueDays: q.replyDueDays },
      { filterText, truncated }
    );
    return NextResponse.json(report);
  } catch (error) {
    console.error("Report error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
