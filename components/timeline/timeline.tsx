"use client";

import Link from "next/link";
import {
  FilePlus2,
  RefreshCw,
  Gavel,
  MessageSquare,
  Pencil,
  ArrowRight,
} from "lucide-react";
import { ACTION_LABELS, EVENT_LABELS } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/utils";
import type { AuditEntry } from "@/types";

export interface TimelineItem {
  entry: AuditEntry;
  /** Present on the hospital-wide timeline so each event links to its notice. */
  notice?: { id: string; ref: string };
}

const EVENT_STYLE: Record<string, { icon: React.ElementType; color: string }> = {
  CREATED: { icon: FilePlus2, color: "#0B3D91" },
  STATUS_CHANGED: { icon: RefreshCw, color: "#1D4ED8" },
  ACTION_UPDATED: { icon: Gavel, color: "#E67E22" },
  NOTE_ADDED: { icon: MessageSquare, color: "#475569" },
  UPDATED: { icon: Pencil, color: "#475569" },
};

const LEGACY_STATUS: Record<string, string> = {
  NEW: "New",
  UNDER_REVIEW: "Under Review",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

function effectiveDate(e: AuditEntry) {
  return e.eventDate || e.timestamp;
}

function ValueChip({ action, value }: { action: string; value: string }) {
  // Older records may carry status changes from before statuses were removed.
  if (action === "STATUS_CHANGED")
    return (
      <span className="inline-flex rounded-sm bg-secondary text-muted-foreground px-2 py-0.5 text-[11px] font-medium">
        {LEGACY_STATUS[value] || value}
      </span>
    );
  return (
    <span className="inline-flex rounded-sm bg-orange-50 text-orange-900 ring-1 ring-orange-200 px-2 py-0.5 text-[11px] font-medium">
      {ACTION_LABELS[value] || value}
    </span>
  );
}

export default function Timeline({ items }: { items: TimelineItem[] }) {
  const sorted = [...items].sort(
    (a, b) =>
      new Date(effectiveDate(b.entry)).getTime() - new Date(effectiveDate(a.entry)).getTime() ||
      new Date(b.entry.timestamp).getTime() - new Date(a.entry.timestamp).getTime()
  );

  if (sorted.length === 0) {
    return <p className="text-sm text-muted-foreground py-6 text-center">No timeline entries yet</p>;
  }

  return (
    <ol className="relative">
      {sorted.map(({ entry, notice }, i) => {
        const style = EVENT_STYLE[entry.action] ?? EVENT_STYLE.UPDATED;
        const Icon = style.icon;
        const eff = effectiveDate(entry);
        const backDated =
          entry.eventDate &&
          formatDate(entry.eventDate) !== formatDate(entry.timestamp);
        const isLast = i === sorted.length - 1;

        return (
          <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
            {!isLast && (
              <span className="absolute left-[15px] top-8 bottom-0 w-px bg-border" aria-hidden />
            )}
            <span
              className="relative z-10 size-8 shrink-0 rounded-full flex items-center justify-center text-white ring-4 ring-card"
              style={{ backgroundColor: style.color }}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold">
                  {EVENT_LABELS[entry.action] || entry.action}
                </span>
                {notice && (
                  <Link
                    href={`/records/${notice.id}`}
                    className="font-mono text-[11px] text-primary hover:underline"
                  >
                    {notice.ref}
                  </Link>
                )}
                <time className="text-xs text-muted-foreground ml-auto" dateTime={eff}>
                  {formatDate(eff)}
                </time>
              </div>

              {(entry.fromValue || entry.toValue) && entry.action !== "CREATED" && (
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {entry.fromValue && <ValueChip action={entry.action} value={entry.fromValue} />}
                  {entry.fromValue && entry.toValue && (
                    <ArrowRight className="size-3 text-muted-foreground" />
                  )}
                  {entry.toValue && <ValueChip action={entry.action} value={entry.toValue} />}
                </div>
              )}

              {entry.note && (
                <p className="text-sm text-muted-foreground mt-1 break-words whitespace-pre-line">
                  {entry.note}
                </p>
              )}
              {backDated && (
                <p className="text-[11px] text-muted-foreground/80 mt-1">
                  Recorded on {formatDateTime(entry.timestamp)}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
