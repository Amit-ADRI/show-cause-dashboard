"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Building2, Inbox, Gavel, FileUp } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import PageHeader from "@/components/layout/page-header";
import Panel from "@/components/layout/panel";
import { COMPLAINT_SOURCE_OPTIONS, INITIAL_ACTION_OPTIONS, REPLY_DUE_DAYS, SHOW_CAUSE } from "@/lib/constants";
import { formatDate, replyDueDate, todayInputValue } from "@/lib/utils";
import { LIMITS, MIN_DATE } from "@/lib/validations/showcause";
import { DISTRICT_LIST_ID, useDistricts } from "@/hooks/use-districts";
import HospitalLookup from "@/components/submit/hospital-lookup";
import HospitalMatch from "@/components/submit/hospital-match";
import type { HospitalSummary } from "@/types";

type FormState = {
  hospitalName: string;
  hospitalId: string;
  district: string;
  complaintSource: string;
  complaintSourceOther: string;
  complaintDate: string;
  letterNumber: string;
  letterDate: string;
  replyDueDays: string;
  actionTaken: string;
  remarks: string;
  requiredDocuments: string;
};

const emptyForm = (): FormState => ({
  hospitalName: "",
  hospitalId: "",
  district: "",
  complaintSource: "",
  complaintSourceOther: "",
  complaintDate: "",
  letterNumber: "",
  letterDate: todayInputValue(),
  replyDueDays: String(REPLY_DUE_DAYS),
  actionTaken: SHOW_CAUSE,
  remarks: "",
  requiredDocuments: "",
});

