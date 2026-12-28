"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { formatOpportunityDate, opportunityDateTimeInput } from "@/lib/opportunities/dates";
import {
  deleteOpportunity,
  reviewOpportunityApplication,
  saveOpportunityAdmin,
  setOpportunityPublication,
} from "@/app/actions/opportunities";

type OpportunityRow = Record<string, unknown>;
type Category = { id: string; name: string };
type ApplicationRow = {
  id: string;
  applicant_id: string;
  opportunity_id: string;
  status: string;
  submitted_at: string;
  answers: Record<string, unknown>;
  document_links: Record<string, unknown>;
  admin_notes: string;
  participant_count: number;
  team_id: string | null;
};
type Applicant = { id: string; username: string; full_name: string; institution: string | null };

function text(value: unknown) {
  return value === null || value === undefined ? "" : String(value);
}

function OpportunityEditor({
  row,
  categories,
  close,
}: {
  row: OpportunityRow | null;
  categories: Category[];
  close: () => void;
}) {
  const [busy, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveOpportunityAdmin(formData);
      setMessage(result.error ?? result.success ?? "");
      if (result.success) close();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      {row && <input type="hidden" name="id" value={text(row.id)} />}
      <label className="text-xs font-semibold">Title<input name="title" required minLength={4} maxLength={180} defaultValue={text(row?.title)} className="admin-input" /></label>
      <label className="text-xs font-semibold">Slug (leave blank to generate)<input name="slug" maxLength={120} defaultValue={text(row?.slug)} className="admin-input" /></label>
      <label className="text-xs font-semibold">Category<select name="categoryId" defaultValue={text(row?.category_id)} className="admin-input"><option value="">Uncategorized</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="text-xs font-semibold">Location<input name="location" maxLength={180} defaultValue={text(row?.location)} className="admin-input" placeholder="City, venue, or region" /></label>
      <label className="text-xs font-semibold">Format<select name="locationMode" defaultValue={text(row?.location_mode) || "unspecified"} className="admin-input"><option value="unspecified">Not specified</option><option value="online">Online</option><option value="offline">Offline</option><option value="hybrid">Hybrid</option></select></label>
      <label className="text-xs font-semibold">Application deadline (Bangladesh time)<input name="deadline" type="datetime-local" defaultValue={opportunityDateTimeInput(row?.deadline)} className="admin-input" /></label>
      <label className="text-xs font-semibold">Application method<select name="applicationMethod" defaultValue={text(row?.application_method) || "internal"} className="admin-input"><option value="internal">Internal Eventify form</option><option value="external">External application link</option></select></label>
      <label className="text-xs font-semibold">External application URL<input name="applicationUrl" type="url" maxLength={2048} defaultValue={text(row?.application_url)} className="admin-input" placeholder="https://" /></label>
      <label className="text-xs font-semibold">Registration type<select name="participationMode" defaultValue={text(row?.participation_mode) || "individual"} className="admin-input"><option value="individual">Individual</option><option value="team">Team</option></select></label>
      <label className="text-xs font-semibold">Participant limit<input name="maxParticipants" type="number" min={1} max={100000} defaultValue={text(row?.max_participants)} className="admin-input" placeholder="No limit" /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Short summary<textarea name="summary" required minLength={10} maxLength={1200} rows={3} defaultValue={text(row?.summary)} className="admin-input" /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Description<textarea name="description" maxLength={20000} rows={5} defaultValue={text(row?.description)} className="admin-input" /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Eligibility<textarea name="eligibility" maxLength={10000} rows={3} defaultValue={text(row?.eligibility)} className="admin-input" /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Requirements<textarea name="requirements" maxLength={10000} rows={3} defaultValue={text(row?.requirements)} className="admin-input" /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Required documents (one per line)<textarea name="requiredDocuments" rows={3} defaultValue={Array.isArray(row?.required_documents) ? row.required_documents.join("\n") : ""} className="admin-input" placeholder={"Student ID\nCV or portfolio"} /></label>
      <label className="sm:col-span-2 text-xs font-semibold">Application instructions<textarea name="applicationInstructions" maxLength={5000} rows={3} defaultValue={text(row?.application_instructions)} className="admin-input" /></label>
      <label className="flex items-center gap-2 text-xs font-semibold"><input name="allowDuplicateApplications" type="checkbox" defaultChecked={row?.allow_duplicate_applications === true} />Allow duplicate applications</label>
      <label className="flex items-center gap-2 text-xs font-semibold"><input name="isPublished" type="checkbox" defaultChecked={row?.is_published === true} />Published</label>
      {message && <p role="alert" className="sm:col-span-2 text-xs text-rose-600">{message}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={busy} className="min-h-10 bg-violet-600 px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save opportunity"}</button>
        <button type="button" onClick={close} className="min-h-10 border border-slate-200 px-4 text-xs font-semibold dark:border-white/10">Cancel</button>
      </div>
    </form>
  );
}

