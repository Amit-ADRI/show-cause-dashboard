"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  BarChart3,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  ListChecks,
  Printer,
  RotateCcw,
  Sheet,
  TriangleAlert,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ChartCard from "@/components/dashboard/chart-card";
import RankedBars from "@/components/dashboard/ranked-bars";
import { AXIS_TICK, ChartTooltip, GRID_STROKE, SERIES, fmt, monthLabel } from "@/components/dashboard/chart-theme";
import ReportTable from "@/components/reports/report-table";
import { DISTRICT_LIST_ID, useDistricts } from "@/hooks/use-districts";
import { exportCsv, exportExcel, exportPdf } from "@/components/reports/export";
import { ALL_ACTION_OPTIONS, COMPLAINT_SOURCE_OPTIONS, ORG, STAGE_OPTIONS } from "@/lib/constants";
import { PERIOD_OPTIONS, type ReportBundle } from "@/lib/reports";
import { cn, formatDateTime } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Filters (kept in the URL so a report can be bookmarked / shared)    */
/* ------------------------------------------------------------------ */

type Filters = {
  period: string;
  from: string;
  to: string;
  basis: string;
  district: string;
  hospital: string;
  stage: string;
  action: string;
  source: string;
  replyDueDays: string;
  report: string;
};

const DEFAULTS: Filters = {
  period: "this_fy",
  from: "",
  to: "",
  basis: "letterDate",
  district: "",
  hospital: "",
  stage: "",
  action: "",
  source: "",
  replyDueDays: "15",
  report: "stage",
};

const BASIS_OPTIONS = [
  { value: "letterDate", label: "Letter date" },
  { value: "complaintDate", label: "Complaint date" },
  { value: "createdAt", label: "Date entered" },
];

const SOURCE_FILTER_OPTIONS = [...COMPLAINT_SOURCE_OPTIONS, { value: "unspecified", label: "Not specified" }];

function readFilters(p: URLSearchParams): Filters {
  const f = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof Filters)[]) {
    const v = p.get(k);
    if (v !== null) f[k] = v;
  }
  return f;
}

function toQuery(f: Filters, omitReport = false): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (omitReport && k === "report") continue;
    if (v && v !== DEFAULTS[k as keyof Filters]) p.set(k, v);
  }
  // The API needs the period even when it's the page default.
  if (omitReport && !p.has("period")) p.set("period", f.period);
  return p.toString();
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not load the report");
  return res.json();
};

