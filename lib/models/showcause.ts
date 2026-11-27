import mongoose, { Schema, Document } from "mongoose";

export interface IAuditEntry {
  /** CREATED | STATUS_CHANGED | ACTION_UPDATED | NOTE_ADDED | UPDATED */
  action: string;
  note: string;
  /** When the entry was recorded in the system. */
  timestamp: Date;
  /** When the event actually happened (may be back-dated by the officer). */
  eventDate?: Date;
  fromValue?: string;
  toValue?: string;
}

export interface IShowcause extends Document {
  hospitalName: string;
  hospitalId: string;
  district: string;
  remarks: string;
  requiredDocuments: string[];
  actionTaken: string;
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

const showcauseSchema = new Schema<IShowcause>(
  {
    hospitalName: { type: String, required: true, trim: true },
    hospitalId: { type: String, required: true, trim: true, index: true },
    district: { type: String, required: true, trim: true, index: true },
    remarks: { type: String, required: true },
    requiredDocuments: { type: [String], default: [] },
    actionTaken: { type: String, required: true },
    complaintSource: { type: String, default: "", index: true },
    complaintSourceOther: { type: String, default: "", trim: true },
    complaintDate: { type: Date },
    sourceId: { type: String, default: "" },
    submittedAt: { type: Date, required: true },
    auditLog: { type: [auditEntrySchema], default: [] },
  },
  { timestamps: true }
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

const Showcause =
  mongoose.models.Showcause ||
  mongoose.model<IShowcause>("Showcause", showcauseSchema);

export default Showcause;
