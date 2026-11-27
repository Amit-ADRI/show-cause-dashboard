import useSWR from "swr";
import type { HospitalDetailResponse, HospitalListResponse } from "@/types";

const fetcher = async (url: string) => {
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "Request failed");
  return body;
};

export function useHospitals(params: {
  search?: string;
  page?: number;
  limit?: number;
  /** When false, nothing is fetched (e.g. until the user has typed enough). */
  enabled?: boolean;
}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  const query = qs.toString();

  return useSWR<HospitalListResponse>(
    params.enabled === false ? null : `/api/hospitals${query ? `?${query}` : ""}`,
    fetcher,
    { keepPreviousData: true }
  );
}

export function useHospital(hospitalId: string | undefined) {
  return useSWR<HospitalDetailResponse>(
    hospitalId ? `/api/hospitals/${encodeURIComponent(hospitalId)}` : null,
    fetcher,
    // A 404 just means "no notices yet for this ID": don't retry it.
    { shouldRetryOnError: false }
  );
}
