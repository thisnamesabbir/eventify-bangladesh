import "server-only";
import { createApplicationInboxServiceClient } from "@/lib/application-inbox/service-client";
import { createClient } from "@/lib/supabase/server";

export type InboxEmailStatus = "accepted" | "not_configured" | "failed" | "disabled";

type ApplicationEmailRow = {
  id: string;
  reference: string;
  applicant_name: string;
  applicant_email: string;
  application_type: string;
  payload: Record<string, unknown>;
};

type EmailSettings = {
  official_notification_email: string;
  sender_name: string;
  applicant_notifications_enabled: boolean;
  admin_notifications_enabled: boolean;
};

function senderAddress(senderName: string) {
  const configured = process.env.EMAIL_FROM?.trim();
  if (!configured) return null;
  const match = configured.match(/<\s*([^<>]+)\s*>/);
  const email = (match?.[1] ?? configured).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const name = senderName.replace(/[\r\n"]/g, "").trim() || "Eventify";
  return `${name} <${email}>`;
}

async function sendWithResend(
  recipient: string,
  sender: string,
  subject: string,
  text: string,
): Promise<InboxEmailStatus> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return "not_configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: sender, to: [recipient], subject, text }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => null) as { id?: unknown; message?: unknown } | null;
    if (!response.ok || typeof result?.id !== "string" || !result.id) {
      console.error("Application inbox email was not accepted by Resend.", {
        status: response.status,
        message: typeof result?.message === "string" ? result.message : undefined,
      });
      return "failed";
    }
    return "accepted";
  } catch (error) {
    console.error("Could not reach the configured application inbox email provider.", error);
    return "failed";
  }
}

function typeLabel(type: string) {
  return type.replaceAll("_", " ");
}

export async function notifyApplicationInboxSubmission(sourceTable: string, sourceId: string, submittedEmail: string) {
  const service = createApplicationInboxServiceClient();
  if (!service) {
    console.error("Application email notifications are unavailable because SUPABASE_SERVICE_ROLE_KEY is not configured.");
    const supabase = await createClient();
    const [{ data: reference, error: referenceError }, { data: persisted, error: statusError }] = await Promise.all([
      supabase.rpc("get_application_inbox_reference", {
        source_table_name: sourceTable,
        source_identifier: sourceId,
        submitted_email: submittedEmail,
      }),
      supabase.rpc("record_application_email_unavailable", {
        source_table_name: sourceTable,
        source_identifier: sourceId,
        submitted_email: submittedEmail,
      }),
    ]);
    if (referenceError || statusError || persisted !== true) {
      console.error("Could not persist application email status or retrieve its reference.", referenceError ?? statusError);
    }
    return {
      reference: typeof reference === "string" ? reference : null,
      applicant: "not_configured" as const,
      administrator: "not_configured" as const,
      persisted: persisted === true && !statusError,
    };
  }

  const [{ data: application, error: applicationError }, { data: settings, error: settingsError }] = await Promise.all([
    service.from("application_inbox")
      .select("id,reference,applicant_name,applicant_email,application_type,payload")
      .eq("source_table", sourceTable)
      .eq("source_id", sourceId)
      .maybeSingle(),
    service.from("application_inbox_email_settings")
      .select("official_notification_email,sender_name,applicant_notifications_enabled,admin_notifications_enabled")
      .eq("id", true)
      .maybeSingle(),
  ]);
  if (applicationError || settingsError || !application || !settings) {
    console.error("Could not load application inbox email data.", applicationError ?? settingsError);
    return { reference: application?.reference ?? null, applicant: "failed" as const, administrator: "failed" as const, persisted: false };
  }

  const emailSettings = settings as EmailSettings;
  const sender = senderAddress(emailSettings.sender_name);
  const applicantStatus: InboxEmailStatus = !emailSettings.applicant_notifications_enabled
    ? "disabled"
    : sender && application.applicant_email
      ? await sendApplicantConfirmation(application as ApplicationEmailRow, sender)
      : "not_configured";
  const administratorStatus: InboxEmailStatus = !emailSettings.admin_notifications_enabled
    ? "disabled"
    : sender && emailSettings.official_notification_email
      ? await sendWithResend(
        emailSettings.official_notification_email,
        sender,
        `New ${typeLabel(application.application_type)} · ${application.reference}`,
        [
          `A new ${typeLabel(application.application_type)} was submitted to Eventify.`,
          "",
          `Applicant: ${application.applicant_name || "Not provided"}`,
          `Email: ${application.applicant_email || "Not provided"}`,
          `Reference: ${application.reference}`,
          "",
          "Review this submission in the Super Admin application inbox.",
        ].join("\n"),
      )
      : "not_configured";

  const { error: updateError } = await service.from("application_inbox").update({
    applicant_email_status: applicantStatus,
    admin_email_status: administratorStatus,
  }).eq("id", application.id);
  if (updateError) {
    console.error("The application was saved, but its email delivery statuses could not be persisted.", updateError);
  }

  const notices = [
    {
      subject: `We received your Eventify ${typeLabel(application.application_type)} · ${application.reference}`,
      body: `Applicant confirmation email status: ${applicantStatus}.`,
      status: applicantStatus,
    },
    {
      subject: `New ${typeLabel(application.application_type)} · ${application.reference}`,
      body: `Official administrator notification status: ${administratorStatus}.`,
      status: administratorStatus,
    },
  ];
  const { error: historyError } = await service.from("application_inbox_communications").insert(
    notices.map((notice) => ({
      application_id: application.id,
      actor_id: null,
      communication_type: "email",
      direction: "outbound",
      subject: notice.subject,
      body: notice.body,
      delivery_status: notice.status,
    })),
  );
  if (historyError) console.error("Application email outcome could not be recorded in the communication history.", historyError);

  return {
    reference: application.reference,
    applicant: applicantStatus,
    administrator: administratorStatus,
    persisted: !updateError,
  };
}

export async function sendInboxCommunicationEmail(
  recipient: string,
  subject: string,
  body: string,
): Promise<InboxEmailStatus> {
  const service = createApplicationInboxServiceClient();
  if (!service) return "not_configured";
  const { data: settings, error } = await service.from("application_inbox_email_settings")
    .select("sender_name")
    .eq("id", true)
    .maybeSingle();
  if (error || !settings) {
    console.error("Could not load the application inbox email sender settings.", error);
    return "failed";
  }
  const sender = senderAddress(settings.sender_name);
  return sender ? sendWithResend(recipient, sender, subject, body) : "not_configured";
}

async function sendApplicantConfirmation(application: ApplicationEmailRow, sender: string): Promise<InboxEmailStatus> {
  const specific = application.payload;
  const contactName =
    (typeof specific.contact_name === "string" && specific.contact_name)
    || (typeof specific.full_name === "string" && specific.full_name)
    || (typeof specific.name === "string" && specific.name)
    || application.applicant_name
    || "there";
  return sendWithResend(
    application.applicant_email,
    sender,
    `We received your Eventify ${typeLabel(application.application_type)} · ${application.reference}`,
    [
      `Hello ${contactName},`,
      "",
      `Eventify has received your ${typeLabel(application.application_type)}. Our team will review it and contact you if there is an update.`,
      "",
      `Your application reference is ${application.reference}. Please keep it for your records.`,
      "",
      "Eventify",
    ].join("\n"),
  );
}
