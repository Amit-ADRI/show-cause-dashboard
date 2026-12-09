"use client";

import { Gavel, Inbox, ListChecks, MapPin } from "lucide-react";
import { useStats } from "@/hooks/use-stats";
import { ACTION_LABELS, COMPLAINT_SOURCE_LABELS, STAGE_LABELS } from "@/lib/constants";
import { noticesHref } from "@/lib/filter-params";
import ChartCard from "./chart-card";
import RankedBars, { type RankedItem } from "./ranked-bars";

function useBreakdowns() {
  const { data, isLoading } = useStats();
  const total = data?.total ?? 0;

  const sources: RankedItem[] = (data?.bySource ?? []).map((s) => ({
    key: s.source,
    label: s.source === "unspecified" ? "Not specified" : COMPLAINT_SOURCE_LABELS[s.source] || s.source,
    value: s.count,
    // Older rows without a source can't be filtered on.
    href: s.source === "unspecified" ? null : noticesHref({ complaintSource: s.source }),
  }));
  const actions: RankedItem[] = (data?.byAction ?? []).map((a) => ({
    key: a.action,
    label: ACTION_LABELS[a.action] || a.action,
    value: a.count,
    href: noticesHref({ actionTaken: a.action }),
  }));
  const stages: RankedItem[] = (data?.byStage ?? []).map((s) => ({
    key: s.stage,
    label: STAGE_LABELS[s.stage] || s.stage,
    value: s.count,
    href: noticesHref({ stage: s.stage }),
  }));
  const districts: RankedItem[] = (data?.byDistrict ?? []).map((d) => ({
    key: d.district,
    label: d.district,
    value: d.count,
    href: noticesHref({ district: d.district }),
  }));
  return { isLoading, total, sources, actions, stages, districts };
}

const toTable = (label: string, items: RankedItem[], total: number) => ({
  columns: [label, "Records", "Share"],
  rows: items.map((i) => [i.label, i.value, `${total ? Math.round((i.value / total) * 100) : 0}%`]),
});

export function SourceBreakdown({ className }: { className?: string }) {
  const { isLoading, total, sources } = useBreakdowns();
  return (
    <ChartCard
      className={className}
      title="Complaint source"
      subtitle="Where complaints came from"
      icon={<Inbox className="size-4" />}
      loading={isLoading}
      empty={!isLoading && sources.length === 0}
      table={toTable("Source", sources, total)}
    >
      <RankedBars items={sources} total={total} />
    </ChartCard>
  );
}

export function StageBreakdown({ className }: { className?: string }) {
  const { isLoading, total, stages } = useBreakdowns();
  return (
    <ChartCard
      className={className}
      title="Case stage"
      subtitle="Where each show cause stands"
      icon={<ListChecks className="size-4" />}
      loading={isLoading}
      empty={!isLoading && stages.length === 0}
      table={toTable("Stage", stages, total)}
    >
      <RankedBars items={stages} total={total} />
    </ChartCard>
  );
}

export function ActionBreakdown({ className }: { className?: string }) {
  const { isLoading, total, actions } = useBreakdowns();
  return (
    <ChartCard
      className={className}
      title="Action taken"
      subtitle="Actions in force on each case (a case may have several)"
      icon={<Gavel className="size-4" />}
      loading={isLoading}
      empty={!isLoading && actions.length === 0}
      table={toTable("Action", actions, total)}
    >
      <RankedBars items={actions} total={total} />
    </ChartCard>
  );
}

export function DistrictBreakdown({ className }: { className?: string }) {
  const { isLoading, total, districts } = useBreakdowns();
  return (
    <ChartCard
      className={className}
      title="Districts"
      subtitle="Districts with the most records"
      icon={<MapPin className="size-4" />}
      loading={isLoading}
      empty={!isLoading && districts.length === 0}
      table={toTable("District", districts, total)}
    >
      {/* Share is against all records; the API returns the top 15 districts. */}
      <RankedBars items={districts} total={total} max={8} />
    </ChartCard>
  );
}
