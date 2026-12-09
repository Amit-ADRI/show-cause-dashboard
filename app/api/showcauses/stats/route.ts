import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { REPLY_DUE_DAYS, STAGE_OPTIONS } from "@/lib/constants";

const STAGE_ORDER: string[] = STAGE_OPTIONS.map((s) => s.value);

/** Dates are bucketed in Indian time so a record entered at 1 a.m. IST lands on the right day. */
const TZ = "Asia/Kolkata";
const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD (or YYYY-MM) of a date in IST. */
function istKey(d: Date, monthOnly = false): string {
  const s = d.toLocaleDateString("en-CA", { timeZone: TZ }); // en-CA gives YYYY-MM-DD
  return monthOnly ? s.slice(0, 7) : s;
}

/** Last `n` IST months as YYYY-MM keys, oldest first. */
function lastMonths(n: number, now: Date): string[] {
  const [y, m] = istKey(now, true).split("-").map(Number);
  const keys: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

type Row = { _id: string | null; count: number };

export async function GET() {
  try {
    await connectDB();

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * DAY_MS);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const months = lastMonths(12, now);
    const firstMonthStart = new Date(`${months[0]}-01T00:00:00+05:30`);

    // When the complaint was received; older Google Form rows may only have a submission date.
    const effectiveDate = { $ifNull: ["$complaintDate", "$submittedAt"] };

    const [
      total,
      hospitalIds,
      last30Days,
      prev30Days,
      thisMonth,
      overdueReplies,
      byDistrictAgg,
      byActionAgg,
      byStageAgg,
      bySourceAgg,
      dailyTrendAgg,
      monthlyAgg,
      topHospitalsAgg,
    ] = await Promise.all([
      Showcause.countDocuments(),
      Showcause.distinct("hospitalId"),
      Showcause.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      Showcause.countDocuments({ createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }),
      Showcause.countDocuments({ createdAt: { $gte: monthStart } }),
      // Still waiting for a reply after the deadline.
      Showcause.countDocuments({
        stage: "awaiting_reply",
        letterDate: { $lt: new Date(now.getTime() - REPLY_DUE_DAYS * DAY_MS) },
      }),
      Showcause.aggregate([
        // Group ignoring case/spacing so "patna" and "Patna" are one district.
        { $group: { _id: { $toLower: { $trim: { input: "$district" } } }, name: { $first: "$district" }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 15 },
      ]),
      // A record with several actions counts once under each of them.
      Showcause.aggregate([
        { $unwind: "$actionTaken" },
        // Show cause is the starting point, not an action taken.
        { $match: { actionTaken: { $ne: "show_cause" } } },
        { $group: { _id: "$actionTaken", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Showcause.aggregate([
        { $group: { _id: "$stage", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Showcause.aggregate([
        { $group: { _id: "$complaintSource", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Showcause.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TZ } },
            count: { $sum: 1 },
          },
        },
      ]),
      Showcause.aggregate([
        { $addFields: { _eff: effectiveDate } },
        { $match: { _eff: { $gte: firstMonthStart } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$_eff", timezone: TZ } },
            count: { $sum: 1 },
          },
        },
      ]),
      Showcause.aggregate([
        { $sort: { updatedAt: -1 } },
        {
          $group: {
            _id: "$hospitalId",
            hospitalName: { $first: "$hospitalName" },
            district: { $first: "$district" },
            count: { $sum: 1 },
            lastComplaint: { $max: effectiveDate },
          },
        },
        { $sort: { count: -1, lastComplaint: -1 } },
        { $limit: 6 },
      ]),
    ]);

    // Fill gaps with zeros so the trend lines drop to 0 instead of bridging empty days/months.
    const daily = new Map((dailyTrendAgg as Row[]).map((r) => [r._id, r.count]));
    const dailyTrend = Array.from({ length: 30 }, (_, i) => {
      const date = istKey(new Date(now.getTime() - (29 - i) * DAY_MS));
      return { date, count: daily.get(date) ?? 0 };
    });
    const monthly = new Map((monthlyAgg as Row[]).map((r) => [r._id, r.count]));
    const monthlyTrend = months.map((month) => ({ month, count: monthly.get(month) ?? 0 }));

    return NextResponse.json({
      total,
      hospitals: hospitalIds.length,
      last30Days,
      prev30Days,
      thisMonth,
      overdueReplies,
      replyDueDays: REPLY_DUE_DAYS,
      byDistrict: byDistrictAgg.map((i: Row & { name: string }) => ({ district: i.name.trim(), count: i.count })),
      byAction: byActionAgg.map((i: Row) => ({ action: i._id, count: i.count })),
      byStage: (byStageAgg as Row[])
        .sort((a, b) => STAGE_ORDER.indexOf(a._id ?? "") - STAGE_ORDER.indexOf(b._id ?? ""))
        .map((i) => ({ stage: i._id ?? "awaiting_reply", count: i.count })),
      bySource: bySourceAgg.map((i: Row) => ({ source: i._id || "unspecified", count: i.count })),
      dailyTrend,
      monthlyTrend,
      topHospitals: topHospitalsAgg.map(
        (h: { _id: string; hospitalName: string; district: string; count: number; lastComplaint: Date }) => ({
          hospitalId: h._id,
          hospitalName: h.hospitalName,
          district: h.district,
          count: h.count,
          lastComplaint: h.lastComplaint,
        })
      ),
    });
  } catch (error) {
    console.error("Stats error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
