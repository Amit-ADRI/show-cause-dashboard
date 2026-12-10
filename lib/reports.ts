/**
 * Report engine: turns show cause records into MIS report sections.
 * Pure functions (no database / browser APIs) so the API computes and the client exports.
 */
import {
  ACTION_LABELS,
  ACTION_OPTIONS,
  COMPLAINT_SOURCE_LABELS,
  DECISION_LABELS,
  REVOKE,
  SHOW_CAUSE,
  STAGE_LABELS,
  STAGE_OPTIONS,
} from "@/lib/constants";
import { stageOf, toActions } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type ColumnType = "text" | "number" | "date" | "percent" | "days" | "currency";

export interface ReportColumn {
  key: string;
  label: string;
  type?: ColumnType;
}

export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface ReportSection {
  key: string;
  title: string;
  description: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  /** Optional totals row (same keys as rows). */
  totals?: ReportRow;
}

export interface ReportSummary {
  total: number;
  hospitals: number;
  districts: number;
  open: number;
  closed: number;
  closedWithAction: number;
  closedWithoutAction: number;
  byStage: Record<string, number>;
  replyRecorded: number;
  replyReceived: number;
  noReply: number;
  /** % of recorded replies where the hospital replied. */
  replyRate: number | null;
  overdueReplies: number;
  committeeReferred: number;
  directAction: number;
  actionOrders: number;
  /** Total of all penalty amounts ordered (rupees). */
  totalPenalty: number;
  avgDaysToReply: number | null;
  avgDaysToAction: number | null;
  avgDaysToClose: number | null;
}

export interface ReportBundle {
  generatedAt: string;
  /** Human-readable description of the filters, for report headers. */
  filterText: string[];
  /** True when the record cap was hit and figures are partial. */
  truncated: boolean;
  summary: ReportSummary;
  sections: ReportSection[];
}

/** The record fields the engine reads (a lean Mongo document). */
export interface ReportRecord {
  _id: unknown;
  hospitalName: string;
  hospitalId: string;
  district: string;
  letterNumber?: string;
  letterDate?: Date | string;
  replyDueDays?: number;
  complaintSource?: string;
  complaintSourceOther?: string;
  complaintDate?: Date | string;
  remarks?: string;
  actionTaken?: string[] | string;
  stage?: string;
  reply?: { received: boolean; date?: Date | string; remarks?: string };
  decision?: string;
  committeeReview?: { committeeName?: string; findings: string; reviewDate: Date | string };
  actionOrders?: {
    actions: string[];
    letterNumber: string;
    letterDate: Date | string;
    remarks?: string;
    penaltyAmount?: number;
    via: string;
  }[];
  closure?: { date: Date | string; remarks: string; previousStage?: string };
  auditLog?: { action: string; timestamp?: Date | string; eventDate?: Date | string }[];
  createdAt?: Date | string;
}

