import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

export function isCanonicalProfileMediaPath(value: string | null | undefined): value is string {
  return Boolean(value && /^[-a-zA-Z0-9]+\/((avatar|cover)-[a-zA-Z0-9-]+\.[a-z0-9]+)$/.test(value));
}

export function canonicalProfileMediaPathFor(value: string | null | undefined, ownerId: string, kind: "avatar" | "cover") {
  if (!isCanonicalProfileMediaPath(value) || !value.startsWith(`${ownerId}/`)) return null;
  if (!value.startsWith(`${ownerId}/${kind}-`)) return null;
  return value;
}

export async function canViewProfileMedia(
  supabase: SupabaseClient,
  viewerId: string,
  ownerId: string,
) {
  if (viewerId === ownerId) return true;

  const { data: owner, error: ownerError } = await supabase
    .from("profiles")
    .select("profile_visibility")
    .eq("id", ownerId)
    .maybeSingle();

  if (ownerError || !owner) return false;
  if (owner.profile_visibility === "public") return true;
  return false;
}

export async function resolveProfileMediaUrl(
  supabase: SupabaseClient,
  viewerId: string,
  ownerId: string,
  value: string | null | undefined,
  kind: "avatar" | "cover",
) {
  if (!value) return null;
  if (!isCanonicalProfileMediaPath(value)) {
    if (!await canViewProfileMedia(supabase, viewerId, ownerId)) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      if (url.username || url.password) return null;
      return url.toString();
    } catch {
      return null;
    }
  }
  return createAuthorizedProfileMediaUrl(supabase, viewerId, ownerId, value, kind);
}

export async function createAuthorizedProfileMediaUrl(
  supabase: SupabaseClient,
  viewerId: string,
  ownerId: string,
  objectPath: string,
  kind: "avatar" | "cover",
) {
  const canonicalPath = canonicalProfileMediaPathFor(objectPath, ownerId, kind);
  if (!canonicalPath) return null;
  if (!await canViewProfileMedia(supabase, viewerId, ownerId)) return null;

  const { data, error } = await supabase.storage
    .from("profile-media")
    .createSignedUrl(canonicalPath, 300);

  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
