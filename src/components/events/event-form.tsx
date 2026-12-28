"use client";

import { useActionState } from "react";
import { updateEvent } from "@/app/actions/events";
import type { EventCategory, EventRecord, EventActionState } from "@/lib/events/types";
import { initialEventActionState } from "@/lib/events/types";
import { dateInputValue } from "@/lib/events/schemas";

const fieldClass =
  "mt-2 min-h-11 w-full rounded-md border bg-[var(--background)] px-3 text-sm text-[var(--foreground)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]";
const textAreaClass =
  "mt-2 min-h-28 w-full rounded-md border bg-[var(--background)] px-3 py-3 text-sm leading-6 text-[var(--foreground)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]";

function FieldError({ state, name }: { state: EventActionState; name: string }) {
  const message = state.fieldErrors?.[name];
  return message ? <p className="mt-1 text-xs text-rose-400">{message}</p> : null;
}

export function EventForm({
  categories,
  event,
  meetingUrl = "",
}: {
  categories: EventCategory[];
  event: EventRecord;
  meetingUrl?: string;
}) {
  const [state, formAction, pending] = useActionState(updateEvent, initialEventActionState);

  return (
    <form action={formAction} className="space-y-7">
      <input type="hidden" name="eventId" value={event.id} />
      <section>
        <h2 className="text-sm font-semibold">Event basics</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">Start with the details people need to find and understand your event.</p>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="text-xs font-medium sm:col-span-2">
            Event title
            <input className={fieldClass} name="title" required minLength={4} maxLength={140} defaultValue={event?.title} placeholder="e.g. National Student Innovation Summit" />
            <FieldError state={state} name="title" />
          </label>
          <label className="text-xs font-medium">
            Event slug <span className="font-normal text-[var(--muted)]">(optional)</span>
            <input className={fieldClass} name="slug" maxLength={120} defaultValue={event?.slug} placeholder="student-innovation-summit" />
            <FieldError state={state} name="slug" />
          </label>
          <label className="text-xs font-medium">
            Category
            <select className={fieldClass} name="categoryId" required defaultValue={event?.category_id ?? ""}>
              <option value="" disabled>Select a category</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <FieldError state={state} name="categoryId" />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Banner image URL <span className="font-normal text-[var(--muted)]">(optional)</span>
            <input className={fieldClass} name="bannerImageUrl" type="url" maxLength={2048} defaultValue={event?.banner_image_url ?? ""} placeholder="https://example.com/event-banner.jpg" />
            <FieldError state={state} name="bannerImageUrl" />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Description
            <textarea className={textAreaClass} name="description" required minLength={30} maxLength={10000} defaultValue={event?.description} placeholder="What will participants learn, build, or experience?" />
            <FieldError state={state} name="description" />
          </label>
        </div>
      </section>

      <section className="border-t pt-6">
        <h2 className="text-sm font-semibold">Format and schedule</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Event type
            <select className={fieldClass} name="eventType" defaultValue={event?.event_type ?? "Offline"}>
              <option value="Offline">In person</option>
              <option value="Online">Online</option>
            </select>
          </label>
          <label className="text-xs font-medium">
            Venue <span className="font-normal text-[var(--muted)]">(required for in-person)</span>
            <input className={fieldClass} name="venue" maxLength={240} defaultValue={event?.venue ?? ""} placeholder="University auditorium, Dhaka" />
            <FieldError state={state} name="venue" />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Online meeting URL <span className="font-normal text-[var(--muted)]">(shared only with registered participants)</span>
            <input className={fieldClass} name="meetingUrl" type="url" maxLength={2048} defaultValue={meetingUrl} placeholder="https://meet.example.com/your-event" />
            <FieldError state={state} name="meetingUrl" />
          </label>
          <label className="text-xs font-medium">
            Starts
            <input className={fieldClass} name="startsAt" type="datetime-local" required defaultValue={event ? dateInputValue(event.starts_at) : ""} />
            <FieldError state={state} name="startsAt" />
          </label>
          <label className="text-xs font-medium">
            Ends
            <input className={fieldClass} name="endsAt" type="datetime-local" required defaultValue={event ? dateInputValue(event.ends_at) : ""} />
            <FieldError state={state} name="endsAt" />
          </label>
          <label className="text-xs font-medium">
            Registration deadline
            <input className={fieldClass} name="registrationDeadline" type="datetime-local" required defaultValue={event ? dateInputValue(event.registration_deadline) : ""} />
            <FieldError state={state} name="registrationDeadline" />
          </label>
          <label className="text-xs font-medium">
            Maximum participants
            <input className={fieldClass} name="maxParticipants" type="number" min={1} max={100000} required defaultValue={event?.max_participants ?? 50} />
            <FieldError state={state} name="maxParticipants" />
          </label>
        </div>
      </section>

      <section className="border-t pt-6">
        <h2 className="text-sm font-semibold">Participation details</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Entry fee <span className="font-normal text-[var(--muted)]">(optional, BDT)</span>
            <input className={fieldClass} name="entryFee" type="number" min={0} step="0.01" defaultValue={event?.entry_fee ?? ""} placeholder="0.00" />
            <FieldError state={state} name="entryFee" />
          </label>
          <label className="text-xs font-medium">
            Organizer contact
            <input className={fieldClass} name="contactInformation" required maxLength={500} defaultValue={event?.contact_information} placeholder="Email address or contact link" />
            <FieldError state={state} name="contactInformation" />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Prize information <span className="font-normal text-[var(--muted)]">(optional)</span>
            <textarea className={textAreaClass} name="prizeInformation" maxLength={4000} defaultValue={event?.prize_information} placeholder="Awards, certificates, or other recognition" />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Rules <span className="font-normal text-[var(--muted)]">(optional)</span>
            <textarea className={textAreaClass} name="rules" maxLength={6000} defaultValue={event?.rules} placeholder="Eligibility, team size, materials, and participation expectations" />
          </label>
        </div>
      </section>

      {state.message ? (
        <p role="status" className={`rounded-lg border px-4 py-3 text-sm ${state.status === "error" ? "border-rose-400/30 bg-rose-400/10 text-rose-300" : "border-[var(--line)] bg-[var(--surface-raised)] text-[var(--muted)]"}`}>
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <p className="max-w-lg text-xs leading-5 text-[var(--muted)]">
          Changes from event organizers are sent for approval again.
        </p>
        <div className="flex gap-2">
          <button disabled={pending} className="min-h-11 rounded-lg bg-[var(--accent-strong)] px-5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
            {pending ? "Saving…" : "Save event changes"}
          </button>
        </div>
      </div>
    </form>
  );
}
