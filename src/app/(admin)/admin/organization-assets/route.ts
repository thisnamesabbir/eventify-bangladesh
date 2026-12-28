import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FORM_SIZE = MAX_FILE_SIZE + 64 * 1024;
const SIGNATURES = {
  "image/jpeg": { extension: "jpg", matches: (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extension: "png", matches: (bytes: Uint8Array) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value) },
  "image/webp": { extension: "webp", matches: (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP" },
  "image/x-icon": { extension: "ico", matches: (bytes: Uint8Array) => bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 },
  "image/vnd.microsoft.icon": { extension: "ico", matches: (bytes: Uint8Array) => bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 },
} as const;

export async function POST(request: NextRequest) {
  if (!getSupabaseConfig()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Cross-origin uploads are not allowed." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return NextResponse.json({ error: "Sign in with a Super Admin account to upload brand assets." }, { status: 401 });
  }

  const [{ data: profile, error: profileError }, { data: role, error: roleError }] = await Promise.all([
    supabase.from("profiles").select("account_status").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin").maybeSingle(),
  ]);
  if (profileError || roleError) {
    console.error("Could not verify Super Admin permissions for a brand upload.", profileError ?? roleError);
    return NextResponse.json({ error: "Could not verify upload permissions." }, { status: 500 });
  }
  if (profile?.account_status !== "active" || !role) {
    return NextResponse.json({ error: "Super Admin access is required to upload brand assets." }, { status: 403 });
  }

  const declaredSize = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_FORM_SIZE) {
    return NextResponse.json({ error: "Image uploads cannot exceed 5 MB." }, { status: 413 });
  }

  let formData: FormData;
  try {
    const contentType = request.headers.get("content-type");
    const reader = request.body?.getReader();
    if (!reader || !contentType?.startsWith("multipart/form-data;")) {
      return NextResponse.json({ error: "Upload a valid image file." }, { status: 400 });
    }

    const chunks: Uint8Array[] = [];
    let totalSize = 0;
    let tooLarge = false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalSize += value.byteLength;
      if (totalSize > MAX_FORM_SIZE) {
        await reader.cancel();
        tooLarge = true;
        break;
      }
      chunks.push(value);
    }
    if (tooLarge) {
      return NextResponse.json({ error: "Image uploads cannot exceed 5 MB." }, { status: 413 });
    }

    const body = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    formData = await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch (error) {
    console.error("Could not read the Eventify brand image upload.", error);
    return NextResponse.json({ error: "Upload a valid image file." }, { status: 400 });
  }

  const asset = formData.get("asset");
  const file = formData.get("file");
  if (!["logo", "banner", "favicon", "hero"].includes(String(asset)) || !(file instanceof File)) {
    return NextResponse.json({ error: "Choose a logo, favicon, homepage banner, or hero image." }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: "Image files must be between 1 byte and 10 MB." }, { status: 400 });
  }

  const signature = SIGNATURES[file.type as keyof typeof SIGNATURES];
  if (!signature) {
    return NextResponse.json({ error: "Use a JPEG, PNG, WebP, or ICO image." }, { status: 415 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!signature.matches(bytes)) {
    return NextResponse.json({ error: "The image content does not match its file type." }, { status: 415 });
  }

  const path = `brand/${asset}.${signature.extension}`;
  const { error: uploadError } = await supabase.storage
    .from("eventify-site-assets")
    .upload(path, bytes, { contentType: file.type, cacheControl: "3600", upsert: true });

  if (uploadError) {
    console.error("Could not store an Eventify brand asset.", uploadError);
    return NextResponse.json({ error: "Could not upload the image. Confirm the organization identity migration has been applied." }, { status: 500 });
  }

  const { data } = supabase.storage.from("eventify-site-assets").getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl });
}
