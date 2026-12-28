"use client";

import { useState, type FormEvent } from "react";
import { SPONSORSHIP_INDUSTRIES, SPONSORSHIP_TYPES } from "@/lib/sponsorship/types";

type SubmissionResult = {
  error?: unknown;
  reference?: unknown;
  notifications?: {
    applicant?: unknown;
    administrator?: unknown;
  };
};

export function SponsorshipApplicationForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [emailNotice, setEmailNotice] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setReference("");
    setEmailNotice("");
    try {
      const response = await fetch("/api/public/submissions/sponsor", {
        method: "POST",
        body: new FormData(form),
      });
      const result = await response.json() as SubmissionResult;
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "We could not submit your application.");
        return;
      }
      form.reset();
      setReference(typeof result.reference === "string" ? result.reference : "");
      const applicantNotification = result.notifications?.applicant;
      const administratorNotification = result.notifications?.administrator;
      const emailMessages = [
        applicantNotification === "sent"
          ? "Applicant confirmation email sent."
          : applicantNotification === "failed"
            ? "Applicant confirmation email could not be delivered."
            : "Applicant email is not configured.",
        administratorNotification === "sent"
          ? "Eventify administrator notified."
          : administratorNotification === "failed"
            ? "Administrator email notification could not be delivered."
            : "Administrator email is not configured.",
      ];
      setEmailNotice(`Your application is saved. ${emailMessages.join(" ")}`);
    } catch (submitError) {
      console.error("Could not submit an Eventify sponsorship application.", submitError);
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {reference ? (
        <div role="status" className="mb-6 border border-emerald-500/30 bg-emerald-500/5 p-5">
          <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Application received</p>
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">Your reference number is:</p>
          <p className="mt-1 font-mono text-lg font-semibold tracking-wider">{reference}</p>
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{emailNotice}</p>
          <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">Submitting a proposal does not make your organization an official Eventify partner. Any partnership and public listing will be confirmed separately.</p>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-7">
        <section>
          <h3 className="text-sm font-semibold">Organization and contact</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Organization / company name" name="organization_name" required maxLength={160} />
            <Field label="Contact person name" name="contact_name" required maxLength={120} />
            <Field label="Designation" name="designation" required maxLength={120} />
            <Field label="Official email" name="email" type="email" required maxLength={320} />
            <Field label="Phone number" name="phone" type="tel" required maxLength={40} />
            <Field label="Company website" name="website_url" type="url" placeholder="https://" />
            <SelectField label="Industry" name="industry" options={SPONSORSHIP_INDUSTRIES} required />
            <SelectField label="Sponsorship type" name="sponsorship_type" options={SPONSORSHIP_TYPES} required />
          </div>
        </section>

        <section className="border-t border-[var(--line)] pt-6">
          <h3 className="text-sm font-semibold">Your proposal</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Interested event or program" name="interested_program" maxLength={180} placeholder="Optional; name a program or area of interest" />
            <Field label="Sponsorship budget" name="sponsorship_budget" maxLength={120} placeholder="Optional" />
            <TextField label="Partnership proposal" name="partnership_proposal" required rows={5} maxLength={5000} wide />
            <TextField label="Additional message" name="additional_message" rows={4} maxLength={10000} wide />
            <label className="block text-xs font-medium sm:col-span-2">
              Company logo or proposal attachment <span className="font-normal text-[var(--muted)]">(optional)</span>
              <input
                name="attachment"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
                className="mt-1.5 block min-h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs file:mr-3 file:border-0 file:bg-[var(--surface-raised)] file:px-3 file:py-1.5 file:text-xs"
              />
              <span className="mt-1.5 block text-[10px] leading-4 text-[var(--muted)]">PDF, JPEG, PNG, or WebP · maximum 10 MB. Files are private and available only to authorized Eventify administrators.</span>
            </label>
          </div>
        </section>

        {error ? <p role="alert" className="border border-rose-500/25 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}
        <div className="border-t border-[var(--line)] pt-5">
          <button type="submit" disabled={busy} className="min-h-11 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
            {busy ? "Submitting securely…" : "Submit partnership application"}
          </button>
          <p className="mt-3 max-w-2xl text-[10px] leading-5 text-[var(--muted)]">Your information will be used to review and respond to this proposal. Application submission does not guarantee a sponsorship or public partner listing.</p>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  name,
  type = "text",
  required = false,
  maxLength,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="block text-xs font-medium">
      {label}{required ? <span className="ml-1 text-rose-500" aria-hidden="true">*</span> : null}
      <input name={name} type={type} required={required} maxLength={maxLength} placeholder={placeholder} className="mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none transition focus:border-[var(--accent)]" />
    </label>
  );
}

function SelectField({
  label,
  name,
  options,
  required = false,
}: {
  label: string;
  name: string;
  options: readonly string[];
  required?: boolean;
}) {
  return (
    <label className="block text-xs font-medium">
      {label}{required ? <span className="ml-1 text-rose-500" aria-hidden="true">*</span> : null}
      <select name={name} required={required} defaultValue="" className="mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]">
        <option value="" disabled>Select {label.toLowerCase()}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}

function TextField({
  label,
  name,
  required = false,
  rows,
  maxLength,
  wide = false,
}: {
  label: string;
  name: string;
  required?: boolean;
  rows: number;
  maxLength: number;
  wide?: boolean;
}) {
  return (
    <label className={`block text-xs font-medium ${wide ? "sm:col-span-2" : ""}`}>
      {label}{required ? <span className="ml-1 text-rose-500" aria-hidden="true">*</span> : null}
      <textarea name={name} required={required} rows={rows} maxLength={maxLength} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2.5 text-sm leading-6 outline-none focus:border-[var(--accent)]" />
    </label>
  );
}
