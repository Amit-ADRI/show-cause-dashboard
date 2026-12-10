/**
 * Organisation branding shown in the header / footer.
 * Edit these to match the issuing department.
 */
export const ORG = {
  department: "State Health Agency",
  system: "Show Cause Record Management System",
  tagline: "Hospital Empanelment, Grievance & Anti-Fraud Monitoring",
  footerNote: "For official use only. Information on this portal is confidential.",
};

/** Every record starts at this stage: a show cause letter has been issued. */
export const SHOW_CAUSE = "show_cause";

/** The only action offered when a record is first added. */
export const INITIAL_ACTION_OPTIONS = [
  { value: SHOW_CAUSE, label: "Show Cause" },
] as const;

/** Punitive actions that can be ordered (several at once) after reply / committee review. */
export const ACTION_OPTIONS = [
  { value: "fir", label: "FIR" },
  { value: "suspension", label: "Suspension" },
  { value: "penalty", label: "Penalty" },
  { value: "de_empanelled", label: "De-empanelled" },
  { value: "stop_payment", label: "Stop Payment" },
] as const;

/**
 * Revokes an earlier suspension. Offered only as a further action on a case that
 * currently has Suspension; it replaces Suspension in the case's current actions.
 */
export const REVOKE = "revoke";
export const REVOKE_OPTION = { value: REVOKE, label: "Revoke" } as const;

/** Every code an action order may contain (revoke is further restricted by the API). */
export const ACTION_VALUES: [string, ...string[]] = [REVOKE, ...ACTION_OPTIONS.map((o) => o.value)];

/** Values used by older records. Still shown and filterable, no longer offered for new entries. */
const LEGACY_ACTION_OPTIONS = [
  { value: "reply_to_committee_report", label: "Reply to Committee Report" },
  { value: "blacklist", label: "Blacklist" },
] as const;

/** Everything that can appear in `actionTaken` (used by filters and bulk upload). */
export const ALL_ACTION_OPTIONS = [
  ...INITIAL_ACTION_OPTIONS,
  ...ACTION_OPTIONS,
  REVOKE_OPTION,
  ...LEGACY_ACTION_OPTIONS,
] as const;

export const ACTION_LABELS: Record<string, string> = {
  ...Object.fromEntries(ALL_ACTION_OPTIONS.map((o) => [o.value, o.label])),
  // Old misspelt code, renamed to de_empanelled by the startup migration.
  di_empaneled: "De-empanelled",
};

/* ------------------------------------------------------------------ */
/* Case workflow                                                       */
/*   Show cause issued -> reply (yes/no) -> direct action              */
/*                                       -> committee review -> action */
/* ------------------------------------------------------------------ */

export const STAGE_OPTIONS = [
  { value: "awaiting_reply", label: "Awaiting Reply", color: "#B45309" },
  { value: "decision_pending", label: "Decision Pending", color: "#1D4ED8" },
  { value: "committee_review", label: "Committee Reviewed", color: "#7C3AED" },
  { value: "action_taken", label: "Action Taken", color: "#138808" },
  { value: "closed", label: "Closed", color: "#475569" },
] as const;

export type Stage = (typeof STAGE_OPTIONS)[number]["value"];

export const STAGE_LABELS: Record<string, string> = Object.fromEntries(
  STAGE_OPTIONS.map((o) => [o.value, o.label])
);

export const STAGE_COLORS: Record<string, string> = Object.fromEntries(
  STAGE_OPTIONS.map((o) => [o.value, o.color])
);

/** Default days allowed for a reply; each show cause sets its own (older records use this). */
export const REPLY_DUE_DAYS = 15;

/**
 * Actions that are a continuing state: while one is in force it cannot be ordered again
 * (a suspended hospital can't be suspended twice). FIR and penalty can be repeated.
 */
export const STATE_ACTIONS = ["suspension", "de_empanelled", "stop_payment"];
export const PENALTY = "penalty";

export const DECISION_LABELS: Record<string, string> = {
  direct_action: "Direct Action",
  committee_review: "Committee Review",
};

export const COMPLAINT_SOURCE_OPTIONS = [
  { value: "grievance", label: "Grievance" },
  { value: "doctor", label: "Doctor" },
  { value: "nafu_triggers", label: "NAFU Triggers" },
  { value: "internal_triggers", label: "Internal Triggers" },
  { value: "others", label: "Others" },
] as const;

export const COMPLAINT_SOURCE_VALUES = COMPLAINT_SOURCE_OPTIONS.map(
  (o) => o.value
) as [string, ...string[]];

export const COMPLAINT_SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  COMPLAINT_SOURCE_OPTIONS.map((o) => [o.value, o.label])
);

/** Labels for timeline / audit events. */
export const EVENT_LABELS: Record<string, string> = {
  CREATED: "Record Created",
  STATUS_CHANGED: "Status Changed (old entry)",
  REPLY_RECORDED: "Reply Status Recorded",
  COMMITTEE_REVIEW: "Committee Review",
  DIRECT_ACTION: "Direct Action Taken",
  ACTION_UPDATED: "Action Taken",
  CLOSED: "Case Closed",
  REOPENED: "Case Reopened",
  NOTE_ADDED: "Note Added",
  UPDATED: "Record Updated",
};

/** Ordered palette for categorical charts (government navy / saffron / green family). */
export const CHART_COLORS = [
  "#0B3D91",
  "#E67E22",
  "#138808",
  "#7C3AED",
  "#0891B2",
  "#B91C1C",
  "#CA8A04",
  "#475569",
];
