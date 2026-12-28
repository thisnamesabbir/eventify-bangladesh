import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";
import { CAMPUS_AMBASSADOR_STATUSES } from "@/lib/campus-ambassador/types";
import { sendCampusAmbassadorEmail, sendCampusAmbassadorManualEmail, type CampusAmbassadorEmailTemplate } from "@/lib/campus-ambassador/email";

type RouteContext = { params: Promise<{ id: string }> };

const reviewSchema = z.object({
  status: z.enum(CAMPUS_AMBASSADOR_STATUSES),
  admin_notes: z.string().max(5000),
  assigned_reviewer: z.uuid().nullable(),
  assigned_institution: z.string().trim().max(180),
  assigned_region: z.string().trim().max(120),
}).strict();

const communicationSchema = z.object({
  communication_type: z.enum(["email", "call", "meeting", "internal_note"]),
  subject: z.string().trim().max(240).default(""),
  body: z.string().trim().min(1).max(10000),
}).strict();

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Submit valid review details." }, { status: 400 }); }
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid review details." }, { status: 400 });

  const { supabase, userId } = authorization;
  const { data: current, error: currentError } = await supabase.from("campus_ambassador_applications")
    .select("id,application_reference,full_name,email,status")
    .eq("id", id).maybeSingle();
  if (currentError) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Application not found." }, { status: 404 });

  const { data: updated, error: reviewError } = await supabase.rpc("review_campus_ambassador_application", {
    target_application_id: id,
    next_status: parsed.data.status,
    next_admin_notes: parsed.data.admin_notes,
    next_assigned_reviewer: parsed.data.assigned_reviewer,
    next_assigned_institution: parsed.data.assigned_institution,
    next_assigned_region: parsed.data.assigned_region,
  });
  if (reviewError || !updated) {
    console.error("Could not save campus ambassador review.", reviewError);
    return NextResponse.json({ error: reviewError?.code === "P0002" ? "Application not found." : "Could not save this review." }, { status: reviewError?.code === "P0002" ? 404 : 500 });
  }

  let emailStatus: "sent" | "not_configured" | "failed" | "not_applicable" = "not_applicable";
  const templateByStatus: Partial<Record<typeof parsed.data.status, CampusAmbassadorEmailTemplate>> = {
    "Under Review": "under_review",
    Shortlisted: "shortlisted",
    Interview: "interview",
    Selected: "selected",
    Rejected: "rejected",
  };
  const template = current.status !== parsed.data.status ? templateByStatus[parsed.data.status] : undefined;
  if (template) {
    emailStatus = await sendCampusAmbassadorEmail(current.email, template, {
      fullName: current.full_name,
      reference: current.application_reference,
    });
    const body = emailStatus === "sent"
      ? `Status update: ${parsed.data.status}. The notification was sent to the applicant.`
      : `Status update: ${parsed.data.status}. Email delivery status: ${emailStatus}.`;
    const { error: communicationError } = await supabase.from("campus_ambassador_communications").insert({
      application_id: id,
      actor_id: userId,
      communication_type: "status_update",
      subject: `Application status: ${parsed.data.status}`,
      body,
      delivery_status: emailStatus,
    });
    if (communicationError) console.error("Could not record campus ambassador status communication.", communicationError);
  }
  return NextResponse.json({ application: updated, emailStatus });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid application identifier." }, { status: 400 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Submit valid communication details." }, { status: 400 }); }
  const parsed = communicationSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid communication details." }, { status: 400 });

  const { supabase, userId } = authorization;
  const { data: application, error: applicationError } = await supabase.from("campus_ambassador_applications")
    .select("email,full_name,application_reference").eq("id", id).maybeSingle();
  if (applicationError) return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  if (!application) return NextResponse.json({ error: "Application not found." }, { status: 404 });
  const deliveryStatus = parsed.data.communication_type === "email"
    ? await sendCampusAmbassadorManualEmail(application.email, parsed.data.subject, parsed.data.body)
    : "not_applicable";
  const { data: communication, error: insertError } = await supabase.from("campus_ambassador_communications").insert({
    application_id: id,
    actor_id: userId,
    communication_type: parsed.data.communication_type,
    subject: parsed.data.subject,
    body: parsed.data.body,
    delivery_status: deliveryStatus,
  }).select("id,communication_type,subject,body,delivery_status,created_at").single();
  if (insertError) return NextResponse.json({ error: "Could not record this communication." }, { status: 500 });
  return NextResponse.json({ communication, warning: deliveryStatus === "failed" ? "The communication was recorded, but email delivery failed." : deliveryStatus === "not_configured" ? "The communication was recorded, but email is not configured." : null }, { status: 201 });
}