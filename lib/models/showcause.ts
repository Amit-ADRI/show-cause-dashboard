import mongoose, { Schema, Document } from "mongoose";
import { normalizeDistrict } from "@/lib/utils";

export interface IAuditEntry {
  /** CREATED | REPLY_RECORDED | DIRECT_ACTION | COMMITTEE_REVIEW | ACTION_UPDATED | NOTE_ADDED | UPDATED (+ legacy STATUS_CHANGED) */
  action: string;
  note: string;
  /** When the entry was recorded in the system. */
  timestamp: Date;
  /** When the event actually happened (letter / reply / review date). */
  eventDate?: Date;
  /** Comma-separated action codes for action changes. */
  fromValue?: string;
  toValue?: string;
}

export interface IReply {
  received: boolean;
  date?: Date;
  remarks: string;
}

export interface ICommitteeReview {
  /** Committee the case was referred to. */
  committeeName: string;
  findings: string;
  reviewDate: Date;
}

/** One order imposing one or more actions (FIR, suspension, ...). */
export interface IActionOrder {
  actions: string[];
  letterNumber: string;
  letterDate: Date;
  remarks: string;
  /** Amount in rupees when the order includes a penalty. */
  penaltyAmount?: number;
  /** direct_action | committee_review | further (added after an earlier order) */
  via: string;
  recordedAt: Date;
}

export interface IClosure {
  date: Date;
  remarks: string;
  /** Stage the case was in when closed; restored on reopening. */
  previousStage: string;
  closedAt: Date;
}

export interface IShowcause extends Document {
  hospitalName: string;
  hospitalId: string;
  district: string;
  remarks: string;
  requiredDocuments: string[];
  /** Current action(s): ["show_cause"] until an action order is recorded. */
  actionTaken: string[];
  /** Show cause letter. */
  letterNumber: string;
  letterDate?: Date;
  /** Days the hospital has to reply to the show cause letter. */
  replyDueDays: number;
  stage: string;
  reply?: IReply;
  decision: string;
  committeeReview?: ICommitteeReview;
  actionOrders: IActionOrder[];
  closure?: IClosure;
  complaintSource: string;
  complaintSourceOther: string;
  complaintDate?: Date;
  sourceId: string;
  submittedAt: Date;
  auditLog: IAuditEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const auditEntrySchema = new Schema<IAuditEntry>(
  {
    action: { type: String, required: true },
    note: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
    eventDate: { type: Date },
    fromValue: { type: String },
    toValue: { type: String },
  },
  { _id: false }
);

const replySchema = new Schema<IReply>(
  {
    received: { type: Boolean, required: true },
    date: { type: Date },
    remarks: { type: String, default: "" },
  },
  { _id: false }
);

const committeeReviewSchema = new Schema<ICommitteeReview>(
  {
    committeeName: { type: String, default: "", trim: true },
    findings: { type: String, required: true },
    reviewDate: { type: Date, required: true },
  },
  { _id: false }
);

const actionOrderSchema = new Schema<IActionOrder>(
  {
    actions: { type: [String], required: true },
    letterNumber: { type: String, required: true, trim: true },
    letterDate: { type: Date, required: true },
    remarks: { type: String, default: "" },
    penaltyAmount: { type: Number, min: 0 },
    via: { type: String, required: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const closureSchema = new Schema<IClosure>(
  {
    date: { type: Date, required: true },
    remarks: { type: String, required: true },
    previousStage: { type: String, required: true },
    closedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const showcauseSchema = new Schema<IShowcause>(
  {
    hospitalName: { type: String, required: true, trim: true },
    hospitalId: { type: String, required: true, trim: true, index: true },
    district: { type: String, required: true, trim: true, index: true },
    remarks: { type: String, default: "" },
    requiredDocuments: { type: [String], default: [] },
    actionTaken: { type: [String], default: ["show_cause"], index: true },
    letterNumber: { type: String, default: "", trim: true },
    letterDate: { type: Date },
    replyDueDays: { type: Number, default: 15, min: 1 },
    stage: { type: String, default: "awaiting_reply", index: true },
    reply: { type: replySchema },
    decision: { type: String, default: "" },
    committeeReview: { type: committeeReviewSchema },
    actionOrders: { type: [actionOrderSchema], default: [] },
    closure: { type: closureSchema },
    complaintSource: { type: String, default: "", index: true },
    complaintSourceOther: { type: String, default: "", trim: true },
    complaintDate: { type: Date },
    sourceId: { type: String, default: "" },
    submittedAt: { type: Date, required: true },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  // optimisticConcurrency: a save fails if the case changed since it was read,
  // so two officers can't both record a step on the same case.
  { timestamps: true, optimisticConcurrency: true }
);

// Compound unique index for duplicate detection
showcauseSchema.index({ hospitalId: 1, submittedAt: 1 }, { unique: true });

// Text index for search
showcauseSchema.index({
  hospitalName: "text",
  hospitalId: "text",
  district: "text",
  remarks: "text",
});

// In development, hot reload re-runs this file: drop the cached model so schema edits apply.
if (process.env.NODE_ENV !== "production" && mongoose.models.Showcause) {
  mongoose.deleteModel("Showcause");
}

const Showcause =
  (mongoose.models.Showcause as mongoose.Model<IShowcause>) ||
  mongoose.model<IShowcause>("Showcause", showcauseSchema);

export default Showcause;

/**
 * Bring records created before the show cause workflow up to date. Idempotent:
 * only touches documents without a `stage`, or still holding the old "di_empaneled" code.
 *  - actionTaken "x" -> ["x"]
 *  - stage: awaiting_reply if the action is show cause, otherwise action_taken
 */
export async function migrateLegacyRecords(): Promise<void> {
  const col = Showcause.collection;
  await col.updateMany({ stage: { $exists: false } }, [
    {
      $set: {
        actionTaken: {
          $cond: [
            { $isArray: "$actionTaken" },
            "$actionTaken",
            { $cond: [{ $gt: ["$actionTaken", null] }, ["$actionTaken"], ["show_cause"]] },
          ],
        },
      },
    },
    {
      $set: {
        stage: {
          $cond: [{ $eq: ["$actionTaken", ["show_cause"]] }, "awaiting_reply", "action_taken"],
        },
        decision: "",
        letterNumber: { $ifNull: ["$letterNumber", ""] },
        actionOrders: { $ifNull: ["$actionOrders", []] },
      },
    },
  ]);
  await col.updateMany({ actionTaken: "di_empaneled" }, [
    {
      $set: {
        actionTaken: {
          $map: {
            input: "$actionTaken",
            as: "a",
            in: { $cond: [{ $eq: ["$$a", "di_empaneled"] }, "de_empanelled", "$$a"] },
          },
        },
      },
    },
  ]);
  // One spelling per district ("patna", " Patna " -> "Patna"); new records are normalised on save.
  const districts: string[] = await col.distinct("district");
  for (const d of districts) {
    const fixed = typeof d === "string" ? normalizeDistrict(d) : d;
    if (fixed !== d) await col.updateMany({ district: d }, { $set: { district: fixed } });
  }
}