export function OpportunityDashboard({
  opportunities,
  categories,
  applications,
  applicants,
  loadError,
  applicationPage,
  applicationCount,
  applicationStatus,
}: {
  opportunities: OpportunityRow[];
  categories: Category[];
  applications: ApplicationRow[];
  applicants: Applicant[];
  loadError: string;
  applicationPage: number;
  applicationCount: number;
  applicationStatus: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<OpportunityRow | null | undefined>(undefined);
  const [busy, startTransition] = useTransition();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(loadError);
  const applicantById = new Map(applicants.map((applicant) => [applicant.id, applicant]));
  const opportunityById = new Map(opportunities.map((opportunity) => [text(opportunity.id), opportunity]));

  function run(action: () => Promise<{ success?: string; error?: string }>) {
    setNotice("");
    setError("");
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      if (result.success) {
        setNotice(result.success);
        router.refresh();
      }
    });
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(() => reviewOpportunityApplication(data));
  }

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Super Admin · Participation</p><h1 className="mt-1 font-serif text-3xl font-normal">Opportunities</h1><p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Publish real listings and manage the application queue. No listings are generated automatically.</p></div>
        <div className="flex flex-wrap gap-2">
          <form action="/api/admin/opportunities/export" method="get"><button className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)]"><Download size={14} />Export applicants</button></form>
          <button type="button" onClick={() => setEditing(null)} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-3 text-xs font-semibold text-white"><Plus size={14} />Create opportunity</button>
          <button type="button" onClick={() => router.refresh()} className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)]"><RefreshCw size={14} />Refresh</button>
        </div>
      </header>

      {error && <p role="alert" className="border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-700">{error}</p>}
      {notice && <p role="status" className="border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-700">{notice}</p>}
      {loadError && <p className="text-xs leading-5 text-[var(--muted)]">Apply the opportunity and CMS migrations before managing live records.</p>}

      {editing !== undefined && <section className="border border-[var(--line)] p-4 sm:p-6">
        <div className="mb-5 flex items-center justify-between"><h2 className="font-serif text-2xl">{editing ? "Edit opportunity" : "Create opportunity"}</h2><button type="button" onClick={() => setEditing(undefined)} className="text-xs text-[var(--muted)]">Close</button></div>
        <OpportunityEditor key={text(editing?.id) || "new"} row={editing} categories={categories} close={() => { setEditing(undefined); router.refresh(); }} />
      </section>}

      <section>
        <div className="mb-3 flex items-end justify-between"><div><h2 className="font-serif text-2xl">Listings</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{opportunities.length} total records</p></div></div>
        {opportunities.length ? <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {opportunities.map((row) => {
            const categoryName = categories.find((category) => category.id === row.category_id)?.name ?? "Uncategorized";
            return <article key={text(row.id)} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">{categoryName} · {text(row.status)} · {row.is_published === true ? "visible" : "hidden"}</p><h3 className="mt-1 font-serif text-xl">{text(row.title)}</h3><p className="mt-1 text-[10px] text-[var(--muted)]">{text(row.location) || "Location not set"} · {text(row.application_method)} application · {text(row.participation_mode)} registration</p></div>
              <div className="flex flex-wrap gap-2">
                {row.is_published === true && <Link href={`/opportunities/${text(row.slug)}`} target="_blank" className="inline-flex h-9 items-center gap-1 border border-[var(--line)] px-3 text-[10px] font-semibold"><ExternalLink size={12} />Preview</Link>}
                <button type="button" onClick={() => setEditing(row)} className="inline-flex h-9 items-center gap-1 border border-[var(--line)] px-3 text-[10px] font-semibold"><Pencil size={12} />Edit</button>
                <button type="button" disabled={busy} onClick={() => run(() => setOpportunityPublication(text(row.id), row.is_published !== true))} className="h-9 border border-[var(--line)] px-3 text-[10px] font-semibold disabled:opacity-50">{row.is_published === true ? "Unpublish" : "Publish"}</button>
                <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Permanently delete "${text(row.title)}" and its applications?`)) run(() => deleteOpportunity(text(row.id))); }} className="inline-flex h-9 items-center gap-1 border border-rose-500/30 px-3 text-[10px] font-semibold text-rose-700 disabled:opacity-50"><Trash2 size={12} />Delete</button>
              </div>
            </article>;
          })}
        </div> : <p className="border-y border-[var(--line)] py-10 text-center text-sm text-[var(--muted)]">No opportunity records are available. Create one when you have a verified listing to publish.</p>}
      </section>

      <section>
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-serif text-2xl">Application management</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{applicationCount} application records · page {applicationPage} of {Math.max(1, Math.ceil(applicationCount / 50))}</p></div>
          <form action="/admin/opportunities" className="flex items-center gap-2">
            <label className="sr-only" htmlFor="application-status-filter">Filter applications by status</label>
            <select id="application-status-filter" name="applicationStatus" defaultValue={applicationStatus} className="h-9 border border-[var(--line)] bg-[var(--background)] px-2 text-xs">
              <option value="">All statuses</option><option value="pending">Pending</option><option value="reviewing">Reviewing</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option>
            </select>
            <button className="h-9 border border-[var(--line)] px-3 text-xs font-semibold">Filter</button>
          </form>
        </div>
        {applications.length ? <div className="space-y-3">
          {applications.map((application) => {
            const applicant = applicantById.get(application.applicant_id);
            const opportunity = opportunityById.get(application.opportunity_id);
            return <article key={application.id} className="border border-[var(--line)] p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">{text(opportunity?.title) || "Opportunity no longer available"} · {application.participant_count} participant{application.participant_count === 1 ? "" : "s"}</p>
                  <h3 className="mt-1 text-sm font-semibold">{applicant?.full_name || "Applicant"} <span className="font-normal text-[var(--muted)]">@{applicant?.username || "unknown"}</span></h3>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">{applicant?.institution || "Institution not provided"} · {formatOpportunityDate(application.submitted_at, true) ?? "Submission date unavailable"} · {application.status}</p>
                  {application.team_id && <p className="mt-1 break-all text-[10px] text-[var(--muted)]">Team ID: {application.team_id}</p>}
                </div>
                <form onSubmit={review} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="applicationId" value={application.id} />
                  <input type="hidden" name="adminNotes" value={application.admin_notes} />
                  <label className="text-[9px] font-semibold">Status<select name="status" defaultValue={application.status} className="mt-1 block h-9 border border-[var(--line)] bg-[var(--background)] px-2 text-xs"><option value="pending">Pending</option><option value="reviewing">Reviewing</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option></select></label>
                  <button disabled={busy} className="h-9 bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-50">Save review</button>
                </form>
              </div>
              <details className="mt-3 border-t border-[var(--line)] pt-3">
                <summary className="cursor-pointer text-[10px] font-semibold">Application answers and documents</summary>
                <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words bg-[var(--surface)] p-3 text-[10px] leading-5">{JSON.stringify({ answers: application.answers, document_links: application.document_links }, null, 2)}</pre>
                <form onSubmit={review} className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input type="hidden" name="applicationId" value={application.id} />
                  <input type="hidden" name="status" value={application.status} />
                  <label className="flex-1 text-[9px] font-semibold">Private admin notes<textarea name="adminNotes" maxLength={5000} defaultValue={application.admin_notes} rows={2} className="admin-input" /></label>
                  <button disabled={busy} className="h-9 self-end bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-50">Save notes</button>
                </form>
              </details>
            </article>;
          })}
        </div> : <p className="border-y border-[var(--line)] py-10 text-center text-sm text-[var(--muted)]">No applications have been submitted.</p>}
        {applicationCount > 50 && <nav aria-label="Application pages" className="mt-4 flex items-center justify-between text-xs">
          <p>Showing {(applicationPage - 1) * 50 + 1}–{Math.min(applicationPage * 50, applicationCount)} of {applicationCount}</p>
          <div className="flex gap-2">
            {applicationPage > 1 && <Link href={`/admin/opportunities?applicationPage=${applicationPage - 1}${applicationStatus ? `&applicationStatus=${applicationStatus}` : ""}`} className="border border-[var(--line)] px-3 py-2">Previous</Link>}
            {applicationPage * 50 < applicationCount && <Link href={`/admin/opportunities?applicationPage=${applicationPage + 1}${applicationStatus ? `&applicationStatus=${applicationStatus}` : ""}`} className="border border-[var(--line)] px-3 py-2">Next</Link>}
          </div>
        </nav>}
      </section>
      <style jsx>{`.admin-input{display:block;width:100%;margin-top:.4rem;border:1px solid var(--line);background:var(--background);padding:.65rem .75rem;font-size:.8rem;font-weight:400;outline:none}.admin-input:focus{border-color:var(--accent)}`}</style>
    </div>
  );
}
