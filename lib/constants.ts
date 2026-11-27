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

export const ACTION_OPTIONS = [
  { value: "reply_to_committee_report", label: "Reply to Committee Report" },
  { value: "suspension", label: "Suspension" },
  { value: "revoke", label: "Revoke" },
  { value: "fir", label: "FIR" },
  { value: "penalty", label: "Penalty" },
  { value: "blacklist", label: "Blacklist" },
  { value: "di_empaneled", label: "Di Empaneled" },
  { value: "stop_payment", label: "Stop Payment" },
] as const;

export const ACTION_LABELS: Record<string, string> = Object.fromEntries(
  ACTION_OPTIONS.map((o) => [o.value, o.label])
);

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
  ACTION_UPDATED: "Action Taken Updated",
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
