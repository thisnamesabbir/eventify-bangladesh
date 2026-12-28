import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { isMissingSupabaseSchemaObject } from "@/lib/supabase/errors";
import { createPublicServerClient } from "@/lib/supabase/public-server";

export type CmsTable =
  | "site_pages"
  | "homepage_sections"
  | "organization_values"
  | "leadership_profiles"
  | "organization_milestones"
  | "opportunities"
  | "opportunity_categories"
  | "sponsors"
  | "sponsorship_packages"
  | "campus_ambassadors"
  | "event_results";

async function loadPublished(table: CmsTable, column?: string, value?: string) {
  if (!getSupabaseConfig()) return [];
  const supabase = createPublicServerClient();
  let query = supabase.from(table).select("*").eq("is_published", true);
  if (table === "homepage_sections") query = query.eq("enabled", true);
  if (column && value) query = query.eq(column, value);
  const { data, error } = await query.order("position", { ascending: true }).limit(100);
  if (error) {
    if (!isMissingSupabaseSchemaObject(error)) {
      console.error(`Could not load published CMS content from ${table}.`, {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
    }
    return [];
  }
  return data ?? [];
}

export const getPublishedCmsRows = cache(loadPublished);

export const getPublishedCmsPage = cache(async function getPublishedCmsPage(slug: string) {
  if (!getSupabaseConfig()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("site_pages").select("*").eq("slug", slug).eq("is_published", true).maybeSingle();
  if (error) {
    console.error(`Could not load published CMS page "${slug}".`, error);
    return null;
  }
  return data;
});

export async function getPublicWebsiteSettings() {
  "use cache";
  cacheLife("minutes");
  if (!getSupabaseConfig()) return null;
  const supabase = createPublicServerClient();
  const { data, error } = await supabase.from("website_settings").select("seo_title,meta_description,footer_text,cookie_notice,privacy_page_id,terms_page_id").eq("id", "main").maybeSingle();
  if (error) {
    if (!isMissingSupabaseSchemaObject(error)) console.error("Could not load public Eventify website settings.", error);
    return null;
  }
  return data;
}
