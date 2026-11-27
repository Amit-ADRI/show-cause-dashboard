"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Building2, CalendarDays, FilePlus2, FileStack, Minus } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { useStats } from "@/hooks/use-stats";
import { noticesHref } from "@/lib/filter-params";
import { cn } from "@/lib/utils";
import { MUTED_MARK, SERIES, fmt, monthLabel } from "./chart-theme";

const pad = (n: number) => String(n).padStart(2, "0");
const dateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** De-emphasised trend line; the latest point carries the accent. */
function Sparkline({ values, height = 44 }: { values: number[]; height?: number }) {
  const data = values.map((v, i) => ({ i, v }));
  const last = data.length - 1;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 2, left: 6 }}>
        <YAxis hide domain={[0, "dataMax"]} />
        <Area
          type="monotone"
          dataKey="v"
          stroke={MUTED_MARK}
          strokeWidth={2}
          fill={MUTED_MARK}
          fillOpacity={0.1}
          isAnimationActive={false}
          dot={(p: { index?: number; cx?: number; cy?: number }) =>
            p.index === last && p.cx != null && p.cy != null ? (
              <circle key="last" cx={p.cx} cy={p.cy} r={4} fill={SERIES} stroke="#fff" strokeWidth={2} />
            ) : (
              <g key={p.index} />
            )
          }
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function Tile({
  href,
  label,
  value,
  icon: Icon,
  footer,
  spark,
  className,
}: {
  href: string;
  label: string;
  value: number;
  icon: React.ElementType;
  footer?: React.ReactNode;
  spark?: number[];
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "glass group rounded-2xl p-5 flex flex-col justify-between min-w-0 transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span className="size-8 rounded-lg bg-[var(--gov-navy)]/8 text-[var(--gov-navy)] flex items-center justify-center">
          <Icon className="size-4" />
        </span>
      </div>
      <p className="text-3xl font-semibold tracking-tight mt-3">{fmt(value)}</p>
      {spark && <div className="-mx-1 mt-1">{<Sparkline values={spark} height={36} />}</div>}
      <div className="flex items-center justify-between gap-2 mt-2 text-xs text-muted-foreground min-h-4">
        <span className="truncate">{footer}</span>
        <ArrowRight className="size-3.5 shrink-0 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
      </div>
    </Link>
  );
}

export default function KpiStrip() {
  const { data, isLoading } = useStats();

  if (isLoading || !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Skeleton className="h-44 rounded-2xl sm:col-span-2 bg-white/50" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 rounded-2xl bg-white/50" />
        ))}
      </div>
    );
  }

  const now = new Date();
  const monthly = data.monthlyTrend ?? [];
  const last12 = monthly.reduce((a, m) => a + m.count, 0);
  const delta = data.last30Days - (data.prev30Days ?? 0);
  const DeltaIcon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;
  const avg = data.hospitals ? data.total / data.hospitals : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      {/* Hero: the one number the page leads with */}
      <Link
        href={noticesHref({})}
        className="glass group relative overflow-hidden rounded-2xl p-6 sm:col-span-2 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[var(--gov-saffron)]/15 blur-3xl"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-muted-foreground">Total show cause records</p>
          <span className="size-9 rounded-xl bg-[var(--gov-navy)] text-white flex items-center justify-center shadow-md shadow-[var(--gov-navy)]/30">
            <FileStack className="size-4.5" />
          </span>
        </div>
        <div className="flex items-end justify-between gap-4 mt-3">
          <div>
            <p className="text-5xl sm:text-6xl font-semibold tracking-tight leading-none">{fmt(data.total)}</p>
            <p className="text-sm text-muted-foreground mt-2">
              {fmt(last12)} complaint(s) in the last 12 months
            </p>
          </div>
          {monthly.length > 0 && (
            <div className="w-40 sm:w-56 shrink-0">
              <Sparkline values={monthly.map((m) => m.count)} height={64} />
              <div className="flex justify-between text-[10px] text-muted-foreground px-1.5">
                <span>{monthLabel(monthly[0].month, true)}</span>
                <span>{monthLabel(monthly[monthly.length - 1].month)}</span>
              </div>
            </div>
          )}
        </div>
      </Link>

      <Tile
        href="/hospitals"
        label="Hospitals with records"
        value={data.hospitals}
        icon={Building2}
        footer={data.hospitals ? `Avg ${avg.toFixed(1)} records each` : "No hospitals yet"}
      />
      <Tile
        href={noticesHref({ startDate: dateInput(new Date(now.getTime() - 30 * 86_400_000)) })}
        label="Added in last 30 days"
        value={data.last30Days}
        icon={FilePlus2}
        spark={(data.dailyTrend ?? []).map((d) => d.count)}
        footer={
          <span className="inline-flex items-center gap-1">
            <DeltaIcon className="size-3.5" />
            {delta === 0 ? "Same as" : `${delta > 0 ? "+" : "−"}${fmt(Math.abs(delta))} vs`} previous 30 days
          </span>
        }
      />
      <Tile
        href={noticesHref({ startDate: dateInput(new Date(now.getFullYear(), now.getMonth(), 1)) })}
        label="Added this month"
        value={data.thisMonth}
        icon={CalendarDays}
        footer={now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
      />
    </div>
  );
}
