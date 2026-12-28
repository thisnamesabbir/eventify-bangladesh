import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";
import {
  sendSponsorshipCommunicationEmail,
  sendSponsorshipEmail,
  sponsorshipStatusEmailCopy,
  sponsorshipStatusTemplate,
} from "@/lib/sponsorship/email";
import { SPONSORSHIP_STATUSES, SPONSORSHIP_STATUS_LABELS } from "@/lib/sponsorship/types";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  status: z.enum(SPONSORSHIP_STATUSES).optional(),
  admin_notes: z.string().max(5000).optional(),
  assigned_reviewer: z.uuid().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

const communicationSchema = z.object({
  communication_type: z.enum(["email", "call", "meeting", "internal_note"]),
  direction: z.enum(["inbound", "outbound", "internal"]).optional(),
  subject: z.string().trim().max(240).default(""),
  body: z.string().trim().min(1).max(10000),
}).strict();

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeSponsorshipAdmin();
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
  const { data: current, error: currentError } = await supabase
    .from("sponsor_applications")
    .select("id, application_reference, organization_name, contact_name, email, status, assigned_reviewer")
    .eq("id", id)
    .maybeSingle();
  if (currentError) {
    console.error("Could not load a sponsorship application for review.", currentError);
    return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  }
  if (!current) return NextResponse.json({ error: "Sponsorship application not found." }, { status: 404 });

  if (parsed.data.assigned_reviewer) {
    const [{ data: reviewerRole, error: reviewerRoleError }, { data: reviewerProfile, error: reviewerProfileError }] = await Promise.all([
      supabase.from("user_roles").select("user_id").eq("user_id", parsed.data.assigned_reviewer).in("role", ["admin", "super_admin"]).maybeSingle(),
      supabase.from("profiles").select("account_status").eq("id", parsed.data.assigned_reviewer).maybeSingle(),
    ]);
    if (reviewerRoleError || reviewerProfileError) {
      console.error("Could not verify the selected sponsorship reviewer.", reviewerRoleError ?? reviewerProfileError);
      return NextResponse.json({ error: "Could not verify the selected reviewer." }, { status: 500 });
    }
    if (!reviewerRole || reviewerProfile?.account_status !== "active") {
      return NextResponse.json({ error: "Choose an active administrator as the reviewer." }, { status: 400 });
    }
  }

  const statusChanged = parsed.data.status !== undefined && parsed.data.status !== current.status;
  const update: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) update.status = parsed.data.status;
  if (parsed.data.admin_notes !== undefined) update.admin_notes = parsed.data.admin_notes;
  if (parsed.data.assigned_reviewer !== undefined) update.assigned_reviewer = parsed.data.assigned_reviewer;
  if (statusChanged) {
    update.reviewed_by = userId;
    update.reviewed_at = new Date().toISOString();
  }

  const { data: updated, error: updateError } = await supabase
    .from("sponsor_applications")
    .update(update)
    .eq("id", id)
    .select("id, status, admin_notes, assigned_reviewer, reviewed_at")
    .single();
  if (updateError) {
    console.error("Could not update a sponsorship application.", updateError);
    return NextResponse.json({ error: "Could not save the application changes." }, { status: 500 });
  }

  let emailStatus: "accepted" | "not_configured" | "failed" | "not_applicable" = "not_applicable";
  let historyWarning: string | null = null;
  if (statusChanged) {
    const templateKey = sponsorshipStatusTemplate(updated.status);
    let subject = `Application status: ${SPONSORSHIP_STATUS_LABELS[updated.status as keyof typeof SPONSORSHIP_STATUS_LABELS]}`;
    let body = `The application status was updated to ${SPONSORSHIP_STATUS_LABELS[updated.status as keyof typeof SPONSORSHIP_STATUS_LABELS]}.`;
    if (templateKey) {
      const email = sponsorshipStatusEmailCopy(templateKey, {
        contactName: current.contact_name,
        organizationName: current.organization_name,
        reference: current.application_reference,
      });
      subject = email.subject;
      body = email.text;
      emailStatus = await sendSponsorshipEmail(current.email, templateKey, {
        contactName: current.contact_name,
        organizationName: current.organization_name,
        reference: current.application_reference,
      });
    }
    const { error: communicationError } = await supabase.from("sponsor_application_communications").insert({
      application_id: id,
      actor_id: userId,
      communication_type: "status_update",
      direction: "outbound",
      subject,
      body,
      delivery_status: emailStatus === "not_applicable" ? "not_applicable" : emailStatus,
    });
    if (communicationError) {
      console.error("Application status changed, but its communication history entry could not be saved.", communicationError);
      historyWarning = "The status was saved, but its communication history entry could not be recorded.";
    }
  }

  return NextResponse.json({
    application: updated,
    emailStatus,
    warning: historyWarning
      ?? (statusChanged && emailStatus === "failed" ? "The status was saved, but its email notification could not be delivered." : null),
  });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const authorization = await authorizeSponsorshipAdmin();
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
  const { data: application, error: applicationError } = await supabase
    .from("sponsor_applications")
    .select("email")
    .eq("id", id)
    .maybeSingle();
  if (applicationError) {
    console.error("Could not verify the sponsorship application for communication.", applicationError);
    return NextResponse.json({ error: "Could not load this application." }, { status: 500 });
  }
  if (!application) return NextResponse.json({ error: "Sponsorship application not found." }, { status: 404 });

  const direction = parsed.data.communication_type === "internal_note"
    ? "internal"
    : parsed.data.direction ?? "outbound";
  const deliveryStatus = parsed.data.communication_type === "email" && direction === "outbound"
    ? await sendSponsorshipCommunicationEmail(application.email, parsed.data.subject, parsed.data.body)
    : "not_applicable";
  const { data: communication, error: insertError } = await supabase
    .from("sponsor_application_communications")
    .insert({
      application_id: id,
      actor_id: userId,
      communication_type: parsed.data.communication_type,
      direction,
      subject: parsed.data.subject,
      body: parsed.data.body,
      delivery_status: deliveryStatus,
    })
    .select("id, communication_type, direction, subject, body, delivery_status, created_at")
    .single();
  if (insertError) {
    console.error("Could not record sponsorship communication.", insertError);
    return NextResponse.json({ error: "The communication could not be recorded." }, { status: 500 });
  }
  return NextResponse.json({
    communication,
    warning: deliveryStatus === "failed"
      ? "The communication was recorded, but the email provider could not deliver it."
      : deliveryStatus === "not_configured"
        ? "The communication was recorded, but email delivery is not configured."
        : null,
  }, { status: 201 });
}
