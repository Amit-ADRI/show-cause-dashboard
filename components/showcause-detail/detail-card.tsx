"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import Panel from "@/components/layout/panel";
import { ACTION_LABELS } from "@/lib/constants";
import { complaintSourceLabel, formatDate, formatDateTime, noticeRef } from "@/lib/utils";
import type { Showcause } from "@/types";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] sm:grid-cols-[180px_1fr] border-b border-border last:border-b-0">
      <dt className="bg-secondary/60 px-3 py-2.5 text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="px-3 py-2.5 text-sm break-words">{children || "-"}</dd>
    </div>
  );
}

export default function DetailCard({ data }: { data: Showcause }) {
  return (
    <Panel
      title={`Record Details – ${noticeRef(data._id)}`}
      icon={<FileText className="size-4" />}
      contentClassName="p-0"
    >
      <dl>
        <Row label="Hospital Name">
          <Link href={`/hospitals/${encodeURIComponent(data.hospitalId)}`} className="font-medium text-primary hover:underline">
            {data.hospitalName}
          </Link>
        </Row>
        <Row label="Hospital ID"><span className="font-mono">{data.hospitalId}</span></Row>
        <Row label="District">{data.district}</Row>
        <Row label="Complaint Source">{complaintSourceLabel(data.complaintSource, data.complaintSourceOther)}</Row>
        <Row label="Complaint Date">{data.complaintDate ? formatDate(data.complaintDate) : "-"}</Row>
        <Row label="Current Action">
          <span className="font-medium">{ACTION_LABELS[data.actionTaken] || data.actionTaken}</span>
        </Row>
        <Row label="Remarks"><span className="whitespace-pre-line">{data.remarks}</span></Row>
        {data.requiredDocuments.length > 0 && (
          <Row label="Required Documents">
            <ul className="list-disc pl-4 space-y-0.5">
              {data.requiredDocuments.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </Row>
        )}
        <Row label="Entered On">{formatDateTime(data.createdAt)}</Row>
        <Row label="Last Updated">{formatDateTime(data.updatedAt)}</Row>
        {data.sourceId && <Row label="Source Ref.">{data.sourceId}</Row>}
      </dl>
    </Panel>
  );
}
