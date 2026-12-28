import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CalendarPlus, ChevronRight, CircleCheck, Clock3, Pencil, Trash2 } from "lucide-react";
import { deleteEvent } from "@/app/actions/events";
import { requireUser } from "@/lib/auth/current-user";
import { getUpcomingEventCount, isEventAdmin } from "@/lib/events/queries";
import { formatEventDate, type EventRecord } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";

const statusStyles: Record<string, string> = {
  Draft: "text-[var(--muted)] bg-[var(--surface-raised)]",
  "Pending Approval": "text-amber-300 bg-amber-400/10",
  Approved: "text-emerald-300 bg-emerald-400/10",
  Rejected: "text-rose-300 bg-rose-400/10",
  Published: "text-[var(--success)] bg-[var(--success)]/10",
  Ongoing: "text-sky-300 bg-sky-400/10",
  Completed: "text-[var(--muted)] bg-[var(--surface-raised)]",
  Cancelled: "text-rose-300 bg-rose-400/10",
};

async function OrganizerDashboardContent() {
  await io();
  const user = await requireUser();

  const supabase = await createClient();
  const [admin, { data: superAdminRole, error: superAdminError }, { data: assignments, error: assignmentError }] = await Promise.all([
    isEventAdmin(user.id),
    supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "super_admin").maybeSingle(),
    supabase.from("event_organizers").select("event_id").eq("user_id", user.id),
  ]);
  if (superAdminError) throw new Error(`Could not verify super administrator permissions: ${superAdminError.message}`);
  if (assignmentError) throw new Error(`Could not verify event management access: ${assignmentError.message}`);
  const superAdmin = Boolean(superAdminRole);
  const eventIds = (assignments ?? []).map((assignment) => assignment.event_id);
  if (!admin && !eventIds.length) redirect("/events");
  type ManagedEvent = Pick<EventRecord, "id" | "slug" | "title" | "starts_at" | "status" | "registration_count" | "max_participants">;
  let query = supabase
    .from("events")
    .select("id, slug, title, starts_at, status, registration_count, max_participants, event_type, venue, category_id, event_categories(id,name,slug,description)")
    .order("created_at", { ascending: false });
  if (!admin) query = query.in("id", eventIds);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load events: ${error.message}`);
  const events = (data ?? []) as ManagedEvent[];

  const unpublished = events.filter((event) => !["Published", "Ongoing", "Completed", "Cancelled"].includes(event.status)).length;
  const published = events.filter((event) => ["Published", "Ongoing"].includes(event.status)).length;
  const participants = events.reduce((total, event) => total + event.registration_count, 0);
  const eventIdsForCounts = events.map((event) => event.id);
  const [upcoming, { count: pendingApplications, error: pendingApplicationsError }] = await Promise.all([
    getUpcomingEventCount(eventIdsForCounts),
    eventIdsForCounts.length
      ? supabase.from("event_registrations").select("event_id", { count: "exact", head: true })
        .in("event_id", eventIdsForCounts).eq("status", "pending")
      : Promise.resolve({ count: 0, error: null }),
  ]);
  if (pendingApplicationsError) throw new Error(`Could not load pending applications: ${pendingApplicationsError.message}`);

  return (
    <section className="rise-in mx-auto w-full max-w-6xl">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">Organizer workspace</p>
          <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">{admin ? "Event administration" : "Your event dashboard"}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Manage administrator-published events and registration activity.</p>
        </div>
      </div>

      <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total events", value: events.length, icon: CalendarPlus },
          { label: "Upcoming events", value: upcoming, icon: Clock3 },
          { label: "Pending applications", value: pendingApplications ?? 0, icon: Clock3 },
          { label: "Confirmed participants", value: participants, icon: CircleCheck },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl border bg-[var(--surface)] p-5">
            <span className="grid size-9 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><Icon size={17} /></span>
            <p className="mt-4 text-2xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">{admin ? "All events" : "Your events"}</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">{published} live · {unpublished} unpublished</p>
        </div>
      </div>

      {events.length ? (
        <div className="mt-4 overflow-hidden rounded-xl border bg-[var(--surface)]">
          {events.map((event, index) => (
            <article key={event.id} className={`grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center ${index ? "border-t" : ""}`}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/events/${event.slug}`} className="font-semibold transition hover:text-[var(--accent)]">{event.title}</Link>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[event.status] ?? statusStyles.Draft}`}>{event.status}</span>
                </div>
                <p className="mt-2 text-xs text-[var(--muted)]">{formatEventDate(event.starts_at)} · {event.registration_count} / {event.max_participants} participants</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/events/${event.slug}/edit`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition hover:border-[var(--accent)]"><Pencil size={13} /> Edit</Link>
                <Link href={`/events/${event.slug}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition hover:border-[var(--accent)]">Open <ChevronRight size={13} /></Link>
                {superAdmin && <Link href={`/admin/events?event=${event.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition hover:border-[var(--accent)]">Applications</Link>}
                <form action={deleteEvent}>
                  <input type="hidden" name="eventId" value={event.id} />
                  <button className="grid size-9 place-items-center rounded-lg border text-rose-300 transition hover:bg-rose-400/10" aria-label={`Delete ${event.title}`}><Trash2 size={14} /></button>
                </form>
              </div>
              {event.status === "Rejected" ? <p className="text-xs leading-5 text-rose-300 md:col-span-2">This event is unpublished. Contact an administrator for updates.</p> : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border bg-[var(--surface)] p-10 text-center">
          <p className="text-sm font-semibold">No events to manage yet</p>
          <p className="mt-2 text-xs text-[var(--muted)]">Events created in the admin event center will appear here.</p>
        </div>
      )}
    </section>
  );
}

export default function OrganizerDashboardPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-[520px] w-full max-w-6xl animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading organizer dashboard" />}>
      <OrganizerDashboardContent />
    </Suspense>
  );
}
