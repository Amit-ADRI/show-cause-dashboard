"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  CircleX,
  CopyX,
  Download,
  FileSpreadsheet,
  FileUp,
  ListFilter,
  LoaderCircle,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import {
  IMPORT_CHUNK_SIZE,
  IMPORT_COLUMNS,
  MAX_IMPORT_FILE_MB,
  MAX_IMPORT_ROWS,
  duplicateKey,
  normaliseAction,
  parseImportDate,
  type ImportResponse,
  type ImportRow,
  type RowResult,
} from "@/lib/bulk-import";
import { cn, noticeRef } from "@/lib/utils";
import { downloadProblemRows, downloadTemplate, parseSpreadsheet, type ParsedFile } from "@/components/import/spreadsheet";

type Stage = "upload" | "review" | "done";
const PREVIEW_LIMIT = 300;

async function postChunks(
  rows: ImportRow[],
  body: { mode: "validate" | "commit"; fileName: string; includeDuplicates?: boolean },
  onProgress: (done: number) => void
): Promise<RowResult[]> {
  const out: RowResult[] = [];
  for (let i = 0; i < rows.length; i += IMPORT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + IMPORT_CHUNK_SIZE);
    const res = await fetch("/api/showcauses/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, rows: chunk }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Upload failed");
    out.push(...(data as ImportResponse).results);
    onProgress(Math.min(i + chunk.length, rows.length));
  }
  return out;
}

/** The server checks duplicates within each request; this catches repeats across requests. */
function flagCrossChunkDuplicates(rows: ImportRow[], results: Map<number, RowResult>) {
  const seen = new Map<string, number>();
  for (const r of rows) {
    const res = results.get(r.rowNumber);
    if (!res?.ok) continue;
    const key = duplicateKey(r.hospitalId ?? "", parseImportDate(r.complaintDate) ?? "", normaliseAction(r.actionTaken) ?? "");
    const first = seen.get(key);
    if (first !== undefined) {
      results.set(r.rowNumber, {
        ...res,
        ok: false,
        duplicate: "file",
        errors: [...res.errors, `Same hospital, complaint date and action as row ${first}`],
      });
    } else seen.set(key, r.rowNumber);
  }
}

