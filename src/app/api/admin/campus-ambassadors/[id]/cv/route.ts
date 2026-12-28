import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  const { supabase } = authorization;
  const { data: application, error } = await supabase.from("campus_ambassador_applications")
    .select("cv_path").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!application?.cv_path) return NextResponse.json({ error: "No CV was uploaded for this application." }, { status: 404 });
  const { data: signedUrl, error: signedUrlError } = await supabase.storage
    .from("eventify-campus-ambassador-private")
    .createSignedUrl(application.cv_path, 60, { download: true });
  if (signedUrlError || !signedUrl) return NextResponse.json({ error: "Could not create a temporary CV download link." }, { status: 500 });
  return NextResponse.redirect(signedUrl.signedUrl);
}