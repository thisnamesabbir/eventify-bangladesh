"use client";

import Link from "next/link";
import { Award, BadgeCheck, Download, FileBadge2, LoaderCircle, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

type Certificate = {
  id: string;
  certificate_code: string;
  recipient_name: string;
  title: string;
  description: string;
  issued_at: string;
  event: { title: string; slug: string; starts_at: string } | null;
};

type EventOption = { id: string; title: string; starts_at: string };

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(value));
}

async function downloadCertificate(certificate: Certificate) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  pdf.setFillColor(250, 248, 255);
  pdf.rect(0, 0, width, height, "F");
  pdf.setDrawColor(152, 98, 245);
  pdf.setLineWidth(1.2);
  pdf.roundedRect(12, 12, width - 24, height - 24, 4, 4);
  pdf.setTextColor(125, 77, 210);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.text("EVENTIFY", width / 2, 39, { align: "center" });
  pdf.setTextColor(32, 29, 40);
  pdf.setFontSize(30);
  pdf.text("Certificate of Achievement", width / 2, 62, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(13);
  pdf.text("This certificate is proudly presented to", width / 2, 82, { align: "center" });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(25);
  pdf.text(certificate.recipient_name, width / 2, 101, { align: "center", maxWidth: width - 50 });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(12);
  const lines = pdf.splitTextToSize(certificate.description, width - 70);
  pdf.text(lines, width / 2, 117, { align: "center", maxWidth: width - 70 });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text(certificate.title, width / 2, 145, { align: "center", maxWidth: width - 50 });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(`${certificate.event?.title ?? "Event"} · ${certificate.event ? dateLabel(certificate.event.starts_at) : dateLabel(certificate.issued_at)}`, width / 2, 157, { align: "center", maxWidth: width - 50 });
  pdf.setTextColor(100, 96, 110);
  pdf.setFontSize(8);
  pdf.text(`Certificate ID: ${certificate.certificate_code}`, 19, height - 20);
  pdf.text(`Verify: ${window.location.origin}/certificates/verify/${certificate.certificate_code}`, width - 19, height - 20, { align: "right" });
  pdf.save(`${certificate.certificate_code}.pdf`);
}

