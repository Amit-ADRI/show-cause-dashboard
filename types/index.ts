export interface AuditEntry {
  action: string;
  note: string;
  timestamp: string;
  eventDate?: string;
  fromValue?: string;
  toValue?: string;
}

export interface Reply {
  received: boolean;
  date?: string;
  remarks: string;
}

export interface CommitteeReview {
  committeeName?: string;
  findings: string;
  reviewDate: string;
}

export interface ActionOrder {
  actions: string[];
  letterNumber: string;
  letterDate: string;
  remarks: string;
  penaltyAmount?: number;
  /** direct_action | committee_review | further */
  via: string;
  recordedAt: string;
}

export interface Closure {
  date: string;
  remarks: string;
  previousStage: string;
  closedAt: string;
}

export interface Showcause {
  _id: string;
  hospitalName: string;
  hospitalId: string;
  district: string;
  remarks: string;
  requiredDocuments: string[];
  /** Current action(s). Older API responses may still hold a single string. */
  actionTaken: string[] | string;
  letterNumber?: string;
  letterDate?: string;
  /** Days allowed for the reply (older records: default 15). */
  replyDueDays?: number;
  stage?: string;
  reply?: Reply;
  decision?: string;
  committeeReview?: CommitteeReview;
  actionOrders?: ActionOrder[];
  closure?: Closure;
  complaintSource?: string;
  complaintSourceOther?: string;
  complaintDate?: string;
  sourceId: string;
  submittedAt: string;
  auditLog: AuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ShowcauseListResponse {
  data: Showcause[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface StatsResponse {
  total: number;
  /** Distinct hospitals with at least one record. */
  hospitals: number;
  last30Days: number;
  thisMonth: number;
  byDistrict: { district: string; count: number }[];
  byAction: { action: string; count: number }[];
  /** Cases awaiting a reply past the deadline. */
  overdueReplies: number;
  replyDueDays: number;
  byStage: { stage: string; count: number }[];
  bySource: { source: string; count: number }[];
  /** Records added per day (by entry date), last 30 days, zero-filled. */
  dailyTrend: { date: string; count: number }[];
  /** Records added in the 30 days before the last 30 (for the comparison). */
  prev30Days: number;
  /** Complaints per month by complaint date, last 12 months (YYYY-MM), zero-filled. */
  monthlyTrend: { month: string; count: number }[];
  /** Hospitals with the most records. */
  topHospitals: {
    hospitalId: string;
    hospitalName: string;
    district: string;
    count: number;
    lastComplaint: string;
  }[];
}

export interface ShowcauseFilters {
  search?: string;
  actionTaken?: string;
  stage?: string;
  complaintSource?: string;
  district?: string;
  hospitalId?: string;
  startDate?: string;
  endDate?: string;
  overdue?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface HospitalSummary {
  hospitalId: string;
  hospitalName: string;
  district: string;
  totalNotices: number;
  /** Cases not yet closed. */
  openCases?: number;
  lastActivity: string;
  latestAction: string[] | string;
  lastComplaintDate?: string;
}

export interface HospitalListResponse {
  data: HospitalSummary[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface HospitalDetailResponse {
  hospital: HospitalSummary;
  notices: Showcause[];
}
