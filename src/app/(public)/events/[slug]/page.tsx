import type { Metadata } from "next";
import { connection } from "next/server";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, CalendarDays, Clock3, MapPin, Pencil, Trophy, UsersRound, Video } from "lucide-react";
import { EventAnnouncementForm } from "@/components/events/event-announcement-form";
import { EventInteractions } from "@/components/events/event-interactions";
import { EventLifecycleControl } from "@/components/events/event-lifecycle-control";
import { deleteEvent, reviewCommunityEventRegistration } from "@/app/actions/events";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getEventBySlug, isEventAdmin, isEventManager } from "@/lib/events/queries";
import { isCommunityAdminForEvent } from "@/lib/community/queries";
import { formatEventDate, getEventCategoryName, isEventRegistrationWindowOpen } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = {
  title: "Event details",
  description: "Explore event information, registration, and updates on Eventify.",
};

async function EventDetailsContent({ params }: Props) {
  await connection();
  const { slug } = await params;
  const [event, user] = await Promise.all([getEventBySlug(slug), getCurrentUser()]);
  if (!event) notFound();

  const supabase = await createClient();
  let manager = false;
  let admin = false;
  let communityAdmin = false;

  if (user) {
    [manager, admin, communityAdmin] = await Promise.all([
      isEventManager(event.id, user.id),
      isEventAdmin(user.id),
      isCommunityAdminForEvent(event.id, user.id),
    ]);
  }

  const canManage = manager || admin || communityAdmin;
  if (!["Published", "Ongoing"].includes(event.status) && !canManage) notFound();
  const [{ data: registration, error: registrationError }, { data: bookmark, error: bookmarkError }, { data: organizerProfile, error: organizerError }, { data: community, error: communityError }] =
    await Promise.all([
      user
        ? supabase.from("event_registrations").select("status").eq("event_id", event.id).eq("user_id", user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      user
        ? supabase.from("event_bookmarks").select("event_id").eq("event_id", event.id).eq("user_id", user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("profiles").select("full_name, username, avatar_url, institution").eq("id", event.organizer_id).maybeSingle(),
      event.community_id
        ? supabase.from("communities").select("name,slug").eq("id", event.community_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
  if (registrationError || bookmarkError || organizerError || communityError) throw new Error("Could not load event details.");

  const isRegistered = ["pending", "confirmed", "waitlisted"].includes(registration?.status ?? "");
  const isConfirmed = registration?.status === "confirmed";
  const [privateDetailsResult, announcementResult, eventSponsorsResult, eventResultsResult, scheduleResult, winnersResult, certificateResult] = await Promise.all([
    canManage || isConfirmed
      ? supabase.from("event_private_details").select("online_meeting_url").eq("event_id", event.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("event_announcements").select("id, title, message, created_at").eq("event_id", event.id).order("created_at", { ascending: false }),
    supabase.from("event_sponsors")
      .select("sponsorship_tier, position, sponsors(name, slug, logo_url, website_url)")
      .eq("event_id", event.id)
      .order("position", { ascending: true }),
    supabase.from("event_results")
      .select("id, participant_name, placement, achievement")
      .eq("event_id", event.id)
      .eq("is_published", true)
      .order("position", { ascending: true }),
    supabase.from("event_schedule")
      .select("id,title,description,starts_at,ends_at,location")
      .eq("event_id", event.id)
      .order("starts_at", { ascending: true }),
    supabase.from("event_winners")
      .select("id,user_id,team_id,placement,achievement")
      .eq("event_id", event.id)
      .eq("is_published", true)
      .order("created_at", { ascending: true }),
    user
      ? supabase.from("event_certificates")
          .select("certificate_url,issued_at")
          .eq("event_id", event.id)
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (privateDetailsResult.error || announcementResult.error || eventSponsorsResult.error || eventResultsResult.error || scheduleResult.error || winnersResult.error || certificateResult.error) {
    throw new Error("Could not load event updates.");
  }
  const winnerRows = winnersResult.data ?? [];
  const winnerUserIds = winnerRows.flatMap((winner) => winner.user_id ? [winner.user_id] : []);
  const winnerTeamIds = winnerRows.flatMap((winner) => winner.team_id ? [winner.team_id] : []);
  const [{ data: winnerProfiles, error: winnerProfilesError }, { data: winnerTeams, error: winnerTeamsError }] = await Promise.all([
    winnerUserIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", winnerUserIds)
      : Promise.resolve({ data: [], error: null }),
    winnerTeamIds.length
      ? supabase.from("event_registration_teams").select("id,name").in("id", winnerTeamIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (winnerProfilesError || winnerTeamsError) throw new Error("Could not load event winners.");
  const winnerNameByUser = new Map((winnerProfiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const winnerNameByTeam = new Map((winnerTeams ?? []).map((team) => [team.id, team.name]));

  const { data: registrationFields, error: registrationFieldsError } = await supabase
    .from("event_registration_fields")
    .select("id, label, field_type, is_required, options")
    .eq("event_id", event.id)
    .eq("is_published", true)
    .order("position", { ascending: true });
  if (registrationFieldsError) throw new Error("Could not load the event registration form.");

  let participants: Array<{ name: string; username: string; institution: string | null; created_at: string }> = [];
  let registrationReviewQueue: Array<{
    user_id: string;
    status: string;
    created_at: string;
    profile: { full_name: string; username: string; institution: string | null } | null;
  }> = [];
  if (canManage) {
    const { data: registrations, error } = await supabase
      .from("event_registrations")
      .select("user_id, created_at")
      .eq("event_id", event.id)
      .eq("status", "confirmed")
      .order("created_at", { ascending: true });
    if (error) throw new Error(`Could not load participant list: ${error.message}`);
    const ids = (registrations ?? []).map((item) => item.user_id as string);
    if (ids.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, username, institution")
        .in("id", ids);
      if (profileError) throw new Error(`Could not load participant profiles: ${profileError.message}`);
      const byId = new Map((profiles ?? []).map((profile) => [profile.id as string, profile]));
      participants = (registrations ?? []).flatMap((item) => {
        const profile = byId.get(item.user_id as string);
        return profile ? [{
          name: profile.full_name as string,
          username: profile.username as string,
          institution: profile.institution as string | null,
          created_at: item.created_at as string,
        }] : [];
      });
    }
  }
  if (communityAdmin) {
    const { data: registrations, error } = await supabase
      .from("event_registrations")
      .select("user_id,status,created_at")
      .eq("event_id", event.id)
      .in("status", ["pending", "waitlisted"])
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) throw new Error(`Could not load registration applications: ${error.message}`);
    const userIds = (registrations ?? []).map((item) => item.user_id as string);
    const { data: profiles, error: profileError } = userIds.length
      ? await supabase.from("profiles").select("id,full_name,username,institution").in("id", userIds)
      : { data: [], error: null };
    if (profileError) throw new Error(`Could not load registration applicant profiles: ${profileError.message}`);
    const profilesById = new Map((profiles ?? []).map((profile) => [profile.id as string, profile]));
    registrationReviewQueue = (registrations ?? []).map((item) => ({
      user_id: item.user_id as string,
      status: item.status as string,
      created_at: item.created_at as string,
      profile: profilesById.get(item.user_id as string) ?? null,
    }));
  }

  const registrationOpen =
    ["Published", "Ongoing"].includes(event.status) &&
    isEventRegistrationWindowOpen(event.registration_deadline, event.starts_at) &&
    event.registration_count < event.max_participants;
  const category = getEventCategoryName(event.event_categories) ?? "Event";

  return (
    <article className="rise-in mx-auto w-full max-w-6xl">
      <Link href="/events" className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] transition hover:text-[var(--foreground)]"><ArrowLeft size={14} /> Explore events</Link>
      <div className="mt-6 grid gap-7 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="relative aspect-[16/8] overflow-hidden border bg-[var(--surface)]">
            {event.banner_image_url ? (
              <Image src={event.banner_image_url} alt="" fill unoptimized sizes="(max-width: 1024px) 100vw, 70vw" className="object-cover" />
            ) : (
              <div className="absolute inset-0 bg-[var(--surface-raised)]">
                <span className="absolute bottom-4 left-6 font-serif text-8xl text-[var(--accent)]/25">{event.title.slice(0, 1)}</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090b18]/85 via-[#090b18]/10 to-transparent" />
            <span className="absolute bottom-5 left-5 border border-white/25 bg-[#111b2b]/90 px-3 py-1.5 text-xs font-semibold text-white">{category}</span>
          </div>

          <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--accent)]">{event.status}</span>
                <span className="border px-2.5 py-1 text-[10px] font-semibold text-[var(--muted)]">{event.event_type}</span>
              </div>
              <h1 className="mt-3 font-serif text-3xl font-normal leading-tight sm:text-4xl">{event.title}</h1>
              <p className="mt-3 text-xs text-[var(--muted)]">
                Hosted by <span className="font-semibold text-[var(--foreground)]">{organizerProfile?.full_name ?? "Event organizer"}</span>
                {organizerProfile?.institution ? ` · ${organizerProfile.institution}` : ""}
              </p>
              {community && <p className="mt-2 text-xs text-[var(--muted)]">Organized by <Link href={`/community/${community.slug}`} className="font-semibold text-[var(--accent)] hover:underline">{community.name}</Link></p>}
            </div>
            {canManage ? (
              <div className="flex gap-2">
                {(admin || communityAdmin) ? <Link href={`/events/${event.slug}/edit`} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold hover:border-[var(--accent)]"><Pencil size={13} /> Edit</Link> : null}
                {(admin || communityAdmin) && <form action={deleteEvent}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <button className="min-h-9 rounded-lg border border-rose-400/30 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-400/10">Delete</button>
                  </form>}
              </div>
            ) : null}
          </div>

          {event.status === "Rejected" && event.rejection_reason ? (
            <div className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/5 p-4 text-sm leading-6 text-rose-200">
              <strong>Review feedback:</strong> {event.rejection_reason}
            </div>
          ) : null}
          {event.status === "Pending Approval" ? (
            <div className="mt-5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-200">This event is waiting for administrator approval and is only visible to its organizers.</div>
          ) : null}

          <section className="mt-7 border-y border-[var(--line)] py-5 sm:py-7">
            <h2 className="font-serif text-2xl font-normal">About this event</h2>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[var(--muted)]">{event.description}</p>
            {event.objectives ? <div className="mt-6 border-t pt-5"><h3 className="text-sm font-semibold">Objectives</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{event.objectives}</p></div> : null}
            {event.eligibility ? <div className="mt-6 border-t pt-5"><h3 className="text-sm font-semibold">Eligibility</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{event.eligibility}</p></div> : null}
            {event.prize_information ? <div className="mt-7 border-t pt-5"><h3 className="flex items-center gap-2 text-sm font-semibold"><Trophy size={15} className="text-[var(--accent)]" /> Prizes and recognition</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{event.prize_information}</p></div> : null}
            {event.rules ? <div className="mt-7 border-t pt-5"><h3 className="text-sm font-semibold">Rules</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{event.rules}</p></div> : null}
          </section>

          {event.gallery_urls?.length ? <section className="mt-7">
            <h2 className="text-lg font-semibold">Event gallery</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {event.gallery_urls.map((imageUrl, index) => <div key={`${imageUrl}-${index}`} className="relative aspect-[4/3] overflow-hidden rounded-xl border bg-[var(--surface)]">
                <Image src={imageUrl} alt={`${event.title} gallery image ${index + 1}`} fill unoptimized sizes="(max-width: 640px) 50vw, 33vw" className="object-cover" />
              </div>)}
            </div>
          </section> : null}

          {scheduleResult.data?.length ? <section className="mt-7">
            <h2 className="text-lg font-semibold">Event schedule</h2>
            <ol className="mt-3 space-y-3">
              {scheduleResult.data.map((item) => <li key={item.id} className="rounded-xl border bg-[var(--surface)] p-4">
                <p className="text-[10px] text-[var(--muted)]">{formatEventDate(item.starts_at)} – {formatEventDate(item.ends_at)}</p>
                <h3 className="mt-1 text-sm font-semibold">{item.title}</h3>
                {item.location ? <p className="mt-1 text-xs text-[var(--muted)]">{item.location}</p> : null}
                {item.description ? <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{item.description}</p> : null}
              </li>)}
            </ol>
          </section> : null}

          {event.event_type === "Online" && privateDetailsResult.data?.online_meeting_url && (isConfirmed || canManage) ? (
            <section className="mt-5 rounded-xl border border-[var(--success)]/25 bg-[var(--success)]/5 p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--success)]"><Video size={16} /> Participant meeting link</h2>
              <a href={privateDetailsResult.data.online_meeting_url} target="_blank" rel="noreferrer" className="mt-2 block break-all text-sm underline">{privateDetailsResult.data.online_meeting_url}</a>
            </section>
          ) : null}
          {certificateResult.data ? <section className="mt-5 rounded-xl border border-[var(--success)]/25 bg-[var(--success)]/5 p-5">
            <h2 className="text-sm font-semibold text-[var(--success)]">Your event certificate</h2>
            <p className="mt-1 text-[10px] text-[var(--muted)]">Issued {formatEventDate(certificateResult.data.issued_at)}</p>
            <a href={certificateResult.data.certificate_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-semibold underline">View certificate</a>
          </section> : null}

          {announcementResult.data?.length ? (
            <section className="mt-7">
              <h2 className="text-lg font-semibold">Announcements</h2>
              <div className="mt-3 space-y-3">
                {announcementResult.data.map((announcement) => (
                  <article key={announcement.id} className="rounded-xl border bg-[var(--surface)] p-5">
                    <p className="text-[10px] text-[var(--muted)]">{formatEventDate(announcement.created_at)}</p>
                    <h3 className="mt-2 text-sm font-semibold">{announcement.title}</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{announcement.message}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {eventResultsResult.data?.length || winnerRows.length ? (
            <section className="mt-7 border-y border-[var(--line)] py-5">
              <h2 className="font-serif text-2xl font-normal">Results and recognition</h2>
              <div className="mt-3 divide-y divide-[var(--line)]">
                {eventResultsResult.data.map((result) => (
                  <article key={result.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold">{result.participant_name}</h3>
                      {result.placement ? <p className="text-xs font-medium text-[var(--accent)]">{result.placement}</p> : null}
                    </div>
                    {result.achievement ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{result.achievement}</p> : null}
                  </article>
                ))}
                {winnerRows.map((winner) => (
                  <article key={winner.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold">{winner.user_id ? winnerNameByUser.get(winner.user_id) ?? "Event participant" : winnerNameByTeam.get(winner.team_id ?? "") ?? "Event team"}</h3>
                      <p className="text-xs font-medium text-[var(--accent)]">{winner.placement}</p>
                    </div>
                    {winner.achievement ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{winner.achievement}</p> : null}
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {eventSponsorsResult.data?.some((item) => item.sponsors) ? (
            <section className="mt-7">
              <h2 className="text-lg font-semibold">Event partners</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {eventSponsorsResult.data.flatMap((item) => {
                  const sponsor = Array.isArray(item.sponsors) ? item.sponsors[0] : item.sponsors;
                  if (!sponsor) return [];
                  return [(
                    <article key={`${sponsor.slug}-${item.position}`} className="flex items-center gap-3 border border-[var(--line)] bg-[var(--surface)] p-4">
                      {sponsor.logo_url ? <Image src={sponsor.logo_url} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 object-contain" /> : null}
                      <div className="min-w-0">
                        {sponsor.website_url ? (
                          <a href={sponsor.website_url} target="_blank" rel="noreferrer" className="text-xs font-semibold hover:text-[var(--accent)]">{sponsor.name}</a>
                        ) : <p className="text-xs font-semibold">{sponsor.name}</p>}
                        {item.sponsorship_tier ? <p className="mt-1 text-[10px] text-[var(--muted)]">{item.sponsorship_tier}</p> : null}
                      </div>
                    </article>
                  )];
                })}
              </div>
            </section>
          ) : null}

          {canManage ? (
            <section className="mt-7">
              <h2 className="text-lg font-semibold">Participants <span className="ml-1 text-sm font-normal text-[var(--muted)]">({participants.length})</span></h2>
              <div className="mt-3 overflow-hidden rounded-xl border bg-[var(--surface)]">
                {participants.length ? participants.map((participant) => (
                  <div key={participant.username} className="flex items-center justify-between gap-3 border-b p-4 last:border-b-0">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">{participant.name.slice(0, 1)}</span>
                      <div><p className="text-xs font-semibold">{participant.name}</p><p className="mt-1 text-[10px] text-[var(--muted)]">@{participant.username}{participant.institution ? ` · ${participant.institution}` : ""}</p></div>
                    </div>
                    <p className="text-[10px] text-[var(--muted)]">{formatEventDate(participant.created_at, { dateStyle: "medium", timeStyle: undefined })}</p>
                  </div>
                )) : <p className="p-5 text-sm text-[var(--muted)]">No confirmed participants yet.</p>}
              </div>
            </section>
          ) : null}
          {communityAdmin ? (
            <section className="mt-7">
              <h2 className="text-lg font-semibold">Registration applications <span className="ml-1 text-sm font-normal text-[var(--muted)]">({registrationReviewQueue.length})</span></h2>
              <div className="mt-3 overflow-hidden rounded-xl border bg-[var(--surface)]">
                {registrationReviewQueue.length ? registrationReviewQueue.map((registration) => (
                  <article key={registration.user_id} className="flex flex-col gap-3 border-b p-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{registration.profile?.full_name || "Eventify member"}</p>
                      <p className="mt-1 truncate text-[10px] text-[var(--muted)]">{registration.profile?.username ? `@${registration.profile.username}` : registration.user_id} · {registration.status} · {formatEventDate(registration.created_at, { dateStyle: "medium", timeStyle: undefined })}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {["confirmed", ...(registration.status === "pending" ? ["waitlisted"] : []), "rejected"].map((status) => (
                        <form key={status} action={reviewCommunityEventRegistration}>
                          <input type="hidden" name="eventId" value={event.id} />
                          <input type="hidden" name="userId" value={registration.user_id} />
                          <button name="status" value={status} className="min-h-8 rounded-md border px-2.5 text-[9px] font-semibold capitalize hover:border-[var(--accent)]">{status}</button>
                        </form>
                      ))}
                    </div>
                  </article>
                )) : <p className="p-5 text-xs text-[var(--muted)]">No pending or waitlisted registrations need review.</p>}
              </div>
            </section>
          ) : null}

          {manager && ["Published", "Ongoing"].includes(event.status) ? (
            <section className="mt-7"><EventAnnouncementForm eventId={event.id} slug={event.slug} /></section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="border-y border-[var(--line)] bg-[var(--surface)] p-5">
            <h2 className="text-sm font-semibold">Event details</h2>
            <div className="mt-5 space-y-4">
              <div className="flex gap-3"><CalendarDays size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Starts</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{formatEventDate(event.starts_at)}</p><p className="mt-2 text-xs font-semibold">Ends</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{formatEventDate(event.ends_at)}</p></div></div>
              <div className="flex gap-3"><Clock3 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Registration closes</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{formatEventDate(event.registration_deadline)}</p></div></div>
              <div className="flex gap-3"><MapPin size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">{event.event_type === "Online" ? "Format" : "Location"}</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{event.event_type === "Online" ? "Online event" : event.venue}</p></div></div>
              {event.event_format ? <div className="flex gap-3"><CalendarDays size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Event format</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{event.event_format}</p></div></div> : null}
              {event.district || event.institution ? <div className="flex gap-3"><MapPin size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Location details</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{[event.institution, event.district].filter(Boolean).join(" · ")}</p></div></div> : null}
              <div className="flex gap-3"><UsersRound size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Registration type</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{event.registration_mode === "team" ? `Team registration · ${event.team_min_size ?? 1}–${event.team_max_size ?? 1} members` : "Individual registration"}</p></div></div>
              <div className="flex gap-3"><UsersRound size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /><div><p className="text-xs font-semibold">Participants</p><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{event.registration_count} registered · {Math.max(0, event.max_participants - event.registration_count)} spots left</p></div></div>
            </div>
            <div className="mt-5 border-t pt-4">
              <p className="text-xs font-semibold">Entry fee</p>
              <p className="mt-1 text-xl font-semibold">{event.entry_fee ? `৳${Number(event.entry_fee).toLocaleString("en-BD")}` : "Free"}</p>
            </div>
            {canManage ? (
              <>
                <div className="mt-5 rounded-lg border bg-[var(--surface-raised)] p-3 text-xs leading-5 text-[var(--muted)]">Organizer contact: <span className="break-all font-medium text-[var(--foreground)]">{event.contact_information}</span></div>
                <EventLifecycleControl eventId={event.id} status={event.status} />
              </>
            ) : null}
            {["Published", "Ongoing"].includes(event.status) ? (
              <div className="mt-5">
                <p className={`mb-3 inline-flex items-center gap-2 text-xs font-semibold ${registrationOpen ? "text-[var(--success)]" : "text-[var(--muted)]"}`}>
                  <span className={`size-2 rounded-full ${registrationOpen ? "bg-[var(--success)]" : "bg-[var(--muted)]"}`} />
                  {event.registration_count >= event.max_participants ? "Registration full" : registrationOpen ? "Registration is open" : "Registration has closed"}
                </p>
                {user ? (
                  <EventInteractions
                    eventId={event.id}
                    slug={event.slug}
                    isRegistered={isRegistered}
                    registrationStatus={registration?.status ?? null}
                    registrationMode={event.registration_mode ?? "individual"}
                    requiredDocuments={event.required_documents ?? []}
                    isBookmarked={Boolean(bookmark)}
                    canRegister={registrationOpen || isRegistered}
                    registrationFields={(registrationFields ?? []).map((field) => ({
                      id: field.id,
                      label: field.label,
                      field_type: field.field_type,
                      is_required: field.is_required,
                      options: Array.isArray(field.options) ? field.options.filter((option): option is string => typeof option === "string") : [],
                    }))}
                  />
                ) : (
                  <div className="rounded-lg border bg-[var(--surface-raised)] p-4">
                    <p className="text-sm font-semibold">Want to participate?</p>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Sign in to register for this event or save it to your bookmarks.</p>
                    <Link
                      href={`/login?next=${encodeURIComponent(`/events/${event.slug}`)}`}
                      className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white transition hover:brightness-110"
                    >
                      Sign in to continue
                    </Link>
                  </div>
                )}
              </div>
            ) : null}
          </div>
          {organizerProfile ? (
            <div className="border-b border-[var(--line)] bg-[var(--surface)] p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Event organizer</p>
              <p className="mt-2 text-sm font-semibold">{organizerProfile.full_name}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">@{organizerProfile.username}</p>
              {canManage ? <p className="mt-3 border-t pt-3 text-xs text-[var(--muted)]">{event.contact_information}</p> : null}
            </div>
          ) : null}
        </aside>
      </div>
    </article>
  );
}

export default function EventDetailsPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-[40rem] animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading event details" />}>
      <EventDetailsContent params={params} />
    </Suspense>
  );
}
