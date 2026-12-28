"use client";

import { useActionState } from "react";
import { createAnnouncement } from "@/app/actions/events";
import { initialEventActionState } from "@/lib/events/types";

export function EventAnnouncementForm({ eventId, slug }: { eventId: string; slug: string }) {
  const [state, action, pending] = useActionState(createAnnouncement, initialEventActionState);

  return (
    <form action={action} className="rounded-xl border bg-[var(--surface)] p-5">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="slug" value={slug} />
      <h3 className="text-sm font-semibold">Post an announcement</h3>
      <input
        name="title"
        required
        minLength={3}
        maxLength={120}
        placeholder="Announcement title"
        className="mt-4 h-10 w-full rounded-lg border bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]"
      />
      <textarea
        name="message"
        required
        minLength={5}
        maxLength={3000}
        placeholder="Share an update with participants"
        className="mt-3 min-h-24 w-full rounded-lg border bg-[var(--background)] px-3 py-3 text-sm outline-none focus:border-[var(--accent)]"
      />
      {state.message ? <p role="status" className={`mt-2 text-xs ${state.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>{state.message}</p> : null}
      <button disabled={pending} className="mt-3 min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-60">
        {pending ? "Posting…" : "Publish announcement"}
      </button>
    </form>
  );
}
