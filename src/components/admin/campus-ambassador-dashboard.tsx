"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownToLine, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, LoaderCircle, Mail, Megaphone, MessageSquareText, Plus, Search, ShieldCheck, UsersRound, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CAMPUS_AMBASSADOR_STATUSES, CAMPUS_AMBASSADOR_STATUS_LABELS, type CampusAmbassadorStatus } from "@/lib/campus-ambassador/types";

const PAGE_SIZE = 20;

type Application = {
  id: string;
  application_reference: string;
  applicant_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  institution: string;
  department: string;
  study_level: string;
  district: string;
  city: string;
  motivation: string;
  experience: string;
  skills: string[];
  areas_of_interest: string[];
  expected_contribution: string;
  availability: string;
  cv_path: string | null;
  status: CampusAmbassadorStatus;
  admin_notes: string;
  assigned_reviewer: string | null;
  assigned_institution: string;
  assigned_region: string;
  created_at: string;
};

type Ambassador = {
  id: string;
  application_id: string | null;
  user_id: string | null;
  email: string | null;
  full_name: string;
  institution: string;
  district: string;
  city: string;
  assigned_region: string;
  status: "active" | "suspended" | "paused" | "alumni";
};

type Reviewer = { id: string; name: string; username: string };
type Communication = { id: string; communication_type: string; subject: string; body: string; delivery_status: string; created_at: string };
type Announcement = { id: string; title: string; body: string; is_published: boolean; published_at: string | null; created_at: string };
type View = "applications" | "ambassadors" | "announcements";

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(date));
}

function FieldDetail({ label, value, href }: { label: string; value: string; href?: string }) {
  return <div className="min-w-0"><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p>{href && value ? <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-xs text-[var(--accent)] hover:underline">{value}{href.startsWith("http") ? <ExternalLink size={11} /> : null}</a> : <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5">{value || "Not provided"}</p>}</div>;
}

export function CampusAmbassadorAdminDashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>("applications");
  const [applications, setApplications] = useState<Application[]>([]);
  const [ambassadors, setAmbassadors] = useState<Ambassador[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [count, setCount] = useState(0);
  const [selected, setSelected] = useState<Application | null>(null);
  const [selectedAmbassador, setSelectedAmbassador] = useState<Ambassador | null>(null);
  const [search, setSearch] = useState("");
  const [institutionFilter, setInstitutionFilter] = useState("");
  const [districtFilter, setDistrictFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const [reviewStatus, setReviewStatus] = useState<CampusAmbassadorStatus>("Submitted");
  const [notes, setNotes] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [assignedInstitution, setAssignedInstitution] = useState("");
  const [assignedRegion, setAssignedRegion] = useState("");
  const [communicationType, setCommunicationType] = useState<"email" | "call" | "meeting" | "internal_note">("internal_note");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [recordKind, setRecordKind] = useState<"task" | "activity" | "achievement">("task");

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError("");
    let query = supabase.from("campus_ambassador_applications")
      .select("id,application_reference,applicant_id,full_name,email,phone,institution,department,study_level,district,city,motivation,experience,skills,areas_of_interest,expected_contribution,availability,cv_path,status,admin_notes,assigned_reviewer,assigned_institution,assigned_region,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    const safeSearch = search.trim().replace(/[%_*(),]/g, " ");
    if (safeSearch) query = query.or(`full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,institution.ilike.%${safeSearch}%,application_reference.ilike.%${safeSearch}%`);
    if (institutionFilter.trim()) query = query.ilike("institution", `%${institutionFilter.trim()}%`);
    if (districtFilter.trim()) query = query.ilike("district", `%${districtFilter.trim()}%`);
    if (statusFilter) query = query.eq("status", statusFilter);
    const { data, count: resultCount, error: loadError } = await query;
    if (loadError) {
      setApplications([]);
      setCount(0);
      setError("Could not load campus ambassador applications. Apply the latest Supabase migration and try again.");
    } else {
      setApplications((data ?? []) as Application[]);
      setCount(resultCount ?? 0);
    }
    setLoading(false);
  }, [districtFilter, institutionFilter, page, search, statusFilter, supabase]);

  const loadAmbassadors = useCallback(async () => {
    const [{ data, error: loadError }, { data: accessRows, error: accessError }] = await Promise.all([
      supabase.from("campus_ambassadors")
        .select("id,application_id,user_id,full_name,institution,district,city,assigned_region,status")
        .order("created_at", { ascending: false }).limit(500),
      supabase.from("campus_ambassador_access").select("ambassador_id,email"),
    ]);
    if (loadError || accessError) setError("Could not load ambassador profiles. Apply the latest Supabase migration and try again.");
    else {
      const emails = new Map((accessRows ?? []).map((row) => [row.ambassador_id, row.email]));
      setAmbassadors((data ?? []).map((row) => ({ ...row, email: emails.get(row.id) ?? null })) as Ambassador[]);
    }
  }, [supabase]);

  const loadAnnouncements = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("campus_ambassador_announcements")
      .select("id,title,body,is_published,published_at,created_at").order("created_at", { ascending: false }).limit(100);
    if (loadError) setError("Could not load program announcements.");
    else setAnnouncements((data ?? []) as Announcement[]);
  }, [supabase]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadApplications(); }, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [loadApplications, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void Promise.all([loadAmbassadors(), loadAnnouncements()]);
      void fetch("/api/admin/campus-ambassadors/reviewers").then(async (response) => {
      const result = await response.json() as { reviewers?: Reviewer[]; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load reviewers.");
      setReviewers(result.reviewers ?? []);
      }).catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not load reviewers."));
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAmbassadors, loadAnnouncements]);

  const openApplication = async (application: Application) => {
    setSelected(application);
    setReviewStatus(application.status);
    setNotes(application.admin_notes);
    setReviewer(application.assigned_reviewer ?? "");
    setAssignedInstitution(application.assigned_institution || application.institution);
    setAssignedRegion(application.assigned_region);
    setNotice("");
    setError("");
    const { data, error: communicationError } = await supabase.from("campus_ambassador_communications")
      .select("id,communication_type,subject,body,delivery_status,created_at")
      .eq("application_id", application.id).order("created_at", { ascending: false });
    if (communicationError) setCommunications([]);
    else setCommunications((data ?? []) as Communication[]);
  };

  const saveReview = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/campus-ambassadors/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: reviewStatus, admin_notes: notes, assigned_reviewer: reviewer || null, assigned_institution: assignedInstitution, assigned_region: assignedRegion }),
      });
      const result = await response.json() as { error?: string; emailStatus?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save this review.");
      setNotice(result.emailStatus === "sent" ? "Review saved and applicant notified." : result.emailStatus === "not_configured" ? "Review saved. Email is not configured." : "Review saved.");
      await Promise.all([loadApplications(), loadAmbassadors()]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this review.");
    } finally { setBusy(false); }
  };

  const recordCommunication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/campus-ambassadors/${selected.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ communication_type: communicationType, subject: String(formData.get("subject") ?? ""), body: String(formData.get("body") ?? "") }),
      });
      const result = await response.json() as { error?: string; warning?: string | null };
      if (!response.ok) throw new Error(result.error ?? "Could not record this communication.");
      setNotice(result.warning ?? "Communication recorded.");
      form.reset();
      await openApplication(selected);
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : "Could not record this communication.");
    } finally { setBusy(false); }
  };

  const updateAmbassador = async (ambassador: Ambassador, changes: Record<string, string>) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/campus-ambassadors/members/${ambassador.id}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(changes),
      });
      const result = await response.json() as { error?: string; warning?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save ambassador changes.");
      setNotice(result.warning ?? "Ambassador profile updated.");
      setSelectedAmbassador((current) => current?.id === ambassador.id ? { ...current, ...changes } as Ambassador : current);
      await loadAmbassadors();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not save ambassador changes.");
    } finally { setBusy(false); }
  };

  const createMemberRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedAmbassador) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload: Record<string, string> = { kind: recordKind, title: String(formData.get("title") ?? "") };
    if (recordKind === "task") {
      payload.description = String(formData.get("description") ?? "");
      payload.due_date = String(formData.get("due_date") ?? "");
    } else if (recordKind === "activity") {
      payload.activity_type = String(formData.get("activity_type") ?? "other");
      payload.details = String(formData.get("description") ?? "");
      payload.activity_date = String(formData.get("activity_date") ?? "");
    } else {
      payload.description = String(formData.get("description") ?? "");
      payload.awarded_at = String(formData.get("awarded_at") ?? "");
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/campus-ambassadors/members/${selectedAmbassador.id}/records`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save this record.");
      setNotice(`${recordKind[0].toUpperCase()}${recordKind.slice(1)} added to the ambassador profile.`);
      form.reset();
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : "Could not save this record.");
    } finally { setBusy(false); }
  };

  const saveAnnouncement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error: saveError } = await supabase.from("campus_ambassador_announcements").insert({ title: announcementTitle.trim(), body: announcementBody.trim(), is_published: false });
    if (saveError) setError("Could not save this announcement.");
    else {
      setAnnouncementTitle("");
      setAnnouncementBody("");
      setNotice("Draft announcement saved.");
      await loadAnnouncements();
    }
    setBusy(false);
  };

  const toggleAnnouncement = async (announcement: Announcement) => {
    setBusy(true);
    const isPublished = !announcement.is_published;
    const { error: updateError } = await supabase.from("campus_ambassador_announcements")
      .update({ is_published: isPublished, published_at: isPublished ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
      .eq("id", announcement.id);
    if (updateError) setError("Could not update this announcement.");
    else { setNotice(isPublished ? "Announcement published to active ambassadors." : "Announcement unpublished."); await loadAnnouncements(); }
    setBusy(false);
  };

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const tabs: Array<{ id: View; label: string; icon: typeof UsersRound }> = [
    { id: "applications", label: "Applications", icon: UsersRound },
    { id: "ambassadors", label: "Ambassadors", icon: ShieldCheck },
    { id: "announcements", label: "Announcements", icon: Megaphone },
  ];

  return <div className="space-y-6">
    <header className="flex flex-col gap-3 border-b border-[var(--line)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Super Admin · Student network</p><h1 className="mt-1 font-serif text-3xl font-normal">Campus ambassadors</h1><p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Review applications, manage selected ambassadors, and coordinate approved program activity.</p></div>
      <div className="border-l-2 border-[var(--accent)] pl-3 text-xs"><span className="font-semibold">{view === "applications" ? count : view === "ambassadors" ? ambassadors.length : announcements.length}</span><span className="ml-1 text-[var(--muted)]">{view === "applications" ? "matching applications" : view === "ambassadors" ? "ambassador profiles" : "announcements"}</span></div>
    </header>

    {notice ? <p role="status" className="border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p> : null}
    {error ? <p role="alert" className="border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}

    <nav className="flex overflow-x-auto border-b border-[var(--line)]" aria-label="Campus ambassador management views">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => { setView(id); setNotice(""); setError(""); }} aria-current={view === id ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-xs font-semibold ${view === id ? "border-[var(--accent)] text-[var(--foreground)]" : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]"}`}><Icon size={14} />{label}</button>)}
    </nav>

    {view === "applications" ? <>
      <section aria-label="Filter campus ambassador applications" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2 lg:col-span-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={search} onChange={(event) => { setSearch(event.currentTarget.value); setPage(0); }} placeholder="Search name, email, institution, ID" className="h-10 w-full border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" /></label>
        <input aria-label="Filter by institution" value={institutionFilter} onChange={(event) => { setInstitutionFilter(event.currentTarget.value); setPage(0); }} placeholder="Institution" className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
        <input aria-label="Filter by district" value={districtFilter} onChange={(event) => { setDistrictFilter(event.currentTarget.value); setPage(0); }} placeholder="District" className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]" />
        <select aria-label="Filter by application status" value={statusFilter} onChange={(event) => { setStatusFilter(event.currentTarget.value); setPage(0); }} className="h-10 border border-[var(--line)] bg-[var(--background)] px-3 text-xs"><option value="">All statuses</option>{CAMPUS_AMBASSADOR_STATUSES.map((status) => <option key={status} value={status}>{CAMPUS_AMBASSADOR_STATUS_LABELS[status]}</option>)}</select>
      </section>
      <section className="border-y border-[var(--line)]" aria-label="Campus ambassador application results">
        {loading ? <div className="flex min-h-40 items-center justify-center gap-2 text-xs text-[var(--muted)]"><LoaderCircle size={15} className="animate-spin" /> Loading applications</div>
          : applications.length ? <div className="divide-y divide-[var(--line)]">{applications.map((application) => <button key={application.id} type="button" onClick={() => void openApplication(application)} className="grid w-full gap-3 px-3 py-4 text-left transition hover:bg-[var(--surface)] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_120px_120px] sm:items-center sm:px-4">
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{application.full_name}</span><span className="mt-1 block truncate text-[10px] text-[var(--muted)]">{application.email} · {application.application_reference}</span></span>
            <span className="text-xs text-[var(--muted)]">{application.institution}<span className="mt-1 block text-[10px]">{application.district} · {application.study_level}</span></span>
            <span className="text-[10px] text-[var(--muted)]">{dateLabel(application.created_at)}</span>
            <span className="justify-self-start border border-[var(--line)] px-2 py-1 text-[10px] font-semibold">{application.status}</span>
          </button>)}</div>
          : <div className="py-16 text-center"><UsersRound size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 font-serif text-xl">No applications found</h2><p className="mt-1 text-xs text-[var(--muted)]">Try changing or clearing the filters.</p></div>}
      </section>
      <footer className="flex items-center justify-between text-[10px] text-[var(--muted)]"><span>Showing {count ? page * PAGE_SIZE + 1 : 0}–{Math.min(count, (page + 1) * PAGE_SIZE)} of {count}</span><div className="flex gap-1"><button type="button" disabled={page === 0 || loading} onClick={() => setPage((value) => value - 1)} aria-label="Previous page" className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronLeft size={15} /></button><span className="flex min-w-12 items-center justify-center">{page + 1} / {totalPages}</span><button type="button" disabled={(page + 1) * PAGE_SIZE >= count || loading} onClick={() => setPage((value) => value + 1)} aria-label="Next page" className="grid size-8 place-items-center border border-[var(--line)] disabled:opacity-40"><ChevronRight size={15} /></button></div></footer>
    </> : null}

    {view === "ambassadors" ? <section className="border-y border-[var(--line)]" aria-label="Ambassador profiles">
      {ambassadors.length ? <div className="divide-y divide-[var(--line)]">{ambassadors.map((ambassador) => <button key={ambassador.id} type="button" onClick={() => { setSelectedAmbassador(ambassador); setNotice(""); setError(""); }} className="grid w-full gap-3 px-3 py-4 text-left hover:bg-[var(--surface)] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)_100px] sm:items-center sm:px-4"><span className="min-w-0"><span className="block truncate text-sm font-semibold">{ambassador.full_name}</span><span className="mt-1 block truncate text-[10px] text-[var(--muted)]">{ambassador.email || "No email linked"}</span></span><span className="text-xs text-[var(--muted)]">{ambassador.institution}<span className="mt-1 block text-[10px]">{ambassador.district} · {ambassador.city}</span></span><span className="text-xs text-[var(--muted)]">{ambassador.assigned_region || "Region not assigned"}</span><span className="justify-self-start border border-[var(--line)] px-2 py-1 text-[10px] font-semibold capitalize">{ambassador.status}</span></button>)}</div>
        : <div className="py-16 text-center"><ShieldCheck size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 font-serif text-xl">No ambassador profiles yet</h2><p className="mt-1 text-xs text-[var(--muted)]">Profiles are created only after an administrator selects an applicant.</p></div>}
    </section> : null}

    {view === "announcements" ? <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
      <form onSubmit={saveAnnouncement} className="h-fit space-y-3 border border-[var(--line)] p-4">
        <h2 className="text-sm font-semibold">New announcement</h2>
        <label className="block text-[10px] font-semibold">Title<input required value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.currentTarget.value)} maxLength={180} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label>
        <label className="block text-[10px] font-semibold">Message<textarea required value={announcementBody} onChange={(event) => setAnnouncementBody(event.currentTarget.value)} maxLength={10000} rows={6} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs leading-5" /></label>
        <button disabled={busy} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-50"><Plus size={14} /> Save draft</button>
      </form>
      <section className="divide-y divide-[var(--line)] border-y border-[var(--line)]" aria-label="Official ambassador announcements">
        {announcements.length ? announcements.map((announcement) => <article key={announcement.id} className="py-4 first:pt-0"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-sm font-semibold">{announcement.title}</h3><p className="mt-1 text-[9px] text-[var(--muted)]">{announcement.is_published ? `Published ${announcement.published_at ? dateLabel(announcement.published_at) : ""}` : "Draft"}</p></div><button type="button" disabled={busy} onClick={() => void toggleAnnouncement(announcement)} className="min-h-9 border border-[var(--line)] px-3 text-[10px] font-semibold disabled:opacity-50">{announcement.is_published ? "Unpublish" : "Publish to ambassadors"}</button></div><p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{announcement.body}</p></article>) : <div className="py-12 text-center"><Megaphone size={20} className="mx-auto text-[var(--muted)]" /><p className="mt-3 text-xs text-[var(--muted)]">No announcements yet.</p></div>}
      </section>
    </div> : null}

    {selected ? <div className="fixed inset-0 z-[100] flex justify-end bg-black/55" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setSelected(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="campus-application-title" className="flex h-full w-full max-w-4xl flex-col overflow-y-auto border-l border-[var(--line)] bg-[var(--background)] shadow-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-[var(--line)] bg-[var(--background)] px-5 py-4 sm:px-7"><div><p className="font-mono text-[10px] text-[var(--accent)]">{selected.application_reference}</p><h2 id="campus-application-title" className="mt-1 font-serif text-2xl">{selected.full_name}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Received {dateLabel(selected.created_at)}</p></div><button type="button" onClick={() => setSelected(null)} aria-label="Close application" className="grid size-9 place-items-center border border-[var(--line)]"><X size={15} /></button></header>
        <div className="space-y-7 px-5 py-5 sm:px-7">
          <section className="grid gap-4 border-b border-[var(--line)] pb-5 sm:grid-cols-2"><FieldDetail label="Email" value={selected.email} href={`mailto:${selected.email}`} /><FieldDetail label="Phone" value={selected.phone} href={`tel:${selected.phone}`} /><FieldDetail label="Institution" value={selected.institution} /><FieldDetail label="Department / group" value={selected.department} /><FieldDetail label="Study level" value={selected.study_level} /><FieldDetail label="Location" value={`${selected.city}, ${selected.district}`} /><FieldDetail label="Skills" value={selected.skills?.join(", ") || "Not provided"} /><FieldDetail label="Areas of interest" value={selected.areas_of_interest?.join(", ") || "Not provided"} /><FieldDetail label="Availability" value={selected.availability} /><FieldDetail label="Applicant account" value={selected.applicant_id ? "Linked to verified account" : "Not linked to an Eventify account"} /></section>
          <section className="space-y-4"><FieldDetail label="Why Eventify" value={selected.motivation} /><FieldDetail label="Leadership experience" value={selected.experience} /><FieldDetail label="Expected contribution" value={selected.expected_contribution} /></section>
          {selected.cv_path ? <a href={`/api/admin/campus-ambassadors/${selected.id}/cv`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)]"><ArrowDownToLine size={14} /> Download private CV <ExternalLink size={12} /></a> : <p className="text-xs text-[var(--muted)]">No CV or portfolio attached.</p>}

          <section className="border-y border-[var(--line)] py-5">
            <h3 className="text-xs font-semibold">Review and assignment</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-[10px] font-semibold">Application status<select value={reviewStatus} onChange={(event) => setReviewStatus(event.currentTarget.value as CampusAmbassadorStatus)} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs">{CAMPUS_AMBASSADOR_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
              <label className="text-[10px] font-semibold">Assigned reviewer<select value={reviewer} onChange={(event) => setReviewer(event.currentTarget.value)} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs"><option value="">Unassigned</option>{reviewers.map((item) => <option key={item.id} value={item.id}>{item.name} (@{item.username})</option>)}</select></label>
              <label className="text-[10px] font-semibold">Assigned institution<input value={assignedInstitution} onChange={(event) => setAssignedInstitution(event.currentTarget.value)} maxLength={180} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label>
              <label className="text-[10px] font-semibold">Assigned region<input value={assignedRegion} onChange={(event) => setAssignedRegion(event.currentTarget.value)} maxLength={120} placeholder="e.g. Chattogram region" className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label>
              <label className="text-[10px] font-semibold sm:col-span-2">Internal reviewer notes<textarea value={notes} onChange={(event) => setNotes(event.currentTarget.value)} maxLength={5000} rows={4} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs leading-5" /></label>
            </div>
            <button type="button" disabled={busy} onClick={() => void saveReview()} className="mt-3 min-h-10 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving" : "Save review"}</button>
            <p className="mt-2 text-[10px] leading-5 text-[var(--muted)]">Selecting an applicant is the only action that activates an ambassador profile. Status changes can trigger email only when the email provider is configured.</p>
          </section>

          <section><div className="flex items-center gap-2"><MessageSquareText size={14} className="text-[var(--accent)]" /><h3 className="text-xs font-semibold">Communication history</h3></div>
            <form onSubmit={recordCommunication} className="mt-3 space-y-3 border border-[var(--line)] p-3"><div className="grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-semibold">Record type<select value={communicationType} onChange={(event) => setCommunicationType(event.currentTarget.value as typeof communicationType)} className="mt-1 h-9 w-full border border-[var(--line)] bg-[var(--background)] px-2 text-xs"><option value="internal_note">Internal note</option><option value="email">Email applicant</option><option value="call">Call</option><option value="meeting">Meeting</option></select></label>{communicationType === "email" ? <label className="text-[10px] font-semibold">Email subject<input name="subject" required maxLength={240} className="mt-1 h-9 w-full border border-[var(--line)] bg-[var(--background)] px-2 text-xs" /></label> : null}</div><label className="block text-[10px] font-semibold">Details / message<textarea name="body" required maxLength={10000} rows={3} className="mt-1 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-2 py-2 text-xs leading-5" /></label><button disabled={busy} className="inline-flex min-h-9 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold disabled:opacity-50"><Mail size={13} />{communicationType === "email" ? "Send and record" : "Record communication"}</button></form>
            <div className="mt-4 divide-y divide-[var(--line)]">{communications.map((item) => <article key={item.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-semibold">{item.communication_type.replaceAll("_", " ")} · {item.delivery_status}</p><time className="text-[9px] text-[var(--muted)]">{dateLabel(item.created_at)}</time></div>{item.subject ? <p className="mt-1 text-xs font-medium">{item.subject}</p> : null}<p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{item.body}</p></article>)}</div>
          </section>
        </div>
      </section>
    </div> : null}

    {selectedAmbassador ? <div className="fixed inset-0 z-[100] flex justify-end bg-black/55" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setSelectedAmbassador(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="ambassador-profile-title" className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[var(--line)] bg-[var(--background)] shadow-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between border-b border-[var(--line)] bg-[var(--background)] px-5 py-4"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Ambassador profile</p><h2 id="ambassador-profile-title" className="mt-1 font-serif text-2xl">{selectedAmbassador.full_name}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{selectedAmbassador.email || "No linked email"}</p></div><button type="button" onClick={() => setSelectedAmbassador(null)} aria-label="Close ambassador profile" className="grid size-9 place-items-center border border-[var(--line)]"><X size={15} /></button></header>
        <div className="space-y-6 px-5 py-5">
          <div className="grid gap-3 sm:grid-cols-2"><FieldDetail label="District" value={selectedAmbassador.district} /><FieldDetail label="City" value={selectedAmbassador.city} /><FieldDetail label="Institution" value={selectedAmbassador.institution} /><FieldDetail label="Region" value={selectedAmbassador.assigned_region} /></div>
          <section className="border-y border-[var(--line)] py-4"><h3 className="text-xs font-semibold">Account and assignments</h3><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-semibold">Account status<select value={selectedAmbassador.status} onChange={(event) => void updateAmbassador(selectedAmbassador, { status: event.currentTarget.value })} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs">{["active", "suspended", "paused", "alumni"].map((status) => <option key={status} value={status}>{status}</option>)}</select></label><p className="self-end text-[10px] leading-5 text-[var(--muted)]">Suspended ambassadors cannot access the program dashboard or member records.</p><label className="text-[10px] font-semibold">Institution<input key={selectedAmbassador.institution} id="member-institution" defaultValue={selectedAmbassador.institution} maxLength={180} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label><label className="text-[10px] font-semibold">Region<input key={selectedAmbassador.assigned_region} id="member-region" defaultValue={selectedAmbassador.assigned_region} maxLength={120} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label><button type="button" disabled={busy} onClick={() => { const institution = document.getElementById("member-institution") as HTMLInputElement | null; const region = document.getElementById("member-region") as HTMLInputElement | null; void updateAmbassador(selectedAmbassador, { institution: institution?.value ?? selectedAmbassador.institution, assigned_region: region?.value ?? selectedAmbassador.assigned_region }); }} className="min-h-9 justify-self-start border border-[var(--line)] px-3 text-xs font-semibold disabled:opacity-50">Save assignments</button></div></section>
          <form onSubmit={createMemberRecord} className="space-y-3 border border-[var(--line)] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xs font-semibold">Add to ambassador dashboard</h3><select value={recordKind} onChange={(event) => setRecordKind(event.currentTarget.value as typeof recordKind)} className="h-9 border border-[var(--line)] bg-[var(--background)] px-2 text-xs"><option value="task">Task</option><option value="activity">Activity</option><option value="achievement">Achievement record</option></select></div><label className="block text-[10px] font-semibold">Title<input name="title" required minLength={2} maxLength={180} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label>
            {recordKind === "activity" ? <label className="block text-[10px] font-semibold">Activity type<select name="activity_type" className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs">{["outreach", "event", "community", "task", "other"].map((item) => <option key={item} value={item}>{item}</option>)}</select></label> : null}
            {recordKind === "task" ? <label className="block text-[10px] font-semibold">Due date<input name="due_date" type="date" className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label> : null}
            {recordKind === "activity" ? <label className="block text-[10px] font-semibold">Activity date<input name="activity_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label> : null}
            {recordKind === "achievement" ? <label className="block text-[10px] font-semibold">Awarded date<input name="awarded_at" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="mt-1 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs" /></label> : null}
            <label className="block text-[10px] font-semibold">Details<textarea name="description" maxLength={5000} rows={3} className="mt-1 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs leading-5" /></label><button disabled={busy} className="min-h-9 border border-[var(--line)] px-3 text-xs font-semibold disabled:opacity-50">Add {recordKind}</button>
          </form>
          <p className="flex items-start gap-2 text-[10px] leading-5 text-[var(--muted)]"><CalendarDays size={13} className="mt-0.5 shrink-0" />Achievement entries are internal records and do not imply a certificate or benefit unless Eventify has separately approved one.</p>
        </div>
      </section>
    </div> : null}
  </div>;
}