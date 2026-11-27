import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Showcause, { type IAuditEntry } from "@/lib/models/showcause";
import { ACTION_LABELS } from "@/lib/constants";
import { complaintSourceLabel } from "@/lib/utils";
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
    const body = bodySchema.safeParse(await request.json());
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

    await connectDB();

    // Matching records already in the database.
    const candidates = prepared.filter((p) => p.result.ok && p.data);
    if (candidates.length) {
      const existing = await Showcause.find(
        {
          $or: candidates.map((p) => ({
            hospitalId: p.data!.hospitalId,
            complaintDate: p.data!.complaintDate,
            actionTaken: p.data!.actionTaken,
          })),
        },
        { hospitalId: 1, complaintDate: 1, actionTaken: 1 }
      ).lean();
      const byKey = new Map(
        existing.map((e) => [
          duplicateKey(String(e.hospitalId), new Date(e.complaintDate as Date).toISOString().slice(0, 10), String(e.actionTaken)),
          String(e._id),
        ])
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
      const auditLog: IAuditEntry[] = [
        {
          action: "CREATED",
          note: `Record added via bulk upload (${fileName}, row ${p.row.rowNumber}). Source: ${complaintSourceLabel(
            d.complaintSource,
            d.complaintSourceOther
          )}. Initial action: ${ACTION_LABELS[d.actionTaken] || d.actionTaken}.`,
          timestamp: now,
          eventDate: d.complaintDate,
          toValue: d.actionTaken,
        },
      ];
      return {
        _id,
        ...d,
        complaintSourceOther: d.complaintSource === "others" ? d.complaintSourceOther : "",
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
