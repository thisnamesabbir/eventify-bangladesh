import { Search, SlidersHorizontal } from "lucide-react";
import type { EventCategory } from "@/lib/events/types";

export function EventFilters({
  categories,
  search,
  category,
  date,
  eventType,
}: {
  categories: EventCategory[];
  search: string;
  category: string;
  date: string;
  eventType: string;
}) {
  const inputClass = "h-11 w-full border bg-[var(--background)] px-3 text-sm outline-none transition focus:border-[var(--accent)]";

  return (
    <form action="/events" className="border-y border-[var(--line)] py-4">
      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        <SlidersHorizontal size={14} className="text-[var(--accent)]" /> Search &amp; refine
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.4fr)_1fr_1fr_1fr_auto]">
        <label className="relative">
          <span className="sr-only">Search events</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input className={`${inputClass} pl-9`} name="q" defaultValue={search} maxLength={80} placeholder="Search events, skills, ideas…" />
        </label>
        <label>
          <span className="sr-only">Category</span>
          <select className={inputClass} name="category" defaultValue={category}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>
          <span className="sr-only">Date</span>
          <input className={inputClass} name="date" type="date" defaultValue={date} />
        </label>
        <label>
          <span className="sr-only">Event type</span>
          <select className={inputClass} name="type" defaultValue={eventType}>
            <option value="">Online &amp; in person</option>
            <option value="Offline">In person</option>
            <option value="Online">Online</option>
          </select>
        </label>
        <button className="h-11 bg-[var(--accent-strong)] px-5 text-sm font-semibold text-white transition hover:brightness-110">Apply filters</button>
      </div>
    </form>
  );
}
