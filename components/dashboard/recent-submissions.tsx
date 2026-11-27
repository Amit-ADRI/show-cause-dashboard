"use client";

import Link from "next/link";
import { ListChecks } from "lucide-react";
import { useShowcauses } from "@/hooks/use-showcauses";
import { complaintSourceLabel, formatDate, noticeRef, timeAgo } from "@/lib/utils";
import { ACTION_LABELS } from "@/lib/constants";
import ChartCard from "./chart-card";

export default function RecentSubmissions({ className }: { className?: string }) {
  const { data, isLoading } = useShowcauses({ limit: 6, sortBy: "createdAt", sortOrder: "desc" });
  const rows = data?.data ?? [];

  return (
    <ChartCard
      className={className}
      title="Recently added"
      subtitle="Latest records entered in the portal"
      icon={<ListChecks className="size-4" />}
      loading={isLoading}
      empty={!isLoading && rows.length === 0}
      emptyText="No records added yet"
      action={
        <Link href="/records" className="text-xs font-medium text-primary hover:underline">
          View all →
        </Link>
      }
    >
      <ul className="space-y-1">
        {rows.map((item) => (
          <li key={item._id}>
            <Link
              href={`/records/${item._id}`}
              className="flex items-start gap-3 rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-white/70 transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span className="mt-1.5 size-2 rounded-full bg-[var(--gov-saffron)] shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium truncate">{item.hospitalName}</p>
                  <span className="text-[11px] text-muted-foreground shrink-0" title={formatDate(item.createdAt)}>
                    {timeAgo(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">
                  <span className="font-mono">{noticeRef(item._id)}</span> · {item.district} ·{" "}
                  {ACTION_LABELS[item.actionTaken] || item.actionTaken} ·{" "}
                  {complaintSourceLabel(item.complaintSource, item.complaintSourceOther)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
