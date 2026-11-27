import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { hospitalGroupStages } from "@/lib/hospitals";
import { safeDecode } from "@/lib/utils";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ hospitalId: string }> }
) {
  try {
    await connectDB();
    const hospitalId = safeDecode((await params).hospitalId);

    const [summary, notices] = await Promise.all([
      Showcause.aggregate([{ $match: { hospitalId } }, ...hospitalGroupStages]),
      Showcause.find({ hospitalId }).sort({ submittedAt: -1 }).lean(),
    ]);

    if (!summary.length) {
      return NextResponse.json(
        { error: "No records found for this hospital" },
        { status: 404 }
      );
    }

    return NextResponse.json({ hospital: summary[0], notices });
  } catch (error) {
    console.error("Get hospital error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
