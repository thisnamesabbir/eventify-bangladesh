import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { sendCampusAmbassadorEmail } from "@/lib/campus-ambassador/email";

const MAX_CV_SIZE = 8 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_CV_SIZE + 32 * 1024;
const applicationSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.email().max(320),
  phone: z.string().trim().min(7).max(40),
  institution: z.string().trim().min(2).max(180),
  department: z.string().trim().min(2).max(160),
  study_level: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  motivation: z.string().trim().min(20).max(5000),
  experience: z.string().trim().max(5000).default(""),
  skills: z.array(z.string().trim().min(1).max(80)).max(20),
  areas_of_interest: z.array(z.string().trim().min(1).max(80)).max(20),
  expected_contribution: z.string().trim().min(10).max(3000),
  availability: z.string().trim().min(2).max(120),
}).strict();

const fileTypes = {
  "application/pdf": {
    extension: "pdf",
    matches: (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-",
  },
  "application/msword": {
    extension: "doc",
    matches: (bytes: Uint8Array) => bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0,
  },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extension: "docx",
    matches: (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04,
  },
} as const;

export async function POST(request: NextRequest) {
  if (!getSupabaseConfig()) return NextResponse.json({ error: "Applications are temporarily unavailable." }, { status: 503 });
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Cross-origin submissions are not allowed." }, { status: 403 });
  }
  const declaredSize = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_REQUEST_SIZE) {
    return NextResponse.json({ error: "The application and CV must be 8 MB or smaller." }, { status: 413 });
  }
  const contentType = request.headers.get("content-type");
  if (!contentType?.startsWith("multipart/form-data;")) {
    return NextResponse.json({ error: "Submit the application using the provided form." }, { status: 415 });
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
      if (totalSize > MAX_REQUEST_SIZE) {
        await reader.cancel();
        return NextResponse.json({ error: "The application and CV must be 8 MB or smaller." }, { status: 413 });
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
  } catch {
    return NextResponse.json({ error: "Submit a valid application form." }, { status: 400 });
  }

  const stringValue = (name: string) => String(formData.get(name) ?? "");
  const listValue = (name: string) => stringValue(name).split(",").map((item) => item.trim()).filter(Boolean);
  const parsed = applicationSchema.safeParse({
    full_name: stringValue("full_name"),
    email: stringValue("email").trim().toLowerCase(),
    phone: stringValue("phone"),
    institution: stringValue("institution"),
    department: stringValue("department"),
    study_level: stringValue("study_level"),
    district: stringValue("district"),
    city: stringValue("city"),
    motivation: stringValue("motivation"),
    experience: stringValue("experience"),
    skills: listValue("skills"),
    areas_of_interest: listValue("areas_of_interest"),
    expected_contribution: stringValue("expected_contribution"),
    availability: stringValue("availability"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the application fields." }, { status: 400 });
  }

  const file = formData.get("cv");
  if (file !== null && !(file instanceof File)) {
    return NextResponse.json({ error: "Choose one valid CV or portfolio file." }, { status: 400 });
  }
  let cvPath: string | null = null;
  let cvBytes: Uint8Array | null = null;
  let cvType = "";
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CV_SIZE) return NextResponse.json({ error: "The CV or portfolio must be 8 MB or smaller." }, { status: 413 });
    const type = fileTypes[file.type as keyof typeof fileTypes];
    if (!type) return NextResponse.json({ error: "Upload a PDF or Word document." }, { status: 415 });
    cvBytes = new Uint8Array(await file.arrayBuffer());
    if (!type.matches(cvBytes)) return NextResponse.json({ error: "The uploaded file content does not match its file type." }, { status: 415 });
    cvType = file.type;
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const signedInEmail = typeof claims?.claims?.email === "string" ? claims.claims.email.toLowerCase() : null;
  const applicantId = signedInEmail === parsed.data.email && typeof claims?.claims?.sub === "string"
    ? claims.claims.sub
    : null;
  const applicationId = crypto.randomUUID();
  const applicationReference = `CA-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;

  if (cvBytes) {
    const extension = fileTypes[cvType as keyof typeof fileTypes].extension;
    cvPath = `campus-ambassador-applications/${applicationId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("eventify-campus-ambassador-private")
      .upload(cvPath, cvBytes, { contentType: cvType, cacheControl: "3600", upsert: false });
    if (uploadError) {
      console.error("Could not store a campus ambassador CV.", uploadError);
      return NextResponse.json({ error: "The CV could not be stored. Please try again or submit without it." }, { status: 500 });
    }
  }

  const { error: insertError } = await supabase.from("campus_ambassador_applications").insert({
    id: applicationId,
    application_reference: applicationReference,
    applicant_id: applicantId,
    ...parsed.data,
    cv_path: cvPath,
    status: "Submitted",
  });
  if (insertError) {
    console.error("Could not save a campus ambassador application.", insertError);
    if (cvPath) {
      const { error: cleanupError } = await supabase.storage.from("eventify-campus-ambassador-private").remove([cvPath]);
      if (cleanupError) console.error("Could not remove an unclaimed campus ambassador CV.", cleanupError);
    }
    return NextResponse.json({ error: "We could not save your application. Please try again later." }, { status: 500 });
  }

  const emailStatus = await sendCampusAmbassadorEmail(parsed.data.email, "application_received", {
    fullName: parsed.data.full_name,
    reference: applicationReference,
  });
  return NextResponse.json({ submitted: true, reference: applicationReference, emailStatus }, { status: 201 });
}