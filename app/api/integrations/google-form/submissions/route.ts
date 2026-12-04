import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { createShowcauseSchema } from "@/lib/validations/showcause";
import { verifyApiKey } from "@/lib/api-key";
import { readJson } from "@/lib/api";
import { normaliseAction } from "@/lib/bulk-import";
import { SHOW_CAUSE } from "@/lib/constants";

export async function POST(request: Request) {
  if (!verifyApiKey(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const json = await readJson(request);
    if (!json.ok) return json.response;
    const parsed = createShowcauseSchema.safeParse(json.body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await connectDB();

    // Check for duplicate
    const existing = await Showcause.findOne({
      hospitalId: parsed.data.hospitalId,
      submittedAt: parsed.data.submittedAt,
    });

    if (existing) {
      return NextResponse.json(
        { error: "Duplicate submission", existingId: existing._id },
        { status: 409 }
      );
    }

    // A known final action (e.g. "Stop Payment") is stored by its code; anything else
    // (blank, "Show Cause", or free text from older forms) starts the show cause workflow.
    const action = normaliseAction(parsed.data.actionTaken);
    const isFinal = !!action && action !== SHOW_CAUSE;
    const actionTaken = isFinal
      ? [action]
      : parsed.data.actionTaken && !action
        ? [parsed.data.actionTaken]
        : [SHOW_CAUSE];

    const showcause = await Showcause.create({
      ...parsed.data,
      complaintSource: parsed.data.complaintSource ?? "",
      actionTaken,
      stage: isFinal ? "action_taken" : "awaiting_reply",
      auditLog: [
        {
          action: "CREATED",
          note: "Record created via Google Form",
          eventDate: parsed.data.letterDate ?? parsed.data.complaintDate,
          toValue: actionTaken.join(","),
          timestamp: new Date(),
        },
      ],
    });

    return NextResponse.json(showcause, { status: 201 });
  } catch (error) {
    console.error("Ingestion error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
