"use client";

import { useState, type FormEvent } from "react";

type ApplicationType = "innovation" | "volunteer" | "organizer";
type Field = { name: string; label: string; type?: string; required?: boolean; rows?: number };

const formFields: Record<ApplicationType, Field[]> = {
  innovation: [
    { name: "project_name", label: "Project or idea name", required: true },
    { name: "innovation_area", label: "Innovation area", required: true },
    { name: "development_stage", label: "Current stage" },
  ],
  volunteer: [
    { name: "areas_of_interest", label: "Areas where you would like to help", required: true },
    { name: "availability", label: "Availability" },
    { name: "relevant_experience", label: "Relevant experience", rows: 3 },
  ],
  organizer: [
    { name: "organization_name", label: "Organization or group", required: true },
    { name: "role", label: "Your role", required: true },
    { name: "event_experience", label: "Event or community experience", rows: 3 },
  ],
};

const copy: Record<ApplicationType, { title: string; message: string }> = {
  innovation: { title: "Innovation submission", message: "Tell us about a student-built idea, project, or prototype. Submitting does not guarantee funding, selection, or publication." },
  volunteer: { title: "Volunteer application", message: "Share how you would like to contribute to student opportunities and community programs." },
  organizer: { title: "Organizer application", message: "Introduce your student group or organization and the kinds of activities you would like to organize with Eventify." },
};

export function PublicApplicationForm({ type }: { type: ApplicationType }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const details = Object.fromEntries(formFields[type].map(({ name }) => [name, String(data.get(name) ?? "")]));
    setBusy(true);
    setError("");
    setReference("");
    setNotice("");
    try {
      const response = await fetch(`/api/public/submissions/${type}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          phone: data.get("phone"),
          institution: data.get("institution"),
          district: data.get("district"),
          subject: data.get("subject"),
          message: data.get("message"),
          details,
        }),
      });
      const result = await response.json() as {
        error?: unknown;
        reference?: unknown;
        notifications?: { applicant?: unknown; administrator?: unknown };
      };
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : "We could not submit your application.");
        return;
      }
      form.reset();
      setReference(typeof result.reference === "string" ? result.reference : "");
      const applicant = result.notifications?.applicant;
      const administrator = result.notifications?.administrator;
      setNotice([
        applicant === "accepted" ? "The confirmation email was accepted by the provider." : applicant === "failed" ? "Confirmation email delivery failed." : "Applicant email is not configured.",
        administrator === "accepted" ? "Eventify was notified." : administrator === "failed" ? "Admin email delivery failed." : "Admin email is not configured.",
      ].join(" "));
    } catch (submitError) {
      console.error(`Could not submit an Eventify ${type} application.`, submitError);
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return <div>
    {reference ? <div role="status" className="mb-6 border border-emerald-500/30 bg-emerald-500/5 p-4">
      <p className="text-sm font-semibold">Application saved</p>
      <p className="mt-1 font-mono text-sm">{reference}</p>
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{notice}</p>
    </div> : null}
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField name="name" label="Full name" required maxLength={120} />
        <InputField name="email" label="Email address" type="email" required maxLength={320} />
        <InputField name="phone" label="Phone number" type="tel" maxLength={40} />
        <InputField name="institution" label="School, college, or organization" maxLength={180} />
        <InputField name="district" label="District" maxLength={120} />
        <InputField name="subject" label={type === "innovation" ? "Project title" : "Subject"} required maxLength={180} />
        {formFields[type].map((field) => <InputField key={field.name} {...field} />)}
        <label className="block text-xs font-medium sm:col-span-2">Your message or proposal
          <textarea name="message" required minLength={10} maxLength={10000} rows={6} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]" />
        </label>
      </div>
      {error ? <p role="alert" className="border border-rose-500/25 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}
      <button type="submit" disabled={busy} className="min-h-11 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit application"}</button>
    </form>
  </div>;
}

function InputField({ name, label, type = "text", required = false, rows, maxLength }: Field & { maxLength?: number }) {
  return <label className={`block text-xs font-medium ${rows ? "sm:col-span-2" : ""}`}>{label}{required ? <span className="ml-1 text-[var(--accent)]">*</span> : null}
    {rows
      ? <textarea name={name} required={required} maxLength={maxLength ?? 5000} rows={rows} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]" />
      : <input name={name} type={type} required={required} maxLength={maxLength} className="mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />}
  </label>;
}

export function ApplicationLandingPage({ type }: { type: ApplicationType }) {
  const details = copy[type];
  return <main className="mx-auto w-full max-w-[920px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
    <header className="max-w-2xl border-b border-[var(--line)] pb-6">
      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Eventify applications</p>
      <h1 className="mt-2 font-serif text-4xl font-normal">{details.title}</h1>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{details.message}</p>
    </header>
    <div className="mt-8 max-w-3xl"><PublicApplicationForm type={type} /></div>
  </main>;
}
