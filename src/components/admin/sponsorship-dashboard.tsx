"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownToLine, Building2, ChevronLeft, ChevronRight, ExternalLink, LoaderCircle, Mail, MessageSquareText, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SPONSORSHIP_INDUSTRIES, SPONSORSHIP_STATUSES, SPONSORSHIP_STATUS_LABELS, SPONSORSHIP_TYPES } from "@/lib/sponsorship/types";

const PAGE_SIZE = 20;

type SponsorshipApplication = {
  id: string;
  application_reference: string;
  organization_name: string;
  contact_name: string;
  designation: string;
  email: string;
  phone: string;
  website_url: string;
  industry: string;
  sponsorship_type: string | null;
  interested_program: string;
  sponsorship_budget: string;
  partnership_proposal: string;
  additional_message: string;
  message: string;
  attachment_path: string | null;
  status: (typeof SPONSORSHIP_STATUSES)[number];
  admin_notes: string;
  assigned_reviewer: string | null;
  created_at: string;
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

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(date));
}

export function SponsorshipDashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [applications, setApplications] = useState<SponsorshipApplication[]>([]);
  const [count, setCount] = useState(0);
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [selected, setSelected] = useState<SponsorshipApplication | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [reviewStatus, setReviewStatus] = useState<(typeof SPONSORSHIP_STATUSES)[number]>("new");
  const [industry, setIndustry] = useState("");
  const [sponsorshipType, setSponsorshipType] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [notes, setNotes] = useState("");
  const [assignedReviewer, setAssignedReviewer] = useState("");
  const [communicationType, setCommunicationType] = useState<"email" | "call" | "meeting" | "internal_note">("internal_note");
  const [communicationDirection, setCommunicationDirection] = useState<"inbound" | "outbound" | "internal">("internal");

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError("");
    let query = supabase
      .from("sponsor_applications")
      .select("id,application_reference,organization_name,contact_name,designation,email,phone,website_url,industry,sponsorship_type,interested_program,sponsorship_budget,partnership_proposal,additional_message,message,attachment_path,status,admin_notes,assigned_reviewer,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (search.trim()) query = query.ilike("organization_name", `%${search.trim()}%`);
    if (industry) query = query.eq("industry", industry);
    if (sponsorshipType) query = query.eq("sponsorship_type", sponsorshipType);
    if (statusFilter) query = query.eq("status", statusFilter);
    const { data, count: resultCount, error: loadError } = await query;
    if (loadError) {
      setApplications([]);
      setCount(0);
      setError(loadError.message);
    } else {
      setApplications((data ?? []) as SponsorshipApplication[]);
      setCount(resultCount ?? 0);
    }
    setLoading(false);
  }, [industry, page, search, sponsorshipType, statusFilter, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadApplications(); }, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadApplications, search]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/sponsorships/reviewers")
      .then(async (response) => {
        const result = await response.json() as { reviewers?: Reviewer[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load reviewers.");
        if (!cancelled) setReviewers(result.reviewers ?? []);
      })
      .catch((reviewerError: unknown) => {
        console.error("Could not load the sponsorship reviewer list.", reviewerError);
        if (!cancelled) setError(reviewerError instanceof Error ? reviewerError.message : "Could not load reviewers.");
      });
    return () => { cancelled = true; };
  }, []);

  const loadCommunications = useCallback(async (applicationId: string) => {
    const { data, error: loadError } = await supabase
      .from("sponsor_application_communications")
      .select("id,actor_id,communication_type,direction,subject,body,delivery_status,created_at")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: false });
    if (loadError) {
      setError(loadError.message);
      setCommunications([]);
      return;
    }
    setCommunications((data ?? []) as Communication[]);
  }, [supabase]);

  const openApplication = (application: SponsorshipApplication) => {
    setSelected(application);
    setReviewStatus(application.status);
    setNotes(application.admin_notes);
    setAssignedReviewer(application.assigned_reviewer ?? "");
    setCommunicationType("internal_note");
    setCommunicationDirection("internal");
    setNotice("");
    setError("");
    void loadCommunications(application.id);
  };

  const saveReview = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/sponsorships/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: reviewStatus, admin_notes: notes, assigned_reviewer: assignedReviewer || null }),
      });
      const result = await response.json() as { application?: Partial<SponsorshipApplication>; error?: string; warning?: string | null; emailStatus?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save this application.");
      setSelected((current) => current && result.application ? { ...current, ...result.application } : current);
      setNotice(result.warning ?? (result.emailStatus === "accepted" ? "Review saved; the email provider accepted the applicant notification." : "Review details saved."));
      await Promise.all([loadApplications(), loadCommunications(selected.id)]);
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
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/sponsorships/${selected.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          communication_type: communicationType,
          direction: communicationDirection,
          subject: String(formData.get("subject") ?? ""),
          body: String(formData.get("body") ?? ""),
        }),
      });
      const result = await response.json() as { error?: string; warning?: string | null };
      if (!response.ok) throw new Error(result.error ?? "Could not record this communication.");
      form.reset();
      setNotice(result.warning ?? (communicationType === "email" ? "Email sent and communication recorded." : "Communication recorded."));
      await loadCommunications(selected.id);
    } catch (communicationError) {
      setError(communicationError instanceof Error ? communicationError.message : "Could not record this communication.");
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Super Admin · Partnerships</p>
          <h1 className="mt-1 font-serif text-3xl font-normal">Sponsorship applications</h1>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Review proposals, assign an administrator, record communications, and manage each application. Approval does not publish an organization as an official partner.</p>
        </div>
        <div className="border-l-2 border-[var(--accent)] pl-3 text-xs"><span className="font-semibold">{count}</span><span className="ml-1 text-[var(--muted)]">matching application{count === 1 ? "" : "s"}</span></div>
      </header>

      {notice ? <p role="status" className="border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p> : null}
      {error ? <p role="alert" className="border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}

      <section aria-label="Filter sponsorship applications" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2 lg:col-span-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={search} onChange={(event) => { setSearch(event.currentTarget.value); setPage(0); }} placeholder="Search organization" className="h-10 w-full border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" /></label>
        <select value={industry} onChange={(event) => { setIndustry(event.currentTarget.value); setPage(0); }} aria-label="Filter by industry" className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs">
          <option value="">All industries</option>{SPONSORSHIP_INDUSTRIES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select value={sponsorshipType} onChange={(event) => { setSponsorshipType(event.currentTarget.value); setPage(0); }} aria-label="Filter by sponsorship type" className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs">
          <option value="">All sponsorship types</option>{SPONSORSHIP_TYPES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select value={statusFilter} onChange={(event) => { setStatusFilter(event.currentTarget.value); setPage(0); }} aria-label="Filter by application status" className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs">
          <option value="">All statuses</option>{SPONSORSHIP_STATUSES.map((item) => <option key={item} value={item}>{SPONSORSHIP_STATUS_LABELS[item]}</option>)}
        </select>
      </section>

      <section className="border-y border-[var(--line)]" aria-label="Application results">
        {loading ? <div className="flex min-h-40 items-center justify-center gap-2 text-xs text-[var(--muted)]"><LoaderCircle size={15} className="animate-spin" /> Loading applications…</div>
          : applications.length === 0 ? <div className="py-16 text-center"><Building2 size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 font-serif text-xl">No applications found</h2><p className="mt-1 text-xs text-[var(--muted)]">{search || industry || sponsorshipType || statusFilter ? "Try changing or clearing the filters." : "New partnership proposals will appear here."}</p></div>
            : <div className="divide-y divide-[var(--line)]">{applications.map((application) => (
              <button key={application.id} type="button" onClick={() => openApplication(application)} className="grid w-full gap-3 px-3 py-4 text-left transition hover:bg-[var(--surface)] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_150px_120px] sm:items-center sm:px-4">
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{application.organization_name}</span><span className="mt-1 block truncate text-[10px] text-[var(--muted)]">{application.contact_name} · {application.email}</span></span>
                <span className="text-xs text-[var(--muted)]">{application.sponsorship_type ?? "Type not specified"}<span className="mt-1 block text-[10px]">{application.industry || "Industry not specified"}</span></span>
                <span className="text-[10px] text-[var(--muted)]">{dateLabel(application.created_at)}</span>
                <span className="justify-self-start border border-[var(--line)] px-2 py-1 text-[10px] font-semibold">{SPONSORSHIP_STATUS_LABELS[application.status] ?? application.status}</span>
              </button>
            ))}</div>}
      </section>

      <footer className="flex items-center justify-between text-[10px] text-[var(--muted)]">
        <span>Showing {count ? page * PAGE_SIZE + 1 : 0}–{Math.min(count, (page + 1) * PAGE_SIZE)} of {count}</span>
        <div className="flex gap-1">
          <button type="button" disabled={page === 0 || loading} onClick={() => setPage((value) => value - 1)} aria-label="Previous page" className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronLeft size={15} /></button>
          <span className="flex min-w-12 items-center justify-center">{page + 1} / {totalPages}</span>
          <button type="button" disabled={(page + 1) * PAGE_SIZE >= count || loading} onClick={() => setPage((value) => value + 1)} aria-label="Next page" className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronRight size={15} /></button>
        </div>
      </footer>

      {selected ? (
        <div className="fixed inset-0 z-[100] flex justify-end bg-black/55" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setSelected(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="application-detail-title" className="flex h-full w-full max-w-3xl flex-col overflow-y-auto border-l border-[var(--line)] bg-[var(--background)] shadow-2xl">
            <header className="sticky top-0 z-10 flex items-start justify-between border-b border-[var(--line)] bg-[var(--background)] px-5 py-4 sm:px-7">
              <div><p className="font-mono text-[10px] text-[var(--accent)]">{selected.application_reference}</p><h2 id="application-detail-title" className="mt-1 font-serif text-2xl">{selected.organization_name}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Received {dateLabel(selected.created_at)}</p></div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close application" className="grid size-9 place-items-center border border-[var(--line)]"><X size={15} /></button>
            </header>

            <div className="space-y-7 px-5 py-5 sm:px-7">
              <section className="grid gap-4 border-b border-[var(--line)] pb-5 sm:grid-cols-2">
                <Detail label="Contact" value={`${selected.contact_name}${selected.designation ? ` · ${selected.designation}` : ""}`} />
                <Detail label="Email" value={selected.email} href={`mailto:${selected.email}`} />
                <Detail label="Phone" value={selected.phone} href={`tel:${selected.phone}`} />
                <Detail label="Website" value={selected.website_url || "Not provided"} href={selected.website_url || undefined} external />
                <Detail label="Industry" value={selected.industry || "Not provided"} />
                <Detail label="Sponsorship type" value={selected.sponsorship_type || "Not specified"} />
                <Detail label="Interested event or program" value={selected.interested_program || "Not specified"} />
                <Detail label="Proposed budget" value={selected.sponsorship_budget || "Not specified"} />
              </section>

              <section><h3 className="text-xs font-semibold">Partnership proposal</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{selected.partnership_proposal || selected.message || "No proposal text provided."}</p></section>
              {selected.additional_message ? <section><h3 className="text-xs font-semibold">Additional message</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{selected.additional_message}</p></section> : null}
              {selected.attachment_path ? <a href={`/api/admin/sponsorships/${selected.id}/attachment`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)]"><ArrowDownToLine size={14} /> Download private attachment <ExternalLink size={12} /></a> : null}

              <section className="border-y border-[var(--line)] py-5">
                <h3 className="text-xs font-semibold">Review</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-[10px] font-semibold">Application status
                    <select value={reviewStatus} onChange={(event) => setReviewStatus(event.currentTarget.value as (typeof SPONSORSHIP_STATUSES)[number])} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs">
                      {SPONSORSHIP_STATUSES.map((item) => <option key={item} value={item}>{SPONSORSHIP_STATUS_LABELS[item]}</option>)}
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold">Assigned reviewer
                    <select value={assignedReviewer} onChange={(event) => setAssignedReviewer(event.currentTarget.value)} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs">
                      <option value="">Unassigned</option>{reviewers.map((reviewer) => <option key={reviewer.id} value={reviewer.id}>{reviewer.name} (@{reviewer.username})</option>)}
                    </select>
                  </label>
                  <label className="text-[10px] font-semibold sm:col-span-2">Internal notes
                    <textarea value={notes} onChange={(event) => setNotes(event.currentTarget.value)} maxLength={5000} rows={4} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs leading-5 outline-none focus:border-[var(--accent)]" />
                  </label>
                </div>
                <button type="button" disabled={busy} onClick={() => void saveReview()} className="mt-3 min-h-10 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save review"}</button>
                <p className="mt-2 text-[10px] leading-5 text-[var(--muted)]">Applicant status emails are sent when a template and email provider are configured. Partner publication is managed separately in Website Content → Sponsor profiles.</p>
              </section>

              <section>
                <div className="flex items-center gap-2"><MessageSquareText size={14} className="text-[var(--accent)]" /><h3 className="text-xs font-semibold">Communication history</h3></div>
                <form onSubmit={addCommunication} className="mt-3 space-y-3 border border-[var(--line)] p-3">
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
                    <label className="text-[10px] font-semibold">Record type
                      <select value={communicationType} onChange={(event) => {
                        const nextType = event.currentTarget.value as typeof communicationType;
                        setCommunicationType(nextType);
                        setCommunicationDirection(nextType === "internal_note" ? "internal" : "outbound");
                      }} className="mt-1 h-9 w-full border border-[var(--line)] bg-[var(--background)] px-2 text-xs">
                        <option value="internal_note">Internal note</option><option value="email">Email applicant</option><option value="call">Call</option><option value="meeting">Meeting</option>
                      </select>
                    </label>
                    {communicationType !== "internal_note" ? <label className="text-[10px] font-semibold">Direction
                      <select value={communicationDirection} onChange={(event) => setCommunicationDirection(event.currentTarget.value as typeof communicationDirection)} className="mt-1 h-9 w-full border border-[var(--line)] bg-[var(--background)] px-2 text-xs">
                        <option value="outbound">Outbound</option><option value="inbound">Inbound</option>
                      </select>
                    </label> : null}
                  </div>
                  {communicationType === "email" ? <label className="block text-[10px] font-semibold">Subject<input name="subject" required maxLength={240} className="mt-1 h-9 w-full border border-[var(--line)] bg-[var(--background)] px-2 text-xs" /></label> : null}
                  <label className="block text-[10px] font-semibold">Details / message<textarea name="body" required maxLength={10000} rows={3} className="mt-1 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-2 py-2 text-xs leading-5" /></label>
                  <button disabled={busy} className="inline-flex min-h-9 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold disabled:opacity-50"><Mail size={13} />{communicationType === "email" ? "Send and record" : "Record communication"}</button>
                </form>

                <div className="mt-4 divide-y divide-[var(--line)]">
                  {communications.length ? communications.map((communication) => (
                    <article key={communication.id} className="py-3 first:pt-0">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-semibold">{communication.communication_type.replaceAll("_", " ")} · {communication.direction}</p><time className="text-[9px] text-[var(--muted)]">{dateLabel(communication.created_at)}</time></div>
                      {communication.subject ? <p className="mt-1 text-xs font-medium">{communication.subject}</p> : null}
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{communication.body}</p>
                      {communication.delivery_status !== "not_applicable" ? <p className="mt-1 text-[9px] text-[var(--muted)]">Email delivery: {communication.delivery_status.replaceAll("_", " ")}</p> : null}
                    </article>
                  )) : <p className="py-4 text-xs text-[var(--muted)]">No communications recorded yet.</p>}
                </div>
              </section>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Detail({ label, value, href, external = false }: { label: string; value: string; href?: string; external?: boolean }) {
  return <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">{label}</p>{href ? <a href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className="mt-1 block break-words text-xs font-medium hover:text-[var(--accent)]">{value}{external ? <ExternalLink size={11} className="ml-1 inline" /> : null}</a> : <p className="mt-1 break-words text-xs font-medium">{value}</p>}</div>;
}
