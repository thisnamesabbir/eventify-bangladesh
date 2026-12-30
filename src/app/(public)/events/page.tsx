import type { Metadata } from "next";
import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, ArrowUpRight, CalendarRange, MapPin, SearchX, UserRound, Video } from "lucide-react";
import { EventCard } from "@/components/events/event-card";
import { EventFilters } from "@/components/events/event-filters";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getDiscoverableEvents, getEventCategories, hasEventManagementAccess, isEventAdmin } from "@/lib/events/queries";
import { formatEventDate, getEventCategoryName, isEventRegistrationWindowOpen, type EventRecord } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationIdentity } from "@/lib/organization/server";
import { WorkspaceShell } from "@/components/workspace-shell";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Discover events",
  description: "Browse upcoming student events, competitions, and workshops on Eventify.",
};

function firstValue(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function EventSpotlight({ event, editorial }: { event: EventRecord; editorial: boolean }) {
  const category = getEventCategoryName(event.event_categories);
  const registrationOpen =
    event.registration_count < event.max_participants &&
    isEventRegistrationWindowOpen(event.registration_deadline, event.starts_at);

  return (
    <article className="grid overflow-hidden border-y border-[var(--line)] bg-[var(--surface)] lg:grid-cols-[1.2fr_0.8fr]">
      <Link href={`/events/${event.slug}`} aria-label={`View ${event.title}`} className="group relative block min-h-[280px] overflow-hidden bg-[var(--surface-raised)] sm:min-h-[380px]">
        {event.banner_image_url ? (
          <Image
            src={event.banner_image_url}
            alt=""
            fill
            unoptimized
            priority
            sizes="(max-width: 1024px) 100vw, 65vw"
            className="object-cover transition duration-700 group-hover:scale-[1.025]"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[var(--surface-raised)]">
            <span className="font-serif text-8xl text-[var(--accent)]/35">{event.title.slice(0, 1)}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#101b2a]/75 via-transparent to-transparent" />
        <span className="absolute left-4 top-4 border border-white/30 bg-[#101b2a]/85 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-white">
          {editorial ? "Eventify pick" : "Coming up"}
        </span>
        <span className="absolute bottom-4 left-4 text-[10px] font-medium uppercase tracking-[0.13em] text-white/85">
          {category ?? "Student event"}{event.is_featured ? " · Featured" : ""}
        </span>
      </Link>

      <div className="flex flex-col justify-between p-5 sm:p-7 lg:p-8">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">On the calendar</p>
          <h2 className="mt-3 font-serif text-3xl font-normal leading-tight sm:text-4xl">{event.title}</h2>
          <p className="mt-4 line-clamp-3 text-sm leading-6 text-[var(--muted)]">{event.description}</p>
          <div className="mt-5 space-y-3 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
            <p className="flex items-center gap-2"><span className="grid size-7 shrink-0 place-items-center bg-[var(--accent-soft)] text-[var(--accent)]"><CalendarRange size={14} /></span>{formatEventDate(event.starts_at)}</p>
            <p className="flex items-center gap-2"><span className="grid size-7 shrink-0 place-items-center bg-[var(--accent-soft)] text-[var(--accent)]">{event.event_type === "Online" ? <Video size={14} /> : <MapPin size={14} />}</span>{event.event_type === "Online" ? "Online event" : event.venue}</p>
            <p className="flex items-center gap-2"><span className="grid size-7 shrink-0 place-items-center bg-[var(--accent-soft)] text-[var(--accent)]"><UserRound size={14} /></span>{event.organizer?.full_name ?? "Event organizer"}{event.organizer?.institution ? ` · ${event.organizer.institution}` : ""}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
          <span className={`inline-flex items-center gap-2 text-xs font-semibold ${registrationOpen ? "text-[var(--success)]" : "text-[var(--muted)]"}`}>
            <span className={`size-2 rounded-full ${registrationOpen ? "bg-[var(--success)]" : "bg-[var(--muted)]"}`} />
            {event.registration_count >= event.max_participants ? "Full" : registrationOpen ? "Registration open" : "Registration closed"}
          </span>
          <Link href={`/events/${event.slug}`} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white transition hover:brightness-110">
            View event <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </article>
  );
}

function SectionTitle({ eyebrow, title, detail, href, id }: { eyebrow: string; title: string; detail: string; href?: string; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-4">
      <div>
        <p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent)]">{eyebrow}</p>
        <h2 id={id} className="mt-1.5 font-serif text-2xl font-normal sm:text-3xl">{title}</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">{detail}</p>
      </div>
      {href && <Link href={href} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] transition hover:text-[var(--accent)]">View all <ArrowRight size={14} /></Link>}
    </div>
  );
}

async function EventsContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const search = await searchParams;
  const query = firstValue(search.q).slice(0, 80);
  const requestedCategory = firstValue(search.category);
  const date = firstValue(search.date);
  const eventType = firstValue(search.type);
  const categories = await getEventCategories();
  const selectedCategory = categories.some((item) => item.id === requestedCategory) ? requestedCategory : "";
  const [user, events, featuredEvents, recentEvents] = await Promise.all([
    getCurrentUser(),
    getDiscoverableEvents({ search: query, category: selectedCategory, date, eventType, upcomingOnly: true }),
    getDiscoverableEvents({ search: query, category: selectedCategory, date, eventType, upcomingOnly: true, featuredOnly: true }),
    getDiscoverableEvents({ search: query, category: selectedCategory, date, eventType, upcomingOnly: true, sortBy: "created_at" }),
  ]);
  const [eventAdmin, eventManagementAccess] = user
    ? await Promise.all([isEventAdmin(user.id), hasEventManagementAccess(user.id)])
    : [false, false];
  const supabase = await createClient();
  const { data: profile, error: profileError } = user
    ? await supabase.from("profiles").select("interests").eq("id", user.id).maybeSingle()
    : { data: null, error: null };
  if (profileError) throw new Error(`Could not load event recommendations: ${profileError.message}`);

  const upcoming = events;
  const spotlight = featuredEvents[0] ?? upcoming[0] ?? null;
  const remaining = upcoming.filter((event) => event.id !== spotlight?.id);
  const interests = ((profile?.interests ?? []) as string[]).map((interest) => interest.trim().toLocaleLowerCase()).filter(Boolean);
  const scoredRecommendations = remaining.map((event) => {
    const category = getEventCategoryName(event.event_categories)?.toLocaleLowerCase() ?? "";
    const description = `${event.title} ${event.description}`.toLocaleLowerCase();
    const interestScore = interests.reduce((score, interest) => score + (category.includes(interest) || interest.includes(category) || description.includes(interest) ? 1 : 0), 0);
    return { event, interestScore };
  });
  const hasInterestMatches = interests.length > 0 && scoredRecommendations.some((item) => item.interestScore > 0);
  const recommended = [...scoredRecommendations]
    .sort((a, b) => hasInterestMatches
      ? b.interestScore - a.interestScore || b.event.registration_count - a.event.registration_count
      : b.event.registration_count - a.event.registration_count || new Date(a.event.starts_at).getTime() - new Date(b.event.starts_at).getTime())
    .slice(0, 3)
    .map(({ event }) => event);
  const recommendedIds = new Set(recommended.map((event) => event.id));
  const recentlyAdded = [...recentEvents]
    .filter((event) => event.id !== spotlight?.id)
    .filter((event) => !recommendedIds.has(event.id))
    .slice(0, 3);
  const excludedIds = new Set([spotlight?.id, ...recommended.map((event) => event.id), ...recentlyAdded.map((event) => event.id)].filter(Boolean));
  const otherUpcoming = remaining.filter((event) => !excludedIds.has(event.id)).slice(0, 12);

  return (
    <section className="event-page rise-in mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="grid gap-6 border-b border-[var(--line)] pb-7 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--muted)]">
            <Link href="/" className="transition hover:text-[var(--foreground)]">Overview</Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--foreground)]">Events</span>
          </div>
          <p className="mt-7 flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.19em] text-[var(--accent)]"><span className="h-px w-7 bg-current" />A calendar with possibility</p>
          <h1 className="mt-3 max-w-3xl font-serif text-4xl font-normal leading-tight sm:text-5xl lg:text-6xl">Find something worth showing up for.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">Explore upcoming workshops, competitions, and campus events published by Eventify administrators.</p>
        </div>
        {(eventManagementAccess || eventAdmin) && <div className="flex flex-wrap gap-2">
          {(eventManagementAccess || eventAdmin) && <Link href="/events/manage" className="inline-flex min-h-10 items-center gap-2 border bg-[var(--surface)] px-4 text-xs font-semibold transition hover:border-[var(--accent)]">
            <CalendarRange size={15} /> Organizer tools
          </Link>}
        </div>}
      </header>

      <nav aria-label="Event categories" className="flex gap-2 overflow-x-auto border-b border-[var(--line)] py-3">
        <Link href="/events" aria-current={!selectedCategory ? "page" : undefined} className={`shrink-0 border px-3 py-2 text-[10px] font-semibold transition ${!selectedCategory ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}>
          All events
        </Link>
        {categories.map((category) => (
          <Link key={category.id} href={`/events?category=${category.id}`} aria-current={selectedCategory === category.id ? "page" : undefined} className={`shrink-0 border px-3 py-2 text-[10px] font-semibold transition ${selectedCategory === category.id ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}>
            {category.name}
          </Link>
        ))}
      </nav>

      <div className="mt-5">
        <EventFilters categories={categories} search={query} category={selectedCategory} date={date} eventType={eventType} />
      </div>

      {(query || selectedCategory || date || eventType) ? (
        <section className="mt-8" aria-labelledby="results-title">
          <SectionTitle id="results-title" eyebrow="Your search" title="Matching events" detail={`Showing ${upcoming.length} upcoming ${upcoming.length === 1 ? "event" : "events"} that match these filters.`} />
          {upcoming.length ? (
            <div className="mt-2">{upcoming.map((event) => <EventCard key={event.id} event={event} />)}</div>
          ) : (
            <div className="border-b border-[var(--line)] px-4 py-14 text-center">
              <SearchX size={21} className="mx-auto text-[var(--muted)]" />
              <h2 id="results-title" className="mt-4 font-serif text-2xl">No upcoming events match.</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">Change a filter or clear your search to see other opportunities.</p>
              <Link href="/events" className="mt-5 inline-flex min-h-10 items-center border px-4 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]">Clear filters</Link>
            </div>
          )}
        </section>
      ) : (
        <>
          {spotlight ? (
            <section className="mt-8" aria-label="Featured event">
              <EventSpotlight event={spotlight} editorial={Boolean(spotlight.is_featured)} />
            </section>
          ) : (
            <section className="mt-8 border-y border-[var(--line)] bg-[var(--surface)] px-5 py-10 sm:px-8">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">The calendar is open</p>
              <h2 className="mt-2 max-w-xl font-serif text-3xl font-normal">No upcoming events have been published yet.</h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--muted)]">Check back as administrators publish new opportunities.</p>
            </section>
          )}

          {recommended.length > 0 && (
            <section className="mt-12">
              <SectionTitle
                eyebrow={hasInterestMatches ? "Based on your interests" : "By student activity"}
                title={hasInterestMatches ? "Recommended for you" : "Popular with students"}
                detail={hasInterestMatches ? "Upcoming events connected to interests on your profile." : "Upcoming events with the most registrations so far."}
              />
              <div className="mt-2">{recommended.map((event) => <EventCard key={event.id} event={event} />)}</div>
            </section>
          )}

          {recentlyAdded.length > 0 && (
            <section className="mt-12">
              <SectionTitle eyebrow="Fresh on Eventify" title="Recently added" detail="The latest upcoming events published by organizers." />
              <div className="mt-2">{recentlyAdded.map((event) => <EventCard key={event.id} event={event} />)}</div>
            </section>
          )}

          {otherUpcoming.length > 0 && (
            <section className="mt-12">
              <SectionTitle eyebrow="Plan ahead" title="More upcoming events" detail={`${otherUpcoming.length} more opportunities on the calendar.`} />
              <div className="mt-2">{otherUpcoming.map((event) => <EventCard key={event.id} event={event} />)}</div>
            </section>
          )}
        </>
      )}

      <nav aria-label="Event shortcuts" className="mt-12 flex flex-wrap gap-x-6 gap-y-3 border-t border-[var(--line)] py-5 text-xs">
        <Link href="/events/registrations" className="font-semibold text-[var(--muted)] transition hover:text-[var(--accent)]">Your registrations <ArrowRight size={13} className="ml-1 inline" /></Link>
        <Link href="/events/saved" className="font-semibold text-[var(--muted)] transition hover:text-[var(--accent)]">Saved events <ArrowRight size={13} className="ml-1 inline" /></Link>
      </nav>
    </section>
  );
}

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const content = (
    <Suspense fallback={<div className="min-h-[40rem] animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading events" />}>
      <EventsContent searchParams={searchParams} />
    </Suspense>
  );

  if (!user) return content;

  const [identity, eventAdmin, eventManagementAccess] = await Promise.all([
    getOrganizationIdentity(),
    isEventAdmin(user.id),
    hasEventManagementAccess(user.id),
  ]);

  return (
    <WorkspaceShell
      identity={identity}
      showEventManagement={eventAdmin || eventManagementAccess}
    >
      {content}
    </WorkspaceShell>
  );
}
