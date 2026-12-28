import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { sendSponsorshipAdminNotification, sendSponsorshipEmail } from "@/lib/sponsorship/email";
import { SPONSORSHIP_TYPES } from "@/lib/sponsorship/types";

const email = z.email().max(320);
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  subject: z.string().trim().min(2).max(180),
  message: z.string().trim().min(10).max(10000),
}).strict();
const sponsorSchema = z.object({
  organization_name: z.string().trim().min(2).max(160),
  contact_name: z.string().trim().min(2).max(120),
  designation: z.string().trim().min(2).max(120),
  email,
  phone: z.string().trim().min(7).max(40),
  website_url: z.union([z.url().max(2048), z.literal("")]).default(""),
  industry: z.string().trim().min(2).max(120),
  sponsorship_type: z.enum(SPONSORSHIP_TYPES),
  interested_program: z.string().trim().max(180).default(""),
  sponsorship_budget: z.string().trim().max(120).default(""),
  partnership_proposal: z.string().trim().min(10).max(5000),
  additional_message: z.string().trim().max(10000).default(""),
}).strict();
export async function POST(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  if (!getSupabaseConfig()) return NextResponse.json({ error: "Submissions are temporarily unavailable." }, { status: 503 });
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Cross-origin submissions are not allowed." }, { status: 403 });
  }
  const { kind } = await params;
  if (kind === "sponsor") return submitSponsorshipApplication(request);

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 32_768) {
    return NextResponse.json({ error: "The form submission is too large." }, { status: 413 });
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Submit a valid form." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = typeof claims?.claims?.sub === "string" ? claims.claims.sub : null;
  let result: { error: { message: string } | null };

  if (kind === "contact") {
    const parsed = contactSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the form fields." }, { status: 400 });
    result = await supabase.from("contact_submissions").insert({ ...parsed.data, sender_id: userId });
  } else if (kind === "support") {
    const parsed = contactSchema.safeParse(input);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the form fields." }, { status: 400 });
    result = await supabase.from("support_requests").insert({ ...parsed.data, requester_id: userId });
  } else {
    return NextResponse.json({ error: "This form is not available." }, { status: 404 });
  }

  if (result.error) {
    console.error(`Could not save Eventify ${kind} submission.`, result.error);
    return NextResponse.json({ error: "We could not save your submission. Please try again later." }, { status: 500 });
  }
  return NextResponse.json({ submitted: true }, { status: 201 });
}

const MAX_SPONSOR_UPLOAD_SIZE = 10 * 1024 * 1024;
const MAX_SPONSOR_FORM_SIZE = MAX_SPONSOR_UPLOAD_SIZE + 64 * 1024;

