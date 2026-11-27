"use client";

import { CalendarRange } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useStats } from "@/hooks/use-stats";
import ChartCard from "./chart-card";
import { AXIS_TICK, ChartTooltip, GRID_STROKE, SERIES, SERIES_LIGHT, fmt, monthLabel } from "./chart-theme";

/** Complaints per month by complaint date: the workload trend (not affected by bulk uploads). */
export default function MonthlyChart({ className }: { className?: string }) {
  const { data, isLoading } = useStats();
  const months = data?.monthlyTrend ?? [];
  const total = months.reduce((a, m) => a + m.count, 0);
  const peak = months.reduce<{ month: string; count: number } | null>(
    (best, m) => (m.count > (best?.count ?? 0) ? m : best),
    null
  );
  const lastIdx = months.length - 1;

  const chartData = months.map((m, i) => ({
    ...m,
    label: monthLabel(m.month),
    // Label only the busiest month and the current one; the axis and tooltip carry the rest.
    show: m.count > 0 && (m.month === peak?.month || i === lastIdx) ? fmt(m.count) : "",
  }));

  return (
    <ChartCard
      className={className}
      title="Complaints by month"
      icon={<CalendarRange className="size-4" />}
      subtitle={
        peak
          ? `${fmt(total)} in the last 12 months · busiest: ${monthLabel(peak.month, true)} (${fmt(peak.count)})`
          : "By complaint date, last 12 months"
      }
      loading={isLoading}
      empty={!isLoading && total === 0}
      emptyText="No complaints with a date in the last 12 months"
      table={{
        columns: ["Month", "Complaints"],
        rows: months.map((m, i) => [monthLabel(m.month, true) + (i === lastIdx ? " (to date)" : ""), m.count]),
      }}
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 20, right: 4, bottom: 0, left: -18 }} barCategoryGap="28%">
            <CartesianGrid stroke={GRID_STROKE} vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={{ stroke: "#C9D1DE" }} tickLine={false} interval={0} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              cursor={{ fill: "rgba(31,95,196,0.06)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof chartData)[number] | undefined;
                if (!p) return null;
                const idx = months.findIndex((m) => m.month === p.month);
                return (
                  <ChartTooltip
                    active={active}
                    title={monthLabel(p.month, true) + (idx === lastIdx ? " · month to date" : "")}
                    lines={[{ label: "Complaints", value: fmt(p.count), color: SERIES }]}
                  />
                );
              }}
            />
            <Bar dataKey="count" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {chartData.map((m, i) => (
                // The month still in progress is a lighter step: it isn't comparable yet.
                <Cell key={m.month} fill={i === lastIdx ? SERIES_LIGHT : SERIES} />
              ))}
              <LabelList dataKey="show" position="top" style={{ fill: "#1F2937", fontSize: 11, fontWeight: 600 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="flex items-center gap-3 text-[11px] text-muted-foreground mt-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: SERIES }} /> Complete month
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: SERIES_LIGHT }} /> Current month (to date)
        </span>
      </p>
    </ChartCard>
  );
}
