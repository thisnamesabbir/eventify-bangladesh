import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, MapPin, UserRound, Video } from "lucide-react";
import { formatEventDate, getEventCategoryName, isEventRegistrationWindowOpen, type EventRecord } from "@/lib/events/types";

function registrationLabel(event: EventRecord) {
  if (event.registration_count >= event.max_participants) return "Full";
  if (!isEventRegistrationWindowOpen(event.registration_deadline, event.starts_at)) return "Registration closed";
  return "Registration open";
}

function dateParts(value: string) {
  const date = new Date(value);
  return {
    day: new Intl.DateTimeFormat("en-BD", { day: "2-digit", timeZone: "Asia/Dhaka" }).format(date),
    month: new Intl.DateTimeFormat("en-BD", { month: "short", timeZone: "Asia/Dhaka" }).format(date),
    full: formatEventDate(value, { dateStyle: "medium", timeStyle: undefined }),
  };
}

export function EventCard({ event, registrationStatus }: { event: EventRecord; registrationStatus?: string }) {
  const categoryName = getEventCategoryName(event.event_categories);
  const date = dateParts(event.starts_at);
  const registration = registrationStatus === "confirmed"
    ? "You’re registered"
    : registrationStatus === "pending"
      ? "Application pending"
      : registrationStatus === "waitlisted"
        ? "Waitlisted"
    : registrationStatus === "cancelled"
      ? "Registration cancelled"
      : registrationLabel(event);
  const registrationIsOpen = ["confirmed", "pending", "waitlisted"].includes(registrationStatus ?? "") || (registrationStatus !== "cancelled" && registration === "Registration open");
  const placesLeft = Math.max(0, event.max_participants - event.registration_count);

  return (
    <article className="group border-b border-[var(--line)]">
      <Link
        href={`/events/${event.slug}`}
        aria-label={`View ${event.title}, ${date.full}`}
        className="grid gap-4 py-4 transition-colors hover:bg-[var(--surface)]/70 sm:grid-cols-[64px_132px_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:px-3"
      >
        <time dateTime={event.starts_at} className="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-0 sm:border-r sm:border-[var(--line)] sm:py-1">
          <span className="font-serif text-2xl leading-none tabular-nums">{date.day}</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{date.month}</span>
        </time>

        <div className="relative aspect-[16/10] overflow-hidden bg-[var(--surface-raised)] sm:aspect-[4/3]">
          {event.banner_image_url ? (
            <Image src={event.banner_image_url} alt="" fill unoptimized sizes="132px" className="object-cover transition duration-500 group-hover:scale-[1.035]" />
          ) : (
            <div className="absolute inset-0 grid place-items-center bg-[var(--surface-raised)]">
              <span className="font-serif text-5xl text-[var(--accent)]/45">{event.title.slice(0, 1)}</span>
            </div>
          )}
          {categoryName && <span className="absolute bottom-2 left-2 bg-[#101b2a]/90 px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.11em] text-white">{categoryName}</span>}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              {event.event_type === "Online" ? <Video size={12} /> : <MapPin size={12} />}
              {event.event_type === "Online" ? "Online" : event.venue}
            </span>
            {event.is_featured && <span className="text-[var(--accent)]">Featured</span>}
          </div>
          <h3 className="mt-1.5 line-clamp-2 font-serif text-xl leading-tight transition group-hover:text-[var(--accent)] sm:text-[22px]">{event.title}</h3>
          <p className="mt-2 line-clamp-2 text-xs leading-5 text-[var(--muted)]">{event.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10px] text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <UserRound size={12} className="text-[var(--accent)]" />
              {event.organizer?.full_name ?? "Event organizer"}
              {event.organizer?.institution ? ` · ${event.organizer.institution}` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={12} className="text-[var(--accent)]" />
              {new Intl.DateTimeFormat("en-BD", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(event.starts_at))}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] pt-3 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
          <span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold ${registrationIsOpen ? "text-[var(--success)]" : "text-[var(--muted)]"}`}>
            <span className={`size-1.5 rounded-full ${registrationIsOpen ? "bg-[var(--success)]" : "bg-[var(--muted)]"}`} />
            {registration}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent)]">
            {registrationIsOpen && !registrationStatus ? `${placesLeft.toLocaleString("en-BD")} places` : "Event details"}
            <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    </article>
  );
}
