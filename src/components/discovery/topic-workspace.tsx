import { connection } from "next/server";
import { EventCard } from "@/components/events/event-card";
import { getDiscoverableEvents, getEventCategories } from "@/lib/events/queries";

type TopicWorkspaceProps = {
  title: string;
  description: string;
  categories: string[];
  emptyTitle: string;
  emptyDescription: string;
  searchParams: Promise<{ q?: string; category?: string }>;
};

export async function TopicWorkspace({
  title,
  description,
  categories,
  emptyTitle,
  emptyDescription,
  searchParams,
}: TopicWorkspaceProps) {
  await connection();
  
  const search = await searchParams;
  const query = (search.q ?? "").trim().slice(0, 80);
  const allCategories = await getEventCategories();
  const availableCategories = allCategories.filter((category) => categories.includes(category.name));
  const selectedCategory = availableCategories.find((category) => category.id === search.category);
  const events = await getDiscoverableEvents({
    search: query || undefined,
    category: selectedCategory?.id,
    upcomingOnly: true,
  });

  return (
    <section className="mx-auto w-full max-w-4xl">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Eventify workspaces</p>
      <h1 className="mt-2 text-3xl font-semibold">{title}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{description}</p>
      <form className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]" role="search">
        <input name="q" defaultValue={query} placeholder={`Search ${title.toLowerCase()}`} className="h-11 rounded-lg border bg-[var(--surface)] px-3 text-sm" />
        <select name="category" defaultValue={selectedCategory?.id ?? ""} className="h-11 rounded-lg border bg-[var(--surface)] px-3 text-sm">
          <option value="">All categories</option>
          {categories.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
      </form>
      <div className="mt-6 space-y-3">
        {events.length ? (
          events.map((event) => <EventCard key={event.id} event={event} />)
        ) : (
          <div className="rounded-xl border bg-[var(--surface)] px-5 py-12 text-center sm:px-8">
            <h2 className="text-sm font-semibold">{emptyTitle}</h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-[var(--muted)]">{emptyDescription}</p>
          </div>
        )}
      </div>
    </section>
  );
}
