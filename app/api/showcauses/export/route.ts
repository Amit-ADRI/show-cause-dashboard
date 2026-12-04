import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { showcauseQuerySchema } from "@/lib/validations/showcause";
import { buildMongoFilter } from "@/lib/utils";
import { DECISION_LABELS } from "@/lib/constants";
import { actionsLabel, complaintSourceLabel, stageLabel, stageOf } from "@/lib/utils";
import type { ActionOrder, Closure, CommitteeReview, Reply } from "@/types";
import * as XLSX from "xlsx";

function escapeCsvField(value: string): string {
  // Excel runs cells starting with = + - @ as formulas (CSV injection); a leading ' keeps them as text.
  if (/^[=+\-@\t\r]/.test(value)) value = `'${value}`;
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

const HEADERS = [
  "Hospital Name",
  "Hospital ID",
  "District",
  "Letter Number",
  "Letter Date",
  "Complaint Source",
  "Complaint Date",
  "Remarks",
  "Required Documents",
  "Stage",
  "Reply",
  "Decision",
  "Committee Review",
  "Action Taken",
  "Action Orders",
  "Closure",
  "Submitted At",
  "Created At",
];

const day = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");

function replyText(r?: Reply) {
  if (!r) return "";
  if (!r.received) return "Not received";
  return `Received${r.date ? ` ${day(r.date)}` : ""}${r.remarks ? `: ${r.remarks}` : ""}`;
}

function reviewText(c?: CommitteeReview) {
  if (!c) return "";
  return `${c.committeeName ? `${c.committeeName}, ` : ""}${day(c.reviewDate)}: ${c.findings}`;
}

function ordersText(orders?: ActionOrder[]) {
  return (orders ?? [])
    .map((o) => `${actionsLabel(o.actions)} (Letter ${o.letterNumber}, ${day(o.letterDate)})`)
    .join("; ");
}

function closureText(c?: Closure) {
  if (!c) return "";
  return `${day(c.date)}: ${c.remarks}`;
}

function toRow(r: Record<string, unknown>) {
  return [
    String(r.hospitalName || ""),
    String(r.hospitalId || ""),
    String(r.district || ""),
    String(r.letterNumber || ""),
    day(r.letterDate),
    complaintSourceLabel(
      r.complaintSource as string | undefined,
      r.complaintSourceOther as string | undefined
    ),
    day(r.complaintDate),
    String(r.remarks || ""),
    Array.isArray(r.requiredDocuments) ? r.requiredDocuments.join("; ") : "",
    stageLabel(stageOf(r as { stage?: string; actionTaken?: string[] | string })),
    replyText(r.reply as Reply | undefined),
    DECISION_LABELS[String(r.decision)] || "",
    reviewText(r.committeeReview as CommitteeReview | undefined),
    actionsLabel(r.actionTaken as string[] | string),
    ordersText(r.actionOrders as ActionOrder[] | undefined),
    closureText(r.closure as Closure | undefined),
    r.submittedAt ? new Date(r.submittedAt as string).toISOString() : "",
    r.createdAt ? new Date(r.createdAt as string).toISOString() : "",
  ];
}

async function fetchData(request: NextRequest) {
  await connectDB();

  const searchParams = Object.fromEntries(request.nextUrl.searchParams);
  const parsed = showcauseQuerySchema.safeParse(searchParams);

  if (!parsed.success) {
    return null;
  }

  const { sortBy, sortOrder, ...filterParams } = parsed.data;
  const filter = buildMongoFilter(filterParams);

  return Showcause.find(filter)
    .sort({ [sortBy]: sortOrder === "asc" ? 1 : -1 })
    .limit(10000)
    .lean();
}

export async function GET(request: NextRequest) {
  try {
    const format = request.nextUrl.searchParams.get("format") || "csv";
    const data = await fetchData(request);

    if (!data) {
      return NextResponse.json(
        { error: "Invalid query parameters" },
        { status: 400 }
      );
    }

    const rows = data.map((row) => toRow(row as unknown as Record<string, unknown>));
    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === "excel") {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);

      // Column widths
      ws["!cols"] = HEADERS.map((h) => ({
        wch: Math.max(h.length, 18),
      }));

      XLSX.utils.book_append_sheet(wb, ws, "Show Causes");
      const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

      return new NextResponse(buf, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename=showcauses-export-${dateStr}.xlsx`,
        },
      });
    }

    if (format === "json") {
      const jsonData = data.map((row) => {
        const r = row as unknown as Record<string, unknown>;
        return {
          hospitalName: r.hospitalName,
          hospitalId: r.hospitalId,
          district: r.district,
          complaintSource: complaintSourceLabel(
            r.complaintSource as string | undefined,
            r.complaintSourceOther as string | undefined
          ),
          complaintDate: r.complaintDate ?? null,
          letterNumber: r.letterNumber ?? "",
          letterDate: r.letterDate ?? null,
          remarks: r.remarks,
          requiredDocuments: r.requiredDocuments,
          stage: stageLabel(stageOf(r as { stage?: string; actionTaken?: string[] | string })),
          reply: r.reply ?? null,
          decision: DECISION_LABELS[String(r.decision)] || null,
          committeeReview: r.committeeReview ?? null,
          actionTaken: actionsLabel(r.actionTaken as string[] | string),
          actionOrders: r.actionOrders ?? [],
          closure: r.closure ?? null,
          submittedAt: r.submittedAt,
          createdAt: r.createdAt,
          timeline: r.auditLog,
        };
      });

      return new NextResponse(JSON.stringify(jsonData, null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename=showcauses-export-${dateStr}.json`,
        },
      });
    }

    // Default: CSV
    const csvRows = rows.map((row) =>
      row.map((cell) => escapeCsvField(cell)).join(",")
    );
    const csv = [HEADERS.join(","), ...csvRows].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename=showcauses-export-${dateStr}.csv`,
      },
    });
  } catch (error) {
    console.error("Export error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
