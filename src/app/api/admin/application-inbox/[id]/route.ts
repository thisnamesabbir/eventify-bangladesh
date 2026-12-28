import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeApplicationInboxAdmin } from "@/lib/application-inbox/admin";
import { sendInboxCommunicationEmail } from "@/lib/application-inbox/email";

type RouteContext = { params: Promise<{ id: string }> };
type InboxRecord = {
  id: string;
  reference: string;
  application_type: string;
  source_table: string;
  source_id: string;
  applicant_name: string;
  applicant_email: string;
  institution: string;
  district: string;
  submitted_at: string;
  status: string;
  assigned_reviewer: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  is_important: boolean;
  payload: Record<string, unknown>;
};

const updateSchema = z.object({
  status: z.string().trim().min(1).max(80).optional(),
  assigned_reviewer: z.uuid().nullable().optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  is_important: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

const communicationSchema = z.object({
  communication_type: z.enum(["email", "call", "meeting", "internal_note"]),
  direction: z.enum(["inbound", "outbound", "internal"]).optional(),
  subject: z.string().trim().max(240).default(""),
  body: z.string().trim().min(1).max(10000),
}).strict();

const validStatusOptions: Record<string, string[]> = {
  sponsorship: ["new", "under_review", "shortlisted", "contacted", "negotiating", "approved", "rejected", "closed"],
  partnership: ["new", "under_review", "shortlisted", "contacted", "negotiating", "approved", "rejected", "closed"],
  campus_ambassador: ["Submitted", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected", "Withdrawn"],
  event_registration: ["confirmed", "rejected", "waitlisted"],
  opportunity: ["pending", "reviewing", "accepted", "rejected", "withdrawn"],
  contact: ["new", "in_progress", "replied", "closed"],
  general_inquiry: ["open", "in_progress", "resolved", "closed"],
  innovation: ["new", "under_review", "reviewing", "contacted", "approved", "rejected", "closed"],
  volunteer: ["new", "under_review", "reviewing", "contacted", "approved", "rejected", "closed"],
  organizer: ["new", "under_review", "reviewing", "contacted", "approved", "rejected", "closed"],
};

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  const { supabase } = authorization;
  const [{ data: application, error: applicationError }, { data: communications, error: communicationError }] = await Promise.all([
    supabase.from("application_inbox").select("*").eq("id", id).maybeSingle(),
    supabase.from("application_inbox_communications")
      .select("id,actor_id,communication_type,direction,subject,body,delivery_status,created_at")
      .eq("application_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (applicationError || communicationError) {
    console.error("Could not load application inbox details.", applicationError ?? communicationError);
    return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  }
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  return NextResponse.json({ application, communications: communications ?? [] }, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Submit valid application changes." }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid application changes." }, { status: 400 });

  const { supabase, userId } = authorization;
  const { data: current, error: currentError } = await supabase.from("application_inbox")
    .select("*").eq("id", id).maybeSingle();
  if (currentError) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  const row = current as InboxRecord;

  if (parsed.data.status && !(validStatusOptions[row.application_type] ?? []).includes(parsed.data.status)) {
    return NextResponse.json({ error: "Choose a status valid for this application type." }, { status: 400 });
  }
  if (parsed.data.assigned_reviewer) {
    const [{ data: role, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
      supabase.from("user_roles").select("user_id").eq("user_id", parsed.data.assigned_reviewer).in("role", ["admin", "super_admin"]).maybeSingle(),
      supabase.from("profiles").select("account_status").eq("id", parsed.data.assigned_reviewer).maybeSingle(),
    ]);
    if (roleError || profileError) {
      console.error("Could not verify the selected inbox reviewer.", roleError ?? profileError);
      return NextResponse.json({ error: "Could not verify the selected reviewer." }, { status: 500 });
    }
    if (!role || profile?.account_status !== "active") {
      return NextResponse.json({ error: "Choose an active administrator as reviewer." }, { status: 400 });
    }
  }

  if (parsed.data.status && parsed.data.status !== row.status) {
    const sourceUpdate = await updateSourceStatus(supabase, row, parsed.data.status, userId);
    if (sourceUpdate) return NextResponse.json({ error: sourceUpdate }, { status: 400 });
  }
  if (parsed.data.assigned_reviewer !== undefined && ["sponsor_applications", "campus_ambassador_applications"].includes(row.source_table)) {
    const { error } = await supabase.from(row.source_table)
      .update({ assigned_reviewer: parsed.data.assigned_reviewer })
      .eq("id", row.source_id);
    if (error) {
      console.error("Could not update the source application's reviewer.", error);
      return NextResponse.json({ error: "The reviewer assignment could not be saved." }, { status: 500 });
    }
  }

  const update: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) update.status = parsed.data.status;
  if (parsed.data.assigned_reviewer !== undefined) update.assigned_reviewer = parsed.data.assigned_reviewer;
  if (parsed.data.priority !== undefined) update.priority = parsed.data.priority;
  if (parsed.data.is_important !== undefined) update.is_important = parsed.data.is_important;
  const { data: application, error: updateError } = await supabase.from("application_inbox")
    .update(update).eq("id", id)
    .select("id,reference,application_type,status,assigned_reviewer,priority,is_important,updated_at")
    .single();
  if (updateError) {
    console.error("Could not update the application inbox record.", updateError);
    return NextResponse.json({ error: "Could not save this application." }, { status: 500 });
  }
  let warning: string | null = null;
  if (parsed.data.status !== undefined && parsed.data.status !== row.status) {
    const { error: historyError } = await supabase.from("application_inbox_communications").insert({
      application_id: id,
      actor_id: userId,
      communication_type: "status_update",
      direction: "internal",
      subject: "Application status changed",
      body: `Status changed from ${row.status} to ${parsed.data.status}.`,
      delivery_status: "not_applicable",
    });
    if (historyError) {
      console.error("Application status changed, but its inbox history entry could not be recorded.", historyError);
      warning = "The review changes were saved, but the status history entry could not be recorded.";
    }
  }
  return NextResponse.json({ application, warning });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeApplicationInboxAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Submit a valid communication record." }, { status: 400 });
  }
  const parsed = communicationSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid communication details." }, { status: 400 });

  const { supabase, userId } = authorization;
  const { data: application, error: applicationError } = await supabase.from("application_inbox")
    .select("id,applicant_email").eq("id", id).maybeSingle();
  if (applicationError) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  const direction = parsed.data.communication_type === "internal_note"
    ? "internal"
    : parsed.data.direction ?? "outbound";
  const deliveryStatus = parsed.data.communication_type === "email" && direction === "outbound"
    ? await sendInboxCommunicationEmail(application.applicant_email, parsed.data.subject, parsed.data.body)
    : "not_applicable";
  const { data: communication, error: insertError } = await supabase.from("application_inbox_communications")
    .insert({
      application_id: id,
      actor_id: userId,
      communication_type: parsed.data.communication_type,
      direction,
      subject: parsed.data.subject,
      body: parsed.data.body,
      delivery_status: deliveryStatus,
    })
    .select("id,actor_id,communication_type,direction,subject,body,delivery_status,created_at")
    .single();
  if (insertError) {
    console.error("Could not record application inbox communication.", insertError);
    return NextResponse.json({ error: "Could not save this communication." }, { status: 500 });
  }
  return NextResponse.json({
    communication,
    warning: parsed.data.communication_type === "email" && direction === "outbound" && deliveryStatus !== "accepted"
      ? deliveryStatus === "not_configured"
        ? "The email was recorded, but sending is not configured."
        : "The email was recorded, but the provider did not accept delivery."
      : null,
  }, { status: 201 });
}

async function updateSourceStatus(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  row: InboxRecord,
  status: string,
  actorId: string,
) {
  const payload = row.payload;
  if (row.source_table === "application_inbox_direct_submissions") return null;
  if (row.source_table === "sponsor_applications") {
    const { error } = await supabase.from("sponsor_applications")
      .update({ status, reviewed_by: actorId, reviewed_at: new Date().toISOString() })
      .eq("id", row.source_id);
    return error ? "Could not update the sponsorship application status." : null;
  }
  if (row.source_table === "campus_ambassador_applications") {
    const { error } = await supabase.rpc("review_campus_ambassador_application", {
      target_application_id: row.source_id,
      next_status: status,
      next_admin_notes: typeof payload.admin_notes === "string" ? payload.admin_notes : "",
      next_assigned_reviewer: row.assigned_reviewer,
      next_assigned_institution: typeof payload.assigned_institution === "string" ? payload.assigned_institution : "",
      next_assigned_region: typeof payload.assigned_region === "string" ? payload.assigned_region : "",
    });
    return error ? "Could not update the campus ambassador application status." : null;
  }
  if (row.source_table === "event_registrations") {
    const [eventId, userId] = row.source_id.split(":");
    const { error } = await supabase.rpc("review_event_registration", {
      target_event_id: eventId,
      target_user_id: userId,
      next_status: status,
      reviewer_notes: "",
    });
    return error ? "Could not update the event registration status." : null;
  }
  if (row.source_table === "opportunity_applications") {
    const { error } = await supabase.from("opportunity_applications")
      .update({ status, reviewed_by: actorId, reviewed_at: new Date().toISOString() })
      .eq("id", row.source_id);
    return error ? "Could not update the opportunity application status." : null;
  }
  if (row.source_table === "contact_submissions") {
    const { error } = await supabase.from("contact_submissions").update({ status }).eq("id", row.source_id);
    return error ? "Could not update the contact submission status." : null;
  }
  if (row.source_table === "support_requests") {
    const { error } = await supabase.from("support_requests").update({ status }).eq("id", row.source_id);
    return error ? "Could not update the inquiry status." : null;
  }
  return "This application's status cannot be changed through the inbox.";
}
