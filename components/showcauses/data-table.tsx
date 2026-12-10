"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileSearch } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import EmptyState from "@/components/common/empty-state";
import { currentActionLabel, complaintSourceLabel, formatDate, isReplyOverdue, stageOf, letterLabel } from "@/lib/utils";
import { StageBadge } from "@/components/showcause-detail/case-workflow";
import type { Showcause } from "@/types";

interface DataTableProps {
  data: Showcause[];
  isLoading: boolean;
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  } | null;
  onPageChange: (page: number) => void;
  pageSize?: number;
  onPageSizeChange?: (size: number) => void;
  /** When provided, the empty state offers a one-click way out. */
  onClearFilters?: () => void;
  onSort: (field: string) => void;
  sortBy: string;
  sortOrder: "asc" | "desc";
}

function SortHeader({
  field,
  children,
  className,
  sortBy,
  sortOrder,
  onSort,
}: {
  field: string;
  children: React.ReactNode;
  className?: string;
  sortBy: string;
  sortOrder: "asc" | "desc";
  onSort: (field: string) => void;
}) {
  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 hover:text-primary"
      >
        {children}
        {sortBy === field &&
          (sortOrder === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </TableHead>
  );
}

export default function DataTable({
  data,
  isLoading,
  pagination,
  onPageChange,
  pageSize,
  onPageSizeChange,
  onClearFilters,
  onSort,
  sortBy,
  sortOrder,
}: DataTableProps) {
  const router = useRouter();
  const sortProps = { sortBy, sortOrder, onSort };

  if (isLoading) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (!data.length) {
    return (
      <EmptyState
        icon={<FileSearch className="size-5" />}
        title="No show cause records found"
        description={
          onClearFilters
            ? "No record matches the current search and filters."
            : "Records added from this portal or the Google Form will appear here."
        }
        action={
          onClearFilters ? (
            <Button variant="outline" onClick={onClearFilters}>
              Clear all filters
            </Button>
          ) : (
            <Link href="/submit" className={buttonVariants()}>
              Add a record
            </Link>
          )
        }
      />
    );
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-secondary/60 hover:bg-secondary/60">
              <TableHead className="hidden sm:table-cell w-12 text-center">S.No.</TableHead>
              <SortHeader {...sortProps} field="letterDate" className="hidden md:table-cell">Letter No. &amp; Date</SortHeader>
              <SortHeader {...sortProps} field="hospitalName">Hospital</SortHeader>
              <SortHeader {...sortProps} field="complaintSource" className="hidden xl:table-cell">Source</SortHeader>
              <SortHeader {...sortProps} field="complaintDate" className="hidden xl:table-cell">Complaint Date</SortHeader>
              <TableHead>Stage</TableHead>
              <TableHead className="hidden lg:table-cell">Action Taken</TableHead>
              <TableHead className="hidden sm:table-cell text-right">
                <span className="sr-only">Open</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((item, i) => {
              const sno = pagination ? (pagination.page - 1) * pagination.limit + i + 1 : i + 1;
              return (
                <TableRow
                  key={item._id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a,button")) return;
                    if (e.metaKey || e.ctrlKey) window.open(`/records/${item._id}`, "_blank");
                    else router.push(`/records/${item._id}`);
                  }}
                  className="cursor-pointer"
                >
                  <TableCell className="hidden sm:table-cell text-center text-muted-foreground tabular-nums">{sno}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="font-mono text-xs whitespace-nowrap">{item.letterNumber || "-"}</div>
                    {item.letterDate && (
                      <div className="text-xs text-muted-foreground">{formatDate(item.letterDate)}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/hospitals/${encodeURIComponent(item.hospitalId)}`}
                      className="font-medium hover:text-primary hover:underline"
                    >
                      {item.hospitalName}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      <span className="font-mono">{item.hospitalId}</span> · {item.district}
                    </div>
                    {/* Letter column is hidden on small screens: show it here instead. */}
                    <div className="text-xs text-muted-foreground md:hidden mt-0.5">
                      <span className="font-mono">{letterLabel(item)}</span>
                      {item.letterDate && ` · ${formatDate(item.letterDate)}`}
                    </div>
                  </TableCell>
                  <TableCell className="hidden xl:table-cell text-muted-foreground">
                    {complaintSourceLabel(item.complaintSource, item.complaintSourceOther)}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell text-muted-foreground whitespace-nowrap">
                    {item.complaintDate ? formatDate(item.complaintDate) : "-"}
                  </TableCell>
                  <TableCell>
                    <StageBadge stage={stageOf(item)} />
                    {isReplyOverdue(item) && (
                      <div className="text-[11px] font-semibold text-amber-800 mt-0.5">Reply overdue</div>
                    )}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell max-w-[220px] truncate" title={currentActionLabel(item)}>
                    {currentActionLabel(item)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-right">
                    <Link
                      href={`/records/${item._id}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      aria-label={`View record ${letterLabel(item)}`}
                    >
                      View
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {pagination && pagination.total > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-border">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="tabular-nums">
              Showing {(pagination.page - 1) * pagination.limit + 1}–
              {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
              {pagination.total.toLocaleString("en-IN")}
            </span>
            {onPageSizeChange && (
              <Select
                value={String(pageSize ?? pagination.limit)}
                onValueChange={(v) => v && onPageSizeChange(Number(v))}
              >
                <SelectTrigger size="sm" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 20, 50, 100].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} / page
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {pagination.totalPages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
              >
                <ChevronLeft /> Previous
              </Button>
              <span className="text-sm font-medium px-2 tabular-nums">
                {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => onPageChange(pagination.page + 1)}
              >
                Next <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
