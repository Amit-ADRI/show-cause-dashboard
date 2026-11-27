"use client";

import Link from "next/link";
import { Repeat } from "lucide-react";
import { useStats } from "@/hooks/use-stats";
import { formatDate } from "@/lib/utils";
import ChartCard from "./chart-card";
import { SERIES, fmt } from "./chart-theme";

/** Hospitals with the most records: repeat cases worth a closer look. */
export default function TopHospitals({ className }: { className?: string }) {
  const { data, isLoading } = useStats();
  const rows = data?.topHospitals ?? [];
  const top = Math.max(1, ...rows.map((r) => r.count));

  return (
    <ChartCard
      className={className}
      title="Hospitals with most records"
      subtitle="Repeat cases worth a closer look"
      icon={<Repeat className="size-4" />}
      loading={isLoading}
      empty={!isLoading && rows.length === 0}
      action={
        <Link href="/hospitals" className="text-xs font-medium text-primary hover:underline">
          All hospitals →
        </Link>
      }
      table={{
        columns: ["Hospital", "District", "Records", "Latest complaint"],
        rows: rows.map((h) => [`${h.hospitalName} (${h.hospitalId})`, h.district, h.count, formatDate(h.lastComplaint)]),
      }}
    >
      <ol className="space-y-1">
        {rows.map((h, i) => (
          <li key={h.hospitalId}>
            <Link
              href={`/hospitals/${encodeURIComponent(h.hospitalId)}`}
              className="flex items-center gap-3 rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-white/70 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span className="size-7 shrink-0 rounded-full bg-[var(--gov-navy)]/8 text-[var(--gov-navy)] text-xs font-semibold flex items-center justify-center tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium truncate">{h.hospitalName}</p>
                  <p className="text-sm font-semibold tabular-nums shrink-0">{fmt(h.count)}</p>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-[var(--gov-navy)]/[0.06]">
                  <div className="h-full rounded-full" style={{ width: `${(h.count / top) * 100}%`, backgroundColor: SERIES }} />
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 truncate">
                  {h.hospitalId} · {h.district} · latest complaint {formatDate(h.lastComplaint)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </ChartCard>
  );
}
