"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Check, ChevronDown, CircleAlert, Gamepad2, Hash, LoaderCircle, Search, Sparkles, Trophy, UsersRound, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CHALLENGE_CATEGORIES, CHALLENGE_TYPES, POPULAR_GAMES, type ChallengeGame, type ChallengeOpponent, type ChallengeRecord, type ChallengeTeam } from "@/lib/challenges/types";

const inputClass = "min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]";
const labelClass = "block text-[10px] font-semibold text-[var(--foreground)]";
const gameMarkClass = "grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--accent)]";

function parseDhakaDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}:00+06:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function creatorLabel(challenge: ChallengeRecord) {
  return challenge.creator?.full_name || challenge.creator?.username || "Eventify member";
}

function statusStyle(status: string) {
  if (status === "open") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700";
  if (status === "full") return "border-amber-500/30 bg-amber-500/10 text-amber-700";
  if (status === "ongoing") return "border-blue-500/30 bg-blue-500/10 text-blue-700";
  if (status === "completed") return "border-[var(--line)] bg-[var(--background)] text-[var(--muted)]";
  return "border-rose-500/30 bg-rose-500/10 text-rose-700";
}

function ChallengeCard({ challenge, userId, teams, serverNow }: {
  challenge: ChallengeRecord;
  userId: string;
  teams: ChallengeTeam[];
  serverNow: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [entryMode, setEntryMode] = useState(challenge.participation_mode === "team" ? "team" : "individual");
  const [selectedTeam, setSelectedTeam] = useState("");
  const isCreator = challenge.creator_id === userId;
  const canJoin = !isCreator && !challenge.is_participant && ["open"].includes(challenge.effective_status)
    && new Date(challenge.registration_deadline).getTime() > Date.parse(serverNow);

  async function toggleParticipation() {
    if (busy) return;
    if (canJoin && entryMode === "team" && !selectedTeam) {
      setError("Choose a team you manage to continue.");
      return;
    }
    if (canJoin && !window.confirm(`Join “${challenge.title}”? Your profile will be shared with the challenge creator.`)) return;
    if (!canJoin && !window.confirm(`Cancel your participation in “${challenge.title}”?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    const result = challenge.is_participant
      ? await supabase.rpc("leave_challenge", { target_challenge_id: challenge.id })
      : await supabase.rpc("join_challenge", { target_challenge_id: challenge.id, target_team_id: entryMode === "team" ? selectedTeam : null });
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setNotice(challenge.is_participant ? "Participation cancelled." : "You joined this challenge.");
    router.refresh();
  }

  return <article className="grid min-w-0 gap-4 border-b border-[var(--line)] py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
    <div className="flex min-w-0 gap-3">
      {challenge.cover_image_url
        ? <span role="img" aria-label={`${challenge.title} cover`} className="size-12 shrink-0 rounded-lg border border-[var(--line)] bg-cover bg-center" style={{ backgroundImage: `url("${challenge.cover_image_url}")` }} />
        : <span className={gameMarkClass}><Gamepad2 size={19} /></span>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/gaming/challenges/${challenge.id}`} className="min-w-0 truncate text-sm font-semibold hover:text-[var(--accent)]">{challenge.title}</Link>
          <span className={`rounded-full border px-2 py-0.5 text-[8px] font-semibold uppercase ${statusStyle(challenge.effective_status)}`}>{challenge.effective_status}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-[var(--muted)]">{challenge.description}</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-[var(--muted)]">
          <span>{challenge.category}</span>
          {challenge.game_name && <span>{challenge.game_name}</span>}
          <span className="capitalize">{challenge.participation_mode}</span>
          <span className="capitalize">{challenge.format}</span>
          <span className="inline-flex items-center gap-1"><CalendarDays size={10} />{dateLabel(challenge.starts_at)}</span>
          <span className="inline-flex items-center gap-1"><UsersRound size={10} />{challenge.entry_count}/{challenge.max_entries}</span>
        </div>
        <p className="mt-1 text-[9px] text-[var(--muted)]">Hosted by {creatorLabel(challenge)}</p>
        {canJoin && challenge.participation_mode === "either" && <label className="mt-2 block max-w-xs text-[9px] font-semibold">Join as<select value={entryMode} onChange={(event) => setEntryMode(event.target.value)} className={`${inputClass} mt-1 min-h-8 py-1`}><option value="individual">Individual</option><option value="team">Team</option></select></label>}
        {canJoin && entryMode === "team" && <label className="mt-2 block max-w-xs text-[9px] font-semibold">Team you manage<select value={selectedTeam} onChange={(event) => setSelectedTeam(event.target.value)} className={`${inputClass} mt-1 min-h-8 py-1`}><option value="">Choose a team</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>{!teams.length && <Link href="/teams/create" className="mt-1 inline-block font-normal text-[var(--accent)]">Create a team first</Link>}</label>}
        {(error || notice) && <p role={error ? "alert" : "status"} className={`mt-2 text-[9px] ${error ? "text-rose-600" : "text-emerald-700"}`}>{error || notice}</p>}
      </div>
    </div>
    <div className="flex flex-wrap gap-2 sm:justify-end">
      <Link href={`/gaming/challenges/${challenge.id}`} className="inline-flex min-h-9 items-center gap-1.5 border border-[var(--line)] px-3 text-[10px] font-semibold hover:border-[var(--accent)]">Details <ChevronDown size={12} className="-rotate-90" /></Link>
      {(canJoin || challenge.is_participant) && <button type="button" disabled={busy} onClick={() => void toggleParticipation()} className="inline-flex min-h-9 items-center gap-1.5 bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:cursor-wait disabled:opacity-60">
        {busy ? <LoaderCircle size={12} className="animate-spin" /> : challenge.is_participant ? <X size={12} /> : <Check size={12} />}
        {busy ? "Saving…" : challenge.is_participant ? "Cancel participation" : "Join challenge"}
      </button>}
    </div>
  </article>;
}

function ChallengeCreateForm({
  games,
  opponents,
  initialGame,
  onClose,
  onCreated,
}: {
  games: ChallengeGame[];
  opponents: ChallengeOpponent[];
  initialGame: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState("competition");
  const [mode, setMode] = useState("individual");
  const [gameChoice, setGameChoice] = useState(initialGame);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const start = parseDhakaDate(String(formData.get("starts_at") ?? ""));
    const end = parseDhakaDate(String(formData.get("ends_at") ?? ""));
    const deadline = parseDhakaDate(String(formData.get("registration_deadline") ?? ""));
    const maxEntries = Number(formData.get("max_entries"));
    if (title.length < 4 || title.length > 120 || description.length < 10 || description.length > 5000) {
      setError("Add a title (4–120 characters) and description (10–5,000 characters).");
      return;
    }
    if (!start || !end || !deadline || start.getTime() <= Date.now() || end <= start || deadline > start || deadline <= new Date()) {
      setError("Set valid Dhaka date/times. Registration must close before a future start, and the end must follow the start.");
      return;
    }
    if (!Number.isInteger(maxEntries) || maxEntries < 1 || maxEntries > 10000) {
      setError("Maximum participants or teams must be a whole number from 1 to 10,000.");
      return;
    }
    const gameName = gameChoice === "__others__"
      ? String(formData.get("custom_game") ?? "").trim().replace(/\s+/g, " ")
      : gameChoice;
    if (gameChoice === "__others__" && (gameName.length < 2 || gameName.length > 80)) {
      setError("Custom game names must be between 2 and 80 characters.");
      return;
    }
    const externalUrl = String(formData.get("external_url") ?? "").trim();
    const coverUrl = String(formData.get("cover_image_url") ?? "").trim();
    for (const [label, url] of [["External", externalUrl], ["Cover image", coverUrl]] as const) {
      if (!url) continue;
      try {
        const parsed = new URL(url);
        if (!(parsed.protocol === "https:" || parsed.protocol === "http:")) throw new Error();
      } catch {
        setError(`${label} URL must be a valid HTTP or HTTPS link.`);
        return;
      }
    }
    const tags = String(formData.get("tags") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 12);
    const category = type === "ctf" ? "CTF" : type === "chess" ? "Chess" : String(formData.get("category"));
    const payload = {
      title,
      description,
      category,
      challenge_type: type,
      game_name: gameName || null,
      participation_mode: type === "chess" ? "individual" : mode,
      format: formData.get("format"),
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      registration_deadline: deadline.toISOString(),
      max_entries: type === "chess" ? 1 : maxEntries,
      status: formData.get("status"),
      cover_image_url: coverUrl || null,
      rules: String(formData.get("rules") ?? "").trim(),
      requirements: String(formData.get("requirements") ?? "").trim(),
      prize_details: String(formData.get("prize_details") ?? "").trim(),
      difficulty: String(formData.get("difficulty") ?? "") || null,
      external_url: externalUrl || null,
      team_size_min: mode === "individual" || type === "chess" ? null : Number(formData.get("team_size_min")),
      team_size_max: mode === "individual" || type === "chess" ? null : Number(formData.get("team_size_max")),
      tags,
      ctf_category: type === "ctf" ? formData.get("ctf_category") : null,
      ctf_instructions: type === "ctf" ? String(formData.get("ctf_instructions") ?? "").trim() : "",
      ctf_flag: type === "ctf" ? String(formData.get("ctf_flag") ?? "").trim() || null : null,
      ctf_max_attempts: type === "ctf" ? Number(formData.get("ctf_max_attempts") || 10) : 10,
      chess_format: type === "chess" ? formData.get("chess_format") : null,
      chess_time_control: type === "chess" ? String(formData.get("chess_time_control") ?? "").trim() || null : null,
      target_opponent_id: type === "chess" ? String(formData.get("target_opponent_id") ?? "") || null : null,
    };
    setBusy(true);
    setError("");
    const { data, error: createError } = await supabase.rpc("create_challenge", { challenge_data: payload });
    setBusy(false);
    if (createError) {
      setError(createError.message);
      return;
    }
    onCreated(String(data));
  }

  const categoriesForType = CHALLENGE_CATEGORIES.filter((category) =>
    type === "ctf" ? category === "CTF" : type === "chess" ? category === "Chess" : category !== "CTF" && category !== "Chess",
  );

  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="create-challenge-title" className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
      <header className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3 sm:px-6">
        <div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">New event</p><h2 id="create-challenge-title" className="mt-1 text-base font-semibold">Create challenge</h2></div>
        <button type="button" onClick={onClose} aria-label="Close challenge form" className="grid size-9 place-items-center rounded-lg border border-[var(--line)]"><X size={15} /></button>
      </header>
      <form ref={formRef} onSubmit={(event) => void submit(event)} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Challenge title<input required name="title" minLength={4} maxLength={120} className={`${inputClass} mt-1.5`} placeholder="Campus CTF: Spring Qualifier" /></label>
          <label className={labelClass}>Challenge category<select name="category" className={`${inputClass} mt-1.5`} disabled={type === "ctf" || type === "chess"}>{categoriesForType.map((category) => <option key={category}>{category}</option>)}</select></label>
          <label className={labelClass}>Challenge type<select name="challenge_type" value={type} onChange={(event) => setType(event.target.value)} className={`${inputClass} mt-1.5`}>{CHALLENGE_TYPES.map((value) => <option key={value} value={value}>{value === "ctf" ? "CTF (Capture The Flag)" : value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
          <label className={labelClass}>Participation method<select name="participation_mode" value={type === "chess" ? "individual" : mode} onChange={(event) => setMode(event.target.value)} disabled={type === "chess"} className={`${inputClass} mt-1.5`}><option value="individual">Individual</option><option value="team">Team</option><option value="either">Individual or team</option></select></label>
          <label className={labelClass}>Format<select name="format" required className={`${inputClass} mt-1.5`}><option value="online">Online</option><option value="offline">Offline</option><option value="hybrid">Hybrid</option></select></label>
          <label className={labelClass}>Maximum participants or teams<input required type="number" name="max_entries" min={1} max={10000} defaultValue={type === "chess" ? 1 : 32} disabled={type === "chess"} className={`${inputClass} mt-1.5`} /></label>
        </div>
        <label className={labelClass}>Short description<textarea required name="description" minLength={10} maxLength={5000} rows={3} className={`${inputClass} mt-1.5 py-2 leading-5`} placeholder="What participants will do and how the challenge works." /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={labelClass}>Starts (Bangladesh time)<input required type="datetime-local" name="starts_at" className={`${inputClass} mt-1.5`} /></label>
          <label className={labelClass}>Registration deadline<input required type="datetime-local" name="registration_deadline" className={`${inputClass} mt-1.5`} /></label>
          <label className={labelClass}>Ends<input required type="datetime-local" name="ends_at" className={`${inputClass} mt-1.5`} /></label>
        </div>
        {type !== "chess" && <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Game (optional)<select value={gameChoice} onChange={(event) => setGameChoice(event.target.value)} className={`${inputClass} mt-1.5`}><option value="">No game selected</option>{games.map((game) => <option key={game.id} value={game.name}>{game.name}{game.is_custom ? " · custom" : ""}</option>)}<option value="__others__">Others · enter a game name</option></select></label>
          {gameChoice === "__others__" && <label className={labelClass}>Custom game name<input name="custom_game" minLength={2} maxLength={80} className={`${inputClass} mt-1.5`} placeholder="Enter a game" /></label>}
          <label className={labelClass}>Difficulty (optional)<select name="difficulty" className={`${inputClass} mt-1.5`}><option value="">Not specified</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="expert">Expert</option></select></label>
        </div>}
        {mode !== "individual" && type !== "chess" && <div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>Minimum team size<input required type="number" name="team_size_min" min={1} max={100} defaultValue={2} className={`${inputClass} mt-1.5`} /></label><label className={labelClass}>Maximum team size<input required type="number" name="team_size_max" min={1} max={100} defaultValue={5} className={`${inputClass} mt-1.5`} /></label></div>}
        {type === "ctf" && <fieldset className="space-y-3 rounded-lg border border-[var(--line)] p-3 sm:p-4"><legend className="px-1 text-[10px] font-semibold">CTF challenge details</legend><div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>Category<select required name="ctf_category" className={`${inputClass} mt-1.5`}>{["Web", "Crypto", "Forensics", "Reverse Engineering", "OSINT", "Miscellaneous"].map((value) => <option key={value}>{value}</option>)}</select></label><label className={labelClass}>Maximum flag attempts<input name="ctf_max_attempts" type="number" min={1} max={1000} defaultValue={10} className={`${inputClass} mt-1.5`} /></label></div><label className={labelClass}>Instructions<textarea required name="ctf_instructions" minLength={5} maxLength={8000} rows={3} className={`${inputClass} mt-1.5 py-2`} /></label><label className={labelClass}>Expected flag (required, stored privately)<input required name="ctf_flag" minLength={1} maxLength={256} className={`${inputClass} mt-1.5 font-mono`} autoComplete="off" /></label></fieldset>}
        {type === "chess" && <fieldset className="grid gap-3 rounded-lg border border-[var(--line)] p-3 sm:grid-cols-2 sm:p-4"><legend className="px-1 text-[10px] font-semibold">Chess match setup</legend><label className={labelClass}>Match format<select name="chess_format" className={`${inputClass} mt-1.5`}><option value="friendly">Friendly match</option><option value="tournament">Tournament match</option></select></label><label className={labelClass}>Time control (optional)<input name="chess_time_control" maxLength={80} className={`${inputClass} mt-1.5`} placeholder="10+5 rapid" /></label><label className={`${labelClass} sm:col-span-2`}>Opponent (optional)<select name="target_opponent_id" className={`${inputClass} mt-1.5`}><option value="">Open challenge · first eligible player</option>{opponents.map((opponent) => <option key={opponent.id} value={opponent.id}>{opponent.full_name || opponent.username || "Eventify member"}{opponent.username ? ` · @${opponent.username}` : ""}</option>)}</select></label><p className="text-[9px] leading-4 text-[var(--muted)] sm:col-span-2">This creates the match and records mutually confirmed results. Chess gameplay is not embedded.</p></fieldset>}
        <div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>External link (optional)<input type="url" name="external_url" maxLength={2048} className={`${inputClass} mt-1.5`} placeholder="https://…" /></label><label className={labelClass}>Cover image URL (optional)<input type="url" name="cover_image_url" maxLength={2048} className={`${inputClass} mt-1.5`} placeholder="https://…" /></label></div>
        <label className={labelClass}>Tags (comma separated)<input name="tags" maxLength={500} className={`${inputClass} mt-1.5`} placeholder="beginner, campus, online" /></label>
        <label className={labelClass}>Rules<textarea name="rules" maxLength={6000} rows={2} className={`${inputClass} mt-1.5 py-2`} /></label>
        <label className={labelClass}>Requirements<textarea name="requirements" maxLength={4000} rows={2} className={`${inputClass} mt-1.5 py-2`} /></label>
        <label className={labelClass}>Prize details (optional)<textarea name="prize_details" maxLength={2000} rows={2} className={`${inputClass} mt-1.5 py-2`} /></label>
        <label className={labelClass}>Publish<select name="status" className={`${inputClass} mt-1.5`}><option value="open">Open for registration</option><option value="draft">Save as draft</option></select></label>
        {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-[10px] leading-5 text-rose-700"><CircleAlert size={14} className="mt-0.5 shrink-0" />{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-3"><button type="button" onClick={onClose} className="min-h-10 border border-[var(--line)] px-4 text-xs font-semibold">Cancel</button><button type="submit" disabled={busy} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy && <LoaderCircle size={14} className="animate-spin" />}{busy ? "Saving…" : "Create challenge"}</button></div>
      </form>
    </section>
  </div>;
}

export function ChallengeWorkspace({
  userId,
  challenges,
  games,
  chessOpponents,
  page,
  hasMore,
  total,
  mine,
  queryString,
  managedTeams,
  serverNow,
}: {
  userId: string;
  challenges: ChallengeRecord[];
  games: ChallengeGame[];
  chessOpponents: ChallengeOpponent[];
  page: number;
  hasMore: boolean;
  total: number;
  mine: boolean;
  queryString: string;
  managedTeams: ChallengeTeam[];
  serverNow: string;
}) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedGame, setSelectedGame] = useState(new URLSearchParams(queryString).get("game") ?? "");
  const [pageNotice, setPageNotice] = useState("");

  function appendPage(nextPage: number) {
    const params = new URLSearchParams(queryString);
    params.set("page", String(nextPage));
    router.push(`/gaming?${params.toString()}`);
  }

  function chooseGame(game: string) {
    const nextGame = selectedGame === game ? "" : game;
    setSelectedGame(nextGame);
    const params = new URLSearchParams(queryString);
    if (nextGame) params.set("game", nextGame);
    else params.delete("game");
    params.delete("page");
    router.push(`/gaming?${params.toString()}`);
  }

  function handleCreated(id: string) {
    setShowCreate(false);
    setPageNotice("Challenge created.");
    router.push(`/gaming/challenges/${id}`);
    router.refresh();
  }

  return <section className="mx-auto w-full max-w-6xl">
    <header className="grid gap-5 border-b border-[var(--line)] pb-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[10px] text-[var(--muted)]"><Link href="/" className="hover:text-[var(--accent)]">Home</Link><span aria-hidden="true">/</span><span className="text-[var(--foreground)]">Challenges</span></nav>
        <p className="mt-6 text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Play · Build · Compete</p>
        <h1 className="mt-2 font-serif text-4xl font-normal leading-tight sm:text-5xl">Challenges</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Find your next match, CTF, coding sprint, or campus competition.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={mine ? "/gaming" : "/gaming?mine=1"} className="inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-3.5 text-xs font-semibold hover:border-[var(--accent)]"><Trophy size={14} />{mine ? "Discover" : "My challenges"}</Link>
        <button type="button" onClick={() => setShowCreate(true)} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white hover:brightness-110"><Sparkles size={14} />Create Challenge</button>
      </div>
    </header>

    {!mine && <section className="border-b border-[var(--line)] py-6" aria-labelledby="popular-games-title">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Pick your arena</p><h2 id="popular-games-title" className="mt-1 text-base font-semibold">Popular games</h2></div><button type="button" onClick={() => { if (selectedGame) chooseGame(selectedGame); document.getElementById("challenge-results")?.scrollIntoView({ behavior: "smooth" }); }} className="text-[10px] font-semibold text-[var(--muted)] hover:text-[var(--accent)]">Clear game</button></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {POPULAR_GAMES.map((game) => {
          const available = games.some((item) => item.name.toLocaleLowerCase() === game.toLocaleLowerCase());
          return <button key={game} type="button" aria-pressed={selectedGame === game} disabled={!available} onClick={() => chooseGame(game)} className={`flex min-h-14 min-w-0 items-center gap-2 border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${selectedGame === game ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] hover:border-[var(--accent)]"}`} title={available ? game : "Apply the challenges migration to enable game selection"}><span className="grid size-8 shrink-0 place-items-center rounded-md bg-[var(--background)] text-[var(--accent)]"><Gamepad2 size={15} /></span><span className="min-w-0 truncate text-[9px] font-semibold">{game}</span></button>;
        })}
      </div>
      {selectedGame && <p className="mt-2 text-[9px] text-[var(--muted)]" role="status">Filtering by {selectedGame}. Create Challenge will use this game.</p>}
    </section>}

    <section id="challenge-results" className="pt-6" aria-labelledby="challenge-results-title">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">{mine ? "Your activity" : "Open calls"}</p><h2 id="challenge-results-title" className="mt-1 text-xl font-semibold">{mine ? "My Challenges" : "Discover challenges"}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{total} {total === 1 ? "challenge" : "challenges"}</p></div></div>
      <form action="/gaming" method="get" className="grid gap-2 border-b border-[var(--line)] py-4 sm:grid-cols-2 lg:grid-cols-5">
        {mine && <input type="hidden" name="mine" value="1" />}
        {selectedGame && <input type="hidden" name="game" value={selectedGame} />}
        <label className="relative"><span className="sr-only">Search title, game, or creator</span><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input name="q" defaultValue={new URLSearchParams(queryString).get("q") ?? ""} placeholder="Title, game, or creator" className={`${inputClass} pl-9`} /></label>
        <label><span className="sr-only">Category</span><select name="category" defaultValue={new URLSearchParams(queryString).get("category") ?? ""} className={inputClass}><option value="">All categories</option>{CHALLENGE_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label><span className="sr-only">Format</span><select name="format" defaultValue={new URLSearchParams(queryString).get("format") ?? ""} className={inputClass}><option value="">All formats</option><option value="online">Online</option><option value="offline">Offline</option><option value="hybrid">Hybrid</option></select></label>
        <label><span className="sr-only">Participation</span><select name="participation" defaultValue={new URLSearchParams(queryString).get("participation") ?? ""} className={inputClass}><option value="">Any participation</option><option value="individual">Individual</option><option value="team">Team</option><option value="either">Either</option></select></label>
        <div className="flex gap-2"><label className="min-w-0 flex-1"><span className="sr-only">Status</span><select name="status" defaultValue={new URLSearchParams(queryString).get("status") ?? (mine ? "all" : "open")} className={inputClass}><option value="all">All statuses</option>{["open", "full", "ongoing", "completed", "cancelled"].map((status) => <option key={status}>{status}</option>)}</select></label><label className="min-w-0 flex-1"><span className="sr-only">Sort challenges</span><select name="sort" defaultValue={new URLSearchParams(queryString).get("sort") ?? "upcoming"} className={inputClass}><option value="upcoming">Upcoming</option><option value="newest">Recently created</option></select></label><button className="grid size-10 shrink-0 place-items-center bg-[var(--accent-strong)] text-white" aria-label="Apply filters"><Search size={15} /></button></div>
      </form>

      {pageNotice && <p role="status" className="mt-3 flex items-center gap-2 text-[10px] text-emerald-700"><Check size={13} />{pageNotice}<button type="button" onClick={() => setPageNotice("")} className="ml-auto" aria-label="Dismiss message"><X size={12} /></button></p>}
      {challenges.length ? <div>
        {challenges.map((challenge) => <ChallengeCard key={challenge.id} challenge={challenge} userId={userId} teams={managedTeams} serverNow={serverNow} />)}
        <div className="flex items-center justify-between py-5"><button type="button" onClick={() => appendPage(Math.max(1, page - 1))} disabled={page <= 1} className="min-h-9 border border-[var(--line)] px-3 text-[10px] disabled:opacity-40">Previous</button><span className="text-[9px] text-[var(--muted)]">Page {page}</span><button type="button" onClick={() => appendPage(page + 1)} disabled={!hasMore} className="min-h-9 border border-[var(--line)] px-3 text-[10px] disabled:opacity-40">Next</button></div>
      </div> : <div className="grid min-h-56 place-items-center border-b border-[var(--line)] py-10 text-center"><div><span className="mx-auto grid size-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--background)] text-[var(--accent)]"><Hash size={18} /></span><h3 className="mt-3 text-sm font-semibold">{mine ? "Your challenge list is clear" : "No challenges match these filters"}</h3><p className="mt-1 max-w-sm text-[10px] leading-5 text-[var(--muted)]">{mine ? "Challenges you create or join will appear here." : "Try changing the filters or create the first challenge for your community."}</p>{!mine && <button type="button" onClick={() => setShowCreate(true)} className="mt-3 min-h-9 border border-[var(--line)] px-3 text-[10px] font-semibold hover:border-[var(--accent)]">Create a challenge</button>}</div></div>}
    </section>
    {showCreate && <ChallengeCreateForm games={games} opponents={chessOpponents} initialGame={selectedGame} onClose={() => setShowCreate(false)} onCreated={handleCreated} />}
  </section>;
}