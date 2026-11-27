"use client";

/**
 * Dashboard chart tokens. Every dashboard chart shows a single series, so it uses ONE hue
 * (validated: in the lightness band, >= 3:1 on white) plus a lighter step of the same hue
 * for context marks (e.g. the month still in progress) and gray for de-emphasis.
 */
export const SERIES = "#1F5FC4";
export const SERIES_LIGHT = "#9DB8E6";
export const MUTED_MARK = "#9AA6B8";
export const GRID_STROKE = "#E3E8F0"; // solid hairline, never dashed
export const AXIS_TICK = { fill: "#5B6475", fontSize: 11 };

/** Frosted tooltip shared by all recharts charts on the dashboard. */
export function ChartTooltip({
  active,
  title,
  lines,
}: {
  active?: boolean;
  title?: string;
  lines: { label: string; value: string; color?: string }[];
}) {
  if (!active) return null;
  return (
    <div className="glass glass-strong rounded-lg px-3 py-2 text-xs min-w-36">
      {title && <p className="font-semibold text-foreground mb-1">{title}</p>}
      {lines.map((l) => (
        <div key={l.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {l.color && <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />}
            {l.label}
          </span>
          <span className="font-semibold tabular-nums text-foreground">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

export const fmt = (n: number) => n.toLocaleString("en-IN");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-03" -> "Mar" (or "Mar 2026" with year) */
export function monthLabel(key: string, withYear = false) {
  const [y, m] = key.split("-").map(Number);
  return withYear ? `${MONTHS[m - 1]} ${y}` : MONTHS[m - 1];
}
