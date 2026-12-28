import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { isMissingSupabaseSchemaObject } from "@/lib/supabase/errors";
import { createPublicServerClient } from "@/lib/supabase/public-server";
import { createClient } from "@/lib/supabase/server";

export type OpportunityFilters = {
  q?: string;
  category?: string;
  location?: string;
  mode?: string;
};

export async function getOpportunityBookmarkIds(userId: string, opportunityIds: string[]) {
  if (!opportunityIds.length) return { ids: new Set<string>(), error: null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("opportunity_bookmarks")
    .select("opportunity_id")
    .eq("user_id", userId)
    .in("opportunity_id", opportunityIds);
  if (error) {
    console.error("Could not load saved opportunities for the signed-in user.", error);
    return { ids: new Set<string>(), error: "Saved opportunity state could not be loaded." };
  }
  return { ids: new Set((data ?? []).map((bookmark) => bookmark.opportunity_id)), error: null };
}

export async function getOpportunityDiscovery(filters: OpportunityFilters = {}) {
  "use cache";
  cacheLife("minutes");
  cacheTag("opportunities", "opportunity-categories");

  if (!getSupabaseConfig()) return { opportunities: [], categories: [], error: "Opportunity data is not connected to Supabase." };
  const supabase = createPublicServerClient();
  let query = supabase
    .from("opportunities")
    .select("*")
    .eq("is_published", true)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(100);

  if (filters.category) query = query.eq("category_id", filters.category);
  if (filters.mode === "online" || filters.mode === "offline") {
    query = query.in("location_mode", filters.mode === "online" ? ["online", "hybrid"] : ["offline", "hybrid"]);
  }
  const location = filters.location?.trim().slice(0, 100);
  if (location) query = query.ilike("location", `%${location.replace(/[%_]/g, "")}%`);
  const search = filters.q?.trim().slice(0, 80).replace(/[,%()]/g, "");
  if (search) query = query.or(`title.ilike.%${search}%,summary.ilike.%${search}%,description.ilike.%${search}%`);

  const [{ data: opportunities, error: opportunitiesError }, { data: categories, error: categoriesError }] = await Promise.all([
    query,
    supabase.from("opportunity_categories").select("id,name,slug").eq("is_published", true).order("position").limit(100),
  ]);
  if (opportunitiesError || categoriesError) {
    const error = opportunitiesError ?? categoriesError;
    const schemaMissing = Boolean(error && isMissingSupabaseSchemaObject(error));
    if (schemaMissing && error) {
      console.warn(
        "Opportunity discovery is unavailable because its database schema is missing. Apply supabase/migrations/20261216050000_opportunities_participation.sql after the CMS migration.",
        { code: error.code, message: error.message },
      );
    } else {
      console.error("Could not load Eventify opportunity discovery data.", {
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
      });
    }
    return {
      opportunities: [],
      categories: [],
      error: schemaMissing
        ? "Opportunity database setup is incomplete. Apply the CMS and opportunity migrations in order before publishing listings."
        : "Published opportunities could not be loaded. Please try again later.",
    };
  }
  return { opportunities: opportunities ?? [], categories: categories ?? [], error: null };
}

export async function getPublishedOpportunity(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("opportunities", "opportunity-categories");

  if (!getSupabaseConfig()) return null;
  const supabase = createPublicServerClient();
  const { data, error } = await supabase
    .from("opportunities")
    .select("*, opportunity_categories(name)")
    .eq("slug", slug)
    .eq("is_published", true)
    .eq("status", "published")
    .maybeSingle();
  if (error) {
    if (isMissingSupabaseSchemaObject(error)) {
      console.warn(
        "Opportunity details are unavailable because the opportunity schema is missing. Apply the Eventify opportunity migrations.",
        { code: error.code, message: error.message },
      );
    } else {
      console.error("Could not load the published opportunity.", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
    }
    return null;
  }
  return data;
}
