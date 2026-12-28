import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });

  const { supabase } = authorization;
  const { data: application, error: applicationError } = await supabase
    .from("sponsor_applications")
    .select("attachment_path")
    .eq("id", id)
    .maybeSingle();
  if (applicationError) {
    console.error("Could not load a sponsorship attachment reference.", applicationError);
    return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  }
  if (!application?.attachment_path) return NextResponse.json({ error: "This application has no attachment." }, { status: 404 });

  const { data, error } = await supabase.storage
    .from("eventify-sponsorship-private")
    .createSignedUrl(application.attachment_path, 120, { download: true });
  if (error || !data?.signedUrl) {
    console.error("Could not create a private sponsorship attachment URL.", error);
    return NextResponse.json({ error: "The attachment could not be opened." }, { status: 500 });
  }
  return NextResponse.redirect(data.signedUrl, { status: 303 });
}
