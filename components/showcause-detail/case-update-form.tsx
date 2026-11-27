"use client";

import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ACTION_OPTIONS } from "@/lib/constants";
import { todayInputValue } from "@/lib/utils";
import type { Showcause } from "@/types";

interface CaseUpdateFormProps {
  notice: Pick<Showcause, "_id" | "actionTaken">;
  onUpdated: () => void;
  compact?: boolean;
}

/**
 * Update the action taken on a record (or just add a note).
 * Every change is written to the record's timeline with an effective date.
 */
export default function CaseUpdateForm({ notice, onUpdated, compact }: CaseUpdateFormProps) {
  const [actionTaken, setActionTaken] = useState(notice.actionTaken);
  const [eventDate, setEventDate] = useState(todayInputValue());
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Keep in sync when the record is refreshed after a save.
  const [synced, setSynced] = useState(notice.actionTaken);
  if (synced !== notice.actionTaken) {
    setSynced(notice.actionTaken);
    setActionTaken(notice.actionTaken);
  }

  const actionChanged = actionTaken !== notice.actionTaken;
  const canSubmit = actionChanged || note.trim().length > 0;

  const submit = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const payload: Record<string, string> = { eventDate };
      if (actionChanged) payload.actionTaken = actionTaken;
      if (note.trim()) payload.auditNote = note.trim();

      const res = await fetch(`/api/showcauses/${notice._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Update failed");

      setMessage({ type: "success", text: "Saved and added to timeline" });
      setNote("");
      onUpdated();
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Update failed" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Action Taken</label>
          <Select value={actionTaken} onValueChange={(v) => setActionTaken(v ?? notice.actionTaken)}>
            <SelectTrigger className="w-full h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTION_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">
            Effective Date <span className="text-xs font-normal text-muted-foreground">(when this happened)</span>
          </label>
          <Input
            type="date"
            value={eventDate}
            max={todayInputValue()}
            onChange={(e) => setEventDate(e.target.value)}
            className="h-9"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium">
          Note / Order Details <span className="text-xs font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          placeholder="e.g. Letter no., order reference, details of the action..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={compact ? 2 : 3}
        />
      </div>

      <Button type="submit" size="lg" disabled={loading || !canSubmit} className="w-full sm:w-auto sm:min-w-44">
        {loading ? "Saving..." : actionChanged ? "Save Action" : "Add Note"}
      </Button>

      {message && (
        <p className={`text-sm ${message.type === "success" ? "text-green-700" : "text-destructive"}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
