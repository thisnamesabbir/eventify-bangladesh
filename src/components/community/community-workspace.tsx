import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Compass,
  Globe2,
  LockKeyhole,
  MapPin,
  Megaphone,
  Shield,
  UsersRound,
} from "lucide-react";
import { CommunityChat } from "@/components/community/community-chat";
import { CommunityRealtimeSync } from "@/components/community/community-realtime-sync";
import { CommunityEventCalendar } from "@/components/community/community-event-calendar";
import {
  deleteCommunityAnnouncement,
  joinCommunity,
  joinCommunityActivity,
  leaveCommunity,
  leaveCommunityActivity,
  manageCommunityMember,
  reviewCommunityJoinRequest,
  saveCommunityAnnouncement,
  transferCommunityOwnership,
  updateCommunityActivityStatus,
  updateCommunitySettings,
} from "@/app/actions/community";
import type { CommunityRecord, CommunityRole } from "@/lib/community/types";
import type { getCommunityDashboardData, getCommunityMembership } from "@/lib/community/queries";

type DashboardData = Awaited<ReturnType<typeof getCommunityDashboardData>>;
type Membership = Awaited<ReturnType<typeof getCommunityMembership>>;
type Member = DashboardData["members"][number];

const fieldClass = "mt-1.5 min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]";
const textClass = `${fieldClass} min-h-24 py-2.5 leading-5`;

