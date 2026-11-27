import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Showcause from "@/lib/models/showcause";
import { hospitalGroupStages } from "@/lib/hospitals";
import { escapeRegex } from "@/lib/utils";

const querySchema = z.object({
  search: z.string().optional(),
  district: z.string().optional(),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
});

export async function GET(request: NextRequest) {
  try {
    const parsed = querySchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams)
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query parameters" },
        { status: 400 }
      );
    }

    await connectDB();
    const { search, district, page, limit } = parsed.data;

    const match: Record<string, unknown> = {};
    if (search) {
      const q = escapeRegex(search);
      match.$or = [
        { hospitalName: { $regex: q, $options: "i" } },
        { hospitalId: { $regex: q, $options: "i" } },
        { district: { $regex: q, $options: "i" } },
      ];
    }
    if (district) {
      match.district = { $regex: escapeRegex(district), $options: "i" };
    }

    const [result] = await Showcause.aggregate([
      { $match: match },
      ...hospitalGroupStages,
      { $sort: { lastActivity: -1 } },
      {
        $facet: {
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: "count" }],
        },
      },
    ]);

    const total: number = result?.total?.[0]?.count ?? 0;

    return NextResponse.json({
      data: result?.data ?? [],
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("List hospitals error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
