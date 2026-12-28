import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeApplicationInboxAdmin } from "@/lib/application-inbox/admin";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  const indexValue = new URL(request.url).searchParams.get("index") ?? "0";
  if (!/^\d+$/.test(indexValue) || Number(indexValue) > 30) {
    return NextResponse.json({ error: "Invalid attachment selection." }, { status: 400 });
  }
  const attachmentIndex = Number(indexValue);
  const { supabase } = authorization;
  const { data: application, error } = await supabase.from("application_inbox")
    .select("source_table,source_id")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });

  if (application.source_table === "sponsor_applications") {
    const { data, error: attachmentError } = await supabase.from("sponsor_applications")
      .select("attachment_path").eq("id", application.source_id).maybeSingle();
    if (attachmentError) return NextResponse.json({ error: "Could not load the proposal attachment." }, { status: 500 });
    if (!data?.attachment_path) return NextResponse.json({ error: "No attachment was included." }, { status: 404 });
    return signedRedirect(supabase, "eventify-sponsorship-private", data.attachment_path);
  }
  if (application.source_table === "campus_ambassador_applications") {
    const { data, error: attachmentError } = await supabase.from("campus_ambassador_applications")
      .select("cv_path").eq("id", application.source_id).maybeSingle();
    if (attachmentError) return NextResponse.json({ error: "Could not load the applicant attachment." }, { status: 500 });
    if (!data?.cv_path) return NextResponse.json({ error: "No attachment was included." }, { status: 404 });
    return signedRedirect(supabase, "eventify-campus-ambassador-private", data.cv_path);
  }
  if (application.source_table === "event_registrations") {
    const [eventId, userId] = application.source_id.split(":");
    const { data: documents, error: documentError } = await supabase.from("event_registration_documents")
      .select("storage_path,document_key")
      .eq("event_id", eventId)
      .eq("user_id", userId);
    if (documentError) return NextResponse.json({ error: "Could not load event registration attachments." }, { status: 500 });
    const selected = documents?.[attachmentIndex];
    if (!selected?.storage_path) return NextResponse.json({ error: "No attachment was included at this position." }, { status: 404 });
    return signedRedirect(supabase, "event-registration-documents", selected.storage_path, selected.document_key);
  }
  return NextResponse.json({ error: "No downloadable attachment is available for this application." }, { status: 404 });
}

async function signedRedirect(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  bucket: string,
  path: string,
  downloadName?: string,
) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60, {
    download: downloadName || true,
  });
  if (error || !data?.signedUrl) {
    console.error("Could not create an application attachment download URL.", error);
    return NextResponse.json({ error: "The attachment could not be made available." }, { status: 500 });
  }
  return NextResponse.redirect(data.signedUrl, 302);
}
