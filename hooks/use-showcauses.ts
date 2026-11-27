import useSWR from "swr";
import type { ShowcauseListResponse, ShowcauseFilters } from "@/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

function buildQueryString(filters: ShowcauseFilters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  });
  return params.toString();
}

export function useShowcauses(
  filters: ShowcauseFilters = {},
  options: { keepPreviousData?: boolean } = {}
) {
  const query = buildQueryString(filters);
  const url = `/api/showcauses${query ? `?${query}` : ""}`;

  // keepPreviousData: when filters change, keep showing the old rows (dimmed)
  // instead of flashing skeletons on every keystroke.
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<ShowcauseListResponse>(url, fetcher, {
      keepPreviousData: options.keepPreviousData,
    });

  return { data, error, isLoading, isValidating, mutate };
}
