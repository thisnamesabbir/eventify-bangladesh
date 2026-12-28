"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Flag,
  LoaderCircle,
  Mail,
  MessageSquareText,
  Search,
  Star,
  X,
} from "lucide-react";

const PAGE_SIZE = 25;
const applicationTypes = [
  ["sponsorship", "Sponsorship"],
  ["partnership", "Partnership"],
  ["campus_ambassador", "Campus ambassador"],
  ["event_registration", "Event registration"],
  ["innovation", "Innovation"],
  ["opportunity", "Opportunity"],
  ["contact", "Contact form"],
  ["volunteer", "Volunteer"],
  ["organizer", "Organizer"],
  ["general_inquiry", "General inquiry"],
] as const;
const statusOptions: Record<string, Array<[string, string]>> = {
  sponsorship: [["new", "New"], ["under_review", "Under Review"], ["shortlisted", "Shortlisted"], ["contacted", "Contacted"], ["negotiating", "Negotiating"], ["approved", "Approved"], ["rejected", "Rejected"], ["closed", "Closed"]],
  partnership: [["new", "New"], ["under_review", "Under Review"], ["shortlisted", "Shortlisted"], ["contacted", "Contacted"], ["negotiating", "Negotiating"], ["approved", "Approved"], ["rejected", "Rejected"], ["closed", "Closed"]],
  campus_ambassador: [["Submitted", "Submitted"], ["Under Review", "Under Review"], ["Shortlisted", "Shortlisted"], ["Interview", "Interview"], ["Selected", "Selected"], ["Rejected", "Rejected"], ["Withdrawn", "Withdrawn"]],
  event_registration: [["pending", "Pending review"], ["confirmed", "Confirmed"], ["rejected", "Rejected"], ["waitlisted", "Waitlisted"]],
  opportunity: [["pending", "Pending"], ["reviewing", "Reviewing"], ["accepted", "Accepted"], ["rejected", "Rejected"], ["withdrawn", "Withdrawn"]],
  contact: [["new", "New"], ["in_progress", "In progress"], ["replied", "Replied"], ["closed", "Closed"]],
  general_inquiry: [["new", "New"], ["open", "Open"], ["in_progress", "In progress"], ["resolved", "Resolved"], ["closed", "Closed"]],
  innovation: [["new", "New"], ["under_review", "Under review"], ["reviewing", "Reviewing"], ["contacted", "Contacted"], ["approved", "Approved"], ["rejected", "Rejected"], ["closed", "Closed"]],
  volunteer: [["new", "New"], ["under_review", "Under review"], ["reviewing", "Reviewing"], ["contacted", "Contacted"], ["approved", "Approved"], ["rejected", "Rejected"], ["closed", "Closed"]],
  organizer: [["new", "New"], ["under_review", "Under review"], ["reviewing", "Reviewing"], ["contacted", "Contacted"], ["approved", "Approved"], ["rejected", "Rejected"], ["closed", "Closed"]],
};

type InboxApplication = {
  id: string;
  reference: string;
  application_type: string;
  source_table: string;
  source_id: string;
  applicant_name: string;
  applicant_email: string;
  institution: string;
  district: string;
  submitted_at: string;
  status: string;
  assigned_reviewer: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  is_important: boolean;
  applicant_email_status: string;
  admin_email_status: string;
  payload?: Record<string, unknown>;
  attachments?: Array<{ label: string; source: string }>;
};
type Reviewer = { id: string; name: string; username: string };
type Communication = {
  id: string;
  actor_id: string;
  communication_type: string;
  direction: string;
  subject: string;
  body: string;
  delivery_status: string;
  created_at: string;
};

