"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ShowcauseFilters } from "@/types";

interface ExportButtonProps {
  filters: ShowcauseFilters;
}

const formats = [
  { value: "excel", label: "Excel (.xlsx)" },
  { value: "csv", label: "CSV" },
  { value: "json", label: "JSON (with timeline)" },
];

export default function ExportButton({ filters }: ExportButtonProps) {
  const [open, setOpen] = useState(false);

  const handleExport = (format: string) => {
    const params = new URLSearchParams();
    params.set("format", format);
    Object.entries(filters).forEach(([key, value]) => {
      if (
        value !== undefined &&
        value !== "" &&
        key !== "page" &&
        key !== "limit"
      ) {
        params.set(key, String(value));
      }
    });
    window.open(`/api/showcauses/export?${params}`, "_blank");
    setOpen(false);
  };

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="lg"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <Download /> Export
      </Button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full mt-1 z-50 glass glass-strong rounded-lg py-1 min-w-44">
            {formats.map((f) => (
              <button
                key={f.value}
                onClick={() => handleExport(f.value)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors"
              >
                {f.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
