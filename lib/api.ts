import { NextResponse } from "next/server";
import Showcause from "@/lib/models/showcause";
import { escapeRegex } from "@/lib/utils";

/** Parse a JSON request body; a malformed body is the client's fault (400), not a server error. */
export async function readJson(
  request: Request
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }),
    };
  }
}

/** Show cause letter numbers identify a case, so each may be used once (case-insensitive). */
export async function findByLetterNumber(letterNumber: string) {
  const v = letterNumber.trim();
  if (!v) return null;
  return Showcause.findOne(
    { letterNumber: { $regex: `^${escapeRegex(v)}$`, $options: "i" } },
    { _id: 1, hospitalName: 1, letterNumber: 1 }
  ).lean();
}

/** Response for a letter number that is already taken. */
export function letterTaken(existing: { _id: unknown; hospitalName?: string; letterNumber?: string }) {
  const message = `Letter No. ${existing.letterNumber} is already used for ${existing.hospitalName}.`;
  return NextResponse.json(
    {
      error: message,
      existingId: String(existing._id),
      details: { formErrors: [], fieldErrors: { letterNumber: [message] } },
    },
    { status: 409 }
  );
}
