import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarDays, MapPin, Search } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getOpportunityBookmarkIds, getOpportunityDiscovery } from "@/lib/opportunities/queries";
import { formatOpportunityDate } from "@/lib/opportunities/dates";
import { OpportunityBookmarkButton } from "@/components/opportunities/bookmark-button";

export const metadata: Metadata = {
  title: "Opportunities",
  description: "Discover published opportunities for students across Bangladesh.",
};

type Props = PageProps<"/opportunities">;

function deadlineLabel(value: string | null) {
  if (!value) return "No deadline provided";
  const date = formatOpportunityDate(value);
  if (!date) return "Deadline details unavailable";
  return new Date(value).getTime() <= Date.now() ? `Deadline passed · ${date}` : `Deadline ${date}`;
}

async function OpportunitiesContent({ filters }: { filters: { q: string; category: string; location: string; mode: string } }) {
  await io();
  const [discovery, user] = await Promise.all([getOpportunityDiscovery(filters), getCurrentUser()]);
  const { opportunities, categories, error } = discovery;
  const savedState = user ? await getOpportunityBookmarkIds(user.id, opportunities.map((item) => item.id)) : { ids: new Set<string>(), error: null };
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));
  const inputClass = "h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none transition focus:border-[var(--accent)]";

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
      <header className="max-w-3xl border-b border-[var(--line)] pb-7">
        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Discover · Participate · Grow</p>
        <h1 className="mt-2 font-serif text-4xl font-normal sm:text-5xl">Opportunities</h1>
        <p className="mt-4 text-sm leading-6 text-[var(--muted)]">Explore verified opportunities published by their organizers. Deadlines, eligibility, and application details are shown only when provided.</p>
        <div className="mt-5 flex flex-wrap gap-3 text-xs">
          <Link href="/opportunities/applications" className="font-semibold text-[var(--accent)] underline underline-offset-4">My applications &amp; saved</Link>
        </div>
      </header>

      <form action="/opportunities" className="mt-7 border-y border-[var(--line)] py-4">
        <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"><Search size={14} className="text-[var(--accent)]" />Search and refine</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.5fr)_1fr_1fr_1fr_auto]">
          <label><span className="sr-only">Search opportunities</span><input className={inputClass} name="q" defaultValue={filters.q} maxLength={80} placeholder="Search opportunities…" /></label>
          <label><span className="sr-only">Category</span><select className={inputClass} name="category" defaultValue={filters.category}><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label><span className="sr-only">Location</span><input className={inputClass} name="location" defaultValue={filters.location} maxLength={100} placeholder="Location" /></label>
          <label><span className="sr-only">Format</span><select className={inputClass} name="mode" defaultValue={filters.mode}><option value="">Online and offline</option><option value="online">Online</option><option value="offline">Offline</option></select></label>
          <button className="h-11 bg-[var(--accent-strong)] px-5 text-sm font-semibold text-white transition hover:brightness-110">Apply filters</button>
        </div>
      </form>

      {!error && <div className="mt-5 flex items-center justify-between gap-4 text-xs text-[var(--muted)]">
        <p>{opportunities.length} published {opportunities.length === 1 ? "opportunity" : "opportunities"}{opportunities.length === 100 ? " · showing the latest 100" : ""}</p>
        {(filters.q || filters.category || filters.location || filters.mode) && <Link href="/opportunities" className="font-semibold text-[var(--accent)]">Clear filters</Link>}
      </div>}

      {error ? (
        <div role="alert" className="mt-10 border-y border-rose-500/20 py-10 text-center">
          <h2 className="font-serif text-2xl">Opportunities are temporarily unavailable</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
        </div>
      ) : opportunities.length ? (
        <>
        {savedState.error && <p role="status" className="mt-3 text-xs text-rose-600">{savedState.error}</p>}
        <div className="mt-3 border-t border-[var(--line)]">
          {opportunities.map((item) => {
            const categoryName = item.category_id ? categoryById.get(item.category_id) : null;
            return (
              <article key={item.id} className="grid gap-4 border-b border-[var(--line)] py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                    <span>{categoryName ?? item.opportunity_type}</span>
                    <span>{item.location_mode === "unspecified" ? "Format not specified" : item.location_mode}</span>
                    {item.participation_mode === "team" && <span>Team applications</span>}
                  </div>
                  <h2 className="mt-2 font-serif text-2xl"><Link href={`/opportunities/${item.slug}`} className="transition hover:text-[var(--accent)]">{item.title}</Link></h2>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">{item.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[10px] text-[var(--muted)]">
                    <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} />{deadlineLabel(item.deadline)}</span>
                    {item.location && <span className="inline-flex items-center gap-1.5"><MapPin size={13} />{item.location}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 sm:flex-col sm:items-stretch">
                  <Link href={`/opportunities/${item.slug}`} className="inline-flex min-h-9 items-center justify-center border border-[var(--line)] px-3 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]">View details</Link>
                  <OpportunityBookmarkButton opportunityId={item.id} initialSaved={savedState.ids.has(item.id)} />
                </div>
              </article>
            );
          })}
        </div>
        </>
      ) : (
        <div className="mt-10 border-y border-[var(--line)] py-14 text-center">
          <h2 className="font-serif text-2xl">No published opportunities found</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Try changing your filters or check back when organizers publish an opportunity.</p>
        </div>
      )}
    </main>
  );
}

async function SearchFilterContent({ searchParams }: { searchParams: Props["searchParams"] }) {
  const params = await searchParams;
  const filters = {
    q: typeof params.q === "string" ? params.q : "",
    category: typeof params.category === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.category) ? params.category : "",
    location: typeof params.location === "string" ? params.location : "",
    mode: typeof params.mode === "string" ? params.mode : "",
  };
  return <OpportunitiesContent filters={filters} />;
}

export default function OpportunitiesPage({ searchParams }: Props) {
  return <Suspense fallback={<main className="mx-auto min-h-[50vh] max-w-[1200px] animate-pulse px-4 py-14" aria-label="Loading opportunities" />}><SearchFilterContent searchParams={searchParams} /></Suspense>;
}
