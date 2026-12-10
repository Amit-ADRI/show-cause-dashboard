export { cn } from "cn";
import { ACTION_LABELS, COMPLAINT_SOURCE_LABELS, REPLY_DUE_DAYS, SHOW_CAUSE, STAGE_LABELS } from "@/lib/constants";

export function formatDate(date: string | Date | undefined | null): string {
  if (!date) return "-";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(date: string | Date | undefined | null): string {
  if (!date) return "-";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Today's date as YYYY-MM-DD in local time (for <input type="date">). */
export function todayInputValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** How a record is identified to users: its show cause letter number (and date). */
export function letterLabel(
  r: { letterNumber?: string; letterDate?: string | Date },
  withDate = false
): string {
  if (!r.letterNumber) return "No letter no.";
  return withDate && r.letterDate ? `${r.letterNumber} · ${formatDate(r.letterDate)}` : r.letterNumber;
}

export function complaintSourceLabel(
  source?: string,
  other?: string
): string {
  if (!source) return "-";
  if (source === "others" && other) return `Others – ${other}`;
  return COMPLAINT_SOURCE_LABELS[source] || source;
}

/** Normalise `actionTaken` (array, legacy single string or comma-joined audit value) to a list. */
export function toActions(value: string[] | string | undefined | null): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : value.split(",");
  return list.map((v) => v.trim()).filter(Boolean);
}

export function actionLabel(value: string): string {
  return ACTION_LABELS[value] || value;
}

/** "FIR, Suspension" for display. */
export function actionsLabel(value: string[] | string | undefined | null): string {
  const list = toActions(value);
  return list.length ? list.map(actionLabel).join(", ") : "-";
}

/** Stage of a record; records saved before the workflow existed are inferred from their action. */
export function stageOf(r: { stage?: string; actionTaken?: string[] | string }): string {
  if (r.stage) return r.stage;
  const a = toActions(r.actionTaken);
  return a.length === 0 || (a.length === 1 && a[0] === SHOW_CAUSE) ? "awaiting_reply" : "action_taken";
}

/** Action(s) as users should read them: a case closed before any action says so. */
export function currentActionLabel(r: { stage?: string; actionTaken?: string[] | string }): string {
  const real = toActions(r.actionTaken).filter((a) => a !== SHOW_CAUSE);
  if (real.length) return actionsLabel(real);
  return stageOf(r) === "closed" ? "No action (closed)" : actionsLabel(r.actionTaken);
}

export function stageLabel(stage: string | undefined): string {
  return (stage && STAGE_LABELS[stage]) || stage || "-";
}

/** One spelling per district: trimmed, single spaces, Title Case ("  patna  city" -> "Patna City"). */
export function normalizeDistrict(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
}

/** Mongo $expr: the case's reply deadline (letter date + its reply days) has passed. */
export function overdueExpr(now = new Date()) {
  return {
    $lt: [
      {
        $dateAdd: {
          startDate: "$letterDate",
          unit: "day",
          amount: { $ifNull: ["$replyDueDays", REPLY_DUE_DAYS] },
        },
      },
      now,
    ],
  };
}

/** Last day for the hospital's reply, or null without a letter date. */
export function replyDueDate(r: { letterDate?: string | Date; replyDueDays?: number }): Date | null {
  if (!r.letterDate) return null;
  const d = new Date(r.letterDate);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getTime() + (r.replyDueDays ?? REPLY_DUE_DAYS) * 86_400_000);
}

/** Still awaiting a reply after the deadline. */
export function isReplyOverdue(
  r: { stage?: string; actionTaken?: string[] | string; letterDate?: string | Date; replyDueDays?: number },
  now = new Date()
): boolean {
  const due = replyDueDate(r);
  return stageOf(r) === "awaiting_reply" && !!due && due.getTime() < now.getTime();
}

/** Indian rupee amount: 50000 -> "₹50,000". */
export function formatRupees(n: number | null | undefined): string {
  if (n === null || n === undefined || isNaN(n)) return "-";
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildMongoFilter(params: {
  search?: string;
  actionTaken?: string;
  stage?: string;
  complaintSource?: string;
  district?: string;
  hospitalId?: string;
  startDate?: string;
  endDate?: string;
  /** "1": only cases still waiting for a reply past the deadline. */
  overdue?: string;
}): Record<string, unknown> {
  const filter: Record<string, unknown> = {};

  if (params.search) {
    const q = escapeRegex(params.search);
    filter.$or = [
      { hospitalName: { $regex: q, $options: "i" } },
      { hospitalId: { $regex: q, $options: "i" } },
      { district: { $regex: q, $options: "i" } },
      { remarks: { $regex: q, $options: "i" } },
      { letterNumber: { $regex: q, $options: "i" } },
      { "actionOrders.letterNumber": { $regex: q, $options: "i" } },
    ];
  }

  // actionTaken is an array: matching a single value matches any element.
  if (params.actionTaken) filter.actionTaken = params.actionTaken;
  if (params.stage) filter.stage = params.stage;
  if (params.overdue === "1") {
    filter.stage = "awaiting_reply";
    filter.$expr = overdueExpr();
  }
  if (params.complaintSource) filter.complaintSource = params.complaintSource;
  if (params.hospitalId) filter.hospitalId = params.hospitalId;

  if (params.district) {
    filter.district = { $regex: escapeRegex(params.district), $options: "i" };
  }

  if (params.startDate || params.endDate) {
    const dateFilter: Record<string, Date> = {};
    if (params.startDate) dateFilter.$gte = new Date(params.startDate);
    if (params.endDate) {
      // make the end date inclusive of the whole day
      const end = new Date(params.endDate);
      end.setUTCHours(23, 59, 59, 999);
      dateFilter.$lte = end;
    }
    // Officers think in letter dates, not the moment a record was typed in.
    filter.letterDate = dateFilter;
  }

  return filter;
}

/** Whole days elapsed since the given date (0 for today / invalid). */
export function daysSince(date: string | Date | undefined | null): number {
  if (!date) return 0;
  const d = new Date(date);
  if (isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
}

/** Compact relative time: "today", "3d ago", "5w ago", "4mo ago". */
export function timeAgo(date: string | Date | undefined | null): string {
  if (!date) return "-";
  const days = daysSince(date);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** decodeURIComponent that never throws (route params may already be decoded). */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
