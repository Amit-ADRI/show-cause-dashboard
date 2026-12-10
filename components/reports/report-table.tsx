"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ReportSection } from "@/lib/reports";
import { formatCell, sortRows } from "./export";

/** Rows rendered on screen; downloads always contain everything. */
const SCREEN_LIMIT = 500;

const isNumeric = (t?: string) => t === "number" || t === "days" || t === "percent" || t === "currency";

/** Sortable, searchable report table with a sticky header and a totals row. */
export default function ReportTable({ section }: { section: ReportSection }) {
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [query, setQuery] = useState("");

  // Reset sort/search when switching reports.
  const [seen, setSeen] = useState(section.key);
  if (seen !== section.key) {
    setSeen(section.key);
    setSort(null);
    setQuery("");
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? section.rows.filter((r) =>
          section.columns.some((c) => formatCell(r[c.key], c.type).toLowerCase().includes(q))
        )
      : section.rows;
    return sort ? sortRows(filtered, sort.key, sort.dir) : filtered;
  }, [section, sort, query]);

  const toggleSort = (key: string, numeric: boolean) =>
    setSort((s) =>
      s?.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: numeric ? "desc" : "asc" }
    );

  return (
    <div className="space-y-3">
      {section.rows.length > 8 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 no-print">
          <div className="relative sm:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search in this report..."
              className="h-9 pl-8"
              aria-label="Search in this report"
            />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {query ? `${rows.length.toLocaleString("en-IN")} of ` : ""}
            {section.rows.length.toLocaleString("en-IN")} row(s)
          </p>
        </div>
      )}

      <div className="overflow-auto max-h-[70vh] rounded-lg border border-border bg-white/60 print:max-h-none print:overflow-visible">
        <table className="w-full text-sm border-collapse">
          <thead className="sticky top-0 z-10 bg-secondary">
            <tr>
              {section.columns.map((c) => {
                const active = sort?.key === c.key;
                const numeric = isNumeric(c.type);
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "px-3 py-2 text-xs font-semibold text-muted-foreground border-b border-border whitespace-nowrap",
                      numeric ? "text-right" : "text-left"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key, numeric)}
                      className={cn("inline-flex items-center gap-1 hover:text-primary", numeric && "flex-row-reverse")}
                    >
                      {c.label}
                      {active ? (
                        sort!.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
                      ) : (
                        <ArrowUpDown className="size-3 opacity-30 no-print" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={section.columns.length} className="px-3 py-10 text-center text-muted-foreground">
                  {query ? "No rows match your search." : "No records for the selected filters."}
                </td>
              </tr>
            )}
            {rows.slice(0, SCREEN_LIMIT).map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-b-0 hover:bg-secondary/40">
                {section.columns.map((c, ci) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-3 py-2 align-top",
                      isNumeric(c.type) ? "text-right tabular-nums whitespace-nowrap" : "max-w-[360px]",
                      c.type === "date" && "whitespace-nowrap",
                      ci === 0 && "font-medium"
                    )}
                  >
                    {formatCell(r[c.key], c.type)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {section.totals && !query && rows.length > 0 && (
            <tfoot className="sticky bottom-0 bg-[#E8EDF5]">
              <tr>
                {section.columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-3 py-2 font-semibold border-t border-border",
                      isNumeric(c.type) ? "text-right tabular-nums" : ""
                    )}
                  >
                    {section.totals![c.key] === undefined ? "" : formatCell(section.totals![c.key], c.type)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {rows.length > SCREEN_LIMIT && (
        <p className="text-xs text-muted-foreground">
          Showing the first {SCREEN_LIMIT} of {rows.length.toLocaleString("en-IN")} rows. Download the report for all rows.
        </p>
      )}
    </div>
  );
}
