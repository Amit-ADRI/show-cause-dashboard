"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useHospitals } from "@/hooks/use-hospitals";
import { cn, formatDate } from "@/lib/utils";
import type { HospitalSummary } from "@/types";

const MIN_CHARS = 2;

function useDebounced<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * Search box over hospitals that already have notices on record.
 * Picking one fills the hospital fields so details stay consistent across notices.
 */
export default function HospitalLookup({
  onSelect,
}: {
  onSelect: (h: HospitalSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);

  const debounced = useDebounced(query.trim());
  const enabled = debounced.length >= MIN_CHARS;
  const { data, isLoading, isValidating } = useHospitals({ search: debounced, limit: 6, enabled });
  const results = enabled ? data?.data ?? [] : [];
  const showList = open && query.trim().length >= MIN_CHARS;
  const busy = enabled && (isLoading || isValidating);

  // Close when clicking anywhere outside the lookup.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const choose = (h: HospitalSummary) => {
    onSelect(h);
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") return setOpen(false);
    if (!showList || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      // Never submit the whole form from the search box.
      e.preventDefault();
      choose(results[Math.min(highlight, results.length - 1)]);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
      <Input
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results.length ? `${listId}-${highlight}` : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search registered hospitals by name, ID or district..."
        className="h-9 pl-8 pr-8"
        autoComplete="off"
      />
      {busy && (
        <LoaderCircle className="absolute right-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground animate-spin" />
      )}

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-40 mt-1 w-full max-h-80 overflow-y-auto glass glass-strong rounded-lg py-1"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted-foreground">
              {busy ? "Searching..." : "No registered hospital matches. Enter the details below as a new hospital."}
            </li>
          ) : (
            results.map((h, i) => (
              <li
                key={h.hospitalId}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlight}
                onMouseEnter={() => setHighlight(i)}
                // mousedown (not click) so the input doesn't blur first
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(h);
                }}
                className={cn(
                  "flex items-center justify-between gap-3 px-3 py-2 cursor-pointer",
                  i === highlight && "bg-secondary"
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{h.hospitalName}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    <span className="font-mono">{h.hospitalId}</span> · {h.district} · {h.totalNotices} record(s)
                  </p>
                </div>
                {h.lastComplaintDate && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    Last: {formatDate(h.lastComplaintDate)}
                  </span>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