export function CertificateWorkspace({ userId }: { userId: string }) {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [selectedEvent, setSelectedEvent] = useState("");
  const [title, setTitle] = useState("Certificate of Participation");
  const [description, setDescription] = useState("In recognition of your participation and contribution.");
  const [awardUsername, setAwardUsername] = useState("");
  const [awardTitle, setAwardTitle] = useState("Competition winner");
  const [awardPlace, setAwardPlace] = useState("1");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setErrorMessage("Connect Supabase to load certificates.");
      return;
    }
    const [{ data: issued, error: issuedError }, { data: organizerRows, error: organizerError }] = await Promise.all([
      supabase.from("event_certificates").select("id,certificate_code,recipient_name,title,description,issued_at,event:events(title,slug,starts_at)").eq("user_id", userId).order("issued_at", { ascending: false }),
      supabase.from("event_organizers").select("event_id").eq("user_id", userId),
    ]);
    if (issuedError || organizerError) {
      setErrorMessage(issuedError?.message ?? organizerError?.message ?? "Could not load certificate data.");
      setLoading(false);
      return;
    }
    setCertificates((issued ?? []).map((certificate) => ({
      ...certificate,
      event: Array.isArray(certificate.event) ? certificate.event[0] ?? null : certificate.event,
    })) as Certificate[]);
    const eventIds = (organizerRows ?? []).map((row) => row.event_id);
    if (eventIds.length) {
      const { data: managedEvents, error } = await supabase.from("events").select("id,title,starts_at").in("id", eventIds).eq("status", "Completed").order("starts_at", { ascending: false });
      if (error) setErrorMessage(error.message);
      setEvents((managedEvents ?? []) as EventOption[]);
    } else {
      setEvents([]);
    }
    setLoading(false);
  }, [supabase, userId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const issueCertificates = async () => {
    if (!supabase || !selectedEvent) return;
    setWorking(true);
    setErrorMessage("");
    setSuccessMessage("");
    const { error: templateError } = await supabase.rpc("issue_event_certificate_template", {
      target_event_id: selectedEvent,
      certificate_title: title,
      certificate_description: description,
    });
    if (templateError) {
      setErrorMessage(templateError.message);
      setWorking(false);
      return;
    }
    const { data, error } = await supabase.rpc("issue_event_certificates", { target_event_id: selectedEvent });
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage(`${Number(data ?? 0)} certificate${Number(data ?? 0) === 1 ? "" : "s"} issued to confirmed participants.`);
      await load();
    }
    setWorking(false);
  };

  const recordAward = async () => {
    if (!supabase || !selectedEvent) return;
    setWorking(true);
    setErrorMessage("");
    setSuccessMessage("");
    const { error } = await supabase.rpc("award_competition_winner", {
      target_event_id: selectedEvent,
      target_username: awardUsername.trim(),
      award_place: Number(awardPlace),
      award_name: awardTitle.trim(),
    });
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage(`Competition award recorded for @${awardUsername.trim()}.`);
      setAwardUsername("");
    }
    setWorking(false);
  };

  return <section className="rise-in mx-auto w-full max-w-5xl">
    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Verifiable credentials</p>
    <h1 className="mt-2 text-3xl font-semibold">Certificates</h1>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Issue certificates to confirmed participants of completed events. Each credential has a unique public verification code.</p>
    {errorMessage && <p role="alert" className="mt-5 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-600">{errorMessage}</p>}
    {successMessage && <p role="status" className="mt-5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-700">{successMessage}</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(260px,0.9fr)]">
      <div className="rounded-2xl border bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2"><Award size={16} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Your certificates</h2></div>
        <p className="mt-1 text-[10px] text-[var(--muted)]">Credentials issued to your account, with public verification.</p>
        <div className="mt-4 space-y-3">
          {loading ? <div className="flex justify-center py-8"><LoaderCircle size={18} className="animate-spin text-[var(--accent)]" /></div>
            : certificates.length ? certificates.map((certificate) => <article key={certificate.id} className="rounded-xl border bg-[var(--background)] p-4"><div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><FileBadge2 size={16} /></span><div className="min-w-0 flex-1"><h3 className="text-xs font-semibold">{certificate.title}</h3><p className="mt-1 truncate text-[10px] text-[var(--muted)]">{certificate.event?.title ?? "Event"} · Issued {dateLabel(certificate.issued_at)}</p><code className="mt-2 block break-all text-[9px] text-[var(--muted)]">{certificate.certificate_code}</code></div></div><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void downloadCertificate(certificate).catch((error: unknown) => setErrorMessage(error instanceof Error ? error.message : "Could not generate the PDF."))} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-strong)] px-3 text-[9px] font-semibold text-white"><Download size={12} /> Download PDF</button><Link href={`/certificates/verify/${certificate.certificate_code}`} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-[9px] font-semibold"><ShieldCheck size={12} /> Verify</Link></div></article>)
              : <div className="rounded-xl border border-dashed px-4 py-10 text-center"><FileBadge2 size={21} className="mx-auto text-[var(--muted)]" /><p className="mt-2 text-xs font-semibold">No certificates yet</p><p className="mt-1 text-[10px] text-[var(--muted)]">Certificates issued to you will appear here.</p></div>}
        </div>
      </div>
      <div className="rounded-2xl border bg-[var(--surface)] p-5"><div className="flex items-center gap-2"><BadgeCheck size={16} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Issue certificates</h2></div><p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">Event organizers can issue certificates for all confirmed participants after the event is marked completed.</p>
        <label className="mt-4 block text-[10px] font-semibold">Completed event<select value={selectedEvent} onChange={(event) => setSelectedEvent(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border bg-[var(--background)] px-3 text-xs"><option value="">Choose an event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}</select></label>
        <label className="mt-3 block text-[10px] font-semibold">Certificate title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} className="mt-1.5 min-h-10 w-full rounded-lg border bg-[var(--background)] px-3 text-xs" /></label>
        <label className="mt-3 block text-[10px] font-semibold">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs leading-5" /></label>
        <button type="button" onClick={() => void issueCertificates()} disabled={!selectedEvent || working || !title.trim() || !description.trim()} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-strong)] px-3 text-xs font-semibold text-white disabled:opacity-50">{working ? <LoaderCircle size={14} className="animate-spin" /> : <Award size={14} />}{working ? "Issuing…" : "Issue to confirmed participants"}</button>
        <div className="mt-5 border-t pt-4"><h3 className="text-xs font-semibold">Record a competition award</h3><p className="mt-1 text-[9px] leading-4 text-[var(--muted)]">Awards are limited to confirmed participants and completed events.</p><label className="mt-3 block text-[10px] font-semibold">Participant username<input value={awardUsername} onChange={(event) => setAwardUsername(event.target.value)} maxLength={24} className="mt-1.5 min-h-9 w-full rounded-lg border bg-[var(--background)] px-3 text-xs" placeholder="student_username" /></label><div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] gap-2"><label className="text-[10px] font-semibold">Award title<input value={awardTitle} onChange={(event) => setAwardTitle(event.target.value)} maxLength={120} className="mt-1.5 min-h-9 w-full rounded-lg border bg-[var(--background)] px-3 text-xs" /></label><label className="text-[10px] font-semibold">Place<input type="number" min={1} max={100} value={awardPlace} onChange={(event) => setAwardPlace(event.target.value)} className="mt-1.5 min-h-9 w-full rounded-lg border bg-[var(--background)] px-3 text-xs" /></label></div><button type="button" onClick={() => void recordAward()} disabled={!selectedEvent || !awardUsername.trim() || !awardTitle.trim() || working} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-[var(--accent)] disabled:opacity-50"><Award size={13} /> Record award</button></div>
        {!events.length && !loading && <p className="mt-2 text-center text-[9px] text-[var(--muted)]">No completed events that you manage were found.</p>}
      </div>
    </div>
  </section>;
}