function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <label className="text-sm font-medium">
        {label} {required && <span className="text-destructive">*</span>}
        {hint && <span className="text-muted-foreground text-xs font-normal ml-1">({hint})</span>}
      </label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function SubmitForm() {
  const searchParams = useSearchParams();
  // Prefill hospital details when coming from a hospital profile page.
  const [form, setForm] = useState<FormState>(() => ({
    ...emptyForm(),
    hospitalId: searchParams.get("hospitalId") ?? "",
    hospitalName: searchParams.get("hospitalName") ?? "",
    district: searchParams.get("district") ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const districts = useDistricts();
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; hospitalId: string; letterNumber: string } | null>(null);


  const set = (name: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const onInput = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    set(e.target.name as keyof FormState, e.target.value);

  /** Fill the hospital fields from an existing record (lookup or "use recorded details"). */
  const fillHospital = (h: HospitalSummary) => {
    setForm((prev) => ({
      ...prev,
      hospitalId: h.hospitalId,
      hospitalName: h.hospitalName,
      district: h.district,
    }));
    setErrors((prev) => ({ ...prev, hospitalId: "", hospitalName: "", district: "" }));
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!form.hospitalName.trim()) e.hospitalName = "Hospital name is required";
    if (!form.hospitalId.trim()) e.hospitalId = "Hospital ID is required";
    else if (form.hospitalId.includes("%")) e.hospitalId = "Hospital ID cannot contain %";
    if (!form.district.trim()) e.district = "District is required";
    if (form.complaintSource === "others" && !form.complaintSourceOther.trim())
      e.complaintSourceOther = "Please specify the source";
    if (form.complaintDate && form.complaintDate > todayInputValue())
      e.complaintDate = "Date cannot be in the future";
    if (!form.letterNumber.trim()) e.letterNumber = "Letter number is required";
    if (!form.letterDate) e.letterDate = "Letter date is required";
    else if (form.letterDate > todayInputValue()) e.letterDate = "Date cannot be in the future";
    else if (form.letterDate < MIN_DATE) e.letterDate = "Date is too far in the past. Check the year.";
    const days = Number(form.replyDueDays);
    if (!form.replyDueDays.trim()) e.replyDueDays = "Enter the number of days allowed for the reply";
    else if (!Number.isInteger(days) || days < 1 || days > 365) e.replyDueDays = "Enter whole days between 1 and 365";
    if (form.complaintDate && form.complaintDate < MIN_DATE)
      e.complaintDate = "Date is too far in the past. Check the year.";
    else if (!e.complaintDate && form.complaintDate && form.letterDate && form.complaintDate > form.letterDate)
      e.complaintDate = "Complaint date cannot be after the letter date";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!validate()) {
      // Take the officer to the first field that needs attention (after the error state renders).
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('form [aria-invalid="true"]');
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus({ preventScroll: true });
      });
      return;
    }
    setLoading(true);

    try {
      const res = await fetch("/api/showcauses/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          requiredDocuments: form.requiredDocuments
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          submittedAt: new Date().toISOString(),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        const fieldErrors = data?.details?.fieldErrors as Record<string, string[]> | undefined;
        if (fieldErrors) {
          setErrors(Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, v[0]])));
        }
        throw new Error(data.error || "Submission failed");
      }

      setCreated({ id: data._id, hospitalId: data.hospitalId, letterNumber: data.letterNumber });
      setForm(emptyForm());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <PageHeader
        title="Add Show Cause Record"
        description="Fields marked * are mandatory. The record is added to the hospital's timeline."
        breadcrumbs={[{ label: "Add Record" }]}
        actions={
          <Link href="/import" className={buttonVariants({ variant: "outline", size: "lg" })}>
            <FileUp /> Bulk upload from CSV / Excel
          </Link>
        }
      />

      {created && (
        <div className="rounded-md border border-green-300 bg-green-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-green-900">
            <CheckCircle2 className="size-5 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-sm">Record saved successfully</p>
              <p className="text-xs mt-0.5">
                Letter No. <span className="font-mono font-semibold">{created.letterNumber}</span>
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href={`/records/${created.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              View record
            </Link>
            <Link
              href={`/hospitals/${encodeURIComponent(created.hospitalId)}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Hospital profile
            </Link>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Panel title="1. Hospital Details" icon={<Building2 className="size-4" />}>
          <div className="space-y-1.5 mb-4">
            <label className="text-sm font-medium">
              Find a registered hospital{" "}
              <span className="text-muted-foreground text-xs font-normal">(optional: fills the fields below)</span>
            </label>
            <HospitalLookup onSelect={fillHospital} />
          </div>
          <div className="relative flex items-center gap-3 mb-4" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">or enter details</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Hospital Name" required error={errors.hospitalName} className="sm:col-span-2">
              <Input name="hospitalName" maxLength={LIMITS.name} value={form.hospitalName} onChange={onInput} placeholder="e.g. District Hospital Patna" aria-invalid={!!errors.hospitalName} />
            </Field>
            <Field label="Hospital ID" required error={errors.hospitalId}>
              <Input name="hospitalId" maxLength={LIMITS.hospitalId} value={form.hospitalId} onChange={onInput} placeholder="e.g. HOS-001" aria-invalid={!!errors.hospitalId} />
            </Field>
            <Field label="District" required error={errors.district}>
              <Input name="district" list={DISTRICT_LIST_ID} autoComplete="off" maxLength={LIMITS.district} value={form.district} onChange={onInput} placeholder="e.g. Patna" aria-invalid={!!errors.district} />
              {/* Suggest districts already in use, so the same district isn't typed three ways. */}
<datalist id={DISTRICT_LIST_ID}>{districts.map((d) => <option key={d} value={d} />)}</datalist>
            </Field>
            <div className="sm:col-span-2 empty:hidden">
              <HospitalMatch
                hospitalId={form.hospitalId}
                hospitalName={form.hospitalName}
                district={form.district}
                onUseRecorded={fillHospital}
              />
            </div>
          </div>
        </Panel>

        <Panel title="2. Complaint Details" icon={<Inbox className="size-4" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Complaint Source" hint="optional" error={errors.complaintSource}>
              <Select value={form.complaintSource} items={COMPLAINT_SOURCE_OPTIONS} onValueChange={(v) => set("complaintSource", v ?? "")}>
                <SelectTrigger className="w-full h-9" aria-invalid={!!errors.complaintSource}>
                  <SelectValue placeholder="Select source..." />
                </SelectTrigger>
                <SelectContent>
                  {COMPLAINT_SOURCE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Complaint Date" hint="optional" error={errors.complaintDate}>
              <Input
                type="date"
                name="complaintDate"
                value={form.complaintDate}
                min={MIN_DATE} max={todayInputValue()}
                onChange={onInput}
                aria-invalid={!!errors.complaintDate}
              />
            </Field>
            {form.complaintSource === "others" && (
              <Field label="Specify Source" required error={errors.complaintSourceOther} className="sm:col-span-2">
                <Input
                  name="complaintSourceOther"
                  maxLength={LIMITS.name}
                  value={form.complaintSourceOther}
                  onChange={onInput}
                  placeholder="e.g. Media report, Field inspection"
                  aria-invalid={!!errors.complaintSourceOther}
                />
              </Field>
            )}
          </div>
        </Panel>

        <Panel title="3. Action / Remarks" icon={<Gavel className="size-4" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field
              label="Action Taken"
              required
              className="sm:col-span-2"
              hint="further actions are recorded on the record after the reply"
            >
              <Select value={form.actionTaken} items={INITIAL_ACTION_OPTIONS} onValueChange={(v) => set("actionTaken", v ?? SHOW_CAUSE)}>
                <SelectTrigger className="w-full h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INITIAL_ACTION_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Letter Number" required error={errors.letterNumber}>
              <Input
                name="letterNumber"
                maxLength={LIMITS.letterNumber}
                value={form.letterNumber}
                onChange={onInput}
                placeholder="e.g. SHA/GRV/2026/101"
                aria-invalid={!!errors.letterNumber}
              />
            </Field>
            <Field label="Letter Date" required error={errors.letterDate}>
              <Input
                type="date"
                name="letterDate"
                value={form.letterDate}
                min={MIN_DATE} max={todayInputValue()}
                onChange={onInput}
                aria-invalid={!!errors.letterDate}
              />
            </Field>
            <Field label="Reply Within (days)" required error={errors.replyDueDays}>
              <Input
                type="number"
                name="replyDueDays"
                inputMode="numeric"
                min={1}
                max={365}
                value={form.replyDueDays}
                onChange={onInput}
                aria-invalid={!!errors.replyDueDays}
              />
              {/* Show the actual deadline so the officer can check it against the letter. */}
              {!errors.replyDueDays && form.letterDate && Number(form.replyDueDays) > 0 && (
                <p className="text-xs text-muted-foreground">
                  Reply due by{" "}
                  <span className="font-medium text-foreground">
                    {formatDate(replyDueDate({ letterDate: form.letterDate, replyDueDays: Number(form.replyDueDays) }))}
                  </span>
                </p>
              )}
            </Field>
            <Field label="Action / Remarks" hint="optional" error={errors.remarks} className="sm:col-span-2">
              <Textarea name="remarks" maxLength={LIMITS.text} value={form.remarks} onChange={onInput} placeholder="Grounds for the show cause / details of the issue..." rows={4} aria-invalid={!!errors.remarks} />
            </Field>
            <Field label="Required Documents" hint="optional, comma-separated" className="sm:col-span-2">
              <Input name="requiredDocuments" value={form.requiredDocuments} onChange={onInput} placeholder="e.g. Inspection Report, License Copy" />
            </Field>
          </div>
        </Panel>

        {serverError && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{serverError}</p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={() => { setForm(emptyForm()); setErrors({}); }}>
            Reset
          </Button>
          <Button type="submit" size="lg" disabled={loading} className="sm:min-w-44">
            {loading ? "Submitting..." : "Save Record"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function SubmitPage() {
  return (
    <Suspense>
      <SubmitForm />
    </Suspense>
  );
}
