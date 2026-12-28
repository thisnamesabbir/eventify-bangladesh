import { Megaphone, Pin } from "lucide-react";

export function AnnouncementCard({
  announcement,
}: {
  announcement: {
    id: string;
    title: string;
    body: string;
    published_at: string | null;
    is_pinned: boolean;
  };
}) {
  return (
    <article className="rounded-2xl border bg-[var(--surface)] p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Megaphone size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">{announcement.title}</h2>
            {announcement.is_pinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-1 text-[9px] font-semibold text-[var(--accent)]">
                <Pin size={11} /> Pinned
              </span>
            )}
          </div>
          <p className="mt-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">EVENTIFY OFFICIAL</p>
          {announcement.published_at && (
            <time className="mt-1 block text-[9px] text-[var(--muted)]">
              {new Date(announcement.published_at).toLocaleString()}
            </time>
          )}
          <p className="mt-4 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{announcement.body}</p>
        </div>
      </div>
    </article>
  );
}
