"use client";

import { use } from "react";
import Link from "next/link";
import { Building2, History, Printer, SquarePen } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import EmptyState from "@/components/common/empty-state";
import Timeline from "@/components/timeline/timeline";
import { useShowcause } from "@/hooks/use-showcause";
import DetailCard from "@/components/showcause-detail/detail-card";
import CaseUpdateForm from "@/components/showcause-detail/case-update-form";
import { noticeRef } from "@/lib/utils";

export default function ShowcauseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { data, isLoading, error, mutate } = useShowcause(id);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <Skeleton className="h-96 lg:col-span-3" />
          <Skeleton className="h-96 lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (error || !data || !data._id) {
    return (
      <EmptyState
        title="Show cause record not found"
        description="The record may have been removed or the link is incorrect."
        action={
          <Link href="/records" className={buttonVariants({ variant: "outline" })}>
            Back to records
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Show Cause Record ${noticeRef(data._id)}`}
        description={`${data.hospitalName} · ${data.district}`}
        breadcrumbs={[{ label: "Records", href: "/records" }, { label: noticeRef(data._id) }]}
        actions={
          <>
            <Link
              href={`/hospitals/${encodeURIComponent(data.hospitalId)}`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <Building2 /> Hospital Profile
            </Link>
            <Button variant="outline" size="lg" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        <div className="lg:col-span-3 space-y-6">
          <DetailCard data={data} />
          <Panel title="Update Action Taken" icon={<SquarePen className="size-4" />} className="no-print">
            <CaseUpdateForm notice={data} onUpdated={() => mutate()} />
          </Panel>
        </div>
        <Panel title="Case Timeline" icon={<History className="size-4" />} className="lg:col-span-2">
          <Timeline items={(data.auditLog ?? []).map((entry) => ({ entry }))} />
        </Panel>
      </div>
    </div>
  );
}
