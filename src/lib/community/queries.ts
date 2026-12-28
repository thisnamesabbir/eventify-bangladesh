import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CommunityRecord } from "@/lib/community/types";

const communitySelect = "id,name,slug,short_description,description,logo_url,cover_image_url,category,rules,visibility,location,website_url,discord_url,owner_id,created_at,updated_at,community_members(count)";

function mapCommunity(row: Record<string, unknown>): CommunityRecord {
  const memberCount = row.community_members;
  return {
    ...row,
    member_count: Array.isArray(memberCount) && typeof memberCount[0] === "object" && memberCount[0] !== null
      ? Number((memberCount[0] as { count?: number }).count ?? 0)
      : 0,
  } as CommunityRecord;
}

export async function getDiscoverableCommunities(
  filters: { search?: string; category?: string; page?: number; pageSize?: number } = {},
) {
  const supabase = await createClient();
  const pageSize = Number.isSafeInteger(filters.pageSize)
    ? Math.max(1, Math.min(Number(filters.pageSize), 48))
    : 24;
  const page = Number.isSafeInteger(filters.page)
    ? Math.max(1, Math.min(Number(filters.page), 1_000_000))
    : 1;
  let query = supabase.from("communities").select(communitySelect, { count: "exact" })
    .eq("visibility", "public").eq("is_active", true).order("name")
    .range((page - 1) * pageSize, page * pageSize - 1);
  const search = filters.search?.trim().slice(0, 80).replace(/[%_,]/g, " ");
  if (search) query = query.ilike("name", `%${search}%`);
  if (filters.category) query = query.eq("category", filters.category);
  const { data, error, count } = await query;
  if (error) throw new Error(`Could not load communities: ${error.message}`);
  const rows = data ?? [];
  const ids = rows.map((row) => row.id);
  const { data: events, error: eventsError } = ids.length
    ? await supabase.from("events").select("community_id").in("community_id", ids)
      .in("status", ["Published", "Ongoing"]).gte("starts_at", new Date().toISOString())
    : { data: [], error: null };
  if (eventsError) throw new Error(`Could not load community event counts: ${eventsError.message}`);
  const counts = new Map<string, number>();
  for (const event of events ?? []) {
    const communityId = event.community_id as string;
    counts.set(communityId, (counts.get(communityId) ?? 0) + 1);
  }
  return {
    communities: rows.map((row) => ({
      ...mapCommunity(row as unknown as Record<string, unknown>),
      upcoming_event_count: counts.get(row.id) ?? 0,
    })),
    totalCount: count ?? 0,
    page,
    pageSize,
  };
}

export async function getCommunityBySlug(slug: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("communities").select(communitySelect)
    .eq("slug", slug).eq("is_active", true).maybeSingle();
  if (error) throw new Error(`Could not load community: ${error.message}`);
  return data ? mapCommunity(data as unknown as Record<string, unknown>) : null;
}

export async function getMyCommunities(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("community_members")
    .select("role,joined_at,communities(id,name,slug,short_description,category,visibility,logo_url,community_members(count))")
    .eq("user_id", userId).order("joined_at", { ascending: false });
  if (error) throw new Error(`Could not load your communities: ${error.message}`);
  return (data ?? []).flatMap((membership) => {
    const community = membership.communities;
    if (!community || Array.isArray(community)) return [];
    return [{
      ...mapCommunity(community as unknown as Record<string, unknown>),
      role: membership.role,
      joined_at: membership.joined_at,
    }];
  });
}

export async function getCommunityMembership(communityId: string, userId: string) {
  const supabase = await createClient();
  const [{ data: membership, error }, { data: request, error: requestError }] = await Promise.all([
    supabase.from("community_members").select("role").eq("community_id", communityId).eq("user_id", userId).maybeSingle(),
    supabase.from("community_join_requests").select("status").eq("community_id", communityId).eq("user_id", userId).maybeSingle(),
  ]);
  if (error || requestError) throw new Error(`Could not load your community access: ${error?.message ?? requestError?.message}`);
  return { role: membership?.role ?? null, requestStatus: request?.status ?? null };
}

export async function getCommunityChatChannels(communityId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("community_channels")
    .select("id,community_id,name,description,is_private,position,archived_at")
    .eq("community_id", communityId)
    .order("position", { ascending: true })
    .order("name", { ascending: true });

  if ((error?.code === "42703" || error?.code === "PGRST204") && error.message.includes("is_private")) {
    const { data: legacyData, error: legacyError } = await supabase.from("community_channels")
      .select("id,community_id,name,description,is_restricted,position")
      .eq("community_id", communityId)
      .order("position", { ascending: true })
      .order("name", { ascending: true });
    if (legacyError) throw new Error(`Could not load community chat channels: ${legacyError.message}`);
    return (legacyData ?? []).map(({ is_restricted, ...channel }) => ({
      ...channel,
      is_private: is_restricted,
      archived_at: null,
    }));
  }

  if (error) throw new Error(`Could not load community chat channels: ${error.message}`);
  return data ?? [];
}

