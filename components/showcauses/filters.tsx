"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  ACTION_OPTIONS,
  COMPLAINT_SOURCE_OPTIONS,
} from "@/lib/constants";
import type { ShowcauseFilters } from "@/types";

interface FiltersProps {
  filters: ShowcauseFilters;
  onChange: (filters: Partial<ShowcauseFilters>) => void;
  onClear: () => void;
}

function FilterSelect({
  label,
  value,
  allLabel,
  options,
  onChange,
}: {
  label: string;
  value: string;
  allLabel: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-muted-foreground">{label}</label>
      <Select value={value || "ALL"} onValueChange={(v) => onChange(!v || v === "ALL" ? "" : v)}>
        <SelectTrigger className="w-full h-9">
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function Filters({ filters, onChange, onClear }: FiltersProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 items-end">
      <FilterSelect
        label="Action"
        value={filters.actionTaken || ""}
        allLabel="All Actions"
        options={ACTION_OPTIONS}
        onChange={(v) => onChange({ actionTaken: v })}
      />
      <FilterSelect
        label="Complaint Source"
        value={filters.complaintSource || ""}
        allLabel="All Sources"
        options={COMPLAINT_SOURCE_OPTIONS}
        onChange={(v) => onChange({ complaintSource: v })}
      />
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-muted-foreground">District</label>
        <Input
          placeholder="District"
          value={filters.district || ""}
          onChange={(e) => onChange({ district: e.target.value })}
          className="w-full h-9"
        />
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-muted-foreground">Submitted From</label>
        <Input
          type="date"
          value={filters.startDate || ""}
          onChange={(e) => onChange({ startDate: e.target.value })}
          className="w-full h-9"
        />
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-muted-foreground">Submitted To</label>
        <Input
          type="date"
          value={filters.endDate || ""}
          onChange={(e) => onChange({ endDate: e.target.value })}
          className="w-full h-9"
        />
      </div>
      <Button variant="outline" size="lg" onClick={onClear} className="w-full">
        Clear Filters
      </Button>
    </div>
  );
}
