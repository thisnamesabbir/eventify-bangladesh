import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarCheck2, ChevronLeft } from "lucide-react";
import { EventCard } from "@/components/events/event-card";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { EventRecord } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";

async function MyEventRegistrationsContent() {
  await io();
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data: registrations, error: registrationError } = await supabase
    .from("event_registrations")
    .select("event_id, status, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (registrationError) throw new Error(`Could not load your registrations: ${registrationError.message}`);

  const eventIds = (registrations ?? []).map((registration) => registration.event_id as string);
  let events: EventRecord[] = [];
  if (eventIds.length) {
    const { data, error } = await supabase
      .from("events")
      .select("id, slug, title, banner_image_url, description, category_id, event_type, venue, starts_at, ends_at, registration_deadline, max_participants, registration_count, entry_fee, prize_information, rules, organizer_id, contact_information, status, rejection_reason, created_at, is_featured, event_categories(id,name,slug,description)")
      .in("id", eventIds);
    if (error) throw new Error(`Could not load registered events: ${error.message}`);
    const records = (data ?? []) as EventRecord[];
    const organizerIds = [...new Set(records.map((event) => event.organizer_id))];
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, institution")
      .in("id", organizerIds);
    if (profileError) throw new Error(`Could not load event organizers: ${profileError.message}`);
    const organizerById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    events = records.map((event) => ({ ...event, organizer: organizerById.get(event.organizer_id) ?? null }));
  }

  const statusByEvent = new Map((registrations ?? []).map((registration) => [
    registration.event_id as string,
    registration.status as string,
  ]));
  const eventById = new Map(events.map((event) => [event.id, event]));

  return (
    <section className="rise-in mx-auto w-full max-w-7xl">
      <Link href="/events" className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"><ChevronLeft size={14} /> Discover events</Link>
      <div className="mt-7 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><CalendarCheck2 size={19} /></span>
        <div><h1 className="text-2xl font-semibold">Your registrations</h1><p className="mt-1 text-xs text-[var(--muted)]">Check your event status and manage your registration.</p></div>
      </div>
      {eventIds.length ? (
        <div className="mt-6 border-y border-[var(--line)]">
          {eventIds.map((id) => {
            const event = eventById.get(id);
            if (!event) return null;
            const registrationStatus = statusByEvent.get(id);
            return <EventCard key={id} event={event} registrationStatus={registrationStatus} />;
          })}
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border bg-[var(--surface)] p-12 text-center">
          <p className="text-sm font-semibold">No registrations yet</p>
          <p className="mt-2 text-xs text-[var(--muted)]">When you register for an event, its current status will appear here.</p>
          <Link href="/events" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Explore events</Link>
        </div>
      )}
    </section>
  );
}

export default function MyEventRegistrationsPage() {
  return (
    <Suspense fallback={<div className="min-h-[32rem] animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading event registrations" />}>
      <MyEventRegistrationsContent />
    </Suspense>
  );
}
