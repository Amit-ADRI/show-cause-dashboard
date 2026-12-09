import type { ShowcauseFilters } from "@/types";

/**
 * The records list keeps its filters in the URL so that Back/Forward restore them
 * and a filtered view can be bookmarked or shared (and linked to from the dashboard).
 */

export const DEFAULT_FILTERS: ShowcauseFilters = {
  search: "",
  actionTaken: "",
  stage: "",
  complaintSource: "",
  district: "",
  startDate: "",
  endDate: "",
  overdue: "",
  sortBy: "createdAt",
  sortOrder: "desc",
  page: 1,
  limit: 20,
};

const STRING_KEYS = [
  "search",
  "actionTaken",
  "stage",
  "complaintSource",
  "district",
  "startDate",
  "endDate",
  "overdue",
  "sortBy",
] as const;

/** Filters that narrow the result set (used for "clear" / chips). */
export const NARROWING_KEYS = [
  "search",
  "actionTaken",
  "stage",
  "complaintSource",
  "district",
  "startDate",
  "endDate",
  "overdue",
] as const;

export function filtersFromParams(params: URLSearchParams): ShowcauseFilters {
  const f: ShowcauseFilters = { ...DEFAULT_FILTERS };
  for (const key of STRING_KEYS) {
    const v = params.get(key);
    if (v) (f as Record<string, unknown>)[key] = v;
  }
  if (params.get("sortOrder") === "asc") f.sortOrder = "asc";
  const page = Number(params.get("page"));
  if (Number.isInteger(page) && page > 0) f.page = page;
  const limit = Number(params.get("limit"));
  if ([10, 20, 50, 100].includes(limit)) f.limit = limit;
  return f;
}

/** Only non-default values are written, so a plain list has a clean URL. */
export function filtersToQuery(f: ShowcauseFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(f)) {
    const def = (DEFAULT_FILTERS as Record<string, unknown>)[key];
    if (value === undefined || value === "" || value === def) continue;
    params.set(key, String(value));
  }
  return params.toString();
}

/** Build a link to the records list with the given filters applied. */
export function noticesHref(f: Partial<ShowcauseFilters>): string {
  const q = filtersToQuery({ ...DEFAULT_FILTERS, ...f });
  return q ? `/records?${q}` : "/records";
}

export function hasNarrowingFilters(f: ShowcauseFilters): boolean {
  return NARROWING_KEYS.some((k) => !!f[k]);
}
