export { cn } from "cn";
import { COMPLAINT_SOURCE_LABELS } from "@/lib/constants";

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

/** Short, human-friendly reference number derived from the record id. */
export function noticeRef(id: string): string {
  return `REC-${id.slice(-6).toUpperCase()}`;
}

export function complaintSourceLabel(
  source?: string,
  other?: string
): string {
  if (!source) return "-";
  if (source === "others" && other) return `Others – ${other}`;
  return COMPLAINT_SOURCE_LABELS[source] || source;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildMongoFilter(params: {
  search?: string;
  actionTaken?: string;
  complaintSource?: string;
  district?: string;
  hospitalId?: string;
  startDate?: string;
  endDate?: string;
}): Record<string, unknown> {
  const filter: Record<string, unknown> = {};

  if (params.search) {
    const q = escapeRegex(params.search);
    filter.$or = [
      { hospitalName: { $regex: q, $options: "i" } },
      { hospitalId: { $regex: q, $options: "i" } },
      { district: { $regex: q, $options: "i" } },
      { remarks: { $regex: q, $options: "i" } },
    ];
  }

  if (params.actionTaken) filter.actionTaken = params.actionTaken;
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
    filter.submittedAt = dateFilter;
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
