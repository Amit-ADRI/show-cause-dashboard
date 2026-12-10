import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { dashboardSubmitSchema } from "@/lib/validations/showcause";
import { SHOW_CAUSE } from "@/lib/constants";
import { complaintSourceLabel, formatDate, replyDueDate } from "@/lib/utils";
import { findByLetterNumber, letterTaken, readJson } from "@/lib/api";

export async function POST(request: Request) {
  try {
    const json = await readJson(request);
    if (!json.ok) return json.response;
    const parsed = dashboardSubmitSchema.safeParse(json.body);

    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: first?.message || "Validation failed",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    await connectDB();

    const existing = await Showcause.findOne({
      hospitalId: parsed.data.hospitalId,
      submittedAt: parsed.data.submittedAt,
    });

    if (existing) {
      return NextResponse.json(
        { error: "Duplicate submission" },
        { status: 409 }
      );
    }

    // Also catches a double-click / retried save, which would carry the same letter number.
    const sameLetter = await findByLetterNumber(parsed.data.letterNumber);
    if (sameLetter) return letterTaken(sameLetter);

    const data = parsed.data;
    const now = new Date();

    const source = data.complaintSource
      ? ` Source: ${complaintSourceLabel(data.complaintSource, data.complaintSourceOther)}.`
      : "";

    // Every new record starts as a show cause awaiting the hospital's reply.
    const showcause = await Showcause.create({
      ...data,
      complaintSource: data.complaintSource ?? "",
      complaintSourceOther:
        data.complaintSource === "others" ? data.complaintSourceOther : "",
      actionTaken: [SHOW_CAUSE],
      stage: "awaiting_reply",
      auditLog: [
        {
          action: "CREATED",
          note: `Show cause issued vide Letter No. ${data.letterNumber} dated ${formatDate(
            data.letterDate
          )}. Reply due within ${data.replyDueDays} days (by ${formatDate(replyDueDate(data))}).${source}`,
          timestamp: now,
          eventDate: data.letterDate,
          toValue: SHOW_CAUSE,
        },
      ],
    });

    return NextResponse.json(showcause, { status: 201 });
  } catch (error) {
    console.error("Submit error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
