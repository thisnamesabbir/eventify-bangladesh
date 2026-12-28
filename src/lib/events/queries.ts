import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { EventCategory, EventRecord } from "@/lib/events/types";

const eventFields =
  "id, slug, title, banner_image_url, description, category_id, event_type, venue, starts_at, ends_at, registration_deadline, max_participants, registration_count, entry_fee, prize_information, rules, organizer_id, community_id, contact_information, status, rejection_reason, created_at, is_featured, registration_mode, registration_review_required, team_min_size, team_max_size, event_format, objectives, eligibility, district, institution, gallery_urls, logo_url, required_documents, event_categories(id, name, slug, description)";

export async function getEventCategories(): Promise<EventCategory[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("event_categories")
    .select("id, name, slug, description")
    .order("name");

  if (error) throw new Error(`Could not load event categories: ${error.message}`);
  return (data ?? []) as EventCategory[];
}

export async function getDiscoverableEvents(filters: {
  search?: string;
  category?: string;
  date?: string;
  eventType?: string;
  bookmarkedBy?: string;
  upcomingOnly?: boolean;
  featuredOnly?: boolean;
  sortBy?: "starts_at" | "created_at";
}): Promise<EventRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("events")
    .select(eventFields)
    .in("status", ["Published", "Ongoing"])
    .order(filters.sortBy ?? "starts_at", { ascending: filters.sortBy !== "created_at" })
    .limit(60);

  if (filters.upcomingOnly) query = query.gte("starts_at", new Date().toISOString());
  if (filters.featuredOnly) query = query.eq("is_featured", true);
  if (filters.search) {
    const cleanSearch = filters.search
      .slice(0, 80)
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .trim()
      .replace(/\s+/g, " ");
    if (cleanSearch) query = query.textSearch("search_document", cleanSearch, { type: "websearch", config: "simple" });
  }
  if (filters.category) query = query.eq("category_id", filters.category);
  if (filters.eventType === "Online" || filters.eventType === "Offline") {
    query = query.eq("event_type", filters.eventType);
  }
  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    const start = new Date(`${filters.date}T00:00:00.000Z`);
    if (!Number.isNaN(start.valueOf()) && start.toISOString().slice(0, 10) === filters.date) {
      const dhakaStart = new Date(`${filters.date}T00:00:00+06:00`);
      const end = new Date(dhakaStart);
      end.setUTCDate(end.getUTCDate() + 1);
      query = query.gte("starts_at", dhakaStart.toISOString()).lt("starts_at", end.toISOString());
    }
  }
  if (filters.bookmarkedBy) {
    const { data: bookmarks, error: bookmarkError } = await supabase
      .from("event_bookmarks")
      .select("event_id")
      .eq("user_id", filters.bookmarkedBy);
    if (bookmarkError) throw new Error(`Could not load saved events: ${bookmarkError.message}`);
    const ids = (bookmarks ?? []).map((bookmark) => bookmark.event_id as string);
    if (!ids.length) return [];
    query = query.in("id", ids);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Could not load events: ${error.message}`);
  const events = (data ?? []) as EventRecord[];
  if (!events.length) return events;

  const organizerIds = [...new Set(events.map((event) => event.organizer_id))];
  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url, institution")
    .in("id", organizerIds);
  if (profileError) throw new Error(`Could not load event organizers: ${profileError.message}`);

  const organizers = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  return events.map((event) => ({
    ...event,
    organizer: organizers.get(event.organizer_id) ?? null,
  }));
}

export const getEventBySlug = cache(async (slug: string): Promise<EventRecord | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .select(eventFields)
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw new Error(`Could not load event: ${error.message}`);
  return data as EventRecord | null;
});

export async function getUpcomingEventCount(eventIds: string[]) {
  if (!eventIds.length) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("events")
    .select("id", { count: "exact", head: true })
    .in("id", eventIds)
    .eq("status", "Published")
    .gt("starts_at", new Date().toISOString());

  if (error) throw new Error(`Could not load upcoming events: ${error.message}`);
  return count ?? 0;
}

export async function isEventManager(eventId: string, userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("event_organizers")
    .select("event_id")
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(`Could not verify event organizer permissions: ${error.message}`);
  return Boolean(data);
}

export async function hasEventManagementAccess(userId: string) {
  const [admin, supabase] = await Promise.all([isEventAdmin(userId), createClient()]);
  if (admin) return true;
  const { data, error } = await supabase
    .from("event_organizers")
    .select("event_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Could not verify event management access: ${error.message}`);
  return Boolean(data);
}

export async function isEventAdmin(userId: string) {
  const supabase = await createClient();
  const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "super_admin")
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("account_status")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (roleError) throw new Error(`Could not verify Super Admin permissions: ${roleError.message}`);
  if (profileError) throw new Error(`Could not verify account status: ${profileError.message}`);
  return Boolean(role && profile?.account_status === "active");
}
