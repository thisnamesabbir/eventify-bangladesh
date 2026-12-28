import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { resolveProfileMediaUrl } from "@/lib/profile-media/server";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ ownerId: string; kind: string }> },
) {
  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const viewerId = claims?.claims?.sub;
  if (claimsError || typeof viewerId !== "string") {
    return NextResponse.json({ error: "Sign in to view profile media." }, { status: 401 });
  }

  const params = await context.params;
  if (!z.uuid().safeParse(params.ownerId).success) {
    return NextResponse.json({ error: "Invalid profile media owner." }, { status: 400 });
  }
  if (params.kind !== "avatar" && params.kind !== "cover") {
    return NextResponse.json({ error: "Invalid profile media type." }, { status: 400 });
  }

  const legacyUrl = request.nextUrl.searchParams.get("url");
  if (!legacyUrl) {
    return NextResponse.json({ error: "Profile media URL is required." }, { status: 400 });
  }

  const authorizedUrl = await resolveProfileMediaUrl(
    supabase,
    viewerId,
    params.ownerId,
    legacyUrl,
    params.kind,
  );

  if (!authorizedUrl) {
    return NextResponse.json({ error: "Profile media is unavailable or not authorized." }, { status: 403 });
  }

  return NextResponse.json({ url: authorizedUrl }, {
    headers: { "cache-control": "private, no-store, max-age=0" },
  });
}