const fileSignatures = {
  "application/pdf": {
    extension: "pdf",
    matches: (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-",
  },
  "image/jpeg": {
    extension: "jpg",
    matches: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  "image/png": {
    extension: "png",
    matches: (bytes: Uint8Array) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value),
  },
  "image/webp": {
    extension: "webp",
    matches: (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP",
  },
} as const;

async function submitSponsorshipApplication(request: NextRequest) {
  const contentType = request.headers.get("content-type");
  const declaredSize = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_SPONSOR_FORM_SIZE) {
    return NextResponse.json({ error: "The application and attachment exceed the 10 MB limit." }, { status: 413 });
  }
  if (!contentType?.startsWith("multipart/form-data;")) {
    return NextResponse.json({ error: "Submit the sponsorship form with its multipart form encoding." }, { status: 415 });
  }

  let formData: FormData;
  try {
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({ error: "Submit a valid application form." }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let totalSize = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalSize += value.byteLength;
      if (totalSize > MAX_SPONSOR_FORM_SIZE) {
        await reader.cancel();
        return NextResponse.json({ error: "The application and attachment exceed the 10 MB limit." }, { status: 413 });
      }
      chunks.push(value);
    }
    const body = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    formData = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch (error) {
    console.error("Could not read the Eventify sponsorship application form.", error);
    return NextResponse.json({ error: "Submit a valid application form." }, { status: 400 });
  }

  const parsed = sponsorSchema.safeParse({
    organization_name: formData.get("organization_name"),
    contact_name: formData.get("contact_name"),
    designation: formData.get("designation"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    website_url: formData.get("website_url") ?? "",
    industry: formData.get("industry"),
    sponsorship_type: formData.get("sponsorship_type"),
    interested_program: formData.get("interested_program") ?? "",
    sponsorship_budget: formData.get("sponsorship_budget") ?? "",
    partnership_proposal: formData.get("partnership_proposal"),
    additional_message: formData.get("additional_message") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the application fields." }, { status: 400 });
  }

  const file = formData.get("attachment");
  if (file !== null && !(file instanceof File)) {
    return NextResponse.json({ error: "Choose one valid logo or proposal attachment." }, { status: 400 });
  }
  let attachment: { type: string; path: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_SPONSOR_UPLOAD_SIZE) {
      return NextResponse.json({ error: "The attachment must be 10 MB or smaller." }, { status: 413 });
    }
    const signature = fileSignatures[file.type as keyof typeof fileSignatures];
    if (!signature) {
      return NextResponse.json({ error: "Upload a PDF, JPEG, PNG, or WebP logo/proposal." }, { status: 415 });
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (error) {
      console.error("Could not read the sponsorship application attachment.", error);
      return NextResponse.json({ error: "The attachment could not be read. Please choose another file." }, { status: 400 });
    }
    if (!signature.matches(bytes)) {
      return NextResponse.json({ error: "The uploaded file content does not match its file type." }, { status: 415 });
    }
    const applicationId = crypto.randomUUID();
    const applicationReference = `SP-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
    attachment = {
      type: file.type,
      path: `sponsor-applications/${applicationId}/${crypto.randomUUID()}.${signature.extension}`,
    };

    const supabase = await createClient();
    const { error: uploadError } = await supabase.storage
      .from("eventify-sponsorship-private")
      .upload(attachment.path, bytes, { contentType: attachment.type, cacheControl: "3600", upsert: false });
    if (uploadError) {
      console.error("Could not store a sponsorship proposal attachment.", uploadError);
      return NextResponse.json({ error: "The attachment could not be stored. Please try again or submit without it." }, { status: 500 });
    }

    return saveSponsorshipApplication(supabase, parsed.data, applicationId, applicationReference, attachment);
  }

  const applicationId = crypto.randomUUID();
  const applicationReference = `SP-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
  const supabase = await createClient();
  return saveSponsorshipApplication(supabase, parsed.data, applicationId, applicationReference, attachment);
}

async function saveSponsorshipApplication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  application: z.infer<typeof sponsorSchema>,
  applicationId: string,
  applicationReference: string,
  attachment: { type: string; path: string } | null,
) {
  const { error } = await supabase.from("sponsor_applications").insert({
    id: applicationId,
    application_reference: applicationReference,
    organization_name: application.organization_name,
    contact_name: application.contact_name,
    designation: application.designation,
    email: application.email,
    phone: application.phone,
    website_url: application.website_url,
    industry: application.industry,
    sponsorship_type: application.sponsorship_type,
    interested_program: application.interested_program,
    sponsorship_budget: application.sponsorship_budget,
    partnership_proposal: application.partnership_proposal,
    additional_message: application.additional_message,
    message: application.partnership_proposal,
    attachment_path: attachment?.path ?? null,
    status: "new",
  });
  if (error) {
    console.error("Could not save an Eventify sponsorship application.", error);
    if (attachment) {
      const { error: cleanupError } = await supabase.storage
        .from("eventify-sponsorship-private")
        .remove([attachment.path]);
      if (cleanupError) {
        console.error("Could not remove an unclaimed private sponsorship proposal upload.", { path: attachment.path, error: cleanupError });
      }
    }
    return NextResponse.json({ error: "We could not save your application. Please try again later." }, { status: 500 });
  }

  const emailContext = {
    contactName: application.contact_name,
    organizationName: application.organization_name,
    reference: applicationReference,
  };
  const applicantNotification = sendSponsorshipEmail(application.email, "application_received", emailContext);
  const adminEmail = process.env.SPONSORSHIP_NOTIFICATION_EMAIL;
  const adminNotification = adminEmail
    ? sendSponsorshipAdminNotification(adminEmail, emailContext)
    : Promise.resolve("not_configured" as const);
  const [applicantEmailStatus, adminEmailStatus] = await Promise.all([applicantNotification, adminNotification]);
  return NextResponse.json({
    submitted: true,
    reference: applicationReference,
    notifications: {
      applicant: applicantEmailStatus,
      administrator: adminEmailStatus,
    },
  }, { status: 201 });
}
