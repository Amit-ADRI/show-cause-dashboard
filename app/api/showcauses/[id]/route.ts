import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Showcause, { IAuditEntry } from "@/lib/models/showcause";
import { updateShowcauseSchema } from "@/lib/validations/showcause";
import { ACTION_LABELS, PENALTY, REVOKE, SHOW_CAUSE, STATE_ACTIONS } from "@/lib/constants";
import { formatDate, formatRupees, stageLabel, stageOf, toActions } from "@/lib/utils";
import { readJson } from "@/lib/api";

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

/** Which workflow steps are allowed at each stage. Notes are always allowed. */
const ALLOWED_STEPS: Record<string, string[]> = {
  awaiting_reply: ["reply"],
  decision_pending: ["direct_action", "committee_review"],
  committee_review: ["action"],
  action_taken: ["action"], // a further action order on an already-actioned case
  closed: ["reopen"],
};

/** Closing is possible from any open stage. */
const canClose = (stage: string) => stage !== "closed";

const STEP_NAMES: Record<string, string> = {
  reply: "record the reply",
  direct_action: "record a direct action",
  committee_review: "record a committee review",
  action: "record an action",
  close: "close the case",
  reopen: "reopen the case",
};

/** Compare calendar days only (letter dates are stored at midnight UTC). */
function startOfDay(d: Date) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function letterRef(no: string, date: Date) {
  return `Letter No. ${no} dated ${formatDate(date)}`;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return notFound();

    const json = await readJson(request);
    if (!json.ok) return json.response;
    const parsed = updateShowcauseSchema.safeParse(json.body);

    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        { error: first?.message || "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const showcause = await Showcause.findById(id);
    if (!showcause) return notFound();

    const input = parsed.data;
    const now = new Date();
    const stage = stageOf(showcause);

    const allowed =
      input.step === "note" ||
      (input.step === "close" ? canClose(stage) : ALLOWED_STEPS[stage]?.includes(input.step));
    if (!allowed && stage === "closed") {
      return NextResponse.json(
        { error: "This case is closed. Reopen it before making changes." },
        { status: 409 }
      );
    }
    if (!allowed) {
      return NextResponse.json(
        {
          // The page reloads the case on 409, so describe what changed rather than asking for a refresh.
          error: `Could not ${STEP_NAMES[input.step]}: the case has already moved to "${stageLabel(stage)}", probably updated by someone else. The latest status is shown below.`,
        },
        { status: 409 }
      );
    }

    // Dates must follow the case: nothing can happen before the show cause letter was issued.
    const dated: [Date | undefined, string, string][] = [
      [input.step === "reply" ? input.replyDate : undefined, "Reply date", "replyDate"],
      [input.step === "committee_review" ? input.reviewDate : undefined, "Review date", "reviewDate"],
      [input.step === "direct_action" || input.step === "action" ? input.letterDate : undefined, "Letter date", "letterDate"],
      [input.step === "note" ? input.eventDate : undefined, "Note date", "eventDate"],
    ];
    if (showcause.letterDate) {
      const floor = startOfDay(showcause.letterDate);
      for (const [d, label, field] of dated) {
        if (d && startOfDay(d) < floor) {
          const message = `${label} cannot be before the show cause letter date (${formatDate(showcause.letterDate)}).`;
          return NextResponse.json(
            { error: message, details: { formErrors: [], fieldErrors: { [field]: [message] } } },
            { status: 400 }
          );
        }
      }
    }

    // Revoking lifts a suspension; ordering a new suspension in the same letter contradicts it.
    if (
      (input.step === "action" || input.step === "direct_action") &&
      input.actions.includes(REVOKE) &&
      input.actions.includes("suspension")
    ) {
      const message = "Revoke and Suspension cannot be ordered in the same letter.";
      return NextResponse.json(
        { error: message, details: { formErrors: [], fieldErrors: { actions: [message] } } },
        { status: 400 }
      );
    }

    let entry: IAuditEntry;

    switch (input.step) {
      case "reply": {
        showcause.reply = {
          received: input.received,
          date: input.replyDate,
          remarks: input.remarks,
        };
        showcause.stage = "decision_pending";
        const head = input.received
          ? `Reply received${input.replyDate ? ` on ${formatDate(input.replyDate)}` : ""}.`
          : `No reply received from the hospital${input.replyDate ? ` as of ${formatDate(input.replyDate)}` : ""}.`;
        entry = {
          action: "REPLY_RECORDED",
          note: [head, input.remarks].filter(Boolean).join("\n"),
          timestamp: now,
          eventDate: input.replyDate ?? now,
          toValue: input.received ? "Reply received" : "No reply",
        };
        break;
      }

      case "committee_review": {
        showcause.decision = "committee_review";
        showcause.committeeReview = {
          committeeName: input.committeeName,
          findings: input.findings,
          reviewDate: input.reviewDate,
        };
        showcause.stage = "committee_review";
        entry = {
          action: "COMMITTEE_REVIEW",
          note: `Referred to ${input.committeeName}. Findings:\n${input.findings}`,
          timestamp: now,
          eventDate: input.reviewDate,
        };
        break;
      }

      case "direct_action":
      case "action": {
        const via =
          input.step === "direct_action"
            ? "direct_action"
            : stage === "committee_review"
              ? "committee_review"
              : "further";
        if (input.step === "direct_action") showcause.decision = "direct_action";

        const before = toActions(showcause.actionTaken).filter((a) => a !== SHOW_CAUSE);
        const revoking = input.actions.includes(REVOKE);
        if (revoking && (via !== "further" || !before.includes("suspension"))) {
          return NextResponse.json(
            { error: "Revoke can only be recorded as a further action on a case under Suspension." },
            { status: 400 }
          );
        }
        // A continuing action (suspension, de-empanelment, stop payment) can't be ordered twice.
        const repeated = input.actions.filter((a) => STATE_ACTIONS.includes(a) && before.includes(a));
        if (repeated.length) {
          const names = repeated.map((a) => ACTION_LABELS[a] || a).join(", ");
          const message = `${names} ${repeated.length > 1 ? "are" : "is"} already in force on this case.`;
          return NextResponse.json(
            { error: message, details: { formErrors: [], fieldErrors: { actions: [message] } } },
            { status: 400 }
          );
        }
        // A further order adds to the actions already in force; revoking lifts the suspension.
        const after =
          via === "further"
            ? [...new Set([...before.filter((a) => !(revoking && a === "suspension")), ...input.actions])]
            : input.actions;

        showcause.actionOrders.push({
          actions: input.actions,
          letterNumber: input.letterNumber,
          letterDate: input.letterDate,
          remarks: input.remarks,
          // Only kept when a penalty was ordered.
          penaltyAmount: input.actions.includes(PENALTY) ? input.penaltyAmount : undefined,
          via,
          recordedAt: now,
        });
        const from = toActions(showcause.actionTaken);
        showcause.actionTaken = after;
        showcause.stage = "action_taken";

        const prefix =
          via === "committee_review" ? "On committee recommendation: " : via === "further" ? "Further action: " : "";
        entry = {
          action: input.step === "direct_action" ? "DIRECT_ACTION" : "ACTION_UPDATED",
          note: [
            `${prefix}${input.actions
              .map((a) =>
                a === PENALTY && input.penaltyAmount
                  ? `Penalty of ${formatRupees(input.penaltyAmount)}`
                  : ACTION_LABELS[a] || a
              )
              .join(", ")} vide ${letterRef(
              input.letterNumber,
              input.letterDate
            )}.`,
            input.remarks,
          ]
            .filter(Boolean)
            .join("\n"),
          timestamp: now,
          eventDate: input.letterDate,
          fromValue: from.join(","),
          toValue: input.actions.join(","),
        };
        break;
      }

      case "close": {
        // Closed "now": the closing date is the date the officer clicks Close.
        showcause.closure = {
          date: now,
          remarks: input.remarks,
          previousStage: stage,
          closedAt: now,
        };
        showcause.stage = "closed";
        const actions = toActions(showcause.actionTaken).filter((a) => a !== SHOW_CAUSE);
        const outcome = actions.length
          ? `Closed after action: ${actions.map((a) => ACTION_LABELS[a] || a).join(", ")}.`
          : "Closed without action.";
        entry = {
          action: "CLOSED",
          note: `${outcome}\n${input.remarks}`,
          timestamp: now,
          eventDate: now,
          fromValue: stageLabel(stage),
          toValue: "Closed",
        };
        break;
      }

      case "reopen": {
        const back = showcause.closure?.previousStage || "action_taken";
        showcause.stage = back;
        showcause.closure = undefined;
        entry = {
          action: "REOPENED",
          note: input.remarks,
          timestamp: now,
          eventDate: now,
          fromValue: "Closed",
          toValue: stageLabel(back),
        };
        break;
      }

      case "note": {
        entry = {
          action: "NOTE_ADDED",
          note: input.note,
          timestamp: now,
          eventDate: input.eventDate ?? now,
        };
        break;
      }
    }

    showcause.auditLog.push(entry);
    await showcause.save();
    return NextResponse.json(showcause);
  } catch (error) {
    // Optimistic concurrency: someone else saved this case between our read and write.
    if (error instanceof mongoose.Error.VersionError) {
      return NextResponse.json(
        {
          error: "Someone else updated this case at the same moment. The latest status is shown below; check it before trying again.",
          conflict: true,
        },
        { status: 409 }
      );
    }
    console.error("Update showcause error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
