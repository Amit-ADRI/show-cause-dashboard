"use client";

import { useEffect, useState } from "react";
import { Check, CircleDot, Circle, Lock, LockOpen, Plus, TriangleAlert, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ACTION_OPTIONS, DECISION_LABELS, PENALTY, REVOKE_OPTION, STAGE_COLORS, STATE_ACTIONS } from "@/lib/constants";
import { LIMITS, MIN_DATE } from "@/lib/validations/showcause";
import { actionsLabel, cn, formatDate, formatRupees, isReplyOverdue, replyDueDate, stageLabel, stageOf, toActions, todayInputValue } from "@/lib/utils";
import type { Showcause } from "@/types";

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

type Errors = Record<string, string>;

/** Fired when the server says the case changed under us (another officer, another tab). */
const CONFLICT_EVENT = "showcause:conflict";

/** PATCH one workflow step. Returns field errors / a message on failure. */
async function saveStep(
  id: string,
  payload: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; message: string; fields: Errors }> {
  try {
    const res = await fetch(`/api/showcauses/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true };
    if (res.status === 409) {
      // The case moved on: let the page reload it and explain, since this form may disappear.
      window.dispatchEvent(new CustomEvent(CONFLICT_EVENT, { detail: { id, message: body.error } }));
    }
    const fe = (body?.details?.fieldErrors ?? {}) as Record<string, string[]>;
    return {
      ok: false,
      message: body.error || "Update failed",
      fields: Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0]])),
    };
  } catch {
    return { ok: false, message: "Network error. Please try again.", fields: {} };
  }
}

function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label className="text-sm font-medium">
        {label} {required && <span className="text-destructive">*</span>}
        {hint && <span className="text-muted-foreground text-xs font-normal ml-1">({hint})</span>}
      </label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function FormFooter({
  loading,
  label,
  error,
  onCancel,
}: {
  loading: boolean;
  label: string;
  error?: string | null;
  onCancel?: () => void;
}) {
  return (
    <div className="space-y-2">
      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>
      )}
      <div className="flex flex-col-reverse sm:flex-row gap-2">
        <Button type="submit" size="lg" disabled={loading} className="sm:min-w-44">
          {loading ? "Saving..." : label}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

/** Segmented choice (Yes / No, Direct Action / Committee Review). */
function Choice<T extends string>({
  value,
  options,
  onChange,
  invalid,
}: {
  value: T | "";
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  invalid?: boolean;
}) {
  return (
    <div role="radiogroup" className={cn("grid gap-2", options.length === 2 && "sm:grid-cols-2")}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
              active
                ? "border-primary bg-primary/5 ring-1 ring-primary"
                : "border-border bg-white/60 hover:bg-secondary/60",
              invalid && !value && "border-destructive"
            )}
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              {active ? <CircleDot className="size-4 text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
              {o.label}
            </span>
            {o.hint && <span className="block text-xs text-muted-foreground mt-0.5 pl-6">{o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function StageBadge({ stage, className }: { stage: string; className?: string }) {
  const color = STAGE_COLORS[stage] ?? "#475569";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1",
        className
      )}
      style={{ color, backgroundColor: `${color}14`, ["--tw-ring-color" as string]: `${color}40` }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {stageLabel(stage)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Step forms                                                          */
/* ------------------------------------------------------------------ */

/** Client-side mirror of the server's date rules; "" when fine. */
function dateProblem(value: string, minDate: string, label: string): string {
  if (!value) return `${label} is required`;
  if (value > todayInputValue()) return `${label} cannot be in the future`;
  if (value < minDate)
    return minDate === MIN_DATE
      ? `${label} is too far in the past. Check the year.`
      : `${label} cannot be before the show cause letter date (${formatDate(minDate)})`;
  return "";
}

interface StepFormProps {
  id: string;
  /** Earliest allowed date (YYYY-MM-DD): the show cause letter date. */
  minDate?: string;
  onSaved: () => void;
  onCancel?: () => void;
}

function ReplyForm({ id, onSaved, minDate = MIN_DATE }: StepFormProps) {
  const [received, setReceived] = useState<"yes" | "no" | "">("");
  const [replyDate, setReplyDate] = useState(todayInputValue());
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Errors = {};
    if (!received) fe.received = "Select whether a reply was received";
    if (received === "yes" && !remarks.trim()) fe.remarks = "Enter the explanation / remarks from the reply";
    if (received) {
      const d = dateProblem(replyDate, minDate, received === "yes" ? "Reply date" : "Date");
      if (d) fe.replyDate = d;
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;

    setLoading(true);
    setError(null);
    // For "No", the date is when the missing reply was noted, so the timeline stays in order.
    const r = await saveStep(id, {
      step: "reply",
      received: received === "yes",
      replyDate,
      remarks: received === "yes" ? remarks : "",
    });
    setLoading(false);
    if (r.ok) onSaved();
    else {
      setError(r.message);
      setErrors(r.fields);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Reply received from hospital?" required error={errors.received}>
        <Choice
          value={received}
          invalid={!!errors.received}
          onChange={(v) => {
            setReceived(v);
            setErrors({});
          }}
          options={[
            { value: "yes", label: "Yes", hint: "Hospital has replied to the show cause" },
            { value: "no", label: "No", hint: "No reply within the given time" },
          ]}
        />
      </Field>
      {received === "no" && (
        <Field label="No reply as of" required hint="date the missing reply was noted" error={errors.replyDate} className="sm:max-w-xs">
          <Input type="date" value={replyDate} min={minDate} max={todayInputValue()} onChange={(e) => setReplyDate(e.target.value)} className="h-9" />
        </Field>
      )}
      {received === "yes" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Reply Date" required error={errors.replyDate} className="sm:col-span-1">
            <Input type="date" value={replyDate} min={minDate} max={todayInputValue()} onChange={(e) => setReplyDate(e.target.value)} className="h-9" />
          </Field>
          <Field label="Explanation / Remarks" required error={errors.remarks} className="sm:col-span-3">
            <Textarea
          maxLength={LIMITS.text}
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Summary of the hospital's explanation..."
              aria-invalid={!!errors.remarks}
            />
          </Field>
        </div>
      )}
      <FormFooter loading={loading} label="Save Reply Status" error={error} />
    </form>
  );
}

/** Pick one or more actions + order letter. Used for direct action, post-committee action and further actions. */
function ActionOrderForm({
  id,
  step,
  submitLabel,
  options = ACTION_OPTIONS,
  inForce = [],
  minDate = MIN_DATE,
  onSaved,
  onCancel,
}: StepFormProps & {
  step: "direct_action" | "action";
  submitLabel: string;
  options?: readonly { value: string; label: string }[];
  /** Actions currently in force on the case; continuing ones can't be ordered again. */
  inForce?: string[];
}) {
  const [actions, setActions] = useState<string[]>([]);
  const [penaltyAmount, setPenaltyAmount] = useState("");
  const [letterNumber, setLetterNumber] = useState("");
  const [letterDate, setLetterDate] = useState(todayInputValue());
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggle = (v: string) => {
    setActions((prev) => (prev.includes(v) ? prev.filter((a) => a !== v) : [...prev, v]));
    setErrors((p) => ({ ...p, actions: "" }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Errors = {};
    if (!actions.length) fe.actions = "Select at least one action";
    if (!letterNumber.trim()) fe.letterNumber = "Letter number is required";
    const d = dateProblem(letterDate, minDate, "Letter date");
    if (d) fe.letterDate = d;
    if (actions.includes("revoke") && actions.includes("suspension"))
      fe.actions = "Revoke and Suspension cannot be ordered in the same letter";
    const withPenalty = actions.includes(PENALTY);
    const amount = Number(penaltyAmount);
    if (withPenalty && (!penaltyAmount.trim() || !(amount > 0)))
      fe.penaltyAmount = "Enter the penalty amount in rupees";
    setErrors(fe);
    if (Object.keys(fe).length) return;

    setLoading(true);
    setError(null);
    // Keep the order of the option list, not the click order.
    const ordered = options.map((o) => o.value).filter((v) => actions.includes(v));
    const r = await saveStep(id, {
      step,
      actions: ordered,
      letterNumber,
      letterDate,
      remarks,
      ...(withPenalty ? { penaltyAmount: amount } : {}),
    });
    setLoading(false);
    if (r.ok) onSaved();
    else {
      setError(r.message);
      setErrors(r.fields);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Action(s)" required hint="select one or more" error={errors.actions}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Actions">
          {options.map((o) => {
            const on = actions.includes(o.value);
            // A suspension in force can't be suspended again (same for de-empanelment / stop payment).
            const locked = STATE_ACTIONS.includes(o.value) && inForce.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                disabled={locked}
                title={locked ? `${o.label} is already in force on this case` : undefined}
                onClick={() => toggle(o.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  locked
                    ? "border-dashed border-border bg-secondary/50 text-muted-foreground cursor-not-allowed"
                    : on
                      ? "border-[var(--gov-saffron,#E67E22)] bg-orange-50 text-orange-900"
                      : "border-border bg-white/60 hover:bg-secondary/60",
                  errors.actions && !actions.length && !locked && "border-destructive"
                )}
              >
                {locked ? (
                  <Lock className="size-3.5" />
                ) : on ? (
                  <Check className="size-3.5" />
                ) : (
                  <Plus className="size-3.5 text-muted-foreground" />
                )}
                {o.label}
                {locked && <span className="text-[11px] font-normal">(in force)</span>}
              </button>
            );
          })}
        </div>
      </Field>
      {actions.includes(PENALTY) && (
        <Field label="Penalty Amount (₹)" required error={errors.penaltyAmount} className="sm:max-w-xs">
          <Input
            type="number"
            inputMode="decimal"
            min={1}
            step="any"
            value={penaltyAmount}
            onChange={(e) => {
              setPenaltyAmount(e.target.value);
              setErrors((p) => ({ ...p, penaltyAmount: "" }));
            }}
            placeholder="e.g. 50000"
            className="h-9"
            aria-invalid={!!errors.penaltyAmount}
          />
          {Number(penaltyAmount) > 0 && (
            <p className="text-xs text-muted-foreground">{formatRupees(Number(penaltyAmount))}</p>
          )}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Letter Number" required error={errors.letterNumber}>
          <Input
            value={letterNumber}
            onChange={(e) => setLetterNumber(e.target.value)}
            maxLength={LIMITS.letterNumber}
            placeholder="e.g. SHA/ACT/2026/045"
            className="h-9"
            aria-invalid={!!errors.letterNumber}
          />
        </Field>
        <Field label="Letter Date" required error={errors.letterDate}>
          <Input
            type="date"
            value={letterDate}
            min={minDate} max={todayInputValue()}
            onChange={(e) => setLetterDate(e.target.value)}
            className="h-9"
            aria-invalid={!!errors.letterDate}
          />
        </Field>
      </div>
      <Field label="Remarks" hint="optional">
        <Textarea
          maxLength={LIMITS.text}
          rows={3}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="e.g. suspension period, FIR number, payment details..."
        />
      </Field>
      <FormFooter loading={loading} label={submitLabel} error={error} onCancel={onCancel} />
    </form>
  );
}

function CommitteeReviewForm({ id, onSaved, onCancel, minDate = MIN_DATE }: StepFormProps) {
  const [committeeName, setCommitteeName] = useState("");
  const [findings, setFindings] = useState("");
  const [reviewDate, setReviewDate] = useState(todayInputValue());
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Errors = {};
    if (!committeeName.trim()) fe.committeeName = "Committee name is required";
    if (!findings.trim()) fe.findings = "Committee findings are required";
    const d = dateProblem(reviewDate, minDate, "Review date");
    if (d) fe.reviewDate = d;
    setErrors(fe);
    if (Object.keys(fe).length) return;

    setLoading(true);
    setError(null);
    const r = await saveStep(id, { step: "committee_review", committeeName, findings, reviewDate });
    setLoading(false);
    if (r.ok) onSaved();
    else {
      setError(r.message);
      setErrors(r.fields);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Committee Name" required error={errors.committeeName}>
        <Input
          value={committeeName}
          onChange={(e) => setCommitteeName(e.target.value)}
          maxLength={LIMITS.name}
          placeholder="e.g. District Grievance Redressal Committee, Patna"
          className="h-9"
          aria-invalid={!!errors.committeeName}
        />
      </Field>
      <Field label="Review Date" required error={errors.reviewDate} className="sm:max-w-xs">
        <Input
          type="date"
          value={reviewDate}
          min={minDate} max={todayInputValue()}
          onChange={(e) => setReviewDate(e.target.value)}
          className="h-9"
          aria-invalid={!!errors.reviewDate}
        />
      </Field>
      <Field label="Committee Findings" required error={errors.findings}>
        <Textarea
          maxLength={LIMITS.text}
          rows={4}
          value={findings}
          onChange={(e) => setFindings(e.target.value)}
          placeholder="Findings and recommendation of the committee..."
          aria-invalid={!!errors.findings}
        />
      </Field>
      <FormFooter loading={loading} label="Save Committee Review" error={error} onCancel={onCancel} />
    </form>
  );
}

/** `idleFooter` is shown only while no course is chosen, so it never sits under a half-filled form. */
function DecisionForm({ id, onSaved, idleFooter, minDate }: StepFormProps & { idleFooter?: React.ReactNode }) {
  const [decision, setDecision] = useState<"direct_action" | "committee_review" | "">("");
  return (
    <div className="space-y-4">
      <Field label="Next course of action" required>
        <Choice
          value={decision}
          onChange={setDecision}
          options={[
            { value: "direct_action", label: "Direct Action", hint: "FIR, suspension, penalty, de-empanelment, stop payment" },
            { value: "committee_review", label: "Committee Review", hint: "Refer to committee; record its findings" },
          ]}
        />
      </Field>
      {decision === "direct_action" && (
        <ActionOrderForm
          key="direct"
          id={id}
          step="direct_action"
          minDate={minDate}
          submitLabel="Save Direct Action"
          onSaved={onSaved}
          onCancel={() => setDecision("")}
        />
      )}
      {decision === "committee_review" && (
        <CommitteeReviewForm key="committee" id={id} minDate={minDate} onSaved={onSaved} onCancel={() => setDecision("")} />
      )}
      {!decision && idleFooter}
    </div>
  );
}

function CloseForm({ id, onSaved, onCancel, hasActions }: StepFormProps & { hasActions: boolean }) {
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remarks.trim()) {
      setErrors({ remarks: "Closure remarks are required" });
      return;
    }
    setErrors({});
    setLoading(true);
    setError(null);
    const r = await saveStep(id, { step: "close", remarks });
    setLoading(false);
    if (r.ok) onSaved();
    else {
      setError(r.message);
      setErrors(r.fields);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border border-border bg-secondary/40 p-4">
      <div>
        <p className="text-sm font-semibold">Close this case</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {hasActions
            ? "The case will be closed with the actions already recorded."
            : "No action has been recorded. The case will be closed without action."}
        </p>
      </div>
      <Field label="Closure Remarks / Reason" required error={errors.remarks}>
        <Textarea
          maxLength={LIMITS.text}
          rows={3}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder={
            hasActions
              ? "e.g. penalty recovered, compliance verified..."
              : "e.g. reply found satisfactory, complaint not substantiated..."
          }
          aria-invalid={!!errors.remarks}
        />
      </Field>
      <FormFooter loading={loading} label="Close Case" error={error} onCancel={onCancel} />
    </form>
  );
}

function ReopenForm({ id, onSaved, onCancel }: StepFormProps) {
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remarks.trim()) {
      setFieldError("Reason for reopening is required");
      return;
    }
    setLoading(true);
    setError(null);
    const r = await saveStep(id, { step: "reopen", remarks });
    setLoading(false);
    if (r.ok) onSaved();
    else {
      setError(r.message);
      setFieldError(r.fields.remarks ?? "");
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Reason for reopening" required error={fieldError}>
        <Textarea
          maxLength={LIMITS.text}
          rows={3}
          value={remarks}
          onChange={(e) => {
            setRemarks(e.target.value);
            setFieldError("");
          }}
          placeholder="e.g. fresh complaint received, closure recorded by mistake..."
          aria-invalid={!!fieldError}
        />
      </Field>
      <FormFooter loading={loading} label="Reopen Case" error={error} onCancel={onCancel} />
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Next step (form for the current stage)                              */
/* ------------------------------------------------------------------ */

const NEXT_STEP_TITLE: Record<string, string> = {
  awaiting_reply: "Record the hospital's reply",
  decision_pending: "Decide: direct action or committee review",
  committee_review: "Record the action taken on committee findings",
};

/** The form for whatever the case needs next. */
export function NextStepForm({ data, onUpdated }: { data: Showcause; onUpdated: () => void }) {
  const minDate = data.letterDate ? data.letterDate.slice(0, 10) : MIN_DATE;
  const [conflict, setConflict] = useState<string | null>(null);

  // Another officer / tab changed this case: reload it and say why the form changed.
  useEffect(() => {
    const onConflict = (e: Event) => {
      const { id, message } = (e as CustomEvent<{ id: string; message?: string }>).detail;
      if (id !== data._id) return;
      setConflict(message || "This case was changed elsewhere. It has been refreshed.");
      onUpdated();
    };
    window.addEventListener(CONFLICT_EVENT, onConflict);
    return () => window.removeEventListener(CONFLICT_EVENT, onConflict);
  }, [data._id, onUpdated]);

  const banner = conflict && (
    <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <TriangleAlert className="size-4 mt-0.5 shrink-0" />
      <span className="flex-1">{conflict}</span>
      <button type="button" onClick={() => setConflict(null)} className="text-amber-900/70 hover:text-amber-900" aria-label="Dismiss">
        <X className="size-4" />
      </button>
    </div>
  );
  return (
    <>
      {banner}
      <NextStepBody data={data} onUpdated={onUpdated} minDate={minDate} />
    </>
  );
}

function NextStepBody({ data, onUpdated, minDate }: { data: Showcause; onUpdated: () => void; minDate: string }) {
  const stage = stageOf(data);
  const [further, setFurther] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  // Reset local UI when the stage changes after a save.
  const [seenStage, setSeenStage] = useState(stage);
  if (seenStage !== stage) {
    setSeenStage(stage);
    setFurther(false);
    setClosing(false);
    setReopening(false);
  }

  const hasActions = toActions(data.actionTaken).some((a) => a !== "show_cause");

  if (stage === "closed") {
    const c = data.closure;
    return reopening ? (
      <ReopenForm id={data._id} onSaved={onUpdated} onCancel={() => setReopening(false)} />
    ) : (
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-lg border border-slate-300 bg-slate-50 px-4 py-3">
        <p className="text-sm text-slate-800 flex items-start gap-2">
          <Lock className="size-4 mt-0.5 shrink-0" />
          <span>
            Case closed{c?.date && ` on ${formatDate(c.date)}`}.{" "}
            {hasActions ? (
              <>
                Action: <span className="font-semibold">{actionsLabel(data.actionTaken)}</span>
              </>
            ) : (
              "No action taken."
            )}
          </span>
        </p>
        <Button variant="outline" size="sm" onClick={() => setReopening(true)}>
          <LockOpen /> Reopen
        </Button>
      </div>
    );
  }

  if (closing) {
    return <CloseForm id={data._id} hasActions={hasActions} onSaved={onUpdated} onCancel={() => setClosing(false)} />;
  }

  const closeButton = (
    <Button variant="outline" size="sm" onClick={() => setClosing(true)}>
      <Lock /> Close case
    </Button>
  );

  const closeFooter = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-border/60 pt-3">
      <p className="text-xs text-muted-foreground">
        {stage === "committee_review"
          ? "Committee found no grounds for action? The case can be closed without action."
          : "Reply satisfactory or complaint dropped? The case can be closed without action."}
      </p>
      {closeButton}
    </div>
  );

  if (stage === "action_taken") {
    return further ? (
      <div className="space-y-3">
        <p className="text-sm font-semibold">Record a further action</p>
        <ActionOrderForm
          id={data._id}
          step="action"
          minDate={minDate}
          inForce={toActions(data.actionTaken)}
          submitLabel="Save Further Action"
          // Revoke is only meaningful while a suspension is in force.
          options={
            toActions(data.actionTaken).includes("suspension")
              ? [...ACTION_OPTIONS, REVOKE_OPTION]
              : ACTION_OPTIONS
          }
          onSaved={() => {
            setFurther(false);
            onUpdated();
          }}
          onCancel={() => setFurther(false)}
        />
      </div>
    ) : (
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between rounded-lg border border-green-200 bg-green-50/70 px-4 py-3">
        <p className="text-sm text-green-900">
          Action taken: <span className="font-semibold">{actionsLabel(data.actionTaken)}</span>
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setFurther(true)}>
            <Plus /> Further action
          </Button>
          {closeButton}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{NEXT_STEP_TITLE[stage]}</p>
      {stage === "awaiting_reply" && <ReplyForm key={stage} id={data._id} minDate={minDate} onSaved={onUpdated} />}
      {stage === "decision_pending" && (
        <DecisionForm key={stage} id={data._id} minDate={minDate} onSaved={onUpdated} idleFooter={closeFooter} />
      )}
      {stage === "committee_review" && (
        <ActionOrderForm key={stage} id={data._id} step="action" minDate={minDate} submitLabel="Save Action" onSaved={onUpdated} />
      )}
      {stage !== "decision_pending" && closeFooter}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Progress stepper (read-only summary of each stage)                  */
/* ------------------------------------------------------------------ */

type StepState = "done" | "current" | "upcoming" | "skipped";

function Step({
  n,
  title,
  state,
  isLast,
  children,
}: {
  n: number;
  title: string;
  state: StepState;
  isLast?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!isLast && (
        <span
          className={cn("absolute left-[13px] top-7 bottom-0 w-px", state === "done" ? "bg-[#138808]/50" : "bg-border")}
          aria-hidden
        />
      )}
      <span
        className={cn(
          "relative z-10 size-7 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ring-4 ring-card",
          state === "done" && "bg-[#138808] text-white",
          state === "current" && "bg-[var(--gov-navy,#0B3D91)] text-white",
          (state === "upcoming" || state === "skipped") && "bg-secondary text-muted-foreground"
        )}
      >
        {state === "done" ? <Check className="size-3.5" /> : state === "skipped" ? <X className="size-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p
          className={cn(
            "text-sm font-semibold",
            state === "upcoming" && "text-muted-foreground",
            state === "current" && "text-[var(--gov-navy,#0B3D91)]"
          )}
        >
          {title}
          {state === "current" && (
            <span className="ml-2 rounded-sm bg-[var(--gov-navy,#0B3D91)]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
              Pending
            </span>
          )}
        </p>
        {children && <div className="mt-1 text-sm text-muted-foreground space-y-1">{children}</div>}
      </div>
    </li>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="break-words">
      <span className="text-foreground/70 font-medium">{label}: </span>
      <span className="whitespace-pre-line">{children}</span>
    </p>
  );
}

export function WorkflowSteps({ data }: { data: Showcause }) {
  const closed = stageOf(data) === "closed";
  // For a closed case, show the steps as they stood when it was closed.
  const stage = closed ? data.closure?.previousStage || "action_taken" : stageOf(data);
  const order = ["awaiting_reply", "decision_pending", "committee_review", "action_taken"];
  const at = order.indexOf(stage);
  // Records imported or created before the workflow may skip reply / decision.
  const legacy = stage === "action_taken" && !data.reply && !data.decision;
  const orders = data.actionOrders ?? [];
  /** Steps never reached before closing are shown as skipped, not pending. */
  const fin = (s: StepState): StepState => (closed && (s === "current" || s === "upcoming") ? "skipped" : s);

  const replyState: StepState = fin(data.reply ? "done" : at === 0 ? "current" : legacy ? "skipped" : "upcoming");
  const decisionState: StepState = fin(
    data.decision
      ? stage === "committee_review" || stage === "action_taken"
        ? "done"
        : "current"
      : at === 1
        ? "current"
        : legacy
          ? "skipped"
          : "upcoming"
  );
  const actionState: StepState = fin(
    stage === "action_taken" ? "done" : stage === "committee_review" ? "current" : "upcoming"
  );
  const closeState: StepState = closed ? "done" : stage === "action_taken" ? "current" : "upcoming";
  const skippedText = closed ? "Not reached before closing" : "Not recorded (older record)";

  return (
    <ol>
      <Step n={1} title="Show Cause Issued" state="done">
        {data.letterNumber ? (
          <Detail label="Letter">
            {data.letterNumber}
            {data.letterDate && ` dated ${formatDate(data.letterDate)}`}
          </Detail>
        ) : (
          <p>Letter details not recorded</p>
        )}
        {replyDueDate(data) && (
          <Detail label="Reply due by">
            {formatDate(replyDueDate(data))} ({data.replyDueDays ?? 15} days)
          </Detail>
        )}
      </Step>

      <Step n={2} title="Reply from Hospital" state={replyState}>
        {data.reply ? (
          data.reply.received ? (
            <>
              <Detail label="Reply">Received{data.reply.date && ` on ${formatDate(data.reply.date)}`}</Detail>
              {data.reply.remarks && <Detail label="Explanation">{data.reply.remarks}</Detail>}
            </>
          ) : (
            <Detail label="Reply">Not received{data.reply.date && ` (as of ${formatDate(data.reply.date)})`}</Detail>
          )
        ) : replyState === "skipped" ? (
          <p>{skippedText}</p>
        ) : isReplyOverdue(data) ? (
          <p className="inline-flex items-center gap-1.5 rounded-sm bg-amber-50 px-2 py-1 text-amber-900 ring-1 ring-amber-300">
            <TriangleAlert className="size-3.5" /> Overdue: the reply deadline ({formatDate(replyDueDate(data))}) has passed
          </p>
        ) : null}
      </Step>

      <Step n={3} title="Decision" state={decisionState}>
        {data.decision && <Detail label="Course">{DECISION_LABELS[data.decision] || data.decision}</Detail>}
        {data.committeeReview && (
          <>
            {data.committeeReview.committeeName && (
              <Detail label="Committee">{data.committeeReview.committeeName}</Detail>
            )}
            <Detail label="Review date">{formatDate(data.committeeReview.reviewDate)}</Detail>
            <Detail label="Findings">{data.committeeReview.findings}</Detail>
          </>
        )}
        {decisionState === "skipped" && <p>{skippedText}</p>}
      </Step>

      <Step n={4} title="Action Taken" state={actionState}>
        {orders.map((o, i) => (
          <div key={i} className={cn(i > 0 && "pt-2 mt-2 border-t border-border/60")}>
            <p className="font-medium text-foreground">{actionsLabel(o.actions)}</p>
            {o.penaltyAmount ? <Detail label="Penalty amount">{formatRupees(o.penaltyAmount)}</Detail> : null}
            <Detail label="Letter">
              {o.letterNumber} dated {formatDate(o.letterDate)}
            </Detail>
            {o.remarks && <Detail label="Remarks">{o.remarks}</Detail>}
          </div>
        ))}
        {stage === "action_taken" && orders.length === 0 && (
          <p className="font-medium text-foreground">{actionsLabel(data.actionTaken)}</p>
        )}
        {actionState === "skipped" && <p>No action taken</p>}
      </Step>

      <Step n={5} title="Case Closed" state={closeState} isLast>
        {data.closure && (
          <>
            <Detail label="Closed on">
              {formatDate(data.closure.date)}
            </Detail>
            <Detail label="Remarks">{data.closure.remarks}</Detail>
          </>
        )}
      </Step>
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Note (any stage)                                                    */
/* ------------------------------------------------------------------ */

export function NoteForm({
  id,
  onUpdated,
  compact,
  minDate = MIN_DATE,
}: {
  id: string;
  onUpdated: () => void;
  compact?: boolean;
  minDate?: string;
}) {
  const [note, setNote] = useState("");
  const [eventDate, setEventDate] = useState(todayInputValue());
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setLoading(true);
    setMessage(null);
    const r = await saveStep(id, { step: "note", note, eventDate });
    setLoading(false);
    if (r.ok) {
      setNote("");
      setMessage({ type: "success", text: "Note added to timeline" });
      onUpdated();
    } else setMessage({ type: "error", text: r.message });
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <Textarea
          maxLength={LIMITS.text}
          placeholder="e.g. hearing scheduled, documents received, phone follow-up..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={compact ? 2 : 3}
          aria-label="Note"
        />
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Date</label>
          <Input type="date" value={eventDate} min={minDate} max={todayInputValue()} onChange={(e) => setEventDate(e.target.value)} className="h-9" />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={loading || !note.trim()}>
          {loading ? "Saving..." : "Add Note"}
        </Button>
        {message && (
          <p className={cn("text-sm", message.type === "success" ? "text-green-700" : "text-destructive")}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
