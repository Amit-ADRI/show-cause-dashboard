"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Info, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHospital } from "@/hooks/use-hospitals";
import { ACTION_LABELS } from "@/lib/constants";
import { formatDate, noticeRef } from "@/lib/utils";
import type { HospitalSummary } from "@/types";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Looks up the Hospital ID being entered and tells the officer what is already on record:
 * its most recent records (to avoid entering the same complaint twice) and any mismatch
 * with the recorded name/district.
 */
export default function HospitalMatch({
  hospitalId,
  hospitalName,
  district,
  onUseRecorded,
}: {
  hospitalId: string;
  hospitalName: string;
  district: string;
  onUseRecorded: (h: HospitalSummary) => void;
}) {
  const [debouncedId, setDebouncedId] = useState(hospitalId.trim());
  useEffect(() => {
    const t = setTimeout(() => setDebouncedId(hospitalId.trim()), 400);
    return () => clearTimeout(t);
  }, [hospitalId]);

  const { data, error, isLoading } = useHospital(debouncedId.length >= 2 ? debouncedId : undefined);

  // Hide while the user is still typing or the lookup is in flight.
  if (debouncedId.length < 2 || debouncedId !== hospitalId.trim() || isLoading) return null;

  if (error || !data?.hospital) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Info className="size-3.5 shrink-0" />
        No previous records for this Hospital ID. It will be added as a new hospital.
      </p>
    );
  }

  const h = data.hospital;
  const recent = data.notices.slice(0, 3); // newest first
  const mismatch =
    (hospitalName.trim() && !same(hospitalName, h.hospitalName)) ||
    (district.trim() && !same(district, h.district));
  const incomplete = !hospitalName.trim() || !district.trim();

  return (
    <div
      className={
        "rounded-md border p-3 text-sm space-y-2.5 " +
        "border-amber-300 bg-amber-50"
      }
      role="status"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <TriangleAlert className="size-4 mt-0.5 shrink-0 text-amber-700" />
          <div className="min-w-0">
            <p className="font-semibold">
              {`This hospital already has ${h.totalNotices} record(s)`}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {h.hospitalName} · {h.district} · {h.totalNotices} record(s) in total, last activity{" "}
              {formatDate(h.lastActivity)}
            </p>
          </div>
        </div>
        <Link
          href={`/hospitals/${encodeURIComponent(h.hospitalId)}`}
          target="_blank"
          className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
        >
          Open profile ↗
        </Link>
      </div>

      {recent.length > 0 && (
        <>
          <ul className="space-y-1">
            {recent.map((n) => (
              <li key={n._id} className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  href={`/records/${n._id}`}
                  target="_blank"
                  className="font-mono text-primary hover:underline"
                >
                  {noticeRef(n._id)}
                </Link>
                <span className="text-muted-foreground">
                  {ACTION_LABELS[n.actionTaken] || n.actionTaken} · {formatDate(n.complaintDate || n.submittedAt)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-amber-900">
            If this is the same complaint, update the action on the existing record instead of adding a new one.
          </p>
        </>
      )}

      {(mismatch || incomplete) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
          <p className="text-xs text-muted-foreground">
            {mismatch
              ? "The name or district entered differs from the records."
              : "Fill the remaining hospital details from the records?"}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => onUseRecorded(h)}>
            Use recorded details
          </Button>
        </div>
      )}
    </div>
  );
}
