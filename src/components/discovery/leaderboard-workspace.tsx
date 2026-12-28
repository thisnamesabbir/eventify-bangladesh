"use client";

import Link from "next/link";
import { Award, CalendarCheck, Crown, LoaderCircle, Medal, Trophy, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

type BoardKind = "participation" | "team-achievements" | "winners";
type BoardRow = {
  rank: number;
  subject_id: string;
  subject_name: string;
  username: string | null;
  score: number;
  detail: string;
  href: string;
};

const boards: Array<{ id: BoardKind; label: string; description: string; icon: typeof Trophy }> = [
  { id: "participation", label: "Event participation", description: "Confirmed registrations across published events.", icon: CalendarCheck },
  { id: "team-achievements", label: "Team achievements", description: "Achievements recorded by public active teams.", icon: UsersRound },
  { id: "winners", label: "Competition winners", description: "Placements earned in completed and published competitions.", icon: Award },
];

export function LeaderboardWorkspace() {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [kind, setKind] = useState<BoardKind>("participation");
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setErrorMessage("Connect Supabase to load live leaderboard data.");
      return;
    }
    setLoading(true);
    setErrorMessage("");
    const { data, error } = await supabase.rpc("leaderboard_data", { leaderboard_kind: kind });
    if (error) {
      setRows([]);
      setErrorMessage(error.message);
    } else {
      setRows((data ?? []) as BoardRow[]);
    }
    setLoading(false);
  }, [kind, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  const selected = boards.find((board) => board.id === kind) ?? boards[0];
  const SelectedIcon = selected.icon;

  return <section className="rise-in mx-auto w-full max-w-5xl">
    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Real platform activity</p>
    <h1 className="mt-2 text-3xl font-semibold">Leaderboards</h1>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Recognize the people and teams making Eventify better. Rankings are calculated directly from verified platform records.</p>
    <div className="mt-6 grid gap-2 sm:grid-cols-2">{boards.map((board) => {
      const Icon = board.icon;
      return <button key={board.id} type="button" onClick={() => setKind(board.id)} className={cn("flex min-h-[76px] items-center gap-3 rounded-xl border p-3 text-left transition hover:border-[var(--accent)]", kind === board.id ? "border-[var(--accent)] bg-[var(--accent-soft)]/45" : "bg-[var(--surface)]")}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><Icon size={16} /></span><span><span className="block text-xs font-semibold">{board.label}</span><span className="mt-1 block text-[9px] leading-4 text-[var(--muted)]">{board.description}</span></span></button>;
    })}</div>
    {errorMessage && <p role="alert" className="mt-5 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-600">{errorMessage}</p>}
    <div className="mt-5 overflow-hidden rounded-2xl border bg-[var(--surface)]">
      <div className="flex items-center gap-3 border-b p-4"><span className="grid size-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><SelectedIcon size={17} /></span><div><h2 className="text-sm font-semibold">{selected.label}</h2><p className="mt-0.5 text-[9px] text-[var(--muted)]">Top 50 · updated live from the database</p></div>{loading && <LoaderCircle size={15} className="ml-auto animate-spin text-[var(--accent)]" />}</div>
      {loading ? <div className="space-y-2 p-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-[var(--surface-raised)]" />)}</div>
        : rows.length ? <div>{rows.map((row) => {
          const content = <>
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-bold", row.rank === 1 ? "bg-amber-400/15 text-amber-600" : "bg-[var(--background)] text-[var(--muted)]")}>{row.rank === 1 ? <Crown size={15} /> : row.rank <= 3 ? <Medal size={14} /> : `#${row.rank}`}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{row.subject_name}</span><span className="mt-0.5 block truncate text-[9px] text-[var(--muted)]">{row.detail}{row.username ? ` · @${row.username}` : ""}</span></span>
            <span className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--accent)]">{row.score.toLocaleString()}</span>
          </>;
          const className = "flex items-center gap-3 border-b px-4 py-3 last:border-0 hover:bg-[var(--background)]";
          return row.href
            ? <Link key={row.subject_id} href={row.href} className={className}>{content}</Link>
            : <article key={row.subject_id} className={className}>{content}</article>;
        })}</div>
          : <div className="px-5 py-14 text-center"><Trophy size={22} className="mx-auto text-[var(--muted)]" /><h3 className="mt-3 text-sm font-semibold">No rankings yet</h3><p className="mt-1 text-xs text-[var(--muted)]">When activity is recorded, it will appear here.</p></div>}
    </div>
    <p className="mt-3 flex items-center justify-end gap-1 text-[9px] text-[var(--muted)]"><Medal size={11} /> Rankings reflect eligible published platform activity only.</p>
  </section>;
}