export async function getCommunityDashboardData(
  communityId: string,
  canManage: boolean,
  userId: string,
  isMember: boolean,
) {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const eventSelect = "id,slug,title,description,banner_image_url,starts_at,ends_at,venue,event_type,status,registration_count";
  const [eventsResult, announcementsResult, activitiesResult, membersResult, requestsResult, participantResult] = await Promise.all([
    supabase.from("events").select(eventSelect)
      .eq("community_id", communityId).in("status", ["Published", "Ongoing", "Completed", "Cancelled"])
      .order("starts_at", { ascending: true }).limit(50),
    supabase.from("community_announcements").select("id,author_id,title,body,is_pinned,created_at,updated_at")
      .eq("community_id", communityId).order("is_pinned", { ascending: false }).order("created_at", { ascending: false }).limit(30),
    supabase.from("community_activities").select("id,organizer_id,title,description,category,starts_at,ends_at,registration_information,status,community_activity_participants(count)")
      .eq("community_id", communityId).order("starts_at", { ascending: false }).limit(40),
    supabase.from("community_members").select("user_id,role,joined_at")
      .eq("community_id", communityId).order("joined_at", { ascending: true }).limit(200),
    canManage
      ? supabase.from("community_join_requests").select("id,user_id,message,created_at")
        .eq("community_id", communityId).eq("status", "pending").order("created_at", { ascending: true }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("community_activity_participants").select("activity_id")
      .eq("user_id", userId).eq("status", "registered"),
  ]);
  const error = eventsResult.error ?? announcementsResult.error ?? activitiesResult.error ?? membersResult.error ?? requestsResult.error ?? participantResult.error;
  if (error) throw new Error(`Could not load community dashboard: ${error.message}`);

  let calendarSchemaReady = true;
  let calendarLinkIds: string[] = [];
  const { data: links, error: linksError } = await supabase.from("community_calendar_events")
    .select("event_id")
    .eq("community_id", communityId);
  if (linksError && ["42P01", "PGRST205"].includes(linksError.code ?? "")) {
    calendarSchemaReady = false;
  } else if (linksError) {
    throw new Error(`Could not load community calendar links: ${linksError.message}`);
  } else {
    calendarLinkIds = (links ?? []).map((link) => link.event_id);
  }

  const [linkedEventsResult, candidateEventsResult] = await Promise.all([
    calendarLinkIds.length
      ? supabase.from("events").select(eventSelect).in("id", calendarLinkIds)
        .in("status", ["Published", "Ongoing", "Completed", "Cancelled"])
      : Promise.resolve({ data: [], error: null }),
    isMember
      ? supabase.from("events").select(eventSelect)
        .in("status", ["Published", "Ongoing"]).order("starts_at", { ascending: true }).limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (linkedEventsResult.error || candidateEventsResult.error) {
    throw new Error(`Could not load official community calendar events: ${linkedEventsResult.error?.message ?? candidateEventsResult.error?.message}`);
  }

  const eventById = new Map<string, NonNullable<typeof eventsResult.data>[number]>();
  for (const event of [...(eventsResult.data ?? []), ...(linkedEventsResult.data ?? [])]) {
    eventById.set(event.id, event);
  }
  const events = [...eventById.values()].sort((left, right) => left.starts_at.localeCompare(right.starts_at));
  const availableEvents = candidateEventsResult.data ?? [];

  const members = membersResult.data ?? [];
  const ids = [...new Set([...members.map((member) => member.user_id), ...(requestsResult.data ?? []).map((request) => request.user_id)])];
  const { data: profiles, error: profilesError } = ids.length
    ? await supabase.from("profiles").select("id,full_name,username,avatar_url,institution").in("id", ids)
    : { data: [], error: null };
  if (profilesError) throw new Error(`Could not load community member profiles: ${profilesError.message}`);
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const activities = (activitiesResult.data ?? []).map((activity) => {
    const participation = activity.community_activity_participants;
    const participantCount = Array.isArray(participation) && participation[0]
      ? Number((participation[0] as { count?: number }).count ?? 0)
      : 0;
    return { ...activity, participant_count: participantCount };
  });

  return {
    events: events.map((event) => ({
      ...event,
      is_upcoming: event.starts_at >= now && event.status !== "Completed",
    })),
    availableEvents: availableEvents.map((event) => ({
      ...event,
      is_upcoming: event.starts_at >= now && event.status !== "Completed",
    })),
    calendarSchemaReady,
    announcements: announcementsResult.data ?? [],
    activities,
    joinedActivityIds: new Set((participantResult.data ?? []).map((item) => item.activity_id)),
    members: members.map((member) => ({ ...member, profile: profileById.get(member.user_id) ?? null })),
    requests: (requestsResult.data ?? []).map((request) => ({ ...request, profile: profileById.get(request.user_id) ?? null })),
  };
}

export async function isCommunityAdminForEvent(eventId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_community_admin_for_event", { target_event_id: eventId });
  if (error) throw new Error(`Could not verify community event permissions for ${userId}: ${error.message}`);
  return data === true;
}