function applicationTypeLabel(type: string) {
  return applicationTypes.find(([value]) => value === type)?.[1] ?? type.replaceAll("_", " ");
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function fieldLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function submittedFields(payload: Record<string, unknown>) {
  const rows: Array<[string, string]> = [];
  const skip = /(^id$|_id$|_path$|^status$|^created_at$|^updated_at$|^reviewed_|^assigned_reviewer$|^admin_notes$|^submitted_at$)/i;
  const visit = (value: unknown, key: string, depth: number) => {
    if (depth > 3 || skip.test(key)) return;
    if (Array.isArray(value)) {
      if (value.length) rows.push([fieldLabel(key), value.map((item) => typeof item === "string" ? item : JSON.stringify(item)).join(", ")]);
    } else if (value && typeof value === "object") {
      Object.entries(value as Record<string, unknown>).forEach(([childKey, childValue]) => visit(childValue, childKey, depth + 1));
    } else if (value !== null && value !== undefined && String(value).trim()) {
      rows.push([fieldLabel(key), String(value)]);
    }
  };
  Object.entries(payload).forEach(([key, value]) => visit(value, key, 0));
  return rows;
}

export function ApplicationInboxDashboard() {
  const [applications, setApplications] = useState<InboxApplication[]>([]);
  const [count, setCount] = useState(0);
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [selected, setSelected] = useState<InboxApplication | null>(null);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [filters, setFilters] = useState({ q: "", type: "", status: "", dateFrom: "", dateTo: "", institution: "", district: "", priority: "" });
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [editReviewer, setEditReviewer] = useState("");
  const [editPriority, setEditPriority] = useState<InboxApplication["priority"]>("normal");
  const [editImportant, setEditImportant] = useState(false);
  const [communicationType, setCommunicationType] = useState<"internal_note" | "email" | "call" | "meeting">("internal_note");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    try {
      const response = await fetch(`/api/admin/application-inbox?${params}`, { cache: "no-store" });
      const result = await response.json() as { applications?: InboxApplication[]; count?: number; reviewers?: Reviewer[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load applications.");
      setApplications(result.applications ?? []);
      setCount(result.count ?? 0);
      setReviewers(result.reviewers ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load applications.");
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, filters.q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, filters.q]);

  const openApplication = async (application: InboxApplication) => {
    setSelected(application);
    setEditStatus(application.status);
    setEditReviewer(application.assigned_reviewer ?? "");
    setEditPriority(application.priority);
    setEditImportant(application.is_important);
    setError("");
    setNotice("");
    setCommunications([]);
    try {
      const response = await fetch(`/api/admin/application-inbox/${application.id}`, { cache: "no-store" });
      const result = await response.json() as { application?: InboxApplication; communications?: Communication[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load this application.");
      setSelected(result.application ?? application);
      setCommunications(result.communications ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load this application.");
    }
  };

  const saveReview = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/application-inbox/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status: editStatus,
          assigned_reviewer: editReviewer || null,
          priority: editPriority,
          is_important: editImportant,
        }),
      });
      const result = await response.json() as { application?: Partial<InboxApplication>; error?: string; warning?: string | null };
      if (!response.ok) throw new Error(result.error ?? "Could not save this application.");
      setSelected((current) => current && result.application ? { ...current, ...result.application } : current);
      setNotice(result.warning ?? "Application review updated.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this application.");
    } finally {
      setBusy(false);
    }
  };

  const addCommunication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/application-inbox/${selected.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          communication_type: communicationType,
          direction: communicationType === "internal_note" ? "internal" : "outbound",
          subject: String(data.get("subject") ?? ""),
          body: String(data.get("body") ?? ""),
        }),
      });
      const result = await response.json() as { communication?: Communication; warning?: string | null; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not record this communication.");
      form.reset();
      setNotice(result.warning ?? (communicationType === "email" ? "Email accepted by the provider and communication recorded." : "Communication recorded."));
      if (result.communication) setCommunications((current) => [result.communication!, ...current]);
    } catch (communicationError) {
      setError(communicationError instanceof Error ? communicationError.message : "Could not record this communication.");
    } finally {
      setBusy(false);
    }
  };

  const exportUrl = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    return `/api/admin/application-inbox/export?${params.toString()}`;
  }, [filters]);

  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const detailFields = useMemo(() => selected?.payload ? submittedFields(selected.payload) : [], [selected]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Review queue</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Application inbox</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">A single review queue for website applications and inquiries. The connected Supabase records remain the source of truth.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/admin/application-inbox/settings" className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs font-medium hover:bg-[var(--surface-raised)]">
            <Mail size={14} /> Email settings
          </Link>
          <a href={exportUrl} className="inline-flex min-h-10 items-center gap-2 bg-[var(--foreground)] px-3 text-xs font-medium text-[var(--background)] hover:opacity-85">
            <ArrowDownToLine size={14} /> Export CSV
          </a>
        </div>
      </header>

      <section className="border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative block sm:col-span-2 lg:col-span-1">
            <span className="sr-only">Search applications</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input value={filters.q} onChange={(event) => { setPage(0); setFilters((state) => ({ ...state, q: event.target.value })); }} placeholder="Search name, email or reference" className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" />
          </label>
          <FilterSelect label="Application type" value={filters.type} onChange={(type) => { setPage(0); setFilters((state) => ({ ...state, type, status: "" })); }} options={applicationTypes.map(([value, label]) => [value, label])} />
          <FilterSelect label="Status" value={filters.status} onChange={(status) => { setPage(0); setFilters((state) => ({ ...state, status })); }} options={statusOptions[filters.type] ?? []} />
          <FilterSelect label="Priority" value={filters.priority} onChange={(priority) => { setPage(0); setFilters((state) => ({ ...state, priority })); }} options={[["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]]} />
          <label className="block">
            <span className="sr-only">Institution</span>
            <input value={filters.institution} onChange={(event) => { setPage(0); setFilters((state) => ({ ...state, institution: event.target.value })); }} placeholder="Institution" className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
          </label>
          <label className="block">
            <span className="sr-only">District</span>
            <input value={filters.district} onChange={(event) => { setPage(0); setFilters((state) => ({ ...state, district: event.target.value })); }} placeholder="District" className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
          </label>
          <label className="block">
            <span className="sr-only">Submitted from date</span>
            <input type="date" value={filters.dateFrom} onChange={(event) => { setPage(0); setFilters((state) => ({ ...state, dateFrom: event.target.value })); }} aria-label="Submitted from" className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
          </label>
          <label className="block">
            <span className="sr-only">Submitted through date</span>
            <input type="date" value={filters.dateTo} onChange={(event) => { setPage(0); setFilters((state) => ({ ...state, dateTo: event.target.value })); }} aria-label="Submitted through" className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
          </label>
        </div>
      </section>

      {error ? <p role="alert" className="border border-rose-500/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{error}</p> : null}
      <section className="overflow-hidden border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <p className="text-xs font-semibold">{count.toLocaleString()} matching submission{count === 1 ? "" : "s"}</p>
          <button type="button" onClick={() => void load()} className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">Refresh</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="bg-[var(--surface-raised)] text-[10px] uppercase tracking-wide text-[var(--muted)]">
              <tr><th className="px-4 py-3 font-semibold">Applicant</th><th className="px-4 py-3 font-semibold">Type / reference</th><th className="px-4 py-3 font-semibold">Submitted</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Reviewer</th><th className="px-4 py-3 font-semibold">Priority</th><th className="px-4 py-3" /></tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {loading ? <tr><td colSpan={7} className="px-4 py-12 text-center text-[var(--muted)]"><LoaderCircle className="mx-auto animate-spin" size={18} /><span className="mt-2 block">Loading applications…</span></td></tr>
                : applications.length ? applications.map((application) => {
                  const reviewer = reviewers.find(({ id }) => id === application.assigned_reviewer);
                  return <tr key={application.id} className="hover:bg-[var(--surface-raised)]">
                    <td className="px-4 py-3"><p className="font-semibold">{application.applicant_name || "Name not provided"} {application.is_important && <Star aria-label="Important" size={12} className="ml-1 inline fill-amber-400 text-amber-500" />}</p><p className="mt-1 text-[var(--muted)]">{application.applicant_email}</p></td>
                    <td className="px-4 py-3"><p>{applicationTypeLabel(application.application_type)}</p><p className="mt-1 font-mono text-[10px] text-[var(--muted)]">{application.reference}</p></td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--muted)]">{dateLabel(application.submitted_at)}</td>
                    <td className="px-4 py-3"><StatusBadge status={application.status} /></td>
                    <td className="px-4 py-3 text-[var(--muted)]">{reviewer?.name ?? "Unassigned"}</td>
                    <td className="px-4 py-3"><PriorityBadge priority={application.priority} /></td>
                    <td className="px-4 py-3 text-right"><button type="button" onClick={() => void openApplication(application)} className="inline-flex items-center gap-1 font-medium hover:text-[var(--accent)]">Review <ArrowUpRight size={13} /></button></td>
                  </tr>;
                }) : <tr><td colSpan={7} className="px-4 py-14 text-center"><FileText size={22} className="mx-auto text-[var(--muted)]" /><p className="mt-3 text-sm font-medium">No applications match these filters</p><p className="mt-1 text-xs text-[var(--muted)]">Try a different search or remove a filter.</p></td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-[var(--line)] px-4 py-3">
          <span className="text-[11px] text-[var(--muted)]">Page {page + 1} of {pages}</span>
          <div className="flex gap-2">
            <button type="button" aria-label="Previous page" disabled={page === 0 || loading} onClick={() => setPage((value) => Math.max(0, value - 1))} className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronLeft size={15} /></button>
            <button type="button" aria-label="Next page" disabled={page + 1 >= pages || loading} onClick={() => setPage((value) => value + 1)} className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronRight size={15} /></button>
          </div>
        </div>
      </section>

      {selected ? <div className="fixed inset-0 z-[70] flex justify-end bg-black/50" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <aside role="dialog" aria-modal="true" aria-labelledby="application-detail-heading" className="flex h-full w-full max-w-[760px] flex-col overflow-y-auto border-l border-[var(--line)] bg-[var(--background)] shadow-2xl">
          <header className="sticky top-0 z-10 flex items-start justify-between border-b border-[var(--line)] bg-[var(--surface)] px-5 py-4">
            <div><p className="font-mono text-[10px] text-[var(--muted)]">{selected.reference}</p><h2 id="application-detail-heading" className="mt-1 text-lg font-semibold">{applicationTypeLabel(selected.application_type)}</h2><p className="mt-1 text-xs text-[var(--muted)]">{selected.applicant_name} · {dateLabel(selected.submitted_at)}</p></div>
            <button type="button" aria-label="Close application detail" onClick={() => setSelected(null)} className="grid size-9 place-items-center border border-[var(--line)]"><X size={16} /></button>
          </header>
          <div className="space-y-6 p-5">
            <section className="grid gap-3 border-b border-[var(--line)] pb-5 sm:grid-cols-2">
              <DetailValue label="Applicant" value={selected.applicant_name || "Not provided"} />
              <DetailValue label="Email" value={selected.applicant_email || "Not provided"} />
              <DetailValue label="Institution" value={selected.institution || "Not provided"} />
              <DetailValue label="District" value={selected.district || "Not provided"} />
            </section>
            <section>
              <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Submitted information</h3><span className="text-[10px] text-[var(--muted)]">{detailFields.length} fields</span></div>
              {detailFields.length ? <dl className="grid gap-x-6 sm:grid-cols-2">{detailFields.map(([label, value], index) => <div key={`${label}-${index}`} className="border-t border-[var(--line)] py-3"><dt className="text-[10px] font-medium uppercase tracking-wide text-[var(--muted)]">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-xs leading-5">{value}</dd></div>)}</dl> : <p className="border border-[var(--line)] px-4 py-5 text-xs text-[var(--muted)]">No additional submitted fields were saved for this record.</p>}
            </section>
            {(selected.attachments?.length ?? 0) > 0 ? <section className="border-y border-[var(--line)] py-4">
              <h3 className="text-sm font-semibold">Attachments</h3>
              <ul className="mt-3 divide-y divide-[var(--line)] border-y border-[var(--line)]">
                {selected.attachments?.map((attachment, index) => <li key={`${attachment.source}-${attachment.label}-${index}`} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-xs">{attachment.label}</span>
                  <a href={`/api/admin/application-inbox/${selected.id}/attachment?index=${index}`} className="inline-flex min-h-8 items-center gap-2 border border-[var(--line)] px-2.5 text-[11px] hover:bg-[var(--surface-raised)]"><ArrowDownToLine size={13} />Download</a>
                </li>)}
              </ul>
            </section> : null}
            <section className="border-y border-[var(--line)] py-4">
              <h3 className="text-sm font-semibold">Review</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <FilterSelect label="Status" value={editStatus} onChange={setEditStatus} options={statusOptions[selected.application_type] ?? []} />
                <FilterSelect label="Assigned reviewer" value={editReviewer} onChange={setEditReviewer} options={reviewers.map(({ id, name }) => [id, name])} includeEmpty />
                <FilterSelect label="Priority" value={editPriority} onChange={(value) => setEditPriority(value as InboxApplication["priority"])} options={[["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]]} />
                <label className="flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs"><input type="checkbox" checked={editImportant} onChange={(event) => setEditImportant(event.target.checked)} /> <Flag size={14} /> Mark important</label>
              </div>
              <button type="button" disabled={busy} onClick={() => void saveReview()} className="mt-3 min-h-10 bg-[var(--foreground)] px-4 text-xs font-semibold text-[var(--background)] disabled:opacity-60">{busy ? "Saving…" : "Save review changes"}</button>
            </section>
            <section>
              <div className="mb-3 flex items-center gap-2"><MessageSquareText size={15} /><h3 className="text-sm font-semibold">Communication history</h3></div>
              <form onSubmit={addCommunication} className="space-y-2 border border-[var(--line)] bg-[var(--surface)] p-3">
                <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
                  <select value={communicationType} onChange={(event) => setCommunicationType(event.target.value as typeof communicationType)} className="min-h-9 border border-[var(--line)] bg-[var(--background)] px-2 text-xs">
                    <option value="internal_note">Internal note</option><option value="email">Email applicant</option><option value="call">Call</option><option value="meeting">Meeting</option>
                  </select>
                  <input name="subject" required={communicationType !== "internal_note"} maxLength={240} placeholder={communicationType === "internal_note" ? "Note subject (optional)" : "Subject"} className="min-h-9 border border-[var(--line)] bg-[var(--background)] px-3 text-xs" />
                </div>
                <textarea name="body" required maxLength={10000} rows={3} placeholder={communicationType === "internal_note" ? "Add an internal note…" : "Write communication details…"} className="w-full border border-[var(--line)] bg-[var(--background)] p-3 text-xs" />
                <button type="submit" disabled={busy} className="min-h-9 border border-[var(--line)] px-3 text-xs font-medium disabled:opacity-50">{communicationType === "email" ? "Send and record email" : "Add to history"}</button>
              </form>
              {notice ? <p role="status" className="mt-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p> : null}
              {communications.length ? <ol className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">{communications.map((item) => <li key={item.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{fieldLabel(item.communication_type)}{item.subject ? ` · ${item.subject}` : ""}</p><span className="inline-flex items-center gap-1 text-[10px] text-[var(--muted)]"><Clock3 size={11} />{dateLabel(item.created_at)}</span></div><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{item.body}</p>{item.delivery_status !== "not_applicable" ? <p className="mt-1 text-[10px] text-[var(--muted)]">Email provider: {emailStatusLabel(item.delivery_status)}</p> : null}</li>)}</ol>
                : <p className="mt-3 text-xs text-[var(--muted)]">No communication has been recorded yet.</p>}
            </section>
            <section className="border-t border-[var(--line)] pt-4">
              <h3 className="text-sm font-semibold">Submission email status</h3>
              <p className="mt-2 text-xs text-[var(--muted)]">Applicant: {emailStatusLabel(selected.applicant_email_status)} · Official inbox: {emailStatusLabel(selected.admin_email_status)}</p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">“Accepted” means the provider accepted the request; it does not confirm final delivery to the mailbox.</p>
            </section>
            {error ? <p role="alert" className="border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}
          </div>
        </aside>
      </div> : null}
    </div>
  );
}

function emailStatusLabel(status: string) {
  return status === "accepted" ? "Accepted by provider"
    : status === "pending" ? "Pending"
      : status === "disabled" ? "Disabled by settings"
        : status === "failed" ? "Failed"
          : "Not configured";
}

function FilterSelect({ label, value, onChange, options, includeEmpty = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<readonly [string, string]>;
  includeEmpty?: boolean;
}) {
  return <label className="block">
    <span className="sr-only">{label}</span>
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className="min-h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]">
      <option value="">{includeEmpty ? "Unassigned" : `All ${label.toLowerCase()}`}</option>
      {options.map(([optionValue, optionLabel]) => <option value={optionValue} key={optionValue}>{optionLabel}</option>)}
    </select>
  </label>;
}

function DetailValue({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[10px] font-medium uppercase tracking-wide text-[var(--muted)]">{label}</p><p className="mt-1 break-words text-xs">{value}</p></div>;
}

function StatusBadge({ status }: { status: string }) {
  return <span className="inline-flex border border-[var(--line)] px-2 py-1 text-[10px] font-medium">{status.replaceAll("_", " ")}</span>;
}

function PriorityBadge({ priority }: { priority: string }) {
  const color = priority === "urgent" || priority === "high" ? "text-rose-700 dark:text-rose-300" : "text-[var(--muted)]";
  return <span className={`text-[10px] font-medium capitalize ${color}`}>{priority}</span>;
}
