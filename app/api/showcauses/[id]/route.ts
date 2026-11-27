import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Showcause, { IAuditEntry } from "@/lib/models/showcause";
import { updateShowcauseSchema } from "@/lib/validations/showcause";
import { ACTION_LABELS } from "@/lib/constants";

function notFound() {
  return NextResponse.json({ error: "Show cause not found" }, { status: 404 });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();

    const showcause = await Showcause.findById(id).lean();
    if (!showcause) return notFound();

    return NextResponse.json(showcause);
  } catch (error) {
    console.error("Get showcause error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();

    const body = await request.json();
    const parsed = updateShowcauseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const showcause = await Showcause.findById(id);
    if (!showcause) return notFound();

    const { actionTaken, remarks, auditNote, eventDate } = parsed.data;
    const now = new Date();
    const effective = eventDate ?? now;
    const note = auditNote?.trim() ?? "";
    const entries: IAuditEntry[] = [];

    // Each changed field becomes its own timeline entry.
    if (actionTaken && actionTaken !== showcause.actionTaken) {
      entries.push({
        action: "ACTION_UPDATED",
        note:
          note ||
          `Action changed from ${ACTION_LABELS[showcause.actionTaken] || showcause.actionTaken} to ${ACTION_LABELS[actionTaken] || actionTaken}`,
        timestamp: now,
        eventDate: effective,
        fromValue: showcause.actionTaken,
        toValue: actionTaken,
      });
      showcause.actionTaken = actionTaken;
    }

    if (remarks && remarks !== showcause.remarks) {
      showcause.remarks = remarks;
      entries.push({
        action: "UPDATED",
        note: "Remarks updated",
        timestamp: now,
        eventDate: effective,
      });
    }

    // Nothing changed but a note was supplied -> record it as a note.
    if (entries.length === 0) {
      if (!note) {
        return NextResponse.json(
          { error: "No changes to save. Change a field or add a note." },
          { status: 400 }
        );
      }
      entries.push({
        action: "NOTE_ADDED",
        note,
        timestamp: now,
        eventDate: effective,
      });
    }

    showcause.auditLog.push(...entries);
    await showcause.save();
    return NextResponse.json(showcause);
  } catch (error) {
    console.error("Update showcause error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
