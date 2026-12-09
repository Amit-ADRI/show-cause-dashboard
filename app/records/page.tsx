"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilePlus2, Filter, FileText, X, FileUp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import { useShowcauses } from "@/hooks/use-showcauses";
import SearchBar from "@/components/showcauses/search-bar";
import Filters from "@/components/showcauses/filters";
import DataTable from "@/components/showcauses/data-table";
import ExportButton from "@/components/showcauses/export-button";
import {
  ACTION_LABELS,
  COMPLAINT_SOURCE_LABELS,
  REPLY_DUE_DAYS,
  STAGE_LABELS,
} from "@/lib/constants";
import {
  DEFAULT_FILTERS,
  filtersFromParams,
  filtersToQuery,
  hasNarrowingFilters,
} from "@/lib/filter-params";
import { cn, formatDate } from "@/lib/utils";
import type { ShowcauseFilters } from "@/types";

/** Removable chips summarising what is currently narrowing the list. */
function activeChips(f: ShowcauseFilters): { key: keyof ShowcauseFilters; label: string }[] {
  const chips: { key: keyof ShowcauseFilters; label: string }[] = [];
  if (f.search) chips.push({ key: "search", label: `Search: “${f.search}”` });
  if (f.stage) chips.push({ key: "stage", label: `Stage: ${STAGE_LABELS[f.stage] ?? f.stage}` });
  if (f.actionTaken) chips.push({ key: "actionTaken", label: `Action: ${ACTION_LABELS[f.actionTaken] ?? f.actionTaken}` });
  if (f.complaintSource)
    chips.push({ key: "complaintSource", label: `Source: ${COMPLAINT_SOURCE_LABELS[f.complaintSource] ?? f.complaintSource}` });
  if (f.district) chips.push({ key: "district", label: `District: ${f.district}` });
  if (f.overdue === "1") chips.push({ key: "overdue", label: `Reply overdue (over ${REPLY_DUE_DAYS} days)` });
  if (f.startDate) chips.push({ key: "startDate", label: `Letter date from ${formatDate(f.startDate)}` });
  if (f.endDate) chips.push({ key: "endDate", label: `Letter date to ${formatDate(f.endDate)}` });
  return chips;
}

function NoticesList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.toString();

  // Local state drives the inputs (so typing stays responsive); the URL mirrors it.
  const [filters, setFilters] = useState<ShowcauseFilters>(() => filtersFromParams(searchParams));
  const filtersRef = useRef(filters);
  // Queries we wrote ourselves that may still be arriving back through the router.
  const pendingWrites = useRef(new Set<string>());

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  // Mirror local filter changes into the URL (replace: no history entry per keystroke).
  useEffect(() => {
    const next = filtersToQuery(filters);
    if (next === urlQuery) return;
    pendingWrites.current.add(next);
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to filter changes
  }, [filters]);

  // Adopt URL changes made from outside the page (dashboard links, nav bar, Back/Forward).
  useEffect(() => {
    if (urlQuery === filtersToQuery(filtersRef.current)) {
      pendingWrites.current.clear(); // URL and state agree again
      return;
    }
    if (pendingWrites.current.has(urlQuery)) return; // stale echo of our own write
    setFilters(filtersFromParams(new URLSearchParams(urlQuery)));
  }, [urlQuery]);

  const { data, isLoading, isValidating } = useShowcauses(filters, { keepPreviousData: true });

  const update = useCallback((updates: Partial<ShowcauseFilters>) => {
    setFilters((prev) => ({ ...prev, ...updates, page: 1 }));
  }, []);

  const handleSearchChange = useCallback((search: string) => {
    setFilters((prev) => (prev.search === search ? prev : { ...prev, search, page: 1 }));
  }, []);

  const handleSort = useCallback((field: string) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: field,
      sortOrder: prev.sortBy === field && prev.sortOrder === "desc" ? "asc" : "desc",
      page: 1,
    }));
  }, []);

  const handleClear = useCallback(
    () => setFilters((prev) => ({ ...DEFAULT_FILTERS, limit: prev.limit })),
    []
  );

  const narrowed = hasNarrowingFilters(filters);
  const chips = activeChips(filters);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Show Cause Records"
        description="Search and filter all show cause records"
        breadcrumbs={[{ label: "Records" }]}
        actions={
          <>
            <ExportButton filters={filters} />
            <Link href="/import" className={buttonVariants({ variant: "outline", size: "lg" })}>
              <FileUp /> Bulk Upload
            </Link>
            <Link href="/submit" className={buttonVariants({ size: "lg" })}>
              <FilePlus2 /> Add Record
            </Link>
          </>
        }
      />

      <Panel title="Search & Filters" icon={<Filter className="size-4" />}>
        <div className="space-y-4">
          <SearchBar value={filters.search || ""} onChange={handleSearchChange} />
          <Filters filters={filters} onChange={update} onClear={handleClear} />
          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-muted-foreground">Active:</span>
              {chips.map((c) => (
                <button
                  key={c.key}
                  onClick={() => update({ [c.key]: "" })}
                  className="inline-flex items-center gap-1 rounded-sm bg-secondary px-2 py-1 text-xs font-medium hover:bg-secondary/70"
                  aria-label={`Remove filter ${c.label}`}
                >
                  {c.label}
                  <X className="size-3" />
                </button>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel
        title="All Records"
        icon={<FileText className="size-4" />}
        contentClassName="p-0"
        action={
          data?.pagination ? (
            <span className="text-xs text-muted-foreground tabular-nums">
              {data.pagination.total.toLocaleString("en-IN")} record(s)
            </span>
          ) : null
        }
      >
        <div className={cn("transition-opacity", isValidating && !isLoading && "opacity-60")}>
          <DataTable
            data={data?.data ?? []}
            isLoading={isLoading}
            pagination={data?.pagination ?? null}
            onPageChange={(page) => {
              setFilters((prev) => ({ ...prev, page }));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            pageSize={filters.limit ?? 20}
            onPageSizeChange={(limit) => update({ limit })}
            onSort={handleSort}
            sortBy={filters.sortBy || "createdAt"}
            sortOrder={filters.sortOrder || "desc"}
            onClearFilters={narrowed ? handleClear : undefined}
          />
        </div>
      </Panel>
    </div>
  );
}

export default function ShowcausesPage() {
  return (
    <Suspense>
      <NoticesList />
    </Suspense>
  );
}