function localDate(value: string) {
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function MemberName({ profile, userId }: { profile: Member["profile"]; userId: string }) {
  return <div className="min-w-0 flex-1">
    <p className="truncate text-[10px] font-semibold">{profile?.full_name || "Eventify member"}</p>
    <p className="mt-0.5 truncate text-[9px] text-[var(--muted)]">{profile?.username ? `@${profile.username}` : userId.slice(0, 8)}{profile?.institution ? ` · ${profile.institution}` : ""}</p>
  </div>;
}

function CommunitySidebarInfo({
  community,
  membership,
  members,
  requests,
  userId,
}: {
  community: CommunityRecord;
  membership: Membership;
  members: Member[];
  requests: DashboardData["requests"];
  userId: string;
}) {
  const role = membership.role as CommunityRole | null;
  const canAdmin = role === "owner" || role === "admin";
  const memberCount = community.member_count ?? members.length;

  return <div className="space-y-4">
    <section>
      <div className="flex items-start gap-3">
        <div role={community.logo_url ? "img" : undefined} aria-label={community.logo_url ? `${community.name} logo` : undefined} className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--accent-soft)] bg-cover bg-center text-lg font-bold text-[var(--accent)]" style={community.logo_url ? { backgroundImage: `url("${community.logo_url}")` } : undefined}>
          {!community.logo_url && community.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-sm font-bold leading-5">{community.name}</h1>
          <p className="mt-1 text-[9px] text-[var(--muted)]">{community.category}</p>
        </div>
      </div>
      <p className="mt-3 text-[10px] leading-5 text-[var(--muted)]">{community.short_description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] px-2 py-1 text-[8px] font-semibold capitalize text-[var(--muted)]">
          {community.visibility === "private" ? <LockKeyhole size={10} /> : <Globe2 size={10} />}
          {community.visibility}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] px-2 py-1 text-[8px] text-[var(--muted)]"><UsersRound size={10} />{memberCount} members</span>
        {community.location && <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] px-2 py-1 text-[8px] text-[var(--muted)]"><MapPin size={10} />{community.location}</span>}
      </div>
      {role && <p className="mt-2 text-[9px] text-[var(--muted)]">Your role: <span className="font-semibold capitalize text-[var(--foreground)]">{role}</span></p>}
      {role && role !== "owner"
        ? <form action={leaveCommunity} className="mt-3"><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} /><button className="min-h-8 w-full rounded-lg border px-3 text-[9px] font-semibold hover:border-rose-400 hover:text-rose-500">Leave community</button></form>
        : !role && membership.requestStatus === "pending"
          ? <span className="mt-3 flex min-h-8 items-center justify-center rounded-lg border px-3 text-[9px] font-semibold text-[var(--muted)]">Request pending</span>
          : !role && <form action={joinCommunity} className="mt-3 space-y-2">
            <input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} />
            {community.visibility === "private" && <input name="message" maxLength={1000} aria-label="Optional request message" placeholder="Why would you like to join?" className="min-h-9 w-full rounded-lg border bg-[var(--background)] px-2 text-[9px]" />}
            <button className="min-h-8 w-full rounded-lg bg-[var(--accent-strong)] px-3 text-[9px] font-semibold text-white">{community.visibility === "private" ? "Request to join" : "Join community"}</button>
          </form>}
    </section>

    <details className="border-t border-[var(--line)] pt-3">
      <summary className="cursor-pointer text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">About & community details</summary>
      <p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-[var(--muted)]">{community.description}</p>
      <div className="mt-3 space-y-2 border-t border-[var(--line)] pt-3 text-[9px]">
        {community.website_url && <a href={community.website_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[var(--accent)] hover:underline"><Globe2 size={12} />Community website<ArrowUpRight size={10} /></a>}
        {community.discord_url && <a href={community.discord_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[var(--accent)] hover:underline"><UsersRound size={12} />Discord<ArrowUpRight size={10} /></a>}
        <p className="flex items-center gap-2 text-[var(--muted)]"><CalendarDays size={12} />Created {new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" }).format(new Date(community.created_at))}</p>
      </div>
    </details>

    <details className="border-t border-[var(--line)] pt-3">
      <summary className="flex cursor-pointer items-center gap-2 text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]"><Shield size={12} className="text-[var(--accent)]" />Roles & permissions</summary>
      <ul className="mt-2 space-y-1.5 text-[9px] leading-4 text-[var(--muted)]">
        <li><strong className="text-[var(--foreground)]">Owner</strong> — full community control</li>
        <li><strong className="text-[var(--foreground)]">Admin</strong> — channels, members, and settings</li>
        <li><strong className="text-[var(--foreground)]">Moderator</strong> — community moderation</li>
        <li><strong className="text-[var(--foreground)]">Member</strong> — accessible channels and events</li>
      </ul>
    </details>

    <details className="border-t border-[var(--line)] pt-3">
      <summary className="flex cursor-pointer items-center gap-2 text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]"><UsersRound size={12} className="text-[var(--accent)]" />Members <span className="ml-auto normal-case tracking-normal">{memberCount}</span></summary>
      <div className="mt-3 space-y-3">
        {members.map((member) => {
          const canManageMember = role === "owner" || (role === "admin" && member.role === "member");
          return <div key={member.user_id} className="flex items-center gap-2">
            <div className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[9px] font-bold text-[var(--accent)]">{member.profile?.full_name?.slice(0, 1).toUpperCase() ?? "E"}</div>
            <MemberName profile={member.profile} userId={member.user_id} />
            <span className="rounded bg-[var(--background)] px-1.5 py-1 text-[8px] capitalize text-[var(--muted)]">{member.role}</span>
            {canAdmin && canManageMember && member.user_id !== userId && member.role !== "owner" && <details className="relative">
              <summary className="cursor-pointer list-none text-[8px] font-semibold text-[var(--accent)]">Manage</summary>
              <div className="absolute right-0 z-10 mt-1 w-44 space-y-1 rounded-lg border border-[var(--line)] bg-[var(--background)] p-2 shadow-xl">
                {member.role !== "admin" && <form action={manageCommunityMember}><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="userId" value={member.user_id} /><input type="hidden" name="slug" value={community.slug} /><button name="role" value={member.role === "moderator" ? "member" : "moderator"} className="w-full rounded px-2 py-1.5 text-left text-[9px] hover:bg-[var(--surface-raised)]">{member.role === "moderator" ? "Demote to member" : "Promote to moderator"}</button></form>}
                {role === "owner" && member.role === "member" && <form action={manageCommunityMember}><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="userId" value={member.user_id} /><input type="hidden" name="slug" value={community.slug} /><button name="role" value="admin" className="w-full rounded px-2 py-1.5 text-left text-[9px] hover:bg-[var(--surface-raised)]">Make administrator</button></form>}
                {role === "owner" && member.role === "admin" && <form action={manageCommunityMember}><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="userId" value={member.user_id} /><input type="hidden" name="slug" value={community.slug} /><button name="role" value="member" className="w-full rounded px-2 py-1.5 text-left text-[9px] hover:bg-[var(--surface-raised)]">Demote to member</button></form>}
                {role === "owner" && <form action={transferCommunityOwnership}><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="userId" value={member.user_id} /><input type="hidden" name="slug" value={community.slug} /><button className="w-full rounded px-2 py-1.5 text-left text-[9px] hover:bg-[var(--surface-raised)]">Transfer ownership</button></form>}
                {(member.role !== "admin" || role === "owner") && <form action={manageCommunityMember}><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="userId" value={member.user_id} /><input type="hidden" name="slug" value={community.slug} /><button name="role" value="remove" className="w-full rounded px-2 py-1.5 text-left text-[9px] text-rose-500 hover:bg-rose-400/10">Remove member</button></form>}
              </div>
            </details>}
          </div>;
        })}
      </div>
    </details>

    {canAdmin && <details className="border-t border-[var(--line)] pt-3">
      <summary className="cursor-pointer text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">Pending requests <span className="text-[var(--accent)]">{requests.length}</span></summary>
      {requests.length ? <div className="mt-3 space-y-3">{requests.map((request) => <div key={request.id} className="border-t border-[var(--line)] pt-3">
        <MemberName profile={request.profile} userId={request.user_id} />
        {request.message && <p className="mt-2 text-[9px] leading-4 text-[var(--muted)]">{request.message}</p>}
        <div className="mt-2 flex gap-2">{["approve", "reject"].map((decision) => <form key={decision} action={reviewCommunityJoinRequest}><input type="hidden" name="requestId" value={request.id} /><input type="hidden" name="slug" value={community.slug} /><button name="decision" value={decision} className={`min-h-7 rounded-md px-2.5 text-[8px] font-semibold ${decision === "approve" ? "bg-[var(--accent-strong)] text-white" : "border text-[var(--muted)]"}`}>{decision === "approve" ? "Approve" : "Reject"}</button></form>)}</div>
      </div>)}</div> : <p className="mt-2 text-[9px] text-[var(--muted)]">No pending requests.</p>}
    </details>}

    {canAdmin && <details id="community-settings" className="border-t border-[var(--line)] pt-3">
      <summary className="cursor-pointer text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">Community settings</summary>
      <form action={updateCommunitySettings} className="mt-3 space-y-2">
        <input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} />
        <label className="block text-[9px] font-semibold">Name<input name="name" required minLength={3} maxLength={100} defaultValue={community.name} className={fieldClass} /></label>
        <label className="block text-[9px] font-semibold">Category<select name="category" defaultValue={community.category} className={fieldClass}>{["Technology", "Programming", "AI & Machine Learning", "Cybersecurity", "Robotics", "Entrepreneurship", "Design", "Gaming", "Education", "Science", "Other"].map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="block text-[9px] font-semibold">Visibility<select name="visibility" defaultValue={community.visibility} className={fieldClass}><option value="public">Public</option><option value="private">Private</option></select></label>
        <label className="block text-[9px] font-semibold">Short description<textarea name="shortDescription" required minLength={10} maxLength={240} defaultValue={community.short_description} className={`${textClass} min-h-20`} /></label>
        <label className="block text-[9px] font-semibold">Description<textarea name="description" required minLength={20} maxLength={8000} defaultValue={community.description} className={`${textClass} min-h-28`} /></label>
        <label className="block text-[9px] font-semibold">Rules<textarea name="rules" maxLength={6000} defaultValue={community.rules} className={textClass} /></label>
        <label className="block text-[9px] font-semibold">Location<input name="location" maxLength={160} defaultValue={community.location ?? ""} className={fieldClass} /></label>
        <label className="block text-[9px] font-semibold">Website<input name="websiteUrl" type="url" maxLength={2048} defaultValue={community.website_url ?? ""} className={fieldClass} /></label>
        <label className="block text-[9px] font-semibold">Discord link<input name="discordUrl" type="url" maxLength={2048} defaultValue={community.discord_url ?? ""} className={fieldClass} /></label>
        <label className="block text-[9px] font-semibold">Replace logo<input name="logo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" className={`${fieldClass} py-2`} /></label>
        <label className="block text-[9px] font-semibold">Replace cover<input name="cover" type="file" accept="image/jpeg,image/png,image/webp,image/avif" className={`${fieldClass} py-2`} /></label>
        <button className="min-h-9 w-full rounded-lg bg-[var(--accent-strong)] px-3 text-[9px] font-semibold text-white">Save settings</button>
      </form>
    </details>}
  </div>;
}

export function CommunityCard({ community }: { community: CommunityRecord }) {
  return <article className="group overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] transition hover:-translate-y-0.5 hover:border-[var(--accent)]">
    <Link href={`/community/${community.slug}`} className="block">
      <div role={community.cover_image_url ? "img" : undefined} aria-label={community.cover_image_url ? `${community.name} cover` : undefined} className="h-28 bg-gradient-to-br from-[#101b2a] via-[#273858] to-[var(--accent-strong)] bg-cover bg-center" style={community.cover_image_url ? { backgroundImage: `url("${community.cover_image_url}")` } : undefined} />
      <div className="flex items-start gap-3 px-4 pt-3">
        <div role={community.logo_url ? "img" : undefined} aria-label={community.logo_url ? `${community.name} logo` : undefined} className="grid size-12 shrink-0 -translate-y-7 place-items-center overflow-hidden rounded-xl border-2 border-[var(--surface)] bg-[var(--accent-soft)] bg-cover bg-center text-sm font-bold text-[var(--accent)]" style={community.logo_url ? { backgroundImage: `url("${community.logo_url}")` } : undefined}>
          {!community.logo_url && community.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="-mt-1 min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold group-hover:text-[var(--accent)]">{community.name}</h2>
          <p className="mt-1 text-[9px] text-[var(--muted)]">{community.category} · {community.visibility === "private" ? "Private" : "Public"}</p>
        </div>
      </div>
      <div className="-mt-3 px-4 pb-4">
        <p className="line-clamp-2 min-h-10 text-[11px] leading-5 text-[var(--muted)]">{community.short_description}</p>
        <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3 text-[9px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1"><UsersRound size={12} />{community.member_count ?? 0} members · {community.upcoming_event_count ?? 0} upcoming events</span>
          <span className="inline-flex items-center gap-1 text-[var(--accent)]">Visit <ArrowUpRight size={12} /></span>
        </div>
      </div>
    </Link>
  </article>;
}

export function CommunityDashboard({
  community,
  membership,
  data,
  userId,
  channels,
}: {
  community: CommunityRecord;
  membership: Membership;
  data: DashboardData;
  userId: string;
  channels: Awaited<ReturnType<typeof import("@/lib/community/queries").getCommunityChatChannels>>;
}) {
  const role = membership.role as CommunityRole | null;
  const isMember = role !== null;
  const canModerate = role === "owner" || role === "admin" || role === "moderator";
  const upcomingEvents = data.events.filter((event) => event.is_upcoming);
  const registrationTotal = data.events.reduce((total, event) => total + Number(event.registration_count ?? 0), 0);

  return <div className="w-full min-w-0">
    <CommunityRealtimeSync
      communityId={community.id}
      userId={userId}
      canViewDashboard={isMember || community.visibility === "public"}
      hasOwnRequest={membership.requestStatus !== null}
    />
    {isMember
      ? <CommunityChat
        communityId={community.id}
        userId={userId}
        userName={data.members.find((member) => member.user_id === userId)?.profile?.full_name || "A member"}
        role={role}
        channels={channels}
        members={data.members}
        communityInfo={<CommunitySidebarInfo community={community} membership={membership} members={data.members} requests={data.requests} userId={userId} />}
      />
      : <section className="my-4 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
        <div role={community.cover_image_url ? "img" : undefined} aria-label={community.cover_image_url ? `${community.name} cover` : undefined} className="h-32 bg-gradient-to-br from-[#101b2a] via-[#273858] to-[var(--accent-strong)] bg-cover bg-center" style={community.cover_image_url ? { backgroundImage: `url("${community.cover_image_url}")` } : undefined} />
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--accent-soft)] bg-cover bg-center text-lg font-bold text-[var(--accent)]" style={community.logo_url ? { backgroundImage: `url("${community.logo_url}")` } : undefined}>{!community.logo_url && community.name.slice(0, 1).toUpperCase()}</div>
          <div className="min-w-0 flex-1"><h1 className="text-lg font-semibold">{community.name}</h1><p className="mt-1 text-xs text-[var(--muted)]">{community.short_description}</p></div>
          {membership.requestStatus === "pending"
            ? <span className="inline-flex min-h-9 items-center rounded-lg border px-3 text-[10px] font-semibold text-[var(--muted)]">Request pending</span>
            : <form action={joinCommunity} className="flex flex-wrap gap-2">
              <input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} />
              {community.visibility === "private" && <input name="message" maxLength={1000} aria-label="Optional request message" placeholder="Why would you like to join?" className="min-h-9 rounded-lg border bg-[var(--background)] px-3 text-[10px]" />}
              <button className="min-h-9 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white">{community.visibility === "private" ? "Request to join" : "Join community"}</button>
            </form>}
        </div>
      </section>}

    {isMember && <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {[
        { label: "Members", value: community.member_count ?? data.members.length },
        { label: "Upcoming events", value: upcomingEvents.length },
        { label: "Event registrations", value: registrationTotal },
      ].map(({ label, value }) => <div key={label} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3"><p className="text-[8px] font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p><p className="mt-1 text-lg font-semibold">{value.toLocaleString("en")}</p></div>)}
    </div>}

    <CommunityEventCalendar
      communityId={community.id}
      events={data.events}
      candidates={data.availableEvents}
      canAddEvents={canModerate}
      calendarSchemaReady={data.calendarSchemaReady}
    />

    <div className="mt-6 space-y-8">
      <section>
        <div className="flex items-end justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Official updates</p><h2 className="mt-1 text-lg font-semibold">Announcements</h2></div></div>
        {canModerate && <form action={saveCommunityAnnouncement} className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} />
          <label className="block text-[10px] font-semibold">Publish an official update<input name="title" required minLength={3} maxLength={140} className={fieldClass} placeholder="Announcement title" /></label>
          <textarea name="body" required minLength={5} maxLength={5000} className={`${textClass} mt-3`} placeholder="Share an important community update." />
          <label className="mt-3 inline-flex items-center gap-2 text-[10px]"><input name="isPinned" type="checkbox" className="accent-[var(--accent-strong)]" />Pin announcement</label>
          <button className="mt-3 block min-h-9 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white">Publish announcement</button>
        </form>}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {data.announcements.map((announcement) => <article key={announcement.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2">{announcement.is_pinned && <span className="rounded-full bg-amber-400/10 px-2 py-1 text-[8px] font-semibold text-amber-600">Pinned</span>}<time className="text-[9px] text-[var(--muted)]">{localDate(announcement.created_at)}</time></div>{canModerate && <form action={deleteCommunityAnnouncement}><input type="hidden" name="announcementId" value={announcement.id} /><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} /><button className="text-[9px] text-rose-500 hover:underline">Delete</button></form>}</div>
            <h3 className="mt-2 text-sm font-semibold">{announcement.title}</h3><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{announcement.body}</p>
            {canModerate && <details className="mt-3"><summary className="cursor-pointer text-[9px] font-semibold text-[var(--accent)]">Edit announcement</summary><form action={saveCommunityAnnouncement} className="mt-2 space-y-2"><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} /><input type="hidden" name="announcementId" value={announcement.id} /><input name="title" defaultValue={announcement.title} required minLength={3} maxLength={140} className={fieldClass} /><textarea name="body" defaultValue={announcement.body} required minLength={5} maxLength={5000} className={textClass} /><label className="flex items-center gap-2 text-[9px]"><input name="isPinned" type="checkbox" defaultChecked={announcement.is_pinned} />Pinned</label><button className="min-h-8 rounded-md border px-3 text-[9px] font-semibold">Save update</button></form></details>}
          </article>)}
          {!data.announcements.length && !canModerate && <p className="rounded-xl border border-dashed p-5 text-center text-xs text-[var(--muted)]">No announcements yet.</p>}
        </div>
      </section>

      <section>
        <div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Build and learn together</p><h2 className="mt-1 text-lg font-semibold">Projects & activities</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Existing community activities remain separate from official Eventify events.</p></div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {data.activities.map((activity) => <article key={activity.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between gap-2"><span className="rounded-full bg-[var(--accent-soft)] px-2 py-1 text-[8px] font-semibold text-[var(--accent)]">{activity.category}</span><span className="text-[8px] font-semibold uppercase text-[var(--muted)]">{activity.status.replace("_", " ")}</span></div>
            <h3 className="mt-2 text-sm font-semibold">{activity.title}</h3><p className="mt-1 line-clamp-3 text-[10px] leading-4 text-[var(--muted)]">{activity.description}</p>
            <p className="mt-3 flex items-center gap-1.5 text-[9px] text-[var(--muted)]"><Clock3 size={11} />{localDate(activity.starts_at)} – {localDate(activity.ends_at)}</p>
            {activity.registration_information && <p className="mt-2 text-[9px] leading-4 text-[var(--muted)]">{activity.registration_information}</p>}
            <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3">
              <span className="text-[9px] text-[var(--muted)]">{activity.participant_count} participating</span>
              {isMember && activity.status === "open" && activity.starts_at > new Date().toISOString() && <ActivityParticipantAction activityId={activity.id} slug={community.slug} joined={data.joinedActivityIds.has(activity.id)} />}
              {canModerate && <form action={updateCommunityActivityStatus} className="flex items-center gap-1"><input type="hidden" name="activityId" value={activity.id} /><input type="hidden" name="communityId" value={community.id} /><input type="hidden" name="slug" value={community.slug} /><select name="status" defaultValue={activity.status} className="rounded border bg-[var(--background)] px-1.5 py-1 text-[8px]"><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><button className="text-[8px] font-semibold text-[var(--accent)]">Update</button></form>}
            </div>
          </article>)}
          {!data.activities.length && <p className="rounded-xl border border-dashed p-5 text-center text-xs text-[var(--muted)] sm:col-span-2">No activities are scheduled.</p>}
        </div>
      </section>
    </div>
  </div>;
}

export function CommunitySubnav({ current }: { current: "explore" | "my-communities" | "create" }) {
  const items = [
    { href: "/community/explore", label: "Explore", icon: Compass, id: "explore" },
    { href: "/community/my-communities", label: "My communities", icon: UsersRound, id: "my-communities" },
    { href: "/community/create", label: "Create", icon: Megaphone, id: "create" },
  ];
  return <nav aria-label="Community pages" className="flex flex-wrap gap-2">{items.map(({ href, label, icon: Icon, id }) => <Link key={id} href={href} aria-current={current === id ? "page" : undefined} className={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold transition ${current === id ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:border-[var(--accent)]"}`}><Icon size={13} />{label}</Link>)}</nav>;
}

export function ActivityParticipantAction({ activityId, slug, joined }: { activityId: string; slug: string; joined: boolean }) {
  const action = joined ? leaveCommunityActivity : joinCommunityActivity;
  return <form action={action}><input type="hidden" name="activityId" value={activityId} /><input type="hidden" name="slug" value={slug} /><button className="text-[9px] font-semibold text-[var(--accent)]">{joined ? "Leave activity" : "Join activity"}</button></form>;
}
