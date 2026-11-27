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
import { complaintSourceLabel, formatDate, noticeRef } from "@/lib/utils";
import { ACTION_LABELS } from "@/lib/constants";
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
              <TableHead className="w-12 text-center">S.No.</TableHead>
              <TableHead className="hidden md:table-cell">Ref. No.</TableHead>
              <SortHeader {...sortProps} field="hospitalName">Hospital</SortHeader>
              <SortHeader {...sortProps} field="district" className="hidden sm:table-cell">District</SortHeader>
              <SortHeader {...sortProps} field="complaintSource" className="hidden lg:table-cell">Source</SortHeader>
              <SortHeader {...sortProps} field="complaintDate" className="hidden md:table-cell">Complaint Date</SortHeader>
              <TableHead>Action Taken</TableHead>
              <TableHead className="text-right">View</TableHead>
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
                  <TableCell className="text-center text-muted-foreground tabular-nums">{sno}</TableCell>
                  <TableCell className="hidden md:table-cell font-mono text-xs">{noticeRef(item._id)}</TableCell>
                  <TableCell>
                    <Link
                      href={`/hospitals/${encodeURIComponent(item.hospitalId)}`}
                      className="font-medium hover:text-primary hover:underline"
                    >
                      {item.hospitalName}
                    </Link>
                    <div className="text-xs text-muted-foreground font-mono">{item.hospitalId}</div>
                    <div className="text-xs text-muted-foreground sm:hidden mt-0.5">
                      {item.district} · {formatDate(item.complaintDate || item.submittedAt)}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{item.district}</TableCell>
                  <TableCell className="hidden lg:table-cell text-muted-foreground">
                    {complaintSourceLabel(item.complaintSource, item.complaintSourceOther)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-muted-foreground">
                    {item.complaintDate ? formatDate(item.complaintDate) : "-"}
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {ACTION_LABELS[item.actionTaken] || item.actionTaken}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/records/${item._id}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      aria-label={`View record ${noticeRef(item._id)}`}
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
