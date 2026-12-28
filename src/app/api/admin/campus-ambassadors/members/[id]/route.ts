import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";

const updateSchema = z.object({
  status: z.enum(["active", "suspended", "paused", "alumni"]).optional(),
  institution: z.string().trim().min(2).max(180).optional(),
  assigned_region: z.string().trim().max(120).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid ambassador identifier." }, { status: 400 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Submit valid ambassador changes." }, { status: 400 }); }
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid ambassador changes." }, { status: 400 });

  const { supabase } = authorization;
  const { data: current, error: currentError } = await supabase.from("campus_ambassadors")
    .select("id,application_id").eq("id", id).maybeSingle();
  if (currentError) return NextResponse.json({ error: "Could not load this ambassador." }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Ambassador not found." }, { status: 404 });
  const { data: ambassador, error: updateError } = await supabase.from("campus_ambassadors")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id,user_id,full_name,institution,district,city,assigned_region,status")
    .single();
  if (updateError) return NextResponse.json({ error: "Could not save ambassador changes." }, { status: 500 });
  if (current.application_id && (parsed.data.institution !== undefined || parsed.data.assigned_region !== undefined)) {
    const applicationUpdate: Record<string, string> = {};
    if (parsed.data.institution !== undefined) applicationUpdate.assigned_institution = parsed.data.institution;
    if (parsed.data.assigned_region !== undefined) applicationUpdate.assigned_region = parsed.data.assigned_region;
    const { error: applicationError } = await supabase.from("campus_ambassador_applications")
      .update(applicationUpdate).eq("id", current.application_id);
    if (applicationError) return NextResponse.json({ ambassador, warning: "Ambassador saved, but the application assignment was not updated." });
  }
  return NextResponse.json({ ambassador });
}