"use client";

import Link from "next/link";
import { CalendarDays, Compass, LoaderCircle, Search, UsersRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

type SearchItem = {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  category?: string;
  type: "event" | "team";
};

const kinds = [
  { id: "all", label: "All", icon: Search },
  { id: "event", label: "Events", icon: CalendarDays },
  { id: "team", label: "Teams", icon: UsersRound },
] as const;

const typeLabel: Record<SearchItem["type"], string> = {
  event: "Event",
  team: "Team",
};

export function GlobalSearchWorkspace() {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<(typeof kinds)[number]["id"]>("all");
  const [category, setCategory] = useState("all");
  const [categories, setCategories] = useState<Array<{ label: string; slug: string }>>([]);
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void Promise.all([
      supabase.from("event_categories").select("name,slug"),
      supabase.from("team_categories").select("name,slug"),
    ]).then(([events, teams]) => {
      if (events.error || teams.error) {
        setErrorMessage(events.error?.message ?? teams.error?.message ?? "Could not load search categories.");
        return;
      }
      if (active) {
        const values = [...(events.data ?? []), ...(teams.data ?? [])]
          .map(({ name, slug }) => ({ label: name, slug }))
          .filter((item, index, list) => list.findIndex((other) => other.slug === item.slug) === index)
          .sort((a, b) => a.label.localeCompare(b.label));
        setCategories(values);
      }
    });
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    const term = query.trim().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").slice(0, 80);
    if (!supabase || term.length < 2) {
      const timer = setTimeout(() => {
        setResults([]);
        setLoading(false);
        if (!supabase) setErrorMessage("Connect Supabase to search Eventify.");
        else setErrorMessage("");
      }, 0);
      return () => clearTimeout(timer);
    }
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMessage("");
      const like = `%${term}%`;
      const wanted = kind === "all" ? ["event", "team"] : [kind];
      const requests: Array<() => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>> = [];
      if (wanted.includes("event")) {
        let events = supabase.from("events").select("id,slug,title,description,starts_at,category:event_categories!inner(name,slug)")
          .in("status", ["Published", "Ongoing"]).or(`title.ilike.${like},description.ilike.${like}`).order("starts_at").limit(15);
        if (category !== "all") events = events.eq("category.slug", category);
        requests.push(() => events);
      }
      if (wanted.includes("team")) {
        let teams = supabase.from("teams").select("id,username,name,description,visibility,skills_required,category:team_categories!inner(name,slug)")
          .eq("status", "active").eq("visibility", "public").or(`name.ilike.${like},description.ilike.${like},username.ilike.${like}`).order("name").limit(15);
        if (category !== "all") teams = teams.eq("category.slug", category);
        requests.push(() => teams);
      }
      const responses = await Promise.all(requests.map((request) => request()));
      if (!active) return;
      const failed = responses.find((response) => response.error);
      if (failed?.error) {
        setErrorMessage(failed.error.message);
        setResults([]);
        setLoading(false);
        return;
      }
      const items: SearchItem[] = [];
      responses.forEach((response, index) => {
        const type = wanted[index] as SearchItem["type"];
        for (const raw of response.data ?? []) {
          const row = raw as Record<string, unknown>;
          const categoryValue = row.category as { name?: string } | Array<{ name?: string }> | null;
          const categoryName = Array.isArray(categoryValue) ? categoryValue[0]?.name : categoryValue?.name;
          if (type === "event") items.push({ id: String(row.id), title: String(row.title), subtitle: `Upcoming · ${new Date(String(row.starts_at)).toLocaleDateString()}`, href: `/events/${row.slug}`, category: categoryName, type });
          if (type === "team") items.push({ id: String(row.id), title: String(row.name), subtitle: String(row.description || `${row.visibility} team`), href: `/teams/${row.username}`, category: categoryName, type });
        }
      });
      setResults(items);
      setLoading(false);
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [category, kind, query, supabase]);

  return <section className="rise-in mx-auto w-full max-w-5xl">
    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Explore Eventify</p>
    <h1 className="mt-2 text-3xl font-semibold">Find your next thing.</h1>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Search events and student teams.</p>
    <label className="mt-6 flex min-h-12 items-center gap-3 rounded-xl border bg-[var(--surface)] px-4 shadow-sm focus-within:border-[var(--accent)]"><Search size={17} className="shrink-0 text-[var(--muted)]" /><input value={query} onChange={(event) => setQuery(event.target.value)} autoFocus placeholder="Search events and teams…" aria-label="Search Eventify" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted)]" />{loading && <LoaderCircle size={16} className="animate-spin text-[var(--accent)]" />}</label>
    <div className="mt-4 flex flex-wrap items-center gap-2">{kinds.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => setKind(id)} className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 text-[10px] font-semibold", kind === id ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:border-[var(--accent)]")}><Icon size={13} />{label}</button>)}<select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category" className="ml-auto min-h-8 max-w-48 rounded-lg border bg-[var(--surface)] px-2 text-[10px]"><option value="all">All categories</option>{categories.map((item) => <option key={item.slug} value={item.slug}>{item.label}</option>)}</select></div>
    {errorMessage && <p role="alert" className="mt-5 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-600">{errorMessage}</p>}
    <div className="mt-6 overflow-hidden rounded-2xl border bg-[var(--surface)]">
      {!query.trim() ? <div className="px-5 py-16 text-center"><Compass size={24} className="mx-auto text-[var(--accent)]" /><h2 className="mt-3 text-sm font-semibold">What are you looking for?</h2><p className="mt-1 text-xs text-[var(--muted)]">Enter at least two characters to search live platform data.</p></div>
        : query.trim().length < 2 ? <p className="p-8 text-center text-xs text-[var(--muted)]">Enter one more character to search.</p>
          : loading ? <p className="p-10 text-center text-xs text-[var(--muted)]">Searching Eventify…</p>
            : results.length ? results.map((item) => <article key={`${item.type}-${item.id}`} className="flex items-center gap-3 border-b p-4 last:border-0 hover:bg-[var(--background)]"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">{item.type === "event" ? <CalendarDays size={16} /> : <UsersRound size={16} />}</span><Link href={item.href} className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-xs font-semibold">{item.title}<span className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[8px] font-medium text-[var(--muted)]">{typeLabel[item.type]}</span>{item.category && <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[8px] text-[var(--accent)]">{item.category}</span>}</span><span className="mt-1 block truncate text-[10px] text-[var(--muted)]">{item.subtitle}</span></Link></article>)
              : <div className="px-5 py-14 text-center"><Search size={20} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 text-sm font-semibold">No matches found</h2><p className="mt-1 text-xs text-[var(--muted)]">Try another phrase or choose a different category.</p></div>}
    </div>
    <p className="mt-3 text-right text-[9px] text-[var(--muted)]">Results are loaded from your connected Eventify database.</p>
  </section>;
}
