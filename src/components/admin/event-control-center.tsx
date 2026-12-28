import Link from "next/link";
import {
  addOfficialEventSchedule,
  addOfficialEventWinner,
  assignEventOrganizer,
  createOfficialEvent,
  deleteOfficialEventSchedule,
  issueEventCertificate,
  reviewOfficialRegistration,
  setOfficialEventAttendance,
  setOfficialEventFeatured,
  setOfficialEventStatus,
  updateOfficialEvent,
} from "@/app/actions/event-admin";
import { ConfirmEventDelete } from "@/components/admin/confirm-event-delete";
import { EventAnnouncementForm } from "@/components/events/event-announcement-form";

type EventCategory = { id: string; name: string };

export type AdminEvent = {
  id: string;
  slug: string;
  title: string;
  description: string;
  objectives: string;
  category_id: string;
  event_type: "Online" | "Offline";
  venue: string | null;
  banner_image_url: string | null;
  logo_url: string | null;
  gallery_urls: string[];
  event_format: string;
  district: string;
  institution: string;
  starts_at: string;
  ends_at: string;
  registration_deadline: string;
  max_participants: number;
  registration_count: number;
  registration_mode: "individual" | "team";
  team_min_size: number;
  team_max_size: number;
  registration_review_required: boolean;
  entry_fee: number | null;
  prize_information: string;
  rules: string;
  eligibility: string;
  required_documents: Array<{ key: string; label: string }>;
  contact_information: string;
  organizer_id: string;
  status: string;
  rejection_reason: string | null;
  is_featured: boolean;
  created_at: string;
};

export type EventParticipant = {
  event_id: string;
  user_id: string;
  status: string;
  created_at: string;
  attended_at: string | null;
  registration_team_id: string | null;
  review_notes: string;
  full_name: string;
  username: string;
  institution: string | null;
  answers: Array<{ label: string; answer: string }>;
  documents: Array<{ key: string; uploadedAt: string; url: string }>;
};

type Props = {
  events: AdminEvent[];
  eventsPage: number;
  eventsPageCount: number;
  categories: EventCategory[];
  selectedEvent: AdminEvent | null;
  meetingUrl: string;
  participants: EventParticipant[];
  participantCount: number;
  participantPage: number;
  pageSize: number;
  teams: Array<{ id: string; name: string }>;
  schedules: Array<{ id: string; title: string; starts_at: string; ends_at: string; location: string }>;
  winners: Array<{ id: string; placement: string; achievement: string; user_id: string | null; team_id: string | null; is_published: boolean }>;
  organizers: Array<{ user_id: string; organizer_role: string }>;
  registrationQuestions: Array<{ field_key: string; label: string; field_type: string; is_required: boolean; options: string[] }>;
  metrics: {
    totalEvents: number;
    pendingEvents: number;
    liveEvents: number;
    confirmedRegistrations: number;
    pendingRegistrations: number;
    attendance: number;
  };
};

const fieldClass = "mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-slate-950 dark:text-white";
const textAreaClass = `${fieldClass} min-h-24 py-2.5`;
const dateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const displayDate = (value: string) => new Intl.DateTimeFormat("en-BD", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
}).format(new Date(value));
const nextStatuses: Record<string, string[]> = {
  Draft: ["Published", "Cancelled"],
  "Pending Approval": ["Published", "Cancelled"],
  Approved: ["Published", "Cancelled"],
  Rejected: ["Published", "Cancelled"],
  Published: ["Ongoing", "Completed", "Cancelled"],
  Ongoing: ["Completed", "Cancelled"],
  Completed: [],
  Cancelled: [],
};

