"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, Upload } from "lucide-react";

const controlClass = "mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]";
const areaClass = "mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2.5 text-sm leading-6 outline-none focus:border-[var(--accent)]";

function Field({ label, name, type = "text", required = false, autoComplete }: { label: string; name: string; type?: string; required?: boolean; autoComplete?: string }) {
  return <label className="block text-xs font-medium">{label}{required ? <span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span> : null}
    <input className={controlClass} name={name} type={type} required={required} autoComplete={autoComplete} maxLength={name.endsWith("_url") ? 2048 : undefined} />
  </label>;
}

function TextArea({ label, name, required = false, rows = 4, maxLength }: { label: string; name: string; required?: boolean; rows?: number; maxLength: number }) {
  return <label className="block text-xs font-medium">{label}{required ? <span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span> : null}
    <textarea className={areaClass} name={name} required={required} rows={rows} maxLength={maxLength} />
  </label>;
}

export function CampusAmbassadorApplicationForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [emailStatus, setEmailStatus] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setReference("");
    setEmailStatus("");
    try {
      const response = await fetch("/api/public/campus-ambassador", { method: "POST", body: new FormData(form) });
      const result = await response.json() as { error?: string; reference?: string; emailStatus?: string };
      if (!response.ok) throw new Error(result.error ?? "We could not submit your application.");
      form.reset();
      setReference(result.reference ?? "");
      setEmailStatus(result.emailStatus === "sent"
        ? "A confirmation email has been sent."
        : result.emailStatus === "failed"
          ? "Your application is saved, but the confirmation email could not be delivered."
          : "Your application is saved. Email confirmation is not configured.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return <form onSubmit={submit} className="space-y-8">
    {reference ? <div role="status" className="border-l-4 border-emerald-600 bg-emerald-600/5 px-4 py-4">
      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Application received</p>
      <p className="mt-1 font-mono text-sm">{reference}</p>
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{emailStatus} Submission is not selection; only an authorized Eventify administrator can approve ambassadors.</p>
    </div> : null}
    {error ? <p role="alert" className="border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}

    <fieldset className="space-y-4">
      <legend className="mb-4 border-b border-[var(--line)] pb-2 text-sm font-semibold">About you</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" name="full_name" required autoComplete="name" />
        <Field label="Email address" name="email" type="email" required autoComplete="email" />
        <Field label="Phone number" name="phone" type="tel" required autoComplete="tel" />
        <label className="block text-xs font-medium">Current study level<span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span>
          <select className={controlClass} name="study_level" required defaultValue=""><option value="" disabled>Select study level</option><option>School</option><option>College / Higher Secondary</option><option>Undergraduate</option><option>Postgraduate</option><option>Other</option></select>
        </label>
        <Field label="School, college, or university" name="institution" required />
        <Field label="Department, subject, or student group" name="department" required />
        <Field label="District" name="district" required autoComplete="address-level1" />
        <Field label="City / town" name="city" required autoComplete="address-level2" />
      </div>
    </fieldset>

    <fieldset className="space-y-4">
      <legend className="mb-4 border-b border-[var(--line)] pb-2 text-sm font-semibold">Your interests and experience</legend>
      <TextArea label="Why do you want to join Eventify?" name="motivation" required maxLength={5000} />
      <TextArea label="Previous leadership experience (optional)" name="experience" maxLength={5000} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Skills (separate with commas)" name="skills" required />
        <Field label="Areas of interest (separate with commas)" name="areas_of_interest" required />
        <label className="block text-xs font-medium sm:col-span-2">Expected contribution<span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span>
          <textarea className={areaClass} name="expected_contribution" required rows={3} maxLength={3000} />
        </label>
        <label className="block text-xs font-medium">Availability<span className="ml-1 text-[var(--accent)]" aria-hidden="true">*</span>
          <select className={controlClass} name="availability" required defaultValue=""><option value="" disabled>Select weekly availability</option><option>1-3 hours per week</option><option>4-6 hours per week</option><option>7-10 hours per week</option><option>10+ hours per week</option><option>Varies by academic schedule</option></select>
        </label>
      </div>
    </fieldset>

    <fieldset>
      <legend className="mb-3 text-sm font-semibold">CV or portfolio <span className="font-normal text-[var(--muted)]">(optional)</span></legend>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 border border-dashed border-[var(--line)] px-4 py-3 text-xs hover:border-[var(--accent)]">
        <Upload size={16} className="shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1">Choose a PDF or Word document, up to 8 MB</span>
        <input className="max-w-[145px] text-[10px]" name="cv" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
      </label>
    </fieldset>

    <div className="border-t border-[var(--line)] pt-5">
      <p className="max-w-3xl text-[11px] leading-5 text-[var(--muted)]">Your information will be used to review this application. Applying does not guarantee selection, employment, income, scholarships, certificates, or other benefits. Any program recognition or certificate will only be offered when officially approved by Eventify.</p>
      <button type="submit" disabled={busy} className="mt-5 inline-flex min-h-11 items-center gap-3 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white disabled:opacity-50">
        {busy ? <><LoaderCircle size={15} className="animate-spin" /> Submitting</> : <>Submit application <ArrowRight size={15} /></>}
      </button>
    </div>
  </form>;
}