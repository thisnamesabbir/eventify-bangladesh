"use client";

import { useActionState } from "react";
import { reviewEvent } from "@/app/actions/events";
import { initialEventActionState } from "@/lib/events/types";

export function EventReviewActions({ eventId, status }: { eventId: string; status: string }) {
  const [state, action, pending] = useActionState(reviewEvent, initialEventActionState);
  const isApproved = status === "Approved";

  return (
    <div className="mt-5 border-t pt-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="eventId" value={eventId} />
        {isApproved ? (
          <button name="status" value="Published" disabled={pending} className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-60">
            {pending ? "Publishing…" : "Publish approved event"}
          </button>
        ) : (
          <>
            <label className="block text-xs font-medium">
              Rejection feedback <span className="text-[var(--muted)]">(required if rejecting)</span>
              <textarea name="rejectionReason" maxLength={1000} className="mt-2 min-h-20 w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button name="status" value="Approved" disabled={pending} className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white disabled:opacity-60">
                {pending ? "Saving…" : "Approve"}
              </button>
              <button name="status" value="Rejected" disabled={pending} className="min-h-10 rounded-lg border px-4 text-xs font-semibold text-rose-300 disabled:opacity-60">
                Reject with feedback
              </button>
            </div>
          </>
        )}
      </form>
      {state.message ? <p role="status" className={`mt-3 text-xs ${state.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>{state.message}</p> : null}
    </div>
  );
}