function EventEditor({
  categories,
  event,
  questions,
  meetingUrl = "",
}: {
  categories: EventCategory[];
  event?: AdminEvent | null;
  questions?: Props["registrationQuestions"];
  meetingUrl?: string;
}) {
  const action = event ? updateOfficialEvent : createOfficialEvent;
  const docs = event?.required_documents ?? [];
  const existingQuestions = questions ?? [];
  return (
    <form action={action} className="space-y-5">
      {event ? <input type="hidden" name="eventId" value={event.id} /> : null}
      <div>
        <h2 className="text-sm font-bold">{event ? "Edit official event" : "Create official event"}</h2>
        <p className="mt-1 text-[10px] leading-5 text-slate-500">
          New events are published when created. Users can register while registration is open.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[10px] font-semibold sm:col-span-2">Event name
          <input className={fieldClass} name="title" required minLength={4} maxLength={140} defaultValue={event?.title} />
        </label>
        <label className="text-[10px] font-semibold">Slug
          <input className={fieldClass} name="slug" maxLength={120} defaultValue={event?.slug} placeholder="auto-generated-from-title" />
        </label>
        <label className="text-[10px] font-semibold">Category
          <select className={fieldClass} name="categoryId" required defaultValue={event?.category_id ?? ""}>
            <option value="" disabled>Select category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Description
          <textarea className={textAreaClass} name="description" required minLength={30} maxLength={10000} defaultValue={event?.description} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Objectives
          <textarea className={textAreaClass} name="objectives" maxLength={5000} defaultValue={event?.objectives} />
        </label>
        <label className="text-[10px] font-semibold">Event logo URL
          <input className={fieldClass} name="logoUrl" type="url" defaultValue={event?.logo_url ?? ""} />
        </label>
        <label className="text-[10px] font-semibold">Banner URL
          <input className={fieldClass} name="bannerUrl" type="url" defaultValue={event?.banner_image_url ?? ""} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Gallery image URLs (JSON array)
          <textarea className={textAreaClass} name="galleryUrls" defaultValue={JSON.stringify(event?.gallery_urls ?? [], null, 2)} />
        </label>
        <label className="text-[10px] font-semibold">Event format
          <input className={fieldClass} name="eventFormat" maxLength={80} defaultValue={event?.event_format} placeholder="Hackathon, workshop, championship…" />
        </label>
        <label className="text-[10px] font-semibold">Online / offline
          <select className={fieldClass} name="eventType" defaultValue={event?.event_type ?? "Offline"}>
            <option value="Offline">Offline</option><option value="Online">Online</option>
          </select>
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Online meeting URL (private to participants and organizers)
          <input className={fieldClass} name="meetingUrl" type="url" defaultValue={meetingUrl} />
        </label>
        <label className="text-[10px] font-semibold">Venue
          <input className={fieldClass} name="venue" maxLength={240} defaultValue={event?.venue ?? ""} />
        </label>
        <label className="text-[10px] font-semibold">District
          <input className={fieldClass} name="district" maxLength={120} defaultValue={event?.district} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Institution
          <input className={fieldClass} name="institution" maxLength={180} defaultValue={event?.institution} />
        </label>
        <label className="text-[10px] font-semibold">Starts at
          <input className={fieldClass} type="datetime-local" name="startsAt" required defaultValue={event ? dateTime(event.starts_at) : ""} />
        </label>
        <label className="text-[10px] font-semibold">Ends at
          <input className={fieldClass} type="datetime-local" name="endsAt" required defaultValue={event ? dateTime(event.ends_at) : ""} />
        </label>
        <label className="text-[10px] font-semibold">Registration deadline
          <input className={fieldClass} type="datetime-local" name="registrationDeadline" required defaultValue={event ? dateTime(event.registration_deadline) : ""} />
        </label>
        <label className="text-[10px] font-semibold">Participant limit
          <input className={fieldClass} type="number" name="maxParticipants" required min={1} max={100000} defaultValue={event?.max_participants ?? 50} />
        </label>
        <label className="text-[10px] font-semibold">Registration mode
          <select className={fieldClass} name="registrationMode" defaultValue={event?.registration_mode ?? "individual"}>
            <option value="individual">Individual</option><option value="team">Team</option>
          </select>
        </label>
        <label className="text-[10px] font-semibold">Minimum team size
          <input className={fieldClass} type="number" name="teamMinSize" min={1} max={100} defaultValue={event?.team_min_size ?? 1} />
        </label>
        <label className="text-[10px] font-semibold">Maximum team size
          <input className={fieldClass} type="number" name="teamMaxSize" min={1} max={100} defaultValue={event?.team_max_size ?? 1} />
        </label>
        <label className="inline-flex items-center gap-2 text-[10px] font-semibold sm:col-span-2">
          <input type="checkbox" name="registrationReviewRequired" defaultChecked={event?.registration_review_required} /> Require application review before confirming registrations
        </label>
        <label className="text-[10px] font-semibold">Entry fee (BDT)
          <input className={fieldClass} type="number" name="entryFee" min={0} step="0.01" defaultValue={event?.entry_fee ?? ""} />
        </label>
        <label className="text-[10px] font-semibold">Organizer contact
          <input className={fieldClass} name="contactInformation" required minLength={3} maxLength={500} defaultValue={event?.contact_information} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Eligibility
          <textarea className={textAreaClass} name="eligibility" maxLength={5000} defaultValue={event?.eligibility} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Prize information
          <textarea className={textAreaClass} name="prizeInformation" maxLength={4000} defaultValue={event?.prize_information} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Rules
          <textarea className={textAreaClass} name="rules" maxLength={6000} defaultValue={event?.rules} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Required documents (JSON array: key and label)
          <textarea className={textAreaClass} name="requiredDocuments" defaultValue={JSON.stringify(docs, null, 2)} placeholder={'[\n  {"key":"student_id","label":"Student ID"}\n]'} />
        </label>
        <label className="text-[10px] font-semibold sm:col-span-2">Registration questions (JSON array)
          <textarea className={`${textAreaClass} min-h-36 font-mono`} name="registrationQuestions" defaultValue={JSON.stringify(existingQuestions, null, 2)} placeholder={'[\n  {"field_key":"institution","label":"Institution","field_type":"short_text","is_required":true,"options":[]}\n]'} />
        </label>
        {!event ? <label className="text-[10px] font-semibold sm:col-span-2">Assign an event organizer by user ID (optional)
          <input className={fieldClass} name="organizerUserId" />
        </label> : null}
      </div>
      <button className="min-h-10 rounded-lg bg-violet-600 px-4 text-xs font-bold text-white" type="submit">
        {event ? "Save event changes" : "Create and publish event"}
      </button>
    </form>
  );
}

