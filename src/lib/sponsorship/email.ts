import "server-only";
import type { SponsorshipEmailTemplateKey } from "@/lib/sponsorship/types";

type SponsorshipEmailContext = {
  contactName: string;
  organizationName: string;
  reference: string;
};

type EmailResult = "accepted" | "not_configured" | "failed";

const templates: Record<SponsorshipEmailTemplateKey, (context: SponsorshipEmailContext) => { subject: string; text: string }> = {
  application_received: ({ contactName, organizationName, reference }) => ({
    subject: `Eventify received your partnership application · ${reference}`,
    text: `Hello ${contactName},\n\nThank you for sharing ${organizationName}'s partnership proposal with Eventify. We have received it and our team will review the details.\n\nYour application reference is ${reference}. Please include this reference if you contact us about your application.\n\nSubmitting an application does not make an organization an official Eventify partner. Any partnership will be confirmed separately by Eventify.\n\nEventify Partnerships`,
  }),
  under_review: ({ contactName, organizationName, reference }) => ({
    subject: `Your Eventify partnership application is under review · ${reference}`,
    text: `Hello ${contactName},\n\nWe are reviewing ${organizationName}'s partnership application. We will contact you if we need further information or when there is an update.\n\nReference: ${reference}\n\nEventify Partnerships`,
  }),
  shortlisted: ({ contactName, organizationName, reference }) => ({
    subject: `An update on ${organizationName}'s Eventify application · ${reference}`,
    text: `Hello ${contactName},\n\n${organizationName}'s proposal has been shortlisted for further consideration. This is not a confirmation of sponsorship or official partner status; our team will follow up about next steps.\n\nReference: ${reference}\n\nEventify Partnerships`,
  }),
  approved: ({ contactName, organizationName, reference }) => ({
    subject: `Eventify partnership application update · ${reference}`,
    text: `Hello ${contactName},\n\nWe have approved ${organizationName}'s application to proceed to partnership coordination. This approval is not, by itself, a public announcement or authorization to use Eventify's name or marks. Our team will contact you to document the arrangement and confirm any public partner listing separately.\n\nReference: ${reference}\n\nEventify Partnerships`,
  }),
  rejected: ({ contactName, organizationName, reference }) => ({
    subject: `Eventify partnership application update · ${reference}`,
    text: `Hello ${contactName},\n\nThank you for the proposal from ${organizationName}. We are unable to proceed with this application at this time.\n\nReference: ${reference}\n\nThank you for your interest in supporting student opportunities in Bangladesh.\n\nEventify Partnerships`,
  }),
};

export async function sendSponsorshipEmail(
  to: string,
  templateKey: SponsorshipEmailTemplateKey,
  context: SponsorshipEmailContext,
): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return "not_configured";

  const template = templates[templateKey](context);
  return deliverEmail(to, template.subject, template.text, templateKey);
}

export async function sendSponsorshipAdminNotification(
  to: string,
  context: SponsorshipEmailContext,
): Promise<EmailResult> {
  const text = [
    `A new Eventify sponsorship application has been submitted.`,
    "",
    `Organization: ${context.organizationName}`,
    `Contact: ${context.contactName}`,
    `Reference: ${context.reference}`,
    "",
    "Review this application in the Eventify Super Admin sponsorship dashboard.",
  ].join("\n");
  return deliverEmail(to, `New sponsorship application · ${context.reference}`, text, "admin_notification");
}

export async function sendSponsorshipCommunicationEmail(
  to: string,
  subject: string,
  body: string,
): Promise<EmailResult> {
  return deliverEmail(to, subject, body, "manual_communication");
}

async function deliverEmail(
  to: string,
  subject: string,
  text: string,
  context: string,
): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return "not_configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("Sponsorship email delivery failed.", {
        context,
        status: response.status,
        response: await response.text(),
      });
      return "failed";
    }
    return "accepted";
  } catch (error) {
    console.error("Could not reach the configured sponsorship email provider.", { context, error });
    return "failed";
  }
}

export function sponsorshipStatusTemplate(status: string): SponsorshipEmailTemplateKey | null {
  if (status === "under_review") return "under_review";
  if (status === "shortlisted") return "shortlisted";
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  return null;
}

export function sponsorshipStatusEmailCopy(
  templateKey: SponsorshipEmailTemplateKey,
  context: SponsorshipEmailContext,
) {
  return templates[templateKey](context);
}