function FilterSelect({
  label,
  value,
  options,
  allLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  allLabel?: string;
  onChange: (v: string) => void;
}) {
  const items = allLabel ? [{ value: "ALL", label: allLabel }, ...options] : [...options];
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-muted-foreground">{label}</label>
      <Select
        value={value || (allLabel ? "ALL" : "")}
        items={items}
        onValueChange={(v) => onChange(!v || v === "ALL" ? "" : String(v))}
      >
        <SelectTrigger className="w-full h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Summary tiles                                                       */
/* ------------------------------------------------------------------ */

function Tile({
  label,
  value,
  sub,
  tone = "default",
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "default" | "warn";
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "glass rounded-xl px-4 py-3 text-left min-w-0",
        onClick && "hover:ring-2 hover:ring-primary/30 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        tone === "warn" && "ring-1 ring-amber-300 bg-amber-50/70"
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground truncate">{label}</p>
      <p className={cn("text-2xl font-bold mt-1 tabular-nums", tone === "warn" ? "text-amber-800" : "text-[var(--gov-navy)]")}>
        {value}
      </p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5 truncate">{sub}</p>}
    </Comp>
  );
}

const num = (v: number | null, unit = "") => (v === null ? "-" : `${v.toLocaleString("en-IN")}${unit}`);

/* ------------------------------------------------------------------ */
/* Monthly trend: one series at a time (single hue), metric switch     */
/* ------------------------------------------------------------------ */

const TREND_METRICS = [
  { key: "issued", label: "Show causes issued" },
  { key: "replies", label: "Replies received" },
  { key: "orders", label: "Action orders" },
  { key: "closed", label: "Cases closed" },
] as const;

function TrendChart({ bundle, className }: { bundle: ReportBundle; className?: string }) {
  const [metric, setMetric] = useState<(typeof TREND_METRICS)[number]["key"]>("issued");
  const section = bundle.sections.find((s) => s.key === "monthly");
  const data = (section?.rows ?? []).slice(-12).map((r) => ({
    month: String(r.month),
    label: monthLabel(String(r.month)),
    value: Number(r[metric]) || 0,
  }));
  const current = TREND_METRICS.find((m) => m.key === metric)!;
  return (
    <ChartCard
      title="Monthly trend"
      subtitle={`${current.label} per month (latest 12 months in range)`}
      icon={<BarChart3 className="size-4" />}
      empty={data.length === 0}
      emptyText="No activity in the selected period"
      table={{
        columns: ["Month", current.label],
        rows: data.map((d) => [monthLabel(d.month, true), d.value]),
      }}
      className={className}
    >
      {/* One measure at a time keeps the chart single-series and on one axis. */}
      <div role="radiogroup" aria-label="Measure" className="flex flex-wrap gap-1 rounded-lg bg-secondary p-0.5 w-fit mb-3 no-print">
        {TREND_METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={metric === m.key}
            onClick={() => setMetric(m.key)}
            className={cn(
              "px-2.5 py-1 text-xs font-medium rounded-md",
              metric === m.key ? "bg-white shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: -18 }} barCategoryGap="28%">
            <CartesianGrid stroke={GRID_STROKE} vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={{ stroke: "#C9D1DE" }} tickLine={false} interval={0} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              cursor={{ fill: "rgba(31,95,196,0.06)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!p) return null;
                return (
                  <ChartTooltip
                    active={active}
                    title={monthLabel(p.month, true)}
                    lines={[{ label: current.label, value: fmt(p.value), color: SERIES }]}
                  />
                );
              }}
            />
            <Bar dataKey="value" fill={SERIES} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              <LabelList
                dataKey="value"
                position="top"
                formatter={(v) => (Number(v) > 0 ? fmt(Number(v)) : "")}
                style={{ fill: "#1F2937", fontSize: 11, fontWeight: 600 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function ReportsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => readFilters(params));
  // Text filters are applied after typing pauses so every keystroke isn't a request.
  const [applied, setApplied] = useState(filters);
  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 400);
    return () => clearTimeout(t);
  }, [filters]);

  useEffect(() => {
    const q = toQuery(filters);
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }, [filters, pathname, router]);

  const apiQuery = toQuery(applied, true);
  const { data, error, isLoading, isValidating } = useSWR<ReportBundle>(`/api/reports?${apiQuery}`, fetcher, {
    keepPreviousData: true,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const districts = useDistricts();

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const section = data?.sections.find((s) => s.key === filters.report) ?? data?.sections[0];

  const run = async (key: string, fn: () => Promise<void> | void) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusy(null);
    }
  };

  const stageItems = useMemo(
    () =>
      STAGE_OPTIONS.map((s) => ({
        key: s.value,
        label: s.label,
        value: data?.summary.byStage[s.value] ?? 0,
        href: null,
      })),
    [data]
  );

  const s = data?.summary;
  const custom = filters.period === "custom";
  const reportTitle = "Show Cause MIS Report";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="MIS reports on show cause cases. Choose filters, view any report, and download it as Excel, CSV or PDF."
        breadcrumbs={[{ label: "Reports" }]}
        actions={
          <>
            <Button
              variant="outline"
              size="lg"
              disabled={!data || !!busy}
              onClick={() => run("full-xlsx", () => exportExcel(data!, data!.sections, reportTitle))}
            >
              <FileSpreadsheet /> {busy === "full-xlsx" ? "Preparing..." : "Full report (Excel)"}
            </Button>
            <Button
              size="lg"
              disabled={!data || !!busy}
              onClick={() => run("full-pdf", () => exportPdf(data!, data!.sections, reportTitle))}
            >
              <FileDown /> {busy === "full-pdf" ? "Preparing..." : "Full report (PDF)"}
            </Button>
          </>
        }
      />

      {/* Shown only on paper: what the printout is. */}
      <div className="hidden print:block text-sm">
        <p className="font-semibold">{ORG.department} – {ORG.system}</p>
        {data && <p>{data.filterText.join(" | ")} · Generated {formatDateTime(data.generatedAt)}</p>}
      </div>

      <Panel
        title="Report Filters"
        icon={<Filter className="size-4" />}
        className="no-print"
        action={
          <Button variant="ghost" size="sm" onClick={() => setFilters({ ...DEFAULTS, report: filters.report })}>
            <RotateCcw /> Reset
          </Button>
        }
      >
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 items-end">
          <FilterSelect label="Period" value={filters.period} options={PERIOD_OPTIONS} onChange={(v) => set({ period: v || "all" })} />
          {custom && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">From</label>
                <Input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} className="h-9" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">To</label>
                <Input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} className="h-9" />
              </div>
            </>
          )}
          <FilterSelect label="Period applies to" value={filters.basis} options={BASIS_OPTIONS} onChange={(v) => set({ basis: v || "letterDate" })} />
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">District</label>
            <Input value={filters.district} list={DISTRICT_LIST_ID} autoComplete="off" onChange={(e) => set({ district: e.target.value })} placeholder="All districts" className="h-9" maxLength={100} />
            {/* Suggest districts already in use, so the same district isn't typed three ways. */}
<datalist id={DISTRICT_LIST_ID}>{districts.map((d) => <option key={d} value={d} />)}</datalist>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">Hospital (name or ID)</label>
            <Input value={filters.hospital} onChange={(e) => set({ hospital: e.target.value })} placeholder="All hospitals" className="h-9" maxLength={200} />
          </div>
          <FilterSelect label="Stage" value={filters.stage} options={STAGE_OPTIONS} allLabel="All stages" onChange={(v) => set({ stage: v })} />
          <FilterSelect label="Action" value={filters.action} options={ALL_ACTION_OPTIONS.filter((o) => o.value !== "show_cause")} allLabel="All actions" onChange={(v) => set({ action: v })} />
          <FilterSelect label="Complaint source" value={filters.source} options={SOURCE_FILTER_OPTIONS} allLabel="All sources" onChange={(v) => set({ source: v })} />
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-muted-foreground">Reply due within (days)</label>
            <Input
              type="number"
              min={1}
              max={365}
              value={filters.replyDueDays}
              onChange={(e) => set({ replyDueDays: e.target.value })}
              className="h-9"
            />
          </div>
        </div>
        {data && (
          <p className="text-xs text-muted-foreground mt-4">
            <span className="font-medium text-foreground">Showing:</span> {data.filterText.join(" · ")} ·
            generated {formatDateTime(data.generatedAt)}
            {isValidating && " · updating..."}
          </p>
        )}
      </Panel>

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error.message}. Try again.
        </p>
      )}
      {data?.truncated && (
        <p className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <TriangleAlert className="size-4" /> Too many records: figures cover only part of the data. Narrow the filters.
        </p>
      )}

      {/* Summary tiles */}
      {isLoading || !s ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className={cn("grid grid-cols-2 md:grid-cols-4 gap-3 transition-opacity", isValidating && "opacity-60")}>
          <Tile label="Total cases" value={num(s.total)} sub={`${num(s.hospitals)} hospitals · ${num(s.districts)} districts`} onClick={() => set({ report: "register" })} />
          <Tile label="Open cases" value={num(s.open)} sub={`${num(s.byStage.awaiting_reply)} awaiting reply`} onClick={() => set({ report: "pending" })} />
          <Tile label="Closed cases" value={num(s.closed)} sub={`${num(s.closedWithAction)} with action · ${num(s.closedWithoutAction)} without`} onClick={() => set({ report: "closure" })} />
          <Tile
            label="Replies overdue"
            value={num(s.overdueReplies)}
            sub={`No reply after ${filters.replyDueDays || 15} days`}
            tone={s.overdueReplies > 0 ? "warn" : "default"}
            onClick={() => set({ report: "pending" })}
          />
          <Tile label="Reply rate" value={num(s.replyRate, "%")} sub={`${num(s.replyReceived)} replied · ${num(s.noReply)} did not`} />
          <Tile label="Action orders" value={num(s.actionOrders)} sub={`${num(s.directAction)} direct · ${num(s.committeeReferred)} via committee`} onClick={() => set({ report: "orders" })} />
          <Tile label="Avg. days to reply" value={num(s.avgDaysToReply)} sub="From show cause letter" />
          <Tile label="Avg. days to close" value={num(s.avgDaysToClose)} sub={`First action after ${num(s.avgDaysToAction)} days on avg.`} />
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 no-print">
          <ChartCard
            title="Cases by stage"
            subtitle="Where each case stands"
            icon={<ListChecks className="size-4" />}
            empty={data.summary.total === 0}
            emptyText="No cases for the selected filters"
            table={{ columns: ["Stage", "Cases"], rows: stageItems.map((i) => [i.label, i.value]) }}
          >
            <RankedBars items={stageItems} total={data.summary.total} />
          </ChartCard>
          <TrendChart bundle={data} className="lg:col-span-2" />
        </div>
      )}

      {/* Report viewer */}
      {data && section && (
        <div className="grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-4 items-start">
          <nav aria-label="Reports" className="glass rounded-2xl p-2 no-print hidden lg:block lg:sticky lg:top-4">
            <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Reports</p>
            {data.sections.map((sec) => (
              <button
                key={sec.key}
                type="button"
                onClick={() => set({ report: sec.key })}
                aria-current={sec.key === section.key ? "page" : undefined}
                className={cn(
                  "w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm",
                  sec.key === section.key ? "bg-[var(--gov-navy)] text-white" : "hover:bg-secondary"
                )}
              >
                <span className="truncate">{sec.title}</span>
                <span className={cn("text-[11px] tabular-nums", sec.key === section.key ? "text-white/80" : "text-muted-foreground")}>
                  {sec.rows.length}
                </span>
              </button>
            ))}
          </nav>

          <Panel
            title={section.title}
            icon={<FileText className="size-4" />}
            action={
              <div className="flex flex-wrap gap-1.5 no-print">
                <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("xlsx", () => exportExcel(data, [section], section.title))}>
                  <Sheet /> Excel
                </Button>
                <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("csv", () => exportCsv(data, section))}>
                  CSV
                </Button>
                <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("pdf", () => exportPdf(data, [section], section.title))}>
                  <FileDown /> PDF
                </Button>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer /> Print
                </Button>
              </div>
            }
          >
            <div className="space-y-3">
              <div className="lg:hidden no-print">
                <FilterSelect
                  label="Report"
                  value={section.key}
                  options={data.sections.map((x) => ({ value: x.key, label: x.title }))}
                  onChange={(v) => v && set({ report: v })}
                />
              </div>
              <p className="text-sm text-muted-foreground">{section.description}</p>
              <ReportTable section={section} />
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ReportsPage />
    </Suspense>
  );
}
