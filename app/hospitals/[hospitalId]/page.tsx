"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import {
  FilePlus2,
  FileText,
  History,
  Printer,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import EmptyState from "@/components/common/empty-state";
import Timeline, { type TimelineItem } from "@/components/timeline/timeline";
import { NextStepForm, StageBadge } from "@/components/showcause-detail/case-workflow";
import { useHospital } from "@/hooks/use-hospitals";
import { actionsLabel, currentActionLabel, complaintSourceLabel, formatDate, safeDecode, stageOf, letterLabel, toActions } from "@/lib/utils";
import type { Showcause } from "@/types";

function Stat({ label, value, accent }: { label: string; value: React.ReactNode; accent: string }) {
  return (
    <div className="glass rounded-xl border-l-4 px-4 py-3" style={{ borderLeftColor: accent }}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-xl font-bold mt-1 tabular-nums" style={{ color: accent }}>{value}</p>
    </div>
  );
}

function NoticeCard({ notice, onUpdated }: { notice: Showcause; onUpdated: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-md border border-border">
      <div className="p-3 sm:p-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/records/${notice._id}`} className="font-mono text-sm font-semibold text-primary hover:underline">
            {letterLabel(notice)}
          </Link>
          {notice.letterDate && (
            <span className="text-xs text-muted-foreground">{formatDate(notice.letterDate)}</span>
          )}
          <StageBadge stage={stageOf(notice)} />
          {notice.complaintDate && (
            <span className="text-xs text-muted-foreground ml-auto">
              Complaint: {formatDate(notice.complaintDate)}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <div>
            <dt className="inline text-muted-foreground">Source: </dt>
            <dd className="inline">{complaintSourceLabel(notice.complaintSource, notice.complaintSourceOther)}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">Action: </dt>
            <dd className="inline font-medium">{currentActionLabel(notice)}</dd>
          </div>
        </dl>
        {notice.remarks && <p className="text-sm text-muted-foreground line-clamp-2">{notice.remarks}</p>}
        <div className="flex flex-wrap gap-2 pt-1 no-print">
          <Button variant={open ? "secondary" : "outline"} size="sm" onClick={() => setOpen((o) => !o)}>
            {open ? <ChevronUp /> : <ChevronDown />} Update case progress
          </Button>
          <Link href={`/records/${notice._id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Full details <ExternalLink />
          </Link>
        </div>
      </div>
      {open && (
        <div className="border-t border-border bg-secondary/40 p-3 sm:p-4">
          <NextStepForm data={notice} onUpdated={onUpdated} />
        </div>
      )}
    </div>
  );
}

export default function HospitalProfilePage({
  params,
}: {
  params: Promise<{ hospitalId: string }>;
}) {
  const { hospitalId: rawId } = use(params);
  const hospitalId = safeDecode(rawId);
  const { data, isLoading, error, mutate } = useHospital(hospitalId);

  const timelineItems = useMemo<TimelineItem[]>(
    () =>
      (data?.notices ?? []).flatMap((n) =>
        (n.auditLog ?? []).map((entry) => ({
          entry,
          notice: { id: n._id, ref: letterLabel(n) },
        }))
      ),
    [data]
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Hospital not found"
        description={`No show cause records exist for hospital ID "${hospitalId}".`}
        action={
          <Link href="/hospitals" className={buttonVariants({ variant: "outline" })}>
            Back to hospital lookup
          </Link>
        }
      />
    );
  }

  const { hospital, notices } = data;
  const firstDate = notices.reduce<string | undefined>((min, n) => {
    // Same basis as "Last Complaint": only records with a complaint date count.
    const d = n.complaintDate;
    if (!d) return min;
    return !min || d < min ? d : min;
  }, undefined);

  const openCases = notices.filter((n) => stageOf(n) !== "closed").length;
  // Every action ever ordered against this hospital (revoked suspensions included).
  const ordered = [
    ...new Set(
      notices.flatMap((n) => [
        ...(n.actionOrders ?? []).flatMap((o) => o.actions),
        ...toActions(n.actionTaken).filter((a) => a !== "show_cause"),
      ])
    ),
  ];

  const registerHref = `/submit?${new URLSearchParams({
    hospitalId: hospital.hospitalId,
    hospitalName: hospital.hospitalName,
    district: hospital.district,
  })}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={hospital.hospitalName}
        description={`Hospital ID ${hospital.hospitalId} · District ${hospital.district}`}
        breadcrumbs={[{ label: "Hospitals", href: "/hospitals" }, { label: hospital.hospitalName }]}
        actions={
          <>
            <Button variant="outline" size="lg" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            <Link href={registerHref} className={buttonVariants({ size: "lg" })}>
              <FilePlus2 /> New Record
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Total Records" value={hospital.totalNotices} accent="#0B3D91" />
        <Stat label="Open Cases" value={openCases} accent="#B45309" />
        <Stat
          label="Complaints"
          value={
            <span className="text-base">
              {firstDate ? `${formatDate(firstDate)} – ${formatDate(hospital.lastComplaintDate)}` : "-"}
            </span>
          }
          accent="#138808"
        />
        <Stat
          label="Actions Ordered"
          value={<span className="text-base">{ordered.length ? actionsLabel(ordered) : "None yet"}</span>}
          accent="#E67E22"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        <Panel
          title={`Show Cause Records (${notices.length})`}
          icon={<FileText className="size-4" />}
          className="lg:col-span-3"
        >
          <div className="space-y-3">
            {notices.map((n) => (
              <NoticeCard key={n._id} notice={n} onUpdated={() => mutate()} />
            ))}
          </div>
        </Panel>

        <Panel title="Hospital Timeline" icon={<History className="size-4" />} className="lg:col-span-2">
          <Timeline items={timelineItems} />
        </Panel>
      </div>
    </div>
  );
}
