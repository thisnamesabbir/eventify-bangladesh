"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, Check, CircleAlert, ExternalLink, Flag, Gamepad2, Hash, LoaderCircle, Share2, ShieldCheck, Trophy, UserRound, UsersRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ChallengeRecord, ChallengeTeam } from "@/lib/challenges/types";

type Participant = {
  user_id: string;
  team_id: string | null;
  joined_at: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

type ChessMatch = {
  id: string;
  player_one_id: string;
  player_two_id: string;
  status: string;
  proposed_result: string | null;
  proposed_by: string | null;
  result: string | null;
  winner_id: string | null;
} | null;

const inputClass = "min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]";
const labelClass = "block text-[10px] font-semibold";

function formattedDate(value: string) {
  return new Intl.DateTimeFormat("en-BD", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(value));
}

function dhakaDateInput(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

function parseDhakaInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+06:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function memberLabel(participant: Participant) {
  return participant.full_name || participant.username || "Eventify member";
}

function resultLabel(result: string | null) {
  if (result === "draw") return "Draw";
  if (result === "player_one_win") return "Player one wins";
  if (result === "player_two_win") return "Player two wins";
  return "No confirmed result";
}

export function ChallengeDetail({
  challenge,
  participants,
  chessMatch,
  ctfAttempt,
  managedTeams,
  userId,
  canViewParticipants,
  serverNow,
}: {
  challenge: ChallengeRecord;
  participants: Participant[];
  chessMatch: ChessMatch;
  ctfAttempt: { attempt_count: number; solved_at: string | null } | null;
  managedTeams: ChallengeTeam[];
  userId: string;
  canViewParticipants: boolean;
  serverNow: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const isCreator = challenge.creator_id === userId;
  const canEdit = isCreator && ["draft", "open", "full"].includes(challenge.status) && new Date(challenge.starts_at).getTime() > Date.parse(serverNow);
  const canJoin = !isCreator && !challenge.is_participant && challenge.effective_status === "open"
    && new Date(challenge.registration_deadline).getTime() > Date.parse(serverNow);
  const [selectedTeam, setSelectedTeam] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [flagBusy, setFlagBusy] = useState(false);
  const [flagMessage, setFlagMessage] = useState("");
  const [flagRemaining, setFlagRemaining] = useState<number | null>(null);
  const [shareMessage, setShareMessage] = useState("");
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let connectedBefore = false;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    const channel = supabase.channel(`challenge:${challenge.id}`, { config: { private: true } })
      .on("postgres_changes", { event: "*", schema: "public", table: "challenges", filter: `id=eq.${challenge.id}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "challenge_participants", filter: `challenge_id=eq.${challenge.id}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "challenge_chess_matches", filter: `challenge_id=eq.${challenge.id}` }, () => router.refresh());
    channel.subscribe((status) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        setRealtimeUnavailable(false);
        if (connectedBefore) router.refresh();
        connectedBefore = true;
        if (fallbackTimer) clearInterval(fallbackTimer);
        fallbackTimer = null;
      } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        setRealtimeUnavailable(true);
        if (!fallbackTimer) fallbackTimer = setInterval(() => {
          if (document.visibilityState === "visible") router.refresh();
        }, 20_000);
      }
    });
    return () => {
      active = false;
      if (fallbackTimer) clearInterval(fallbackTimer);
      void supabase.removeChannel(channel);
    };
  }, [challenge.id, router, supabase]);

  async function participate() {
    if (busy) return;
    const asTeam = challenge.participation_mode === "team" || (challenge.participation_mode === "either" && Boolean(selectedTeam));
    if (challenge.participation_mode === "team" && !selectedTeam) {
      setError("Choose a team you manage to join.");
      return;
    }
    if (!window.confirm(`Join “${challenge.title}”${asTeam ? " with this team" : " as an individual"}?`)) return;
    setBusy(true);
    setError("");
    const { error: joinError } = await supabase.rpc("join_challenge", {
      target_challenge_id: challenge.id,
      target_team_id: asTeam ? selectedTeam : null,
    });
    setBusy(false);
    if (joinError) {
      setError(joinError.message);
      return;
    }
    setNotice("You joined the challenge.");
    router.refresh();
  }

  async function leave() {
    if (busy || !window.confirm(`Cancel your participation in “${challenge.title}”?`)) return;
    setBusy(true);
    setError("");
    const { error: leaveError } = await supabase.rpc("leave_challenge", { target_challenge_id: challenge.id });
    setBusy(false);
    if (leaveError) {
      setError(leaveError.message);
      return;
    }
    setNotice("Your participation was cancelled.");
    router.refresh();
  }

  async function cancelChallenge() {
    if (busy || !window.confirm("Cancel this challenge? Participants will be notified.")) return;
    setBusy(true);
    setError("");
    const { error: cancelError } = await supabase.rpc("cancel_challenge", { target_challenge_id: challenge.id });
    setBusy(false);
    if (cancelError) {
      setError(cancelError.message);
      return;
    }
    setNotice("Challenge cancelled. Participants were notified.");
    router.refresh();
  }

  async function updateChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const starts = parseDhakaInput(String(values.get("starts_at") ?? ""));
    const ends = parseDhakaInput(String(values.get("ends_at") ?? ""));
    const deadline = parseDhakaInput(String(values.get("registration_deadline") ?? ""));
    if (!starts || !ends || !deadline || starts.getTime() <= Date.now() || ends <= starts || deadline > starts || deadline <= new Date()) {
      setError("Check the future Bangladesh start/end times and registration deadline.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.rpc("update_challenge", {
      target_challenge_id: challenge.id,
      challenge_data: {
        title: String(values.get("title") ?? "").trim(),
        description: String(values.get("description") ?? "").trim(),
        starts_at: starts.toISOString(),
        ends_at: ends.toISOString(),
        registration_deadline: deadline.toISOString(),
        max_entries: Number(values.get("max_entries")),
        rules: String(values.get("rules") ?? "").trim(),
        requirements: String(values.get("requirements") ?? "").trim(),
        prize_details: String(values.get("prize_details") ?? "").trim(),
        external_url: String(values.get("external_url") ?? "").trim(),
        status: String(values.get("status")),
      },
    });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotice("Challenge details updated. Participants were notified.");
    router.refresh();
  }

  async function submitFlag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (flagBusy) return;
    const values = new FormData(event.currentTarget);
    const submitted = String(values.get("flag") ?? "").trim();
    if (!submitted || submitted.length > 256) {
      setFlagMessage("Enter a flag between 1 and 256 characters.");
      return;
    }
    setFlagBusy(true);
    setFlagMessage("");
    const { data, error: submissionError } = await supabase.rpc("submit_ctf_flag", {
      target_challenge_id: challenge.id,
      submitted_flag: submitted,
    });
    setFlagBusy(false);
    if (submissionError) {
      setFlagMessage(submissionError.message);
      return;
    }
    const result = data as { correct: boolean; attempts_remaining: number };
    setFlagRemaining(result.attempts_remaining);
    setFlagMessage(result.correct ? "Correct flag. Challenge solved." : "That flag is not correct.");
    if (result.correct) router.refresh();
    event.currentTarget.reset();
  }

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reporting) return;
    const values = new FormData(event.currentTarget);
    setReporting(true);
    setError("");
    const { error: reportError } = await supabase.rpc("report_challenge", {
      target_challenge_id: challenge.id,
      report_target: String(values.get("report_target")),
      report_category: String(values.get("reason_category")),
      report_reason: String(values.get("reason") ?? "").trim(),
    });
    setReporting(false);
    if (reportError) {
      setError(reportError.message);
      return;
    }
    setReportOpen(false);
    setNotice("Report submitted for moderation review.");
  }

  async function reportResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chessMatch || busy) return;
    const result = String(new FormData(event.currentTarget).get("result"));
    setBusy(true);
    setError("");
    const { data, error: resultError } = await supabase.rpc("report_challenge_result", {
      target_match_id: chessMatch.id,
      reported_result: result,
    });
    setBusy(false);
    if (resultError) {
      setError(resultError.message);
      return;
    }
    setNotice(data === "completed" ? "Both players confirmed the result." : data === "disputed" ? "The result differs from the other report and is now disputed." : "Result submitted. The other player must confirm it.");
    router.refresh();
  }

  async function startMatch() {
    if (!chessMatch || busy || chessMatch.status !== "scheduled") return;
    setBusy(true);
    setError("");
    const { error: startError } = await supabase.rpc("start_chess_match", { target_match_id: chessMatch.id });
    setBusy(false);
    if (startError) {
      setError(startError.message);
      return;
    }
    setNotice("Chess match started. Report the result when the game is finished.");
    router.refresh();
  }

  async function shareChallenge() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: challenge.title, text: challenge.description, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareMessage("Challenge link copied.");
      }
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name !== "AbortError") setShareMessage("Could not share this link.");
    }
  }

  const canReportResult = chessMatch && [chessMatch.player_one_id, chessMatch.player_two_id].includes(userId)
    && !["scheduled", "completed", "cancelled"].includes(chessMatch.status);
  const matchResultName = chessMatch?.winner_id
    ? participants.find((participant) => participant.user_id === chessMatch.winner_id)?.full_name || "Winner"
    : null;

  return <article className="mx-auto w-full max-w-4xl">
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[10px] text-[var(--muted)]"><Link href="/gaming" className="inline-flex items-center gap-1 hover:text-[var(--accent)]"><ArrowLeft size={12} />Challenges</Link><span aria-hidden="true">/</span><span className="truncate text-[var(--foreground)]">{challenge.title}</span></nav>
    <header className="mt-5 border-b border-[var(--line)] pb-6">
      {challenge.cover_image_url && <div role="img" aria-label={`${challenge.title} cover`} className="mb-5 h-44 rounded-lg border border-[var(--line)] bg-cover bg-center sm:h-60" style={{ backgroundImage: `url("${challenge.cover_image_url}")` }} />}
      <div className="flex flex-wrap items-center gap-2"><span className="border border-[var(--line)] px-2.5 py-1 text-[9px] font-semibold">{challenge.category}</span><span className="border border-[var(--line)] px-2.5 py-1 text-[9px] capitalize">{challenge.challenge_type}</span><span className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[9px] capitalize">{challenge.effective_status}</span>{challenge.game_name && <span className="inline-flex items-center gap-1 text-[10px] text-[var(--muted)]"><Gamepad2 size={12} />{challenge.game_name}</span>}</div>
      <h1 className="mt-4 max-w-3xl font-serif text-3xl font-normal leading-tight sm:text-4xl">{challenge.title}</h1>
      <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{challenge.description}</p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
        {challenge.creator?.username ? <Link href={`/users/${encodeURIComponent(challenge.creator.username)}`} className="inline-flex items-center gap-2 text-xs hover:text-[var(--accent)]"><span className="grid size-8 place-items-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent)]">{challenge.creator.avatar_url ? <Image src={challenge.creator.avatar_url} alt="" width={32} height={32} unoptimized className="size-full object-cover" /> : <UserRound size={15} />}</span><span><span className="block text-[9px] text-[var(--muted)]">Created by</span><span className="font-semibold">{challenge.creator.full_name || challenge.creator.username}</span></span></Link> : <div className="inline-flex items-center gap-2 text-xs"><span className="grid size-8 place-items-center rounded-full border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent)]"><UserRound size={15} /></span><span><span className="block text-[9px] text-[var(--muted)]">Created by</span><span className="font-semibold">{isCreator ? "You" : "Eventify member"}</span></span></div>}
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void shareChallenge()} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[10px] font-semibold"><Share2 size={12} />Share</button>{!isCreator && <button type="button" onClick={() => setReportOpen((open) => !open)} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[10px] font-semibold"><Flag size={12} />Report</button>}</div>
      </div>
      {shareMessage && <p role="status" className="mt-2 text-right text-[9px] text-[var(--muted)]">{shareMessage}</p>}
    </header>

    {realtimeUnavailable && <p role="status" className="mt-4 flex items-center gap-2 border border-amber-500/30 bg-amber-500/5 p-3 text-[10px] text-amber-800"><CircleAlert size={13} />Live updates are unavailable. This page will refresh periodically.</p>}
    {(error || notice) && <p role={error ? "alert" : "status"} className={`mt-4 flex items-center gap-2 border p-3 text-[10px] ${error ? "border-rose-500/30 bg-rose-500/5 text-rose-700" : "border-emerald-500/30 bg-emerald-500/5 text-emerald-700"}`}>{error ? <CircleAlert size={13} /> : <Check size={13} />}{error || notice}</p>}

    {reportOpen && <form onSubmit={(event) => void report(event)} className="mt-5 grid gap-3 border-y border-[var(--line)] bg-[var(--background)] py-4 sm:grid-cols-2">
      <label className={labelClass}>Report<select name="report_target" className={`${inputClass} mt-1.5`}><option value="challenge">This challenge</option><option value="creator">The challenge creator</option></select></label>
      <label className={labelClass}>Reason<select name="reason_category" className={`${inputClass} mt-1.5`}><option value="abusive_content">Abusive content</option><option value="fraudulent_prize">Fraudulent prize claim</option><option value="cheating">Cheating or suspicious activity</option><option value="other">Other</option></select></label>
      <label className={`${labelClass} sm:col-span-2`}>Details<textarea name="reason" required minLength={5} maxLength={1000} rows={3} className={`${inputClass} mt-1.5 py-2`} /></label>
      <div className="flex gap-2 sm:col-span-2"><button type="button" onClick={() => setReportOpen(false)} className="min-h-9 border border-[var(--line)] px-3 text-[10px]">Close</button><button disabled={reporting} className="min-h-9 bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-50">{reporting ? "Sending…" : "Submit report"}</button></div>
    </form>}

    <div className="grid gap-8 border-b border-[var(--line)] py-6 md:grid-cols-[minmax(0,1.3fr)_minmax(15rem,0.7fr)]">
      <section><h2 className="text-sm font-semibold">Challenge details</h2><dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
        <div><dt className="text-[9px] text-[var(--muted)]">Start</dt><dd className="mt-1 inline-flex items-center gap-1.5"><CalendarDays size={12} />{formattedDate(challenge.starts_at)}</dd></div>
        <div><dt className="text-[9px] text-[var(--muted)]">Registration deadline</dt><dd className="mt-1">{formattedDate(challenge.registration_deadline)}</dd></div>
        <div><dt className="text-[9px] text-[var(--muted)]">Ends</dt><dd className="mt-1">{formattedDate(challenge.ends_at)}</dd></div>
        <div><dt className="text-[9px] text-[var(--muted)]">Format and participation</dt><dd className="mt-1 capitalize">{challenge.format} · {challenge.participation_mode}</dd></div>
        <div><dt className="text-[9px] text-[var(--muted)]">Entries</dt><dd className="mt-1 inline-flex items-center gap-1.5"><UsersRound size={12} />{challenge.entry_count} / {challenge.max_entries}</dd></div>
        {challenge.difficulty && <div><dt className="text-[9px] text-[var(--muted)]">Difficulty</dt><dd className="mt-1 capitalize">{challenge.difficulty}</dd></div>}
        {challenge.team_size_min && challenge.team_size_max && <div><dt className="text-[9px] text-[var(--muted)]">Team size</dt><dd className="mt-1">{challenge.team_size_min}–{challenge.team_size_max}</dd></div>}
        {challenge.prize_details && <div className="sm:col-span-2"><dt className="text-[9px] text-[var(--muted)]">Prize details</dt><dd className="mt-1 whitespace-pre-wrap">{challenge.prize_details}</dd></div>}
      </dl>
      {challenge.requirements && <div className="mt-5 border-t border-[var(--line)] pt-4"><h3 className="text-xs font-semibold">Requirements</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{challenge.requirements}</p></div>}
      {challenge.rules && <div className="mt-5 border-t border-[var(--line)] pt-4"><h3 className="text-xs font-semibold">Rules</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{challenge.rules}</p></div>}
      {challenge.challenge_type === "ctf" && <div className="mt-5 border-t border-[var(--line)] pt-4"><h3 className="flex items-center gap-2 text-xs font-semibold"><ShieldCheck size={13} />{challenge.ctf_category} CTF</h3><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{challenge.ctf_instructions}</p><p className="mt-2 text-[9px] text-[var(--muted)]">Up to {challenge.ctf_max_attempts} submissions per participant.</p></div>}
      {challenge.tags.length > 0 && <div className="mt-5 flex flex-wrap gap-1.5">{challenge.tags.map((tag) => <span key={tag} className="inline-flex items-center gap-1 border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)]"><Hash size={9} />{tag}</span>)}</div>}
      {challenge.external_url && <a href={challenge.external_url} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">Open challenge link <ExternalLink size={12} /></a>}
      </section>

      <aside className="space-y-5">
        {canJoin && <section className="border-y border-[var(--line)] py-4">
          <h2 className="text-xs font-semibold">Join this challenge</h2>
          {(challenge.participation_mode === "team" || challenge.participation_mode === "either") && <label className={`${labelClass} mt-3`}>{challenge.participation_mode === "either" ? "Join with a team (optional)" : "Choose a team you manage"}<select value={selectedTeam} onChange={(event) => setSelectedTeam(event.target.value)} className={`${inputClass} mt-1.5`}><option value="">{challenge.participation_mode === "either" ? "Join individually" : "Choose team"}</option>{managedTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
          <button type="button" disabled={busy || (challenge.participation_mode === "team" && !managedTeams.length)} onClick={() => void participate()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 bg-[var(--accent-strong)] px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Join challenge</button>
          {challenge.participation_mode === "team" && !managedTeams.length && <Link href="/teams" className="mt-2 block text-center text-[9px] text-[var(--accent)]">Create or manage a team first</Link>}
        </section>}
        {challenge.is_participant && <section className="border-y border-[var(--line)] py-4"><p className="text-xs font-semibold text-emerald-700">You’re participating</p><button type="button" disabled={busy || new Date(challenge.starts_at).getTime() <= Date.parse(serverNow)} onClick={() => void leave()} className="mt-3 min-h-9 border border-[var(--line)] px-3 text-[10px] disabled:opacity-50">Cancel participation</button></section>}
        {isCreator && <section className="space-y-2 border-y border-[var(--line)] py-4"><p className="text-xs font-semibold">Creator controls</p>{canEdit && <details><summary className="min-h-9 cursor-pointer border border-[var(--line)] px-3 py-2 text-[10px] font-semibold">Edit challenge</summary><form onSubmit={(event) => void updateChallenge(event)} className="mt-3 space-y-2">
          <label className={labelClass}>Title<input name="title" required minLength={4} maxLength={120} defaultValue={challenge.title} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Description<textarea name="description" required minLength={10} maxLength={5000} defaultValue={challenge.description} rows={3} className={`${inputClass} mt-1 py-2`} /></label>
          <label className={labelClass}>Starts (Bangladesh time)<input type="datetime-local" name="starts_at" required defaultValue={dhakaDateInput(challenge.starts_at)} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Registration deadline<input type="datetime-local" name="registration_deadline" required defaultValue={dhakaDateInput(challenge.registration_deadline)} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Ends<input type="datetime-local" name="ends_at" required defaultValue={dhakaDateInput(challenge.ends_at)} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Maximum entries<input type="number" name="max_entries" required min={Math.max(1, challenge.entry_count)} max={10000} defaultValue={challenge.max_entries} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Rules<textarea name="rules" maxLength={6000} defaultValue={challenge.rules} rows={2} className={`${inputClass} mt-1 py-2`} /></label>
          <label className={labelClass}>Requirements<textarea name="requirements" maxLength={4000} defaultValue={challenge.requirements} rows={2} className={`${inputClass} mt-1 py-2`} /></label>
          <label className={labelClass}>Prize details<textarea name="prize_details" maxLength={2000} defaultValue={challenge.prize_details} rows={2} className={`${inputClass} mt-1 py-2`} /></label>
          <label className={labelClass}>External URL<input type="url" name="external_url" maxLength={2048} defaultValue={challenge.external_url ?? ""} className={`${inputClass} mt-1`} /></label>
          <label className={labelClass}>Status<select name="status" defaultValue={challenge.status === "draft" ? "draft" : "open"} className={`${inputClass} mt-1`}><option value="open">Open</option><option value="draft">Draft</option></select></label>
          <button disabled={busy} className="min-h-9 w-full bg-[var(--accent-strong)] text-[10px] font-semibold text-white disabled:opacity-50">Save challenge</button>
        </form></details>}{canEdit && <button type="button" disabled={busy} onClick={() => void cancelChallenge()} className="min-h-9 w-full border border-rose-500/30 px-3 text-[10px] font-semibold text-rose-700 disabled:opacity-50">Cancel challenge</button>}</section>}
        {challenge.challenge_type === "ctf" && challenge.is_participant && !ctfAttempt?.solved_at && <section className="border-y border-[var(--line)] py-4"><h2 className="text-xs font-semibold">Submit a flag</h2><p className="mt-1 text-[9px] text-[var(--muted)]">{ctfAttempt?.attempt_count ?? 0} attempts used · {flagRemaining ?? Math.max(0, challenge.ctf_max_attempts - (ctfAttempt?.attempt_count ?? 0))} remaining</p><form onSubmit={(event) => void submitFlag(event)} className="mt-3 flex gap-2"><input name="flag" required maxLength={256} autoComplete="off" className={`${inputClass} min-w-0 font-mono`} placeholder="flag{…}" /><button disabled={flagBusy || (flagRemaining ?? challenge.ctf_max_attempts) <= 0} className="min-h-10 shrink-0 bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-50">{flagBusy ? "Checking…" : "Submit"}</button></form>{flagMessage && <p role="status" className="mt-2 text-[9px] text-[var(--muted)]">{flagMessage}</p>}</section>}
        {challenge.challenge_type === "ctf" && ctfAttempt?.solved_at && <p className="border-y border-emerald-500/30 py-4 text-xs font-semibold text-emerald-700">CTF challenge solved.</p>}
        {challenge.challenge_type === "chess" && chessMatch && <section className="border-y border-[var(--line)] py-4"><h2 className="flex items-center gap-2 text-xs font-semibold"><Trophy size={13} />Chess match</h2><p className="mt-2 text-[10px] capitalize text-[var(--muted)]">{chessMatch.status.replaceAll("_", " ")}</p><p className="mt-1 text-xs">{resultLabel(chessMatch.result)}</p>{matchResultName && <p className="mt-1 text-[9px] text-[var(--muted)]">{matchResultName}</p>}{chessMatch.status === "scheduled" && [chessMatch.player_one_id, chessMatch.player_two_id].includes(userId) && <button type="button" disabled={busy} onClick={() => void startMatch()} className="mt-3 min-h-9 w-full bg-[var(--accent-strong)] text-[10px] font-semibold text-white disabled:opacity-50">Start match</button>}{canReportResult && <form onSubmit={(event) => void reportResult(event)} className="mt-3 space-y-2"><label className={labelClass}>Report or confirm result<select name="result" className={`${inputClass} mt-1`}><option value="player_one_win">Player one wins</option><option value="player_two_win">Player two wins</option><option value="draw">Draw</option></select></label><button disabled={busy} className="min-h-9 w-full border border-[var(--line)] text-[10px] font-semibold disabled:opacity-50">Submit result</button></form>}</section>}
      </aside>
    </div>

    <section className="py-6" aria-labelledby="participants-title"><div className="flex items-end justify-between gap-3 border-b border-[var(--line)] pb-3"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Entry list</p><h2 id="participants-title" className="mt-1 text-sm font-semibold">Participants <span className="font-normal text-[var(--muted)]">({challenge.entry_count})</span></h2></div></div>
      {canViewParticipants ? participants.length ? <ul className="divide-y divide-[var(--line)]">{participants.map((participant) => <li key={participant.user_id} className="flex items-center gap-3 py-3"><span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent)]">{participant.avatar_url ? <Image src={participant.avatar_url} alt="" width={32} height={32} unoptimized className="size-full object-cover" /> : <UserRound size={14} />}</span><span className="min-w-0 flex-1">{participant.username ? <Link href={`/users/${encodeURIComponent(participant.username)}`} className="block truncate text-xs font-semibold hover:text-[var(--accent)]">{memberLabel(participant)}</Link> : <span className="block truncate text-xs font-semibold">{memberLabel(participant)}</span>}<span className="mt-0.5 block text-[9px] text-[var(--muted)]">{participant.team_id ? "Team entry" : "Individual entry"}</span></span></li>)}</ul> : <p className="py-5 text-xs text-[var(--muted)]">No entries yet.</p>
        : <p className="py-5 text-xs text-[var(--muted)]">Join this challenge to view participant profiles. {challenge.entry_count} entries so far.</p>}
    </section>
    <footer className="border-t border-[var(--line)] py-3 text-[9px] text-[var(--muted)]">Created {formattedDate(challenge.created_at)}{realtimeUnavailable ? " · Periodic refresh is active" : " · Live updates enabled"}</footer>
  </article>;
}