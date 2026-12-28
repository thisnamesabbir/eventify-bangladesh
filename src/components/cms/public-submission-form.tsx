"use client";

import { useState, type FormEvent } from "react";

type SubmissionKind = "contact" | "support" | "sponsor";

const config: Record<SubmissionKind, { endpoint: string; fields: Array<{ name: string; label: string; type?: string; required?: boolean; rows?: number }> }> = {
  contact: { endpoint: "contact", fields: [
    { name: "name", label: "Your name", required: true }, { name: "email", label: "Email address", type: "email", required: true },
    { name: "subject", label: "Subject", required: true }, { name: "message", label: "Message", required: true, rows: 5 },
  ] },
  support: { endpoint: "support", fields: [
    { name: "name", label: "Your name", required: true }, { name: "email", label: "Email address", type: "email", required: true },
    { name: "subject", label: "Subject", required: true }, { name: "message", label: "How can we help?", required: true, rows: 5 },
  ] },
  sponsor: { endpoint: "sponsor", fields: [
    { name: "organization_name", label: "Organization name", required: true }, { name: "contact_name", label: "Contact person", required: true },
    { name: "email", label: "Email address", type: "email", required: true }, { name: "website_url", label: "Website URL" },
    { name: "message", label: "How would you like to collaborate?", required: true, rows: 5 },
  ] },
};

export function PublicSubmissionForm({ kind }: { kind: SubmissionKind }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const formConfig = config[kind];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    setFailed(false);
    const formData = new FormData(event.currentTarget);
    const body = Object.fromEntries(formConfig.fields.map(({ name }) => [name, String(formData.get(name) ?? "")]));
    try {
      const response = await fetch(`/api/public/submissions/${formConfig.endpoint}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json() as { error?: unknown };
      if (!response.ok) {
        setFailed(true);
        setMessage(typeof result.error === "string" ? result.error : "Could not submit the form.");
      } else {
        form.reset();
        setMessage("Your submission has been received.");
      }
    } catch (error) {
      console.error("Could not submit a public Eventify form.", error);
      setFailed(true);
      setMessage("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      {formConfig.fields.map((field) => <label key={field.name} className={`block text-xs font-medium ${field.rows ? "sm:col-span-2" : ""}`}>
        {field.label}
        {field.rows
          ? <textarea name={field.name} required={field.required} maxLength={field.name === "message" || field.name === "motivation" || field.name === "experience" ? 10000 : undefined} rows={field.rows} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]" />
          : <input name={field.name} type={field.type ?? "text"} required={field.required} maxLength={field.name === "email" ? 320 : undefined} className="mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />}
      </label>)}
    </div>
    <button type="submit" disabled={busy} className="min-h-11 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit"}</button>
    {message && <p role={failed ? "alert" : "status"} className={`text-xs ${failed ? "text-rose-600" : "text-emerald-700 dark:text-emerald-300"}`}>{message}</p>}
  </form>;
}