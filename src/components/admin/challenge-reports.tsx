"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Flag, LoaderCircle, Search, ShieldAlert, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type ReportItem = {
  id: string;
  challenge_id: string;
  reporter_id: string;
  report_target: "challenge" | "creator";
  reason_category: string;
  reason: string;
  status: string;
  created_at: string;
  challenge: { title: string; creator_id: string } | null;
  reporter: { username: string | null; full_name: string | null } | null;
  creator: { username: string | null; full_name: string | null } | null;
};

type HistoryItem = {
  id: string;
  challenge_id: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  actor: { full_name: string | null; username: string | null } | null;
  challenge: { title: string } | null;
};

export function ChallengeReports({ reports, history, query, status }: { reports: ReportItem[]; history: HistoryItem[]; query: string; status: string }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleReports = reports.filter((report) => {
    if (!normalizedQuery) return true;
    const text = [report.challenge?.title, report.reason, report.reason_category, report.reporter?.username, report.reporter?.full_name, report.creator?.username, report.creator?.full_name].join(" ").toLocaleLowerCase();
    return text.includes(normalizedQuery);
  });

  async function review(report: ReportItem, outcome: "reviewed" | "dismissed", cancel = false) {
    if (pendingId) return;
    if (cancel && !window.confirm(`Cancel “${report.challenge?.title ?? "this challenge"}” and notify participants?`)) return;
    setPendingId(report.id);
    setError("");
    setNotice("");
    const { error: reviewError } = await supabase.rpc("review_challenge_report", {
      target_report_id: report.id,
      new_status: outcome,
      cancel_reported_challenge: cancel,
    });
    setPendingId("");
    if (reviewError) {
      setError(reviewError.message);
      return;
    }
    setNotice(cancel ? "Report reviewed and challenge cancelled." : outcome === "dismissed" ? "Report dismissed." : "Report marked reviewed.");
    router.refresh();
  }

  return <section className="mx-auto w-full max-w-6xl">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
      <div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Platform safety</p><h1 className="mt-1 text-2xl font-semibold">Challenge reports</h1><p className="mt-1 text-xs text-[var(--muted)]">Review challenge and creator reports. Actions are permission-checked in the database.</p></div>
      <Link href="/admin" className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[10px] font-semibold">Admin overview <ExternalLink size={12} /></Link>
    </header>
    <nav aria-label="Challenge moderation views" className="flex gap-2 border-b border-[var(--line)] py-3"><Link href="/admin/challenges?view=challenges" className="border border-[var(--line)] px-3 py-2 text-[10px] font-semibold">Challenges</Link><Link href="/admin/challenges?view=reports" aria-current="page" className="border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[10px] font-semibold text-[var(--accent)]">Reports</Link></nav>
    <form action="/admin/challenges" method="get" className="grid gap-2 border-b border-[var(--line)] py-4 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
      <label className="relative"><span className="sr-only">Search reports</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input name="q" defaultValue={query} placeholder="Challenge, reporter, or reason" className="min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs" /></label>
      <label><span className="sr-only">Report status</span><select name="status" defaultValue={status} className="min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs"><option value="pending">Pending</option><option value="reviewed">Reviewed</option><option value="dismissed">Dismissed</option><option value="all">All reports</option></select></label>
      <button className="min-h-10 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Apply</button>
    </form>
    {error && <p role="alert" className="mt-4 border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-700">{error}</p>}
    {notice && <p role="status" className="mt-4 border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-700">{notice}</p>}
    {visibleReports.length ? <div className="divide-y divide-[var(--line)]">
      {visibleReports.map((report) => <article key={report.id} className="grid gap-4 py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 text-[9px] font-semibold uppercase text-[var(--accent)]"><Flag size={11} />{report.report_target} report</span><span className="border border-[var(--line)] px-2 py-0.5 text-[8px] uppercase">{report.status}</span><span className="text-[9px] text-[var(--muted)]">{report.reason_category.replaceAll("_", " ")}</span></div>
          <h2 className="mt-2 text-sm font-semibold">{report.challenge?.title ?? "Unavailable challenge"}</h2>
          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{report.reason}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[9px] text-[var(--muted)]"><span>Reporter: {report.reporter?.full_name || report.reporter?.username || report.reporter_id.slice(0, 8)}</span><span>Creator: {report.creator?.full_name || report.creator?.username || report.challenge?.creator_id.slice(0, 8) || "Unavailable"}</span><time dateTime={report.created_at}>{new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(report.created_at))}</time></div>
          <Link href={`/gaming/challenges/${report.challenge_id}`} className="mt-2 inline-flex items-center gap-1 text-[9px] font-semibold text-[var(--accent)]">Open challenge <ExternalLink size={10} /></Link>
        </div>
        {report.status === "pending" && <div className="flex flex-wrap gap-2 lg:justify-end">
          <button type="button" disabled={Boolean(pendingId)} onClick={() => void review(report, "reviewed")} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[9px] font-semibold disabled:opacity-50">{pendingId === report.id ? <LoaderCircle size={12} className="animate-spin" /> : <Check size={12} />}Mark reviewed</button>
          <button type="button" disabled={Boolean(pendingId)} onClick={() => void review(report, "dismissed")} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[9px] font-semibold disabled:opacity-50"><X size={12} />Dismiss</button>
          <button type="button" disabled={Boolean(pendingId)} onClick={() => void review(report, "reviewed", true)} className="inline-flex min-h-9 items-center gap-1.5 border border-rose-500/30 px-3 text-[9px] font-semibold text-rose-700 disabled:opacity-50"><ShieldAlert size={12} />Cancel challenge</button>
        </div>}
      </article>)}
    </div> : <div className="grid min-h-40 place-items-center border-b border-[var(--line)] text-center"><div><p className="text-sm font-semibold">No matching reports</p><p className="mt-1 text-[10px] text-[var(--muted)]">Reports appear here when community members submit them.</p></div></div>}
    <section className="mt-8" aria-labelledby="moderation-history-title"><div className="border-b border-[var(--line)] pb-3"><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Audit trail</p><h2 id="moderation-history-title" className="mt-1 text-sm font-semibold">Moderation history</h2></div>{history.length ? <ul className="divide-y divide-[var(--line)]">{history.map((item) => <li key={item.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><p className="text-[10px]"><span className="font-semibold">{item.action.replaceAll("_", " ")}</span> · {item.challenge?.title ?? "Unavailable challenge"}{typeof item.details.report_id === "string" && <span className="text-[var(--muted)]"> · report reviewed</span>}</p><p className="text-[9px] text-[var(--muted)]">{item.actor?.full_name || item.actor?.username || "Administrator"} · {new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(item.created_at))}</p></li>)}</ul> : <p className="py-4 text-[10px] text-[var(--muted)]">No moderation actions recorded yet.</p>}</section>
  </section>;
}