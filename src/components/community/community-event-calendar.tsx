"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, ExternalLink, MapPin, Plus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type OfficialCalendarEvent = {
  id: string;
  slug: string;
  title: string;
  description: string;
  banner_image_url: string | null;
  starts_at: string;
  ends_at: string;
  venue: string | null;
  event_type: string;
  status: string;
  registration_count: number;
};

function eventDate(value: string) {
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export function CommunityEventCalendar({
  communityId,
  events: initialEvents,
  candidates,
  canAddEvents,
  calendarSchemaReady,
}: {
  communityId: string;
  events: OfficialCalendarEvent[];
  candidates: OfficialCalendarEvent[];
  canAddEvents: boolean;
  calendarSchemaReady: boolean;
}) {
  const [events, setEvents] = useState(initialEvents);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const supabase = useMemo(() => createClient(), []);
  const linkedIds = new Set(events.map((event) => event.id));
  const availableCandidates = candidates.filter((event) => !linkedIds.has(event.id));

  async function addEvent() {
    if (!selectedEventId || busy) return;
    const selected = availableCandidates.find((event) => event.id === selectedEventId);
    if (!selected) {
      setError("The event list changed. Refresh the page and try again.");
      return;
    }
    setBusy(true);
    setError("");
    let addError: Error | { message: string } | null = null;
    try {
      ({ error: addError } = await supabase.rpc("add_community_calendar_event", {
        target_community_id: communityId,
        target_event_id: selectedEventId,
      }).abortSignal(AbortSignal.timeout(20_000)));
    } catch (requestError) {
      addError = requestError instanceof Error ? requestError : new Error(String(requestError));
    }
    if (addError) {
      setError(`Could not add this official event: ${addError.message}`);
      setBusy(false);
      return;
    }
    setEvents((current) => [...current, selected].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
    setSelectedEventId("");
    setBusy(false);
  }

  async function removeEvent(eventId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    let removeError: Error | { message: string } | null = null;
    try {
      ({ error: removeError } = await supabase.rpc("remove_community_calendar_event", {
        target_community_id: communityId,
        target_event_id: eventId,
      }).abortSignal(AbortSignal.timeout(20_000)));
    } catch (requestError) {
      removeError = requestError instanceof Error ? requestError : new Error(String(requestError));
    }
    if (removeError) {
      setError(`Could not remove this calendar link: ${removeError.message}`);
      setBusy(false);
      return;
    }
    setEvents((current) => current.filter((event) => event.id !== eventId));
    setBusy(false);
  }

  return (
    <section aria-labelledby="community-calendar-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Official Eventify events</p>
          <h2 id="community-calendar-title" className="mt-1 text-lg font-semibold">Community calendar</h2>
          <p className="mt-1 text-[10px] text-[var(--muted)]">Calendar entries link to the original Eventify event; no event is duplicated.</p>
        </div>
        {canAddEvents && calendarSchemaReady && <div className="flex w-full gap-2 sm:w-auto">
          <label className="sr-only" htmlFor={`community-event-${communityId}`}>Choose an official event</label>
          <select
            id={`community-event-${communityId}`}
            value={selectedEventId}
            onChange={(event) => setSelectedEventId(event.target.value)}
            disabled={!availableCandidates.length || busy}
            className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--background)] px-2 text-[10px] sm:w-64"
          >
            <option value="">{availableCandidates.length ? "Add an official event…" : "No available official events"}</option>
            {availableCandidates.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
          </select>
          <button type="button" onClick={() => void addEvent()} disabled={!selectedEventId || busy} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-50">
            <Plus size={13} />Add
          </button>
        </div>}
      </div>

      {!calendarSchemaReady && <p role="status" className="mt-4 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-[10px] text-amber-800">
        Official events already linked to this community remain visible. Adding new calendar links requires the pending Community calendar migration.
      </p>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/40 bg-rose-400/10 p-3 text-[10px] text-rose-600">{error}</p>}

      {events.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {events.map((event) => <article key={event.id} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--background)]">
          {event.banner_image_url && <div className="relative h-36 bg-[var(--surface-raised)]">
            <Image src={event.banner_image_url} alt="" fill sizes="(max-width: 640px) 100vw, 420px" className="object-cover" />
          </div>}
          <div className="p-4">
            <div className="flex items-center justify-between gap-2">
              <span className={`rounded-full px-2 py-1 text-[8px] font-semibold ${event.status === "Cancelled" ? "bg-rose-400/10 text-rose-600" : "bg-[var(--accent-soft)] text-[var(--accent)]"}`}>{event.status}</span>
              {canAddEvents && calendarSchemaReady && <button type="button" onClick={() => void removeEvent(event.id)} disabled={busy} aria-label={`Remove ${event.title} from community calendar`} className="grid size-8 place-items-center rounded-lg border text-[var(--muted)] hover:border-rose-400 hover:text-rose-500 disabled:opacity-50"><Trash2 size={13} /></button>}
            </div>
            <h3 className="mt-3 text-sm font-semibold">{event.title}</h3>
            <p className="mt-1 line-clamp-3 text-[10px] leading-4 text-[var(--muted)]">{event.description}</p>
            <p className="mt-3 flex items-start gap-2 text-[9px] text-[var(--muted)]"><CalendarDays size={12} className="mt-0.5 shrink-0" /><span>{eventDate(event.starts_at)} – {eventDate(event.ends_at)}</span></p>
            <p className="mt-2 flex items-center gap-2 text-[9px] text-[var(--muted)]"><MapPin size={12} />{event.venue || (event.event_type === "Online" ? "Online" : "Location to be announced")}</p>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3">
              <span className="text-[9px] text-[var(--muted)]">{event.registration_count} registered</span>
              <Link href={`/events/${event.slug}`} className="inline-flex items-center gap-1 text-[9px] font-semibold text-[var(--accent)] hover:underline">Official details <ExternalLink size={11} /></Link>
            </div>
          </div>
        </article>)}
      </div> : <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-xs text-[var(--muted)]">No official Eventify events are linked to this community yet.</p>}
    </section>
  );
}
