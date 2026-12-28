import "server-only";
import { cacheLife } from "next/cache";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { DEFAULT_ORGANIZATION_IDENTITY, organizationIdentityFromSettings } from "@/lib/organization/identity";
import { isMissingSupabaseSchemaObject } from "@/lib/supabase/errors";
import { createPublicServerClient } from "@/lib/supabase/public-server";

export async function getOrganizationIdentity() {
  "use cache";
  cacheLife("minutes");
  if (!getSupabaseConfig()) return DEFAULT_ORGANIZATION_IDENTITY;

  const supabase = createPublicServerClient();
  const { data, error } = await supabase.rpc("get_public_organization_identity");
  if (error) {
    if (!isMissingSupabaseSchemaObject(error)) {
      console.warn("Public Eventify organization identity unavailable; using built-in defaults.", {
        code: error.code,
        message: error.message,
      });
    }
    return DEFAULT_ORGANIZATION_IDENTITY;
  }

  return organizationIdentityFromSettings(data);
}
