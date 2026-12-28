import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { Bookmark, ChevronLeft } from "lucide-react";
import { EventCard } from "@/components/events/event-card";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getDiscoverableEvents } from "@/lib/events/queries";

async function SavedEventsContent() {
  await io();
  const user = await getCurrentUser();
  if (!user) return null;
  const events = await getDiscoverableEvents({ bookmarkedBy: user.id });

  return (
    <section className="rise-in mx-auto w-full max-w-7xl">
      <Link href="/events" className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"><ChevronLeft size={14} /> Discover events</Link>
      <div className="mt-7 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><Bookmark size={19} /></span>
        <div><h1 className="text-2xl font-semibold">Saved events</h1><p className="mt-1 text-xs text-[var(--muted)]">A shortlist of events you want to come back to.</p></div>
      </div>
      {events.length ? (
        <div className="mt-6 border-y border-[var(--line)]">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>
      ) : (
        <div className="mt-6 rounded-2xl border bg-[var(--surface)] p-12 text-center">
          <p className="text-sm font-semibold">Nothing saved yet</p>
          <p className="mt-2 text-xs text-[var(--muted)]">Bookmark events you like and they’ll show up here.</p>
          <Link href="/events" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Explore events</Link>
        </div>
      )}
    </section>
  );
}

export default function SavedEventsPage() {
  return (
    <Suspense fallback={<div className="min-h-[32rem] animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading saved events" />}>
      <SavedEventsContent />
    </Suspense>
  );
}
