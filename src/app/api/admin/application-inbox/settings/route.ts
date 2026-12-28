import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeApplicationInboxAdmin } from "@/lib/application-inbox/admin";

const settingsSchema = z.object({
  official_notification_email: z.union([z.email().max(320), z.literal("")]),
  sender_name: z.string().trim().min(2).max(120),
  applicant_notifications_enabled: z.boolean(),
  admin_notifications_enabled: z.boolean(),
}).strict();

export async function GET() {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { data, error } = await authorization.supabase.from("application_inbox_email_settings")
    .select("official_notification_email,sender_name,provider,applicant_notifications_enabled,admin_notifications_enabled,updated_at")
    .eq("id", true)
    .maybeSingle();
  if (error) {
    console.error("Could not load application inbox email settings.", error);
    return NextResponse.json({ error: "Email settings could not be loaded." }, { status: 500 });
  }
  return NextResponse.json({
    settings: data,
    providerConfigured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  }, { headers: { "cache-control": "private, no-store" } });
}

export async function PATCH(request: NextRequest) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Submit valid email settings." }, { status: 400 });
  }
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid email settings." }, { status: 400 });
  const { data, error } = await authorization.supabase.from("application_inbox_email_settings")
    .update({ ...parsed.data, official_notification_email: parsed.data.official_notification_email.trim().toLowerCase(), updated_by: authorization.userId })
    .eq("id", true)
    .select("official_notification_email,sender_name,provider,applicant_notifications_enabled,admin_notifications_enabled,updated_at")
    .single();
  if (error) {
    console.error("Could not save application inbox email settings.", error);
    return NextResponse.json({ error: "Email settings could not be saved." }, { status: 500 });
  }
  return NextResponse.json({ settings: data });
}
