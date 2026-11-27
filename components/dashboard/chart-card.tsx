"use client";

import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface TableView {
  columns: string[];
  rows: (string | number)[][];
}

/**
 * Frosted dashboard card. Charts get a Chart / Table switch so every value can be read
 * without hovering or relying on colour.
 */
export default function ChartCard({
  title,
  subtitle,
  icon,
  action,
  loading,
  empty,
  emptyText = "No records yet",
  table,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyText?: string;
  table?: TableView;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <section className={cn("glass rounded-2xl flex flex-col min-w-0", className)}>
      <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            {icon && (
              <span className="size-7 rounded-lg bg-[var(--gov-navy)]/8 text-[var(--gov-navy)] flex items-center justify-center shrink-0">
                {icon}
              </span>
            )}
            {title}
          </h2>
          {subtitle && <div className="text-xs text-muted-foreground mt-1">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {action}
          {table && !loading && !empty && (
            <div className="flex rounded-lg bg-secondary/70 p-0.5" role="group" aria-label={`${title}: view as`}>
              {(["chart", "table"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  title={v === "chart" ? "Chart view" : "Table view"}
                  className={cn(
                    "size-7 rounded-md flex items-center justify-center text-muted-foreground transition-colors",
                    view === v ? "bg-white text-foreground shadow-sm" : "hover:text-foreground"
                  )}
                >
                  {v === "chart" ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className={cn("px-5 pb-5 flex-1 min-h-0", bodyClassName)}>
        {loading ? (
          <Skeleton className="h-56 w-full rounded-xl bg-white/50" />
        ) : empty ? (
          <div className="h-56 flex items-center justify-center text-sm text-muted-foreground">{emptyText}</div>
        ) : view === "table" && table ? (
          <div className="max-h-72 overflow-auto rounded-lg border border-border/60 bg-white/60">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-secondary/90 text-xs text-muted-foreground">
                <tr>
                  {table.columns.map((c, i) => (
                    <th key={c} className={cn("px-3 py-2 font-semibold", i === 0 ? "text-left" : "text-right")}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {table.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci} className={cn("px-3 py-1.5", ci === 0 ? "text-left" : "text-right tabular-nums")}>
                        {typeof cell === "number" ? cell.toLocaleString("en-IN") : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
