"use client";

import { useActionState } from "react";
import { updateOperationalEventStatus } from "@/app/actions/events";
import { initialEventActionState } from "@/lib/events/types";

export function EventLifecycleControl({ eventId, status }: { eventId: string; status: string }) {
  const [state, action, pending] = useActionState(updateOperationalEventStatus, initialEventActionState);
  const choices = status === "Published"
    ? ["Ongoing", "Completed", "Cancelled"]
    : status === "Ongoing"
      ? ["Completed", "Cancelled"]
      : [];
  if (!choices.length) return null;

  return (
    <div className="mt-4 border-t pt-4">
      <p className="text-xs font-semibold">Update event status</p>
      <form action={action} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="eventId" value={eventId} />
        {choices.map((choice) => (
          <button key={choice} name="status" value={choice} disabled={pending} className="min-h-9 rounded-lg border px-3 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-60">
            {choice === "Ongoing" ? "Mark ongoing" : choice === "Completed" ? "Complete event" : "Cancel event"}
          </button>
        ))}
      </form>
      {state.message ? <p role="status" className={`mt-2 text-xs ${state.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>{state.message}</p> : null}
    </div>
  );
}
