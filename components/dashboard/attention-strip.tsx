"use client";

import Link from "next/link";
import { ArrowRight, Clock, Gavel, Hourglass, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useStats } from "@/hooks/use-stats";
import { noticesHref } from "@/lib/filter-params";
import { cn } from "@/lib/utils";
import { fmt } from "./chart-theme";

/**
 * The officer's work queue: cases waiting on the department, each linking to the matching records.
 * Overdue replies are highlighted because they need a follow-up or a decision.
 */
export default function AttentionStrip() {
  const { data, isLoading } = useStats();
  const stage = (s: string) => data?.byStage?.find((x) => x.stage === s)?.count ?? 0;

  const items = [
    {
      label: "Replies overdue",
      value: data?.overdueReplies ?? 0,
      hint: `No reply ${data?.replyDueDays ?? 15}+ days after the letter`,
      href: noticesHref({ overdue: "1" }),
      icon: Clock,
      urgent: (data?.overdueReplies ?? 0) > 0,
    },
    {
      label: "Awaiting reply",
      value: stage("awaiting_reply"),
      hint: "All waiting for a reply, overdue included",
      href: noticesHref({ stage: "awaiting_reply" }),
      icon: Hourglass,
    },
    {
      label: "Decision pending",
      value: stage("decision_pending"),
      hint: "Choose direct action or committee",
      href: noticesHref({ stage: "decision_pending" }),
      icon: Gavel,
    },
    {
      label: "Committee: action pending",
      value: stage("committee_review"),
      hint: "Record action on the findings",
      href: noticesHref({ stage: "committee_review" }),
      icon: Users,
    },
  ];

  return (
    <section aria-labelledby="attention-title" className="space-y-2">
      <h2 id="attention-title" className="text-sm font-semibold text-[var(--gov-navy)]">
        Needs attention
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map(({ label, value, hint, href, icon: Icon, urgent }) =>
          isLoading ? (
            <Skeleton key={label} className="h-[92px] rounded-xl" />
          ) : (
            <Link
              key={label}
              href={href}
              className={cn(
                "glass group rounded-xl px-4 py-3 flex items-start gap-3 min-w-0 transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                urgent && "ring-1 ring-amber-300 bg-amber-50/80"
              )}
            >
              <span
                className={cn(
                  "size-8 shrink-0 rounded-lg flex items-center justify-center",
                  urgent ? "bg-amber-100 text-amber-800" : "bg-[var(--gov-navy)]/8 text-[var(--gov-navy)]"
                )}
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted-foreground truncate">{label}</span>
                <span className={cn("block text-2xl font-semibold tabular-nums", urgent && "text-amber-800")}>
                  {fmt(value)}
                </span>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <span className="truncate">{hint}</span>
                  <ArrowRight className="size-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
              </span>
            </Link>
          )
        )}
      </div>
    </section>
  );
}