function StepIndicator({ stage }: { stage: Stage }) {
  const steps: { id: Stage; label: string }[] = [
    { id: "upload", label: "Upload file" },
    { id: "review", label: "Review & check" },
    { id: "done", label: "Import" },
  ];
  const current = steps.findIndex((s) => s.id === stage);
  return (
    <ol className="flex items-center gap-2 text-sm">
      {steps.map((s, i) => (
        <li key={s.id} className="flex items-center gap-2">
          {i > 0 && <span className="w-6 sm:w-10 h-px bg-border" />}
          <span
            className={cn(
              "size-6 rounded-full flex items-center justify-center text-xs font-semibold",
              i < current && "bg-green-600 text-white",
              i === current && "bg-[var(--gov-navy)] text-white",
              i > current && "bg-secondary text-muted-foreground"
            )}
          >
            {i < current ? "✓" : i + 1}
          </span>
          <span className={cn("hidden sm:inline", i === current ? "font-semibold" : "text-muted-foreground")}>
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "neutral" | "good" | "warn" | "bad" }) {
  const tones = {
    neutral: "border-l-[var(--gov-navy)] text-[var(--gov-navy)]",
    good: "border-l-green-600 text-green-700",
    warn: "border-l-amber-500 text-amber-700",
    bad: "border-l-red-600 text-red-700",
  };
  return (
    <div className={cn("glass rounded-xl border-l-4 px-4 py-3", tones[tone])}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold tabular-nums mt-1">{value.toLocaleString("en-IN")}</p>
    </div>
  );
}

export default function ImportPage() {
  const [stage, setStage] = useState<Stage>("upload");
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [results, setResults] = useState<Map<number, RowResult>>(new Map());
  const [busy, setBusy] = useState<null | { label: string; done: number; total: number }>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStage("upload");
    setParsed(null);
    setResults(new Map());
    setError(null);
    setIncludeDuplicates(false);
    setProblemsOnly(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      setError("Please choose a .csv, .xlsx or .xls file.");
      return;
    }
    if (file.size > MAX_IMPORT_FILE_MB * 1024 * 1024) {
      setError(`The file is larger than ${MAX_IMPORT_FILE_MB} MB. Split it into smaller files.`);
      return;
    }
    try {
      setBusy({ label: "Reading file…", done: 0, total: 0 });
      const p = await parseSpreadsheet(file);
      setParsed(p);
      setResults(new Map());
      setStage("review");
      if (p.mapping.missingRequired.length || p.rows.length === 0) return;

      setBusy({ label: "Checking rows…", done: 0, total: p.rows.length });
      const checked = await postChunks(p.rows, { mode: "validate", fileName: p.fileName }, (done) =>
        setBusy({ label: "Checking rows…", done, total: p.rows.length })
      );
      const map = new Map(checked.map((r) => [r.rowNumber, r]));
      flagCrossChunkDuplicates(p.rows, map);
      setResults(map);
      setProblemsOnly([...map.values()].some((r) => !r.ok || r.duplicate));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => {
    const all = [...results.values()];
    return {
      total: parsed?.rows.length ?? 0,
      ready: all.filter((r) => r.ok && r.duplicate !== "db").length,
      existing: all.filter((r) => r.ok && r.duplicate === "db").length,
      invalid: all.filter((r) => !r.ok).length,
      created: all.filter((r) => r.createdId).length,
    };
  }, [results, parsed]);

  const toImport = counts.ready + (includeDuplicates ? counts.existing : 0);

  const runImport = async () => {
    if (!parsed) return;
    const rows = parsed.rows.filter((r) => {
      const res = results.get(r.rowNumber);
      return res?.ok && (includeDuplicates || res.duplicate !== "db");
    });
    setError(null);
    try {
      setBusy({ label: "Saving records…", done: 0, total: rows.length });
      const saved = await postChunks(
        rows,
        { mode: "commit", fileName: parsed.fileName, includeDuplicates },
        (done) => setBusy({ label: "Saving records…", done, total: rows.length })
      );
      const next = new Map(results);
      for (const r of saved) next.set(r.rowNumber, r);
      setResults(next);
      setStage("done");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      // Earlier chunks may already be saved; re-checking will mark them as existing records.
      setError(
        (e instanceof Error ? e.message : "Import failed") +
          ". Some rows may already have been saved. Upload the file again to see which are left."
      );
    } finally {
      setBusy(null);
    }
  };

  const visibleRows = useMemo(() => {
    if (!parsed) return [];
    const rows = problemsOnly
      ? parsed.rows.filter((r) => {
          const res = results.get(r.rowNumber);
          return !res?.ok || res.duplicate;
        })
      : parsed.rows;
    return rows;
  }, [parsed, results, problemsOnly]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <PageHeader
        title="Bulk Upload Records"
        description="Add many show cause records at once from a CSV or Excel file. Every row is checked before anything is saved."
        breadcrumbs={[{ label: "Records", href: "/records" }, { label: "Bulk Upload" }]}
        actions={<StepIndicator stage={stage} />}
      />

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert">
          <CircleX className="size-4 mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {/* ---------------- Step 1: upload ---------------- */}
      {stage === "upload" && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          <Panel title="1. Choose a file" icon={<FileUp className="size-4" />} className="lg:col-span-3">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center text-center gap-2 rounded-md border-2 border-dashed px-6 py-12 cursor-pointer transition-colors",
                dragging ? "border-[var(--gov-navy)] bg-secondary" : "border-border hover:bg-secondary/50",
                busy && "pointer-events-none opacity-60"
              )}
            >
              {busy ? (
                <LoaderCircle className="size-8 text-muted-foreground animate-spin" />
              ) : (
                <FileSpreadsheet className="size-8 text-[var(--gov-navy)]" />
              )}
              <p className="font-medium">{busy ? busy.label : "Drop your file here, or click to browse"}</p>
              <p className="text-xs text-muted-foreground">
                CSV, XLSX or XLS · up to {MAX_IMPORT_ROWS.toLocaleString("en-IN")} rows · max {MAX_IMPORT_FILE_MB} MB
              </p>
              <input
                ref={inputRef}
                type="file"
                className="sr-only"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <span className="text-sm text-muted-foreground mr-1">Start from a template:</span>
              <Button variant="outline" onClick={() => downloadTemplate("xlsx")}>
                <Download /> Excel template
              </Button>
              <Button variant="outline" onClick={() => downloadTemplate("csv")}>
                <Download /> CSV template
              </Button>
            </div>
          </Panel>

          <Panel title="Columns" icon={<ListFilter className="size-4" />} className="lg:col-span-2" contentClassName="p-0">
            <ul className="divide-y divide-border text-sm">
              {IMPORT_COLUMNS.map((c) => (
                <li key={c.field} className="px-4 py-2.5">
                  <p className="font-medium">
                    {c.header} {c.required && <span className="text-destructive">*</span>}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{c.help}</p>
                </li>
              ))}
            </ul>
            <p className="px-4 py-3 text-xs text-muted-foreground border-t border-border bg-secondary/40">
              Column names are matched loosely (e.g. “hospital_id”, “Action”). A file exported from this
              portal can be corrected and uploaded again. Extra columns are ignored.
            </p>
          </Panel>
        </div>
      )}

      {/* ---------------- Step 2/3: review & result ---------------- */}
      {stage !== "upload" && parsed && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 glass rounded-xl px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="size-5 text-[var(--gov-navy)] shrink-0" />
              <div className="min-w-0">
                <p className="font-medium text-sm truncate">{parsed.fileName}</p>
                <p className="text-xs text-muted-foreground">
                  Sheet “{parsed.sheetName}” · {parsed.rows.length.toLocaleString("en-IN")} data row(s)
                  {parsed.mapping.ignored.length > 0 && ` · ignored columns: ${parsed.mapping.ignored.join(", ")}`}
                </p>
              </div>
            </div>
            <Button variant="outline" onClick={reset} disabled={!!busy}>
              <RotateCcw /> {stage === "done" ? "Upload another file" : "Choose another file"}
            </Button>
          </div>

          {parsed.truncated > 0 && (
            <p className="flex items-center gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              <TriangleAlert className="size-4 shrink-0" />
              Only the first {MAX_IMPORT_ROWS.toLocaleString("en-IN")} rows are used; {parsed.truncated} more row(s)
              were left out. Upload them as a separate file.
            </p>
          )}

          {parsed.mapping.missingRequired.length > 0 ? (
            <Panel title="Required columns missing" icon={<CircleX className="size-4" />}>
              <p className="text-sm">
                This file has no column for:{" "}
                <strong>{parsed.mapping.missingRequired.map((c) => c.header).join(", ")}</strong>.
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Columns found: {parsed.mapping.mapped.map((m) => m.header).concat(parsed.mapping.ignored).join(", ") || "none"}.
                Rename the columns to match the template, or download the template and copy your data into it.
              </p>
              <Button variant="outline" className="mt-3" onClick={() => downloadTemplate("xlsx")}>
                <Download /> Excel template
              </Button>
            </Panel>
          ) : parsed.rows.length === 0 ? (
            <Panel title="No data rows" icon={<CircleX className="size-4" />}>
              <p className="text-sm">The file has a header row but no records under it.</p>
            </Panel>
          ) : busy && stage === "review" && results.size === 0 ? (
            <div className="flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
              {busy.label} {busy.total > 0 && `${busy.done} / ${busy.total}`}
            </div>
          ) : (
            <>
              {stage === "done" ? (
                <div className="rounded-md border border-green-300 bg-green-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-green-900">
                    <CheckCircle2 className="size-5 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        {counts.created.toLocaleString("en-IN")} record(s) added
                      </p>
                      <p className="text-sm mt-0.5">
                        {counts.total - counts.created > 0
                          ? `${(counts.total - counts.created).toLocaleString("en-IN")} row(s) were not imported. Download them, fix the problems and upload again.`
                          : "Every row in the file was imported."}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {counts.total - counts.created > 0 && (
                      <Button variant="outline" onClick={() => downloadProblemRows(parsed.rows, results, parsed.fileName)}>
                        <Download /> Rows not imported
                      </Button>
                    )}
                    <Link href="/records" className={buttonVariants()}>
                      View records
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Stat label="Rows in file" value={counts.total} tone="neutral" />
                  <Stat label="Ready to import" value={counts.ready} tone="good" />
                  <Stat label="Already on record" value={counts.existing} tone="warn" />
                  <Stat label="Have problems" value={counts.invalid} tone="bad" />
                </div>
              )}

              <Panel
                title={stage === "done" ? "Import result" : "2. Review rows"}
                icon={<ListFilter className="size-4" />}
                contentClassName="p-0"
                action={
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={problemsOnly}
                      onChange={(e) => setProblemsOnly(e.target.checked)}
                      className="accent-[var(--gov-navy)]"
                    />
                    Show only rows needing attention
                  </label>
                }
              >
                <div className="overflow-x-auto max-h-[60vh]">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-secondary text-xs text-muted-foreground">
                      <tr className="text-left">
                        <th className="px-3 py-2 font-semibold w-14">Row</th>
                        <th className="px-3 py-2 font-semibold">Hospital</th>
                        <th className="px-3 py-2 font-semibold hidden md:table-cell">District</th>
                        <th className="px-3 py-2 font-semibold hidden lg:table-cell">Action</th>
                        <th className="px-3 py-2 font-semibold hidden lg:table-cell">Complaint date</th>
                        <th className="px-3 py-2 font-semibold">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {visibleRows.slice(0, PREVIEW_LIMIT).map((r) => {
                        const res = results.get(r.rowNumber);
                        return (
                          <tr key={r.rowNumber} className={cn(res && !res.ok && "bg-red-50/50")}>
                            <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.rowNumber}</td>
                            <td className="px-3 py-2">
                              <div className="font-medium">{r.hospitalName || <span className="text-muted-foreground">—</span>}</div>
                              <div className="text-xs text-muted-foreground font-mono">{r.hospitalId}</div>
                            </td>
                            <td className="px-3 py-2 hidden md:table-cell">{r.district}</td>
                            <td className="px-3 py-2 hidden lg:table-cell">{r.actionTaken}</td>
                            <td className="px-3 py-2 hidden lg:table-cell whitespace-nowrap">{r.complaintDate}</td>
                            <td className="px-3 py-2 min-w-48">
                              <RowOutcome res={res} stage={stage} includeDuplicates={includeDuplicates} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {visibleRows.length === 0 && (
                    <p className="py-10 text-center text-sm text-muted-foreground">No rows need attention.</p>
                  )}
                </div>
                {visibleRows.length > PREVIEW_LIMIT && (
                  <p className="px-4 py-2 text-xs text-muted-foreground border-t border-border">
                    Showing the first {PREVIEW_LIMIT} of {visibleRows.length.toLocaleString("en-IN")} rows. All rows are
                    checked and imported; download the rows not imported to see every problem.
                  </p>
                )}
              </Panel>

              {stage === "review" && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 glass glass-strong rounded-xl px-4 py-3 sticky bottom-3 shadow-md">
                  <div className="space-y-1">
                    {counts.existing > 0 && (
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeDuplicates}
                          onChange={(e) => setIncludeDuplicates(e.target.checked)}
                          className="accent-[var(--gov-navy)]"
                        />
                        Also import the {counts.existing} row(s) that match existing records
                      </label>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {counts.invalid > 0
                        ? `${counts.invalid} row(s) with problems will be skipped. `
                        : ""}
                      Imported records appear in the records list and on each hospital&apos;s timeline.
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {counts.invalid + counts.existing > 0 && (
                      <Button variant="outline" size="lg" onClick={() => downloadProblemRows(parsed.rows, results, parsed.fileName)}>
                        <Download /> Problem rows
                      </Button>
                    )}
                    <Button size="lg" onClick={runImport} disabled={!!busy || toImport === 0} className="sm:min-w-44">
                      {busy ? (
                        <>
                          <LoaderCircle className="animate-spin" /> {busy.done}/{busy.total}
                        </>
                      ) : (
                        `Import ${toImport.toLocaleString("en-IN")} record(s)`
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function RowOutcome({
  res,
  stage,
  includeDuplicates,
}: {
  res: RowResult | undefined;
  stage: Stage;
  includeDuplicates: boolean;
}) {
  if (!res) return <span className="text-xs text-muted-foreground">Not checked</span>;

  if (res.createdId) {
    return (
      <Link href={`/records/${res.createdId}`} target="_blank" className="inline-flex items-center gap-1 text-xs font-medium text-green-700 hover:underline">
        <CheckCircle2 className="size-3.5" /> Added {noticeRef(res.createdId)}
      </Link>
    );
  }

  if (!res.ok) {
    return (
      <div className="flex items-start gap-1.5 text-xs text-red-700">
        {res.duplicate === "file" ? <CopyX className="size-3.5 mt-0.5 shrink-0" /> : <CircleX className="size-3.5 mt-0.5 shrink-0" />}
        <ul className="space-y-0.5">
          {res.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      </div>
    );
  }

  if (res.duplicate === "db") {
    return (
      <div className="flex items-start gap-1.5 text-xs text-amber-800">
        <TriangleAlert className="size-3.5 mt-0.5 shrink-0" />
        <span>
          Matches existing{" "}
          <Link href={`/records/${res.existingId}`} target="_blank" className="font-mono underline">
            {noticeRef(res.existingId!)}
          </Link>
          {stage === "done" ? " (skipped)" : includeDuplicates ? " (will import)" : " (will skip)"}
        </span>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
      <CheckCircle2 className="size-3.5" /> {stage === "done" ? "Not saved" : "Ready"}
    </span>
  );
}
