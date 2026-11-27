import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { dashboardSubmitSchema } from "@/lib/validations/showcause";
import { ACTION_LABELS } from "@/lib/constants";
import { complaintSourceLabel } from "@/lib/utils";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = dashboardSubmitSchema.safeParse(body);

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

    const data = parsed.data;
    const now = new Date();

    const showcause = await Showcause.create({
      ...data,
      complaintSourceOther:
        data.complaintSource === "others" ? data.complaintSourceOther : "",
      auditLog: [
        {
          action: "CREATED",
          note: `Record created via dashboard. Source: ${complaintSourceLabel(
            data.complaintSource,
            data.complaintSourceOther
          )}. Initial action: ${
            ACTION_LABELS[data.actionTaken] || data.actionTaken
          }.`,
          timestamp: now,
          eventDate: data.complaintDate,
          toValue: data.actionTaken,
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
