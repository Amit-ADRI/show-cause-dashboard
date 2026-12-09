"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import EmptyState from "@/components/common/empty-state";
import SearchBar from "@/components/showcauses/search-bar";
import { useHospitals } from "@/hooks/use-hospitals";
import { formatDate, timeAgo } from "@/lib/utils";

export default function HospitalsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading } = useHospitals({ search, page, limit: 20 });

  const onSearch = useCallback((v: string) => {
    setSearch(v);
    setPage(1);
  }, []);

  const pagination = data?.pagination;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hospital Lookup"
        description="Search a hospital to view all its records, current actions and complete case history"
        breadcrumbs={[{ label: "Hospitals" }]}
      />

      <Panel title="Search Hospital" icon={<Building2 className="size-4" />}>
        <SearchBar value={search} onChange={onSearch} placeholder="Search by hospital name, hospital ID or district..." />
      </Panel>

      <Panel
        title="Hospitals with Show Cause Records"
        contentClassName="p-0"
        action={
          pagination ? (
            <span className="text-xs text-muted-foreground">{pagination.total} hospital(s)</span>
          ) : null
        }
      >
        {isLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </div>
        ) : !data?.data?.length ? (
          <EmptyState
            icon={<Building2 className="size-5" />}
            title="No hospitals found"
            description={search ? "Try a different name, ID or district." : "Hospitals appear here once a record is added."}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/60 hover:bg-secondary/60">
                  <TableHead>Hospital</TableHead>
                  <TableHead className="hidden sm:table-cell">District</TableHead>
                  <TableHead className="text-center">Records</TableHead>
                  <TableHead className="text-center">Open</TableHead>
                  <TableHead className="hidden md:table-cell">Last Complaint</TableHead>
                  <TableHead className="hidden md:table-cell">Last Activity</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((h) => {
                  const href = `/hospitals/${encodeURIComponent(h.hospitalId)}`;
                  return (
                    <TableRow key={h.hospitalId}>
                      <TableCell>
                        <Link href={href} className="font-medium text-primary hover:underline">
                          {h.hospitalName}
                        </Link>
                        <div className="text-xs text-muted-foreground font-mono">{h.hospitalId}</div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{h.district}</TableCell>
                      <TableCell className="text-center tabular-nums font-semibold">{h.totalNotices}</TableCell>
                      <TableCell className="text-center tabular-nums">
                        {h.openCases ? (
                          <span className="font-semibold text-[var(--gov-navy)]">{h.openCases}</span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {formatDate(h.lastComplaintDate)}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-muted-foreground" title={formatDate(h.lastActivity)}>
                        {timeAgo(h.lastActivity)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link href={href}>
                          <Button variant="outline" size="sm">View profile</Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
