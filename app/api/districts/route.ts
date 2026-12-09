import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { normalizeDistrict } from "@/lib/utils";

/** Districts already in use, for suggestions while typing (keeps one spelling per district). */
export async function GET() {
  try {
    await connectDB();
    const raw: string[] = await Showcause.distinct("district");
    const districts = [...new Set(raw.filter(Boolean).map(normalizeDistrict))].sort((a, b) => a.localeCompare(b));
    return NextResponse.json({ districts });
  } catch (error) {
    console.error("Districts error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
