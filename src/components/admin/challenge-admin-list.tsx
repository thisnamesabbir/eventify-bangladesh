"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Gamepad2, LoaderCircle, Search, ShieldAlert, UsersRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AdminChallenge = {
  id: string;
  creator_id: string;
  title: string;
  category: string;
  challenge_type: string;
  game_name: string | null;
  status: string;
  effective_status: string;
  starts_at: string;
  entry_count: number;
  max_entries: number;
  creator: { full_name: string | null; username: string | null } | null;
};

export function ChallengeAdminList({ challenges, query, status }: { challenges: AdminChallenge[]; query: string; status: string }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function cancel(challenge: AdminChallenge) {
    if (pendingId || !window.confirm(`Cancel “${challenge.title}” and notify participants?`)) return;
    setPendingId(challenge.id);
    setError("");
    setNotice("");
    const { error: cancelError } = await supabase.rpc("cancel_challenge", { target_challenge_id: challenge.id });
    setPendingId("");
    if (cancelError) {
      setError(cancelError.message);
      return;
    }
    setNotice("Challenge cancelled and participants notified.");
    router.refresh();
  }

  return <section className="mx-auto w-full max-w-6xl">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Platform safety</p><h1 className="mt-1 text-2xl font-semibold">Challenge moderation</h1><p className="mt-1 text-xs text-[var(--muted)]">Search and inspect challenges; cancellation is recorded and sent to participants.</p></div><Link href="/admin/challenges" className="min-h-9 border border-[var(--line)] px-3 py-2 text-[10px] font-semibold">Review reports</Link></header>
    <nav aria-label="Challenge moderation views" className="flex gap-2 border-b border-[var(--line)] py-3"><Link href="/admin/challenges?view=challenges" aria-current="page" className="border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[10px] font-semibold text-[var(--accent)]">Challenges</Link><Link href="/admin/challenges?view=reports" className="border border-[var(--line)] px-3 py-2 text-[10px] font-semibold">Reports</Link></nav>
    <form action="/admin/challenges" method="get" className="grid gap-2 border-b border-[var(--line)] py-4 sm:grid-cols-[minmax(0,1fr)_180px_auto]"><input type="hidden" name="view" value="challenges" /><label className="relative"><span className="sr-only">Search title, description, or game</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input name="q" defaultValue={query} placeholder="Challenge title, details, or game" className="min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] pl-9 pr-3 text-xs" /></label><label><span className="sr-only">Challenge status</span><select name="status" defaultValue={status} className="min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs">{["all", "open", "full", "ongoing", "completed", "cancelled", "draft"].map((value) => <option key={value} value={value}>{value === "all" ? "All statuses" : value}</option>)}</select></label><button className="min-h-10 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Apply</button></form>
    {error && <p role="alert" className="mt-4 border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-700">{error}</p>}{notice && <p role="status" className="mt-4 border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-700">{notice}</p>}
    {challenges.length ? <div className="divide-y divide-[var(--line)]">{challenges.map((challenge) => <article key={challenge.id} className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Gamepad2 size={14} className="text-[var(--accent)]" /><h2 className="truncate text-xs font-semibold">{challenge.title}</h2><span className="border border-[var(--line)] px-2 py-0.5 text-[8px] uppercase">{challenge.effective_status}</span></div><p className="mt-1 text-[9px] text-[var(--muted)]">{challenge.category} · {challenge.challenge_type}{challenge.game_name ? ` · ${challenge.game_name}` : ""} · by {challenge.creator?.full_name || challenge.creator?.username || challenge.creator_id.slice(0, 8)}</p><p className="mt-1 inline-flex items-center gap-1 text-[9px] text-[var(--muted)]"><UsersRound size={10} />{challenge.entry_count}/{challenge.max_entries} · starts {new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(challenge.starts_at))}</p></div><div className="flex flex-wrap gap-2"><Link href={`/gaming/challenges/${challenge.id}`} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[9px] font-semibold">View <ExternalLink size={11} /></Link>{!["cancelled", "completed"].includes(challenge.status) && <button type="button" disabled={Boolean(pendingId)} onClick={() => void cancel(challenge)} className="inline-flex min-h-9 items-center gap-1.5 border border-rose-500/30 px-3 text-[9px] font-semibold text-rose-700 disabled:opacity-50">{pendingId === challenge.id ? <LoaderCircle size={12} className="animate-spin" /> : <ShieldAlert size={12} />}Cancel</button>}</div></article>)}</div> : <div className="grid min-h-56 place-items-center border-b border-[var(--line)] text-center"><div><p className="text-sm font-semibold">No matching challenges</p><p className="mt-1 text-[10px] text-[var(--muted)]">Try a different title, game, or status filter.</p></div></div>}
  </section>;
}