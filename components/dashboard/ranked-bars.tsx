"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { SERIES, fmt } from "./chart-theme";

export interface RankedItem {
  key: string;
  label: string;
  value: number;
  /** Drill-down link; null when the bucket can't be filtered on. */
  href?: string | null;
}

/**
 * Ranked horizontal bars (largest first, one hue). Bars share one baseline so close values
 * compare exactly; value and share print at the tip. The tail past `max` folds into "Other".
 */
export default function RankedBars({ items, max = 8, total }: { items: RankedItem[]; max?: number; total?: number }) {
  const sum = total ?? items.reduce((a, i) => a + i.value, 0);
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const shown = sorted.slice(0, max);
  const rest = sorted.slice(max);
  const rows: RankedItem[] = rest.length
    ? [...shown, { key: "__other", label: `Other (${rest.length})`, value: rest.reduce((a, i) => a + i.value, 0), href: null }]
    : shown;
  const top = Math.max(1, ...rows.map((r) => r.value));

  return (
    <ul className="space-y-1">
      {rows.map((r) => {
        const share = sum ? Math.round((r.value / sum) * 100) : 0;
        const body = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">{r.label}</span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold">{fmt(r.value)}</span>
                <span className="text-muted-foreground text-xs ml-1.5 inline-block w-9 text-right">{share}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-[var(--gov-navy)]/[0.06]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.max(2, (r.value / top) * 100)}%`,
                  backgroundColor: r.key === "__other" ? "#9AA6B8" : SERIES,
                }}
              />
            </div>
          </>
        );
        const title = `${r.label}: ${fmt(r.value)} (${share}%)`;
        return (
          <li key={r.key}>
            {r.href ? (
              <Link
                href={r.href}
                title={`${title}. Open these records`}
                className={cn(
                  "block rounded-lg px-2.5 py-2 -mx-2.5 transition-colors hover:bg-white/70",
                  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                )}
              >
                {body}
              </Link>
            ) : (
              <div title={title} className="px-2.5 py-2 -mx-2.5">
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
