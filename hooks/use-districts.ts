import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

/** Known districts for <datalist> suggestions; empty while loading or on error. */
export function useDistricts(): string[] {
  const { data } = useSWR<{ districts?: string[] }>("/api/districts", fetcher, { revalidateOnFocus: false });
  return data?.districts ?? [];
}

/** Datalist id shared by district inputs on a page. */
export const DISTRICT_LIST_ID = "known-districts";