export function EventControlCenter(props: Props) {
  const { events, categories, selectedEvent, participants, participantCount, participantPage, pageSize } = props;
  const pageCount = Math.max(1, Math.ceil(participantCount / pageSize));
  const eventFrom = events.length ? (props.eventsPage - 1) * 50 + 1 : 0;
  const eventTo = (props.eventsPage - 1) * 50 + events.length;
  const confirmedParticipants = participants.filter((participant) => participant.status === "confirmed");
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">Super Admin · Official events</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Event Control Center</h1>
          <p className="mt-2 text-xs text-slate-500">Manage real events, applications, assigned organizers, attendance, schedules, results, and certificates.</p>
        </div>
        <Link href="/admin?section=events" className="text-xs font-semibold text-violet-600 hover:underline">Open platform event registry</Link>
      </header>

      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Events", props.metrics.totalEvents],
          ["Unpublished events", props.metrics.pendingEvents],
          ["Live / ongoing", props.metrics.liveEvents],
          ["Confirmed participants", props.metrics.confirmedRegistrations],
          ["Pending applications", props.metrics.pendingRegistrations],
          ["Recorded attendance", props.metrics.attendance],
        ].map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
            <p className="text-xl font-bold tabular-nums">{count}</p><p className="mt-1 text-[9px] text-slate-500">{label}</p>
          </div>
        ))}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,0.65fr)_minmax(0,1.35fr)]">
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
            <EventEditor categories={categories} />
          </section>
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-white/[0.025]">
            <div className="border-b border-slate-100 p-4 dark:border-white/[0.06]">
              <h2 className="text-sm font-bold">Official event registry</h2>
              <p className="mt-1 text-[10px] text-slate-500">Showing {eventFrom}–{eventTo} of {props.metrics.totalEvents} events</p>
            </div>
            {events.length ? events.map((event) => (
              <Link key={event.id} href={`/admin/events?event=${event.id}`} className={`block border-b border-slate-100 p-4 transition hover:bg-slate-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03] ${selectedEvent?.id === event.id ? "bg-violet-50 dark:bg-violet-400/[0.06]" : ""}`}>
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">{event.title}</span>
                    <span className="mt-1 block text-[9px] text-slate-500">{displayDate(event.starts_at)} · {event.registration_count}/{event.max_participants} confirmed</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[8px] font-bold dark:bg-white/[0.08]">{event.status}</span>
                </span>
              </Link>
            )) : <p className="p-5 text-xs text-slate-500">No event records are available.</p>}
            {props.eventsPageCount > 1 ? <div className="flex items-center justify-between p-4 text-[10px]">
              {props.eventsPage > 1 ? <Link className="font-semibold text-violet-600" href={`/admin/events?eventsPage=${props.eventsPage - 1}`}>← Previous</Link> : <span />}
              <span>Page {props.eventsPage} of {props.eventsPageCount}</span>
              {props.eventsPage < props.eventsPageCount ? <Link className="font-semibold text-violet-600" href={`/admin/events?eventsPage=${props.eventsPage + 1}`}>Next →</Link> : <span />}
            </div> : null}
          </section>
        </div>

        {selectedEvent ? (
          <div className="space-y-5">
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-[9px] font-bold uppercase tracking-wider text-violet-600">Event operations</p><h2 className="mt-1 text-lg font-bold">{selectedEvent.title}</h2><p className="mt-1 text-[10px] text-slate-500">{selectedEvent.status} · {selectedEvent.event_type} · {selectedEvent.registration_mode}</p></div>
                <Link href={`/events/${selectedEvent.slug}`} target="_blank" className="text-[10px] font-semibold text-violet-600 hover:underline">Public event page ↗</Link>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {(nextStatuses[selectedEvent.status] ?? []).map((status) => (
                  <form key={status} action={setOfficialEventStatus} className="inline-flex items-center gap-1">
                    <input type="hidden" name="eventId" value={selectedEvent.id} />
                    <button className="min-h-8 rounded-md border border-slate-200 px-2.5 text-[9px] font-semibold hover:border-violet-400 dark:border-white/10" name="status" value={status}>{status}</button>
                  </form>
                ))}
              </div>
              <p className="mt-2 text-[9px] leading-4 text-slate-500">Administrators can publish events directly. Published events appear to users while registration is open.</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <form action={setOfficialEventFeatured}>
                  <input type="hidden" name="eventId" value={selectedEvent.id} />
                  <input type="hidden" name="featured" value={selectedEvent.is_featured ? "false" : "true"} />
                  <button className="min-h-8 rounded-md border border-slate-200 px-2.5 text-[9px] font-semibold dark:border-white/10">{selectedEvent.is_featured ? "Remove featured status" : "Feature event"}</button>
                </form>
                <Link href="/admin/cms" className="min-h-8 rounded-md border border-slate-200 px-2.5 py-2 text-[9px] font-semibold dark:border-white/10">Manage categories and sponsors</Link>
              </div>
              {selectedEvent.rejection_reason ? <p className="mt-3 rounded-lg bg-rose-50 p-3 text-[10px] text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">Rejection feedback: {selectedEvent.rejection_reason}</p> : null}
              <details className="mt-4 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
                <summary className="cursor-pointer text-xs font-bold">Edit event configuration</summary>
                <div className="mt-4">                <EventEditor categories={categories} event={selectedEvent} questions={props.registrationQuestions} meetingUrl={props.meetingUrl} /></div>
              </details>
              <details className="mt-4 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
                <summary className="cursor-pointer text-xs font-bold text-rose-600">Delete event and related records</summary>
                <ConfirmEventDelete eventId={selectedEvent.id} />
              </details>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
              <h2 className="text-sm font-bold">Assigned event organizers</h2>
              <div className="mt-3 space-y-2">
                {props.organizers.map((organizer) => <p key={organizer.user_id} className="text-[10px] text-slate-600 dark:text-slate-300">{organizer.user_id} <span className="ml-1 rounded bg-slate-100 px-2 py-0.5 text-[8px] dark:bg-white/[0.08]">{organizer.organizer_role}</span></p>)}
              </div>
              <form action={assignEventOrganizer} className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input type="hidden" name="eventId" value={selectedEvent.id} />
                <input className={fieldClass} name="userId" required placeholder="Organizer user ID" />
                <select className={fieldClass} name="role"><option value="manager">Manager</option><option value="owner">Owner</option></select>
                <button className="min-h-10 rounded-lg border px-3 text-[10px] font-bold">Assign</button>
              </form>
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-white/[0.025]">
              <div className="border-b border-slate-100 p-4 dark:border-white/[0.06]"><h2 className="text-sm font-bold">Applications and participant management</h2><p className="mt-1 text-[9px] text-slate-500">Showing {participants.length ? (participantPage - 1) * pageSize + 1 : 0}–{Math.min(participantPage * pageSize, participantCount)} of {participantCount} actual registrations. Personal contact information is not displayed.</p></div>
              {participants.length ? participants.map((participant) => (
                <article key={participant.user_id} className="grid gap-3 border-b border-slate-100 p-4 dark:border-white/[0.06] lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{participant.full_name} {participant.username ? <span className="font-normal text-slate-500">@{participant.username}</span> : null}</p>
                    <p className="mt-1 break-all text-[8px] text-slate-500">{participant.user_id} · {participant.institution ?? "Institution not provided"} · {participant.registration_team_id ? "Team entry" : "Individual"}</p>
                    <p className="mt-1 text-[9px] text-slate-500">Applied {displayDate(participant.created_at)}{participant.attended_at ? ` · Attended ${displayDate(participant.attended_at)}` : ""}{participant.review_notes ? ` · Review: ${participant.review_notes}` : ""}</p>
                    {participant.answers.length || participant.documents.length ? <details className="mt-2">
                      <summary className="cursor-pointer text-[9px] font-semibold text-violet-600">View application answers and documents</summary>
                      <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-white/[0.04]">
                        {participant.answers.map((answer, index) => <p key={`${answer.label}-${index}`} className="break-words text-[9px]"><b>{answer.label}:</b> {answer.answer || "Not answered"}</p>)}
                        {participant.documents.map((document) => <p key={document.key} className="text-[9px]"><a href={document.url} target="_blank" rel="noreferrer" className="font-semibold text-violet-600 underline">Download {document.key}</a><span className="ml-2 text-slate-500">Uploaded {displayDate(document.uploadedAt)}</span></p>)}
                      </div>
                    </details> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-[8px] font-bold dark:bg-white/[0.08]">{participant.status}</span>
                    {["pending", "waitlisted"].includes(participant.status) ? ["confirmed", "waitlisted", "rejected"].map((status) => (
                      <form key={status} action={reviewOfficialRegistration} className="inline">
                        <input type="hidden" name="eventId" value={selectedEvent.id} /><input type="hidden" name="userId" value={participant.user_id} />
                        <button className="min-h-8 rounded-md border px-2 text-[8px] font-semibold hover:border-violet-400 dark:border-white/10" name="status" value={status}>{status}</button>
                      </form>
                    )) : null}
                    {participant.status === "confirmed" ? <form action={setOfficialEventAttendance}>
                      <input type="hidden" name="eventId" value={selectedEvent.id} /><input type="hidden" name="userId" value={participant.user_id} />
                      <button className="min-h-8 rounded-md border px-2 text-[8px] font-semibold dark:border-white/10" name="attended" value={participant.attended_at ? "false" : "true"}>{participant.attended_at ? "Undo attendance" : "Mark present"}</button>
                    </form> : null}
                  </div>
                </article>
              )) : <p className="p-5 text-xs text-slate-500">No registrations have been recorded for this event.</p>}
              {pageCount > 1 ? <div className="flex items-center justify-between p-4 text-[10px]">
                {participantPage > 1 ? <Link className="font-semibold text-violet-600" href={`/admin/events?event=${selectedEvent.id}&page=${participantPage - 1}`}>← Previous</Link> : <span />}
                <span>Page {participantPage} of {pageCount}</span>
                {participantPage < pageCount ? <Link className="font-semibold text-violet-600" href={`/admin/events?event=${selectedEvent.id}&page=${participantPage + 1}`}>Next →</Link> : <span />}
              </div> : null}
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
                <h2 className="text-sm font-bold">Event schedule</h2>
                <div className="mt-3 space-y-2">{props.schedules.map((item) => <div key={item.id} className="flex items-center justify-between gap-2 text-[9px]"><p><b>{item.title}</b><span className="ml-2 text-slate-500">{displayDate(item.starts_at)} · {item.location}</span></p><form action={deleteOfficialEventSchedule}><input type="hidden" name="eventId" value={selectedEvent.id} /><input type="hidden" name="scheduleId" value={item.id} /><button className="rounded border px-2 py-1 text-rose-600">Remove</button></form></div>)}</div>
                <form action={addOfficialEventSchedule} className="mt-4 grid gap-2">
                  <input type="hidden" name="eventId" value={selectedEvent.id} />
                  <input className={fieldClass} name="title" required minLength={2} placeholder="Schedule item title" />
                  <textarea className={textAreaClass} name="description" placeholder="Description" />
                  <div className="grid gap-2 sm:grid-cols-2"><input className={fieldClass} name="startsAt" type="datetime-local" required /><input className={fieldClass} name="endsAt" type="datetime-local" required /></div>
                  <input className={fieldClass} name="location" placeholder="Location" />
                  <button className="min-h-9 rounded-lg border px-3 text-[10px] font-bold">Add schedule item</button>
                </form>
              </section>
              <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
                <h2 className="text-sm font-bold">Results and winners</h2>
                <div className="mt-3 space-y-2">{props.winners.map((winner) => <p key={winner.id} className="text-[9px]"><b>{winner.placement}</b> · {winner.user_id ?? props.teams.find((team) => team.id === winner.team_id)?.name ?? "Team"} · {winner.is_published ? "Published" : "Draft"}</p>)}</div>
                <form action={addOfficialEventWinner} className="mt-4 grid gap-2">
                  <input type="hidden" name="eventId" value={selectedEvent.id} />
                  <select className={fieldClass} name="userId" defaultValue=""><option value="">Select confirmed individual</option>{confirmedParticipants.filter((person) => !person.registration_team_id).map((person) => <option key={person.user_id} value={person.user_id}>{person.full_name} · {person.user_id.slice(0, 8)}</option>)}</select>
                  {props.teams.length ? <select className={fieldClass} name="teamId" defaultValue=""><option value="">Or select registered team</option>{props.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select> : null}
                  <input className={fieldClass} name="placement" required placeholder="Placement (e.g. 1st place)" />
                  <input className={fieldClass} name="achievement" placeholder="Achievement or award" />
                  <label className="inline-flex items-center gap-2 text-[9px]"><input type="checkbox" name="publish" /> Publish result</label>
                  <button className="min-h-9 rounded-lg border px-3 text-[10px] font-bold">Record result</button>
                </form>
              </section>
            </div>

            {["Published", "Ongoing"].includes(selectedEvent.status) ? (
              <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
                <EventAnnouncementForm eventId={selectedEvent.id} slug={selectedEvent.slug} />
              </section>
            ) : null}

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
              <h2 className="text-sm font-bold">Certificates</h2>
              <p className="mt-1 text-[9px] text-slate-500">Only confirmed participant registrations can receive certificates.</p>
              <form action={issueEventCertificate} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <input type="hidden" name="eventId" value={selectedEvent.id} />
                <select className={fieldClass} name="userId" required defaultValue=""><option value="">Select confirmed participant</option>{confirmedParticipants.map((person) => <option key={person.user_id} value={person.user_id}>{person.full_name} · {person.user_id.slice(0, 8)}</option>)}</select>
                <input className={fieldClass} name="certificateUrl" type="url" required placeholder="Certificate URL" />
                <button className="min-h-10 rounded-lg border px-3 text-[10px] font-bold">Issue certificate</button>
              </form>
            </section>
          </div>
        ) : (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-white/10 dark:bg-white/[0.025]">
            <h2 className="text-sm font-bold">Select an event to manage</h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">Create and publish official events, then manage applications, participants, organizers, schedules, attendance, and results.</p>
          </section>
        )}
      </div>
    </main>
  );
}
