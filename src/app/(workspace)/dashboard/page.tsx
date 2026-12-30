import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  CalendarDays,
  Gamepad2,
  Megaphone,
  Search,
  Settings2,
  Trophy,
  UserRound,
  UsersRound,
  BriefcaseBusiness,
} from "lucide-react";
import { requireUser } from "@/lib/auth/current-user";
import { getDiscoverableCommunities } from "@/lib/community/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Winter Dashboard",
  description: "Your Eventify student workspace.",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-BD", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export default async function DashboardPage() {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();

  const [profileResult, eventsResult, announcementsResult, communitiesResult] = await Promise.all([
    supabase.from("profiles").select("full_name,username,institution,skills,interests").eq("id", user.id).maybeSingle(),
    supabase.from("events").select("id,title,slug,starts_at,venue,event_type").eq("status", "published").gte("starts_at", new Date().toISOString()).order("starts_at", { ascending: true }).limit(4),
    supabase.from("platform_announcements").select("id,title,published_at").eq("is_published", true).order("published_at", { ascending: false }).limit(3),
    getDiscoverableCommunities({ pageSize: 3 }),
  ]);

  const profile = profileResult.data;
  const events = eventsResult.data ?? [];
  const announcements = announcementsResult.data ?? [];
  const communities = communitiesResult.communities;
  const displayName = profile?.full_name?.trim() || user.email?.split("@")[0] || "Student";
  const interests = Array.isArray(profile?.interests) ? profile.interests.slice(0, 3) : [];

  const destinations = [
    { href: "/events", label: "Explore events", icon: CalendarDays },
    { href: "/community", label: "Enter community", icon: UsersRound },
    { href: "/teams", label: "Find a team", icon: UserRound },
    { href: "/opportunities", label: "Discover opportunities", icon: BriefcaseBusiness },
  ];

  return (
    <section className="rise-in mx-auto w-full max-w-[1240px]">
      <div className="winter-glass winter-card-3d relative min-h-[280px] overflow-hidden rounded-lg px-5 py-7 sm:px-8 sm:py-9">
        <div aria-hidden="true" className="absolute -right-28 -top-28 size-72 rounded-full border border-cyan-200/15 shadow-[0_0_70px_rgba(114,212,248,0.12)]" />
        <div aria-hidden="true" className="absolute right-10 top-8 size-28 rotate-45 border border-cyan-100/10 bg-cyan-100/[0.025] shadow-[0_0_50px_rgba(114,212,248,0.08)]" />
        <div className="relative max-w-2xl">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[var(--accent)]">Frozen digital community</p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.05] sm:text-5xl">Welcome back, <span className="text-cyan-100">{displayName}</span></h1>
          <p className="mt-5 max-w-xl text-sm leading-7 text-[var(--muted)]">
            Your next event, community, team, or idea is somewhere beyond the horizon.
          </p>
          {interests.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {interests.map((interest) => (
                <span key={String(interest)} className="rounded-full border border-cyan-100/15 bg-cyan-100/[0.055] px-3 py-1.5 text-[9px] font-semibold text-cyan-100">
                  {String(interest)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {destinations.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="winter-glass winter-card-3d group flex min-h-24 items-center gap-3 rounded-lg px-4 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-md border border-cyan-100/10 bg-cyan-100/[0.06] text-[var(--accent)]">
              <Icon size={18} />
            </span>
            <span className="min-w-0 flex-1 text-[11px] font-semibold leading-5">{label}</span>
            <ArrowRight size={14} className="text-cyan-100/45 transition group-hover:translate-x-1 group-hover:text-[var(--accent)]" />
          </Link>
        ))}
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.7fr)]">
        <section>
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[var(--muted)]">On the horizon</p>
              <h2 className="mt-1 text-xl font-semibold">Upcoming events</h2>
            </div>
            <Link href="/events" className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent)]">Open discovery <ArrowRight size={13} /></Link>
          </div>

          {events.length ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {events.map((event, index) => (
                <Link key={event.id} href={`/events/${event.slug}`} className="winter-glass winter-card-3d winter-crystal-line group min-h-44 rounded-lg p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">0{index + 1}</span>
                    <time dateTime={event.starts_at} className="text-right text-[10px] text-[var(--muted)]">{formatDate(event.starts_at)}</time>
                  </div>
                  <h3 className="mt-8 line-clamp-2 text-lg font-semibold leading-6 group-hover:text-cyan-100">{event.title}</h3>
                  <p className="mt-3 text-[10px] text-[var(--muted)]">{event.event_type === "Online" ? "Online event" : event.venue || "Location pending"}</p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="winter-glass mt-3 rounded-lg px-5 py-12 text-center">
              <CalendarDays size={22} className="mx-auto text-[var(--accent)]" />
              <h3 className="mt-3 text-sm font-semibold">The horizon is clear</h3>
              <p className="mt-1 text-[11px] text-[var(--muted)]">Upcoming published events will appear here.</p>
            </div>
          )}

          <div className="mt-7">
            <div className="flex items-end justify-between gap-4">
              <div><p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[var(--muted)]">Active circles</p><h2 className="mt-1 text-xl font-semibold">Communities</h2></div>
              <Link href="/community/explore" className="text-[10px] font-semibold text-[var(--accent)]">Explore all</Link>
            </div>
            {communities.length ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {communities.map((community) => (
                  <Link key={community.id} href={`/community/${community.slug}`} className="winter-glass winter-card-3d group rounded-lg p-4">
                    <span className="grid size-9 place-items-center rounded-md border border-cyan-100/10 bg-cyan-100/[0.07] text-xs font-bold text-cyan-100">{community.name.slice(0, 1).toUpperCase()}</span>
                    <h3 className="mt-4 truncate text-xs font-semibold group-hover:text-cyan-100">{community.name}</h3>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[var(--muted)]">{community.short_description}</p>
                  </Link>
                ))}
              </div>
            ) : <p className="winter-glass mt-3 rounded-lg px-5 py-8 text-center text-[11px] text-[var(--muted)]">No public communities are available yet.</p>}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="winter-glass rounded-lg p-5">
            <div className="flex items-center gap-2"><Megaphone size={16} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Signal updates</h2></div>
            {announcements.length ? (
              <div className="mt-3 divide-y divide-cyan-100/10">
                {announcements.map((announcement) => (
                  <Link key={announcement.id} href="/announcements" className="block py-3 first:pt-1">
                    <p className="text-xs font-semibold leading-5">{announcement.title}</p>
                    {announcement.published_at && <time className="mt-1 block text-[9px] text-[var(--muted)]">{formatDate(announcement.published_at)}</time>}
                  </Link>
                ))}
              </div>
            ) : <p className="mt-4 text-[11px] leading-5 text-[var(--muted)]">No official announcements right now.</p>}
          </section>

          <section className="winter-glass rounded-lg p-5">
            <h2 className="text-sm font-semibold">Quick portals</h2>
            <div className="mt-3 space-y-1">
              {[{ href: "/search", label: "Search", icon: Search }, { href: "/gaming", label: "Gaming challenges", icon: Gamepad2 }, { href: "/leaderboards", label: "Leaderboards", icon: Trophy }, { href: "/settings", label: "Settings", icon: Settings2 }].map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} className="group flex min-h-10 items-center gap-2 rounded-md px-2 text-[11px] font-medium text-[var(--muted)] transition hover:bg-cyan-100/[0.06] hover:text-cyan-100">
                  <Icon size={14} />{label}<ArrowRight size={12} className="ml-auto opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </section>
  );
}
