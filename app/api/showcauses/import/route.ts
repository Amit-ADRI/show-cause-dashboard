import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Showcause, { type IAuditEntry } from "@/lib/models/showcause";
import { ACTION_LABELS, SHOW_CAUSE } from "@/lib/constants";
import { complaintSourceLabel, escapeRegex, toActions } from "@/lib/utils";
import { readJson } from "@/lib/api";
import { prepareImportRow } from "@/lib/bulk-import-validate";
import { IMPORT_CHUNK_SIZE, duplicateKey } from "@/lib/bulk-import";

const cell = z.string().max(5000).optional();
const bodySchema = z.object({
  mode: z.enum(["validate", "commit"]),
  fileName: z.string().max(200).optional().default("upload"),
  /** Save rows that match an existing record (hospital + complaint date + action). */
  includeDuplicates: z.boolean().optional().default(false),
  rows: z
    .array(
      z.object({
        rowNumber: z.number().int().positive(),
        hospitalName: cell,
        hospitalId: cell,
        district: cell,
        complaintSource: cell,
        complaintSourceOther: cell,
        complaintDate: cell,
        letterNumber: cell,
        letterDate: cell,
        replyDueDays: cell,
        actionTaken: cell,
        remarks: cell,
        requiredDocuments: cell,
      })
    )
    .min(1)
    .max(IMPORT_CHUNK_SIZE),
});

export async function POST(request: Request) {
  try {
    const json = await readJson(request);
    if (!json.ok) return json.response;
    const body = bodySchema.safeParse(json.body);
    if (!body.success) {
      return NextResponse.json(
        { error: `Invalid upload: at most ${IMPORT_CHUNK_SIZE} rows per request, text cells only` },
        { status: 400 }
      );
    }
    const { mode, fileName, includeDuplicates, rows } = body.data;

    // Distinct submittedAt per row keeps the (hospitalId, submittedAt) unique index happy.
    const base = Date.now();
    const prepared = rows.map((row, i) => prepareImportRow(row, new Date(base + i)));

    // Same record repeated within this upload: keep the first, flag the rest.
    const seen = new Map<string, number>();
    for (const p of prepared) {
      if (!p.result.ok || !p.key) continue;
      const first = seen.get(p.key);
      if (first !== undefined) {
        p.result.ok = false;
        p.result.duplicate = "file";
        p.result.errors.push(`Same hospital, complaint date and action as row ${first}`);
      } else {
        seen.set(p.key, p.row.rowNumber);
      }
    }

    // A show cause letter number identifies one case: no repeats within the file...
    const letterRows = new Map<string, number>();
    for (const p of prepared) {
      const letter = p.data?.letterNumber.trim().toLowerCase();
      if (!p.result.ok || !letter) continue;
      const first = letterRows.get(letter);
      if (first !== undefined) {
        p.result.ok = false;
        p.result.errors.push(`Letter No. ${p.data!.letterNumber} is also used in row ${first}`);
      } else letterRows.set(letter, p.row.rowNumber);
    }

    await connectDB();

    // ...or in the database.
    const withLetter = prepared.filter((p) => p.result.ok && p.data?.letterNumber);
    if (withLetter.length) {
      const taken = await Showcause.find(
        {
          $or: withLetter.map((p) => ({
            letterNumber: { $regex: `^${escapeRegex(p.data!.letterNumber.trim())}$`, $options: "i" },
          })),
        },
        { letterNumber: 1, hospitalName: 1 }
      ).lean();
      const byLetter = new Map(taken.map((t) => [String(t.letterNumber).toLowerCase(), t]));
      for (const p of withLetter) {
        const t = byLetter.get(p.data!.letterNumber.trim().toLowerCase());
        if (t) {
          p.result.ok = false;
          p.result.existingId = String(t._id);
          p.result.errors.push(`Letter No. ${p.data!.letterNumber} is already used for ${t.hospitalName}`);
        }
      }
    }

    // Matching records already in the database.
    const candidates = prepared.filter((p) => p.result.ok && p.data);
    if (candidates.length) {
      const existing = await Showcause.find(
        {
          $or: candidates.map((p) => ({
            hospitalId: p.data!.hospitalId,
            // null also matches records without a complaint date
            complaintDate: p.data!.complaintDate ?? null,
            actionTaken: p.data!.actionTaken,
          })),
        },
        { hospitalId: 1, complaintDate: 1, actionTaken: 1 }
      ).lean();
      // A record holding several actions matches a row with any one of them.
      const byKey = new Map(
        existing.flatMap((e) => {
          const date = e.complaintDate ? new Date(e.complaintDate as Date).toISOString().slice(0, 10) : "";
          return toActions(e.actionTaken as string[] | string).map(
            (a) => [duplicateKey(String(e.hospitalId), date, a), String(e._id)] as const
          );
        })
      );
      for (const p of candidates) {
        const id = byKey.get(p.key!);
        if (id) {
          p.result.duplicate = "db";
          p.result.existingId = id;
        }
      }
    }

    if (mode === "validate") {
      return NextResponse.json({ results: prepared.map((p) => p.result) });
    }

    // ---- commit ----
    const toSave = prepared.filter(
      (p) => p.result.ok && p.data && (includeDuplicates || p.result.duplicate !== "db")
    );
    const now = new Date();
    const docs = toSave.map((p) => {
      const d = p.data!;
      const _id = new mongoose.Types.ObjectId();
      const isShowCause = d.actionTaken === SHOW_CAUSE;
      const details = [
        d.letterNumber && `Letter No. ${d.letterNumber}`,
        d.complaintSource && `Source: ${complaintSourceLabel(d.complaintSource, d.complaintSourceOther)}`,
        `Action: ${ACTION_LABELS[d.actionTaken] || d.actionTaken}`,
      ].filter(Boolean);
      const auditLog: IAuditEntry[] = [
        {
          action: "CREATED",
          note: `Record added via bulk upload (${fileName}, row ${p.row.rowNumber}). ${details.join(". ")}.`,
          timestamp: now,
          eventDate: d.letterDate ?? d.complaintDate,
          toValue: d.actionTaken,
        },
      ];
      return {
        _id,
        ...d,
        complaintSource: d.complaintSource ?? "",
        complaintSourceOther: d.complaintSource === "others" ? d.complaintSourceOther : "",
        actionTaken: [d.actionTaken],
        // Historical rows with a final action are imported as already actioned.
        stage: isShowCause ? "awaiting_reply" : "action_taken",
        sourceId: `bulk:${fileName}`.slice(0, 200),
        auditLog,
      };
    });

    if (docs.length) {
      try {
        await Showcause.insertMany(docs, { ordered: false });
      } catch (err) {
        // Partial failure: the rest were still written (ordered: false). Work out which below.
        console.error("Bulk import partial failure:", err);
      }
      const saved = new Set(
        (await Showcause.find({ _id: { $in: docs.map((d) => d._id) } }, { _id: 1 }).lean()).map((d) =>
          String(d._id)
        )
      );
      toSave.forEach((p, i) => {
        const id = String(docs[i]._id);
        if (saved.has(id)) p.result.createdId = id;
        else {
          p.result.ok = false;
          p.result.errors.push("Could not be saved (database error). Try again.");
        }
      });
    }

    return NextResponse.json({ results: prepared.map((p) => p.result) });
  } catch (error) {
    console.error("Bulk import error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