export interface ReportOptions {
  /** Reply days for records saved before each case had its own deadline. */
  defaultReplyDays: number;
  /** "Today" for ageing; injectable for tests. */
  now?: Date;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const DAY = 86_400_000;

function toDate(v: Date | string | undefined | null): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

/** YYYY-MM-DD in Indian time (how officers think about dates). */
export function isoDay(v: Date | string | undefined | null): string | null {
  const d = toDate(v);
  return d ? d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : null;
}

/** Whole days between two dates (calendar days, IST), or null. */
function daysBetween(a: Date | string | undefined | null, b: Date | string | undefined | null): number | null {
  const x = isoDay(a);
  const y = isoDay(b);
  if (!x || !y) return null;
  return Math.round((Date.parse(y) - Date.parse(x)) / DAY);
}

function avg(values: (number | null)[]): number | null {
  const v = values.filter((n): n is number => n !== null && n >= 0);
  return v.length ? Math.round((v.reduce((s, n) => s + n, 0) / v.length) * 10) / 10 : null;
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

const label = (code: string) => ACTION_LABELS[code] || code;
const actionText = (codes: string[]) => codes.map(label).join(", ");

function sourceText(r: ReportRecord): string {
  if (!r.complaintSource) return "Not specified";
  if (r.complaintSource === "others" && r.complaintSourceOther) return `Others – ${r.complaintSourceOther}`;
  return COMPLAINT_SOURCE_LABELS[r.complaintSource] || r.complaintSource;
}

/** Group key that ignores case/spacing ("patna" and "Patna " are one district). */
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Actions in force excluding the initial show cause. */
function realActions(r: ReportRecord): string[] {
  return toActions(r.actionTaken).filter((a) => a !== SHOW_CAUSE);
}

/** When the case entered its current stage: the last workflow event (notes don't count). */
function stageSince(r: ReportRecord): Date | null {
  const events = (r.auditLog ?? []).filter((e) => e.action !== "NOTE_ADDED");
  const last = events[events.length - 1];
  return toDate(last?.eventDate ?? last?.timestamp) ?? toDate(r.letterDate) ?? toDate(r.createdAt);
}

export const AGEING_BUCKETS = [
  { key: "d0_15", label: "0–15 days", max: 15 },
  { key: "d16_30", label: "16–30 days", max: 30 },
  { key: "d31_60", label: "31–60 days", max: 60 },
  { key: "d61_90", label: "61–90 days", max: 90 },
  { key: "d90p", label: "Over 90 days", max: Infinity },
] as const;

function bucketOf(days: number) {
  return AGEING_BUCKETS.find((b) => days <= b.max)!;
}

const OPEN_STAGES = ["awaiting_reply", "decision_pending", "committee_review", "action_taken"];
const ACTION_CODES = [...ACTION_OPTIONS.map((o) => o.value), REVOKE] as string[];

function outcome(r: ReportRecord): string {
  const stage = stageOf(r);
  const acts = realActions(r);
  if (stage === "closed") return acts.length ? `Closed after ${actionText(acts)}` : "Closed without action";
  if (acts.length) return actionText(acts);
  return STAGE_LABELS[stage] || stage;
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export function buildReport(
  records: ReportRecord[],
  opts: ReportOptions,
  meta: { filterText: string[]; truncated: boolean }
): ReportBundle {
  const now = opts.now ?? new Date();
  const today = isoDay(now)!;

  // Per-record derived values, computed once.
  const rows = records.map((r) => {
    const stage = stageOf(r);
    const orders = r.actionOrders ?? [];
    const firstOrder = orders[0];
    const since = stageSince(r);
    return {
      r,
      id: String(r._id),
      stage,
      acts: realActions(r),
      orders,
      open: stage !== "closed",
      daysToReply: r.reply?.received ? daysBetween(r.letterDate, r.reply.date) : null,
      daysToAction: firstOrder ? daysBetween(r.letterDate, firstOrder.letterDate) : null,
      daysToClose: r.closure ? daysBetween(r.letterDate, r.closure.date) : null,
      since,
      daysInStage: since ? Math.max(0, daysBetween(since, now) ?? 0) : 0,
      daysSinceLetter: r.letterDate ? Math.max(0, daysBetween(r.letterDate, now) ?? 0) : null,
      replyDays: r.replyDueDays ?? opts.defaultReplyDays,
      replyDueBy: r.letterDate
        ? isoDay(new Date(toDate(r.letterDate)!.getTime() + (r.replyDueDays ?? opts.defaultReplyDays) * DAY))
        : null,
      penaltyTotal: orders.reduce((s, o) => s + (o.penaltyAmount ?? 0), 0),
    };
  });

  /* ---------------- summary ---------------- */
  const byStage = Object.fromEntries(STAGE_OPTIONS.map((s) => [s.value, 0])) as Record<string, number>;
  for (const x of rows) byStage[x.stage] = (byStage[x.stage] ?? 0) + 1;
  const closed = rows.filter((x) => !x.open);
  const replied = rows.filter((x) => x.r.reply);
  const overdue = rows.filter(
    (x) => x.stage === "awaiting_reply" && x.replyDueBy !== null && x.replyDueBy < today
  );

  const summary: ReportSummary = {
    total: rows.length,
    hospitals: new Set(rows.map((x) => norm(x.r.hospitalId))).size,
    districts: new Set(rows.map((x) => norm(x.r.district))).size,
    open: rows.length - closed.length,
    closed: closed.length,
    closedWithAction: closed.filter((x) => x.acts.length).length,
    closedWithoutAction: closed.filter((x) => !x.acts.length).length,
    byStage,
    replyRecorded: replied.length,
    replyReceived: replied.filter((x) => x.r.reply!.received).length,
    noReply: replied.filter((x) => !x.r.reply!.received).length,
    replyRate: replied.length ? pct(replied.filter((x) => x.r.reply!.received).length, replied.length) : null,
    overdueReplies: overdue.length,
    committeeReferred: rows.filter((x) => x.r.decision === "committee_review").length,
    directAction: rows.filter((x) => x.r.decision === "direct_action").length,
    actionOrders: rows.reduce((s, x) => s + x.orders.length, 0),
    totalPenalty: rows.reduce((s, x) => s + x.penaltyTotal, 0),
    avgDaysToReply: avg(rows.map((x) => x.daysToReply)),
    avgDaysToAction: avg(rows.map((x) => x.daysToAction)),
    avgDaysToClose: avg(rows.map((x) => x.daysToClose)),
  };

  const sections: ReportSection[] = [];

  /* ---------------- 1. stage summary ---------------- */
  sections.push({
    key: "stage",
    title: "Stage Summary",
    description: "How many cases are at each stage of the show cause process.",
    columns: [
      { key: "stage", label: "Stage" },
      { key: "cases", label: "Cases", type: "number" },
      { key: "share", label: "Share", type: "percent" },
      { key: "avgDays", label: "Avg. days in stage", type: "days" },
      { key: "over30", label: "In stage > 30 days", type: "number" },
    ],
    rows: STAGE_OPTIONS.map((s) => {
      const at = rows.filter((x) => x.stage === s.value);
      return {
        stage: s.label,
        cases: at.length,
        share: pct(at.length, rows.length),
        avgDays: s.value === "closed" ? null : avg(at.map((x) => x.daysInStage)),
        over30: s.value === "closed" ? null : at.filter((x) => x.daysInStage > 30).length,
      };
    }),
    totals: { stage: "Total", cases: rows.length, share: rows.length ? 100 : 0, avgDays: null, over30: null },
  });

  /* ---------------- 2. district-wise ---------------- */
  const stageCols: ReportColumn[] = STAGE_OPTIONS.map((s) => ({ key: s.value, label: s.label, type: "number" }));
  const actionCols: ReportColumn[] = ACTION_CODES.map((a) => ({ key: `a_${a}`, label: label(a), type: "number" }));

  function groupRows<K extends string>(keyOf: (x: (typeof rows)[number]) => K) {
    const map = new Map<K, (typeof rows)[number][]>();
    for (const x of rows) {
      const k = keyOf(x);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(x);
    }
    return map;
  }

  /** Stage + action counts for a group of cases. */
  function breakdown(list: (typeof rows)[number][]): ReportRow {
    const out: ReportRow = { total: list.length };
    for (const s of STAGE_OPTIONS) out[s.value] = list.filter((x) => x.stage === s.value).length;
    // Actions ever ordered (from the orders), so revoked suspensions still count as suspensions.
    for (const a of ACTION_CODES)
      out[`a_${a}`] = list.filter((x) => x.orders.some((o) => o.actions.includes(a)) || x.acts.includes(a)).length;
    return out;
  }

  function totalsOf(sectionRows: ReportRow[], first: Record<string, Cell>, numericKeys: string[]): ReportRow {
    const t: ReportRow = { ...first };
    for (const k of numericKeys) t[k] = sectionRows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    return t;
  }

  const byDistrict = groupRows((x) => norm(x.r.district));
  const districtRows = [...byDistrict.values()]
    .map((list): ReportRow => ({ district: list[0].r.district.trim(), hospitals: new Set(list.map((x) => norm(x.r.hospitalId))).size, ...breakdown(list) }))
    .sort((a, b) => Number(b.total) - Number(a.total) || String(a.district).localeCompare(String(b.district)));
  const districtNumeric = ["hospitals", "total", ...stageCols.map((c) => c.key), ...actionCols.map((c) => c.key)];
  sections.push({
    key: "district",
    title: "District-wise Report",
    description: "Cases per district by stage, and how many cases had each action ordered.",
    columns: [
      { key: "district", label: "District" },
      { key: "hospitals", label: "Hospitals", type: "number" },
      { key: "total", label: "Total cases", type: "number" },
      ...stageCols,
      ...actionCols,
    ],
    rows: districtRows,
    totals: totalsOf(districtRows, { district: "Total" }, districtNumeric),
  });

  /* ---------------- 3. hospital-wise ---------------- */
  const byHospital = groupRows((x) => norm(x.r.hospitalId));
  const hospitalRows = [...byHospital.values()]
    .map((list) => {
      const latest = [...list].sort((a, b) => String(isoDay(b.r.letterDate) ?? "").localeCompare(String(isoDay(a.r.letterDate) ?? "")))[0];
      const ordered = new Set(list.flatMap((x) => x.orders.flatMap((o) => o.actions)));
      return {
        hospital: latest.r.hospitalName,
        hospitalId: latest.r.hospitalId,
        district: latest.r.district,
        total: list.length,
        open: list.filter((x) => x.open).length,
        closed: list.filter((x) => !x.open).length,
        actions: ordered.size ? actionText(ACTION_CODES.filter((a) => ordered.has(a))) : "-",
        penalty: list.reduce((s, x) => s + x.penaltyTotal, 0) || null,
        lastLetter: isoDay(latest.r.letterDate),
        repeat: list.length > 1 ? "Yes" : "No",
      } as ReportRow;
    })
    .sort((a, b) => Number(b.total) - Number(a.total) || String(a.hospital).localeCompare(String(b.hospital)));
  sections.push({
    key: "hospital",
    title: "Hospital-wise Report",
    description: "Cases per hospital, open vs closed, and every action ordered against it. Repeat offenders first.",
    columns: [
      { key: "hospital", label: "Hospital" },
      { key: "hospitalId", label: "Hospital ID" },
      { key: "district", label: "District" },
      { key: "total", label: "Cases", type: "number" },
      { key: "open", label: "Open", type: "number" },
      { key: "closed", label: "Closed", type: "number" },
      { key: "actions", label: "Actions ordered" },
      { key: "penalty", label: "Penalty imposed", type: "currency" },
      { key: "lastLetter", label: "Latest letter", type: "date" },
      { key: "repeat", label: "Repeat case" },
    ],
    rows: hospitalRows,
    totals: totalsOf(hospitalRows, { hospital: "Total" }, ["total", "open", "closed", "penalty"]),
  });

  /* ---------------- 4. source-wise ---------------- */
  const bySource = groupRows((x) => sourceText(x.r) as string);
  const sourceRows = [...bySource.entries()]
    .map(([source, list]) => ({
      source,
      total: list.length,
      share: pct(list.length, rows.length),
      actioned: list.filter((x) => x.acts.length || x.orders.length).length,
      closedNoAction: list.filter((x) => !x.open && !x.acts.length).length,
      open: list.filter((x) => x.open).length,
    }))
    .sort((a, b) => b.total - a.total);
  sections.push({
    key: "source",
    title: "Complaint Source Report",
    description: "Where complaints came from and how often they led to action.",
    columns: [
      { key: "source", label: "Source" },
      { key: "total", label: "Cases", type: "number" },
      { key: "share", label: "Share", type: "percent" },
      { key: "actioned", label: "Action ordered", type: "number" },
      { key: "closedNoAction", label: "Closed without action", type: "number" },
      { key: "open", label: "Open", type: "number" },
    ],
    rows: sourceRows,
    totals: totalsOf(sourceRows, { source: "Total", share: rows.length ? 100 : 0 }, ["total", "actioned", "closedNoAction", "open"]),
  });

  /* ---------------- 5. action summary ---------------- */
  const allOrders = rows.flatMap((x) => x.orders.map((o) => ({ x, o })));
  const actionRows: ReportRow[] = ACTION_CODES.map((a) => {
    const withA = allOrders.filter(({ o }) => o.actions.includes(a));
    return {
      action: label(a),
      orders: withA.length,
      cases: new Set(withA.map(({ x }) => x.id)).size,
      hospitals: new Set(withA.map(({ x }) => norm(x.r.hospitalId))).size,
      viaDirect: withA.filter(({ o }) => o.via === "direct_action").length,
      viaCommittee: withA.filter(({ o }) => o.via === "committee_review").length,
      further: withA.filter(({ o }) => o.via === "further").length,
      inForce: rows.filter((x) => x.acts.includes(a)).length,
      amount: a === "penalty" ? withA.reduce((s, { o }) => s + (o.penaltyAmount ?? 0), 0) : null,
    };
  });
  sections.push({
    key: "actions",
    title: "Action Summary",
    description: "Each action type: how many orders, cases and hospitals, how it was decided, and how many are still in force.",
    columns: [
      { key: "action", label: "Action" },
      { key: "orders", label: "Orders", type: "number" },
      { key: "cases", label: "Cases", type: "number" },
      { key: "hospitals", label: "Hospitals", type: "number" },
      { key: "viaDirect", label: "Direct action", type: "number" },
      { key: "viaCommittee", label: "After committee", type: "number" },
      { key: "further", label: "Further action", type: "number" },
      { key: "inForce", label: "Currently in force", type: "number" },
      { key: "amount", label: "Total amount", type: "currency" },
    ],
    rows: actionRows,
  });

  /* ---------------- 6. action order register ---------------- */
  const VIA: Record<string, string> = { direct_action: "Direct action", committee_review: "After committee review", further: "Further action" };
  sections.push({
    key: "orders",
    title: "Action Order Register",
    description: "Every action order issued, with its letter number and date (newest first).",
    columns: [
      { key: "orderDate", label: "Order date", type: "date" },
      { key: "orderLetter", label: "Order letter no." },
      { key: "actions", label: "Action(s)" },
      { key: "penalty", label: "Penalty amount", type: "currency" },
      { key: "hospital", label: "Hospital" },
      { key: "district", label: "District" },
      { key: "showCause", label: "Show cause letter no." },
      { key: "via", label: "Decided by" },
      { key: "remarks", label: "Remarks" },
    ],
    rows: allOrders
      .map(({ x, o }) => ({
        orderDate: isoDay(o.letterDate),
        orderLetter: o.letterNumber,
        actions: actionText(o.actions),
        penalty: o.penaltyAmount ?? null,
        hospital: x.r.hospitalName,
        district: x.r.district,
        showCause: x.r.letterNumber || "-",
        via: VIA[o.via] || o.via,
        remarks: o.remarks || "",
      }))
      .sort((a, b) => String(b.orderDate).localeCompare(String(a.orderDate))),
  });

  /* ---------------- 7. pending & ageing ---------------- */
  const openRows = rows.filter((x) => x.open);
  sections.push({
    key: "ageing",
    title: "Pending Cases – Ageing",
    description: "Open cases by stage and how long they have been waiting at that stage.",
    columns: [
      { key: "stage", label: "Stage" },
      ...AGEING_BUCKETS.map((b) => ({ key: b.key, label: b.label, type: "number" as const })),
      { key: "total", label: "Total", type: "number" },
    ],
    rows: OPEN_STAGES.map((s) => {
      const at = openRows.filter((x) => x.stage === s);
      const row: ReportRow = { stage: STAGE_LABELS[s], total: at.length };
      for (const b of AGEING_BUCKETS) row[b.key] = at.filter((x) => bucketOf(x.daysInStage).key === b.key).length;
      return row;
    }),
    totals: (() => {
      const t: ReportRow = { stage: "Total", total: openRows.length };
      for (const b of AGEING_BUCKETS) t[b.key] = openRows.filter((x) => bucketOf(x.daysInStage).key === b.key).length;
      return t;
    })(),
  });

  sections.push({
    key: "pending",
    title: "Pending Cases – List",
    description: "Every open case, longest-waiting first. A reply is overdue once its case's reply deadline has passed.",
    columns: [
      { key: "letterNo", label: "Letter no." },
      { key: "letterDate", label: "Letter date", type: "date" },
      { key: "hospital", label: "Hospital" },
      { key: "district", label: "District" },
      { key: "stage", label: "Stage" },
      { key: "replyDueBy", label: "Reply due by", type: "date" },
      { key: "since", label: "In stage since", type: "date" },
      { key: "days", label: "Days in stage", type: "days" },
      { key: "ageing", label: "Ageing" },
      { key: "flag", label: "Flag" },
    ],
    rows: openRows
      .sort((a, b) => b.daysInStage - a.daysInStage)
      .map((x) => ({
        letterNo: x.r.letterNumber || "-",
        letterDate: isoDay(x.r.letterDate),
        hospital: x.r.hospitalName,
        district: x.r.district,
        stage: STAGE_LABELS[x.stage] || x.stage,
        replyDueBy: x.replyDueBy,
        since: isoDay(x.since),
        days: x.daysInStage,
        ageing: bucketOf(x.daysInStage).label,
        flag:
          x.stage === "awaiting_reply" && x.replyDueBy !== null && x.replyDueBy < today
            ? "Reply overdue"
            : "",
      })),
  });

  /* ---------------- 8. committee register ---------------- */
  sections.push({
    key: "committee",
    title: "Committee Register",
    description: "Cases referred to a committee, its findings, and what followed.",
    columns: [
      { key: "reviewDate", label: "Review date", type: "date" },
      { key: "committee", label: "Committee" },
      { key: "letterNo", label: "Show cause letter no." },
      { key: "hospital", label: "Hospital" },
      { key: "district", label: "District" },
      { key: "findings", label: "Findings" },
      { key: "outcome", label: "Outcome" },
    ],
    rows: rows
      .filter((x) => x.r.committeeReview)
      .map((x) => ({
        reviewDate: isoDay(x.r.committeeReview!.reviewDate),
        committee: x.r.committeeReview!.committeeName || "-",
        letterNo: x.r.letterNumber || "-",
        hospital: x.r.hospitalName,
        district: x.r.district,
        findings: x.r.committeeReview!.findings,
        outcome: x.stage === "committee_review" ? "Action pending" : outcome(x.r),
      }))
      .sort((a, b) => String(b.reviewDate).localeCompare(String(a.reviewDate))),
  });

  /* ---------------- 9. closure register ---------------- */
  sections.push({
    key: "closure",
    title: "Closure Register",
    description: "Closed cases, the outcome, and how long each took from the show cause letter.",
    columns: [
      { key: "closedOn", label: "Closed on", type: "date" },
      { key: "letterNo", label: "Show cause letter no." },
      { key: "hospital", label: "Hospital" },
      { key: "district", label: "District" },
      { key: "outcome", label: "Outcome" },
      { key: "days", label: "Days to close", type: "days" },
      { key: "remarks", label: "Closure remarks" },
    ],
    rows: closed
      .map((x) => ({
        closedOn: isoDay(x.r.closure?.date),
        letterNo: x.r.letterNumber || "-",
        hospital: x.r.hospitalName,
        district: x.r.district,
        outcome: x.acts.length ? `With action: ${actionText(x.acts)}` : "Without action",
        days: x.daysToClose,
        remarks: x.r.closure?.remarks ?? "",
      }))
      .sort((a, b) => String(b.closedOn).localeCompare(String(a.closedOn))),
  });

  /* ---------------- 10. monthly trend ---------------- */
  const months = new Map<string, ReportRow>();
  const bump = (d: Date | string | undefined | null, key: string, by = 1) => {
    const m = isoDay(d)?.slice(0, 7);
    if (!m || m > today.slice(0, 7)) return;
    if (!months.has(m)) months.set(m, { month: m, issued: 0, replies: 0, noReply: 0, committee: 0, orders: 0, closed: 0 });
    (months.get(m)![key] as number) += by;
  };
  for (const x of rows) {
    bump(x.r.letterDate ?? x.r.createdAt, "issued");
    if (x.r.reply?.received) bump(x.r.reply.date ?? x.since, "replies");
    if (x.r.committeeReview) bump(x.r.committeeReview.reviewDate, "committee");
    for (const o of x.orders) bump(o.letterDate, "orders");
    if (x.r.closure) bump(x.r.closure.date, "closed");
  }
  const monthRows = [...months.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)));
  sections.push({
    key: "monthly",
    title: "Monthly Trend",
    description: "Show causes issued, replies, committee reviews, action orders and closures per month.",
    columns: [
      { key: "month", label: "Month" },
      { key: "issued", label: "Show causes issued", type: "number" },
      { key: "replies", label: "Replies received", type: "number" },
      { key: "committee", label: "Committee reviews", type: "number" },
      { key: "orders", label: "Action orders", type: "number" },
      { key: "closed", label: "Cases closed", type: "number" },
    ],
    rows: monthRows,
    totals: totalsOf(monthRows, { month: "Total" }, ["issued", "replies", "committee", "orders", "closed"]),
  });

  /* ---------------- 11. case register ---------------- */
  sections.push({
    key: "register",
    title: "Case Register",
    description: "Every case with its full show cause history in one row.",
    columns: [
      { key: "letterNo", label: "Letter no." },
      { key: "letterDate", label: "Letter date", type: "date" },
      { key: "hospital", label: "Hospital" },
      { key: "hospitalId", label: "Hospital ID" },
      { key: "district", label: "District" },
      { key: "source", label: "Source" },
      { key: "complaintDate", label: "Complaint date", type: "date" },
      { key: "stage", label: "Stage" },
      { key: "reply", label: "Reply" },
      { key: "replyDueBy", label: "Reply due by", type: "date" },
      { key: "replyDate", label: "Reply date", type: "date" },
      { key: "decision", label: "Decision" },
      { key: "committee", label: "Committee" },
      { key: "actions", label: "Actions in force" },
      { key: "orders", label: "Action orders" },
      { key: "penalty", label: "Penalty total", type: "currency" },
      { key: "closedOn", label: "Closed on", type: "date" },
      { key: "remarks", label: "Remarks" },
    ],
    rows: rows
      .map((x) => ({
        letterNo: x.r.letterNumber || "-",
        letterDate: isoDay(x.r.letterDate),
        hospital: x.r.hospitalName,
        hospitalId: x.r.hospitalId,
        district: x.r.district,
        source: sourceText(x.r),
        complaintDate: isoDay(x.r.complaintDate),
        stage: STAGE_LABELS[x.stage] || x.stage,
        reply: x.r.reply ? (x.r.reply.received ? "Received" : "Not received") : "Pending",
        replyDueBy: x.replyDueBy,
        replyDate: x.r.reply?.received ? isoDay(x.r.reply.date) : null,
        decision: DECISION_LABELS[x.r.decision ?? ""] || "",
        committee: x.r.committeeReview?.committeeName || "",
        actions: x.acts.length ? actionText(x.acts) : "",
        orders: x.orders.map((o) => `${actionText(o.actions)} (${o.letterNumber})`).join("; "),
        penalty: x.penaltyTotal || null,
        closedOn: isoDay(x.r.closure?.date),
        remarks: x.r.remarks || "",
      }))
      .sort((a, b) => String(b.letterDate).localeCompare(String(a.letterDate))),
  });

  return {
    generatedAt: now.toISOString(),
    filterText: meta.filterText,
    truncated: meta.truncated,
    summary,
    sections,
  };
}

/* ------------------------------------------------------------------ */
/* Periods                                                             */
/* ------------------------------------------------------------------ */

export const PERIOD_OPTIONS = [
  { value: "all", label: "All time" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_fy", label: "This financial year" },
  { value: "last_fy", label: "Last financial year" },
  { value: "custom", label: "Custom range" },
] as const;

/** Date range (YYYY-MM-DD, inclusive) for a period preset. Indian financial year: April–March. */
export function periodRange(period: string, today: string): { from: string; to: string } | null {
  const [y, m] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const range = (y1: number, m1: number, y2: number, m2: number) => ({
    from: `${y1}-${pad(m1)}-01`,
    to: `${y2}-${pad(m2)}-${pad(lastDay(y2, m2))}`,
  });
  switch (period) {
    case "this_month":
      return range(y, m, y, m);
    case "last_month":
      return m === 1 ? range(y - 1, 12, y - 1, 12) : range(y, m - 1, y, m - 1);
    case "this_quarter": {
      const q = Math.floor((m - 1) / 3) * 3 + 1;
      return range(y, q, y, q + 2);
    }
    case "this_fy": {
      const fy = m >= 4 ? y : y - 1;
      return range(fy, 4, fy + 1, 3);
    }
    case "last_fy": {
      const fy = (m >= 4 ? y : y - 1) - 1;
      return range(fy, 4, fy + 1, 3);
    }
    default:
      return null;
  }
}
