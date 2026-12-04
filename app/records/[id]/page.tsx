"use client";

import { use } from "react";
import Link from "next/link";
import { Building2, History, ListChecks, MessageSquarePlus, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import EmptyState from "@/components/common/empty-state";
import Timeline from "@/components/timeline/timeline";
import { useShowcause } from "@/hooks/use-showcause";
import DetailCard from "@/components/showcause-detail/detail-card";
import { NextStepForm, NoteForm, StageBadge, WorkflowSteps } from "@/components/showcause-detail/case-workflow";
import { stageOf } from "@/lib/utils";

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
        title={data.letterNumber ? `Show Cause – Letter No. ${data.letterNumber}` : "Show Cause Record"}
        description={`${data.hospitalName} · ${data.district}`}
        breadcrumbs={[{ label: "Records", href: "/records" }, { label: data.letterNumber || data.hospitalName }]}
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
          <Panel
            title="Case Progress"
            icon={<ListChecks className="size-4" />}
            action={<StageBadge stage={stageOf(data)} />}
          >
            <div className="space-y-5">
              <WorkflowSteps data={data} />
              <div className="no-print border-t border-border pt-5">
                <NextStepForm data={data} onUpdated={() => mutate()} />
              </div>
            </div>
          </Panel>
          <Panel title="Add Note" icon={<MessageSquarePlus className="size-4" />} className="no-print">
            <NoteForm
              id={data._id}
              onUpdated={() => mutate()}
              minDate={data.letterDate ? data.letterDate.slice(0, 10) : undefined}
            />
          </Panel>
        </div>
        {/* Reference information beside the work area. */}
        <div className="lg:col-span-2 space-y-6">
          <DetailCard data={data} />
          <Panel title="Case Timeline" icon={<History className="size-4" />}>
            <Timeline items={(data.auditLog ?? []).map((entry) => ({ entry }))} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
