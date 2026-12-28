import "server-only";

export type CampusAmbassadorEmailStatus = "sent" | "not_configured" | "failed";
export type CampusAmbassadorEmailContext = { fullName: string; reference: string };
export type CampusAmbassadorEmailTemplate = "application_received" | "under_review" | "shortlisted" | "interview" | "selected" | "rejected";

const templates: Record<CampusAmbassadorEmailTemplate, (context: CampusAmbassadorEmailContext) => { subject: string; text: string }> = {
  application_received: ({ fullName, reference }) => ({
    subject: `Eventify campus ambassador application received · ${reference}`,
    text: `Hello ${fullName},\n\nEventify has received your Campus Ambassador Program application. Our team will review it and contact you if there is an update.\n\nYour application reference is ${reference}. Please keep it for your records.\n\nSubmitting an application does not make someone an Eventify Campus Ambassador. Only an authorized Eventify administrator can make that decision.\n\nEventify Campus Ambassador Program`,
  }),
  under_review: ({ fullName, reference }) => ({
    subject: `Your Eventify campus ambassador application is under review · ${reference}`,
    text: `Hello ${fullName},\n\nYour application is now under review. We will contact you if we need further information or have an update.\n\nReference: ${reference}\n\nEventify Campus Ambassador Program`,
  }),
  shortlisted: ({ fullName, reference }) => ({
    subject: `An update on your Eventify campus ambassador application · ${reference}`,
    text: `Hello ${fullName},\n\nYour application has been shortlisted for further consideration. This is not a selection decision; Eventify will contact you about any next steps.\n\nReference: ${reference}\n\nEventify Campus Ambassador Program`,
  }),
  interview: ({ fullName, reference }) => ({
    subject: `Eventify campus ambassador application update · ${reference}`,
    text: `Hello ${fullName},\n\nWe would like to continue the selection process for your application. An Eventify administrator will contact you with any interview details.\n\nReference: ${reference}\n\nEventify Campus Ambassador Program`,
  }),
  selected: ({ fullName, reference }) => ({
    subject: `Eventify Campus Ambassador Program selection · ${reference}`,
    text: `Hello ${fullName},\n\nAn authorized Eventify administrator has selected your application. Sign in using the email address on your application to access the Campus Ambassador dashboard.\n\nReference: ${reference}\n\nEventify Campus Ambassador Program`,
  }),
  rejected: ({ fullName, reference }) => ({
    subject: `Eventify campus ambassador application update · ${reference}`,
    text: `Hello ${fullName},\n\nThank you for applying to the Eventify Campus Ambassador Program. We are unable to select your application at this time.\n\nReference: ${reference}\n\nEventify Campus Ambassador Program`,
  }),
};

export async function sendCampusAmbassadorEmail(
  to: string,
  template: CampusAmbassadorEmailTemplate,
  context: CampusAmbassadorEmailContext,
): Promise<CampusAmbassadorEmailStatus> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return "not_configured";

  const message = templates[template](context);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], ...message }),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("Campus ambassador email delivery failed.", { template, status: response.status });
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Could not reach the configured campus ambassador email provider.", { template, error });
    return "failed";
  }
}

export async function sendCampusAmbassadorManualEmail(
  to: string,
  subject: string,
  text: string,
): Promise<CampusAmbassadorEmailStatus> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return "not_configured";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
      cache: "no-store",
    });
    if (!response.ok) {
      console.error("Campus ambassador email delivery failed.", { context: "manual_communication", status: response.status });
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("Could not reach the configured campus ambassador email provider.", { context: "manual_communication", error });
    return "failed";
  }
}