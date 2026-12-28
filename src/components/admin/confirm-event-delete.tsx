"use client";

import type { FormEvent } from "react";
import { deleteOfficialEvent } from "@/app/actions/event-admin";

export function ConfirmEventDelete({ eventId }: { eventId: string }) {
  const confirmDeletion = (event: FormEvent<HTMLFormElement>) => {
    if (!window.confirm("Permanently delete this event and all of its registration, attendance, schedule, and result records?")) {
      event.preventDefault();
    }
  };
  return (
    <form action={deleteOfficialEvent} onSubmit={confirmDeletion} className="mt-3 flex items-center gap-2">
      <input type="hidden" name="eventId" value={eventId} />
      <p className="flex-1 text-[9px] text-slate-500">This permanently removes its registrations, documents, schedule, and result records.</p>
      <button className="min-h-9 rounded-lg bg-rose-600 px-3 text-[10px] font-bold text-white">Delete event</button>
    </form>
  );
}
