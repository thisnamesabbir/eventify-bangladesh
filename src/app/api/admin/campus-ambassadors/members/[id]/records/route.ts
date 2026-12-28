import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";

const recordSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("task"), title: z.string().trim().min(2).max(180), description: z.string().max(5000).default(""), due_date: z.union([z.iso.date(), z.literal("")]).default("") }).strict(),
  z.object({ kind: z.literal("activity"), activity_type: z.enum(["outreach", "event", "community", "task", "other"]), title: z.string().trim().min(2).max(180), details: z.string().max(5000).default(""), activity_date: z.iso.date() }).strict(),
  z.object({ kind: z.literal("achievement"), title: z.string().trim().min(2).max(180), description: z.string().max(3000).default(""), awarded_at: z.iso.date() }).strict(),
]);

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid ambassador identifier." }, { status: 400 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Submit a valid ambassador record." }, { status: 400 }); }
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid ambassador record." }, { status: 400 });

  const { supabase, userId } = authorization;
  const { data: ambassador, error: ambassadorError } = await supabase.from("campus_ambassadors")
    .select("id").eq("id", id).maybeSingle();
  if (ambassadorError) return NextResponse.json({ error: "Could not load this ambassador." }, { status: 500 });
  if (!ambassador) return NextResponse.json({ error: "Ambassador not found." }, { status: 404 });

  let result;
  if (parsed.data.kind === "task") {
    result = await supabase.from("campus_ambassador_tasks").insert({
      ambassador_id: id,
      title: parsed.data.title,
      description: parsed.data.description,
      due_date: parsed.data.due_date || null,
      created_by: userId,
    }).select("id").single();
  } else if (parsed.data.kind === "activity") {
    result = await supabase.from("campus_ambassador_activities").insert({
      ambassador_id: id,
      actor_id: userId,
      activity_type: parsed.data.activity_type,
      title: parsed.data.title,
      details: parsed.data.details,
      activity_date: parsed.data.activity_date,
      recorded_by_admin: true,
    }).select("id").single();
  } else {
    result = await supabase.from("campus_ambassador_achievements").insert({
      ambassador_id: id,
      title: parsed.data.title,
      description: parsed.data.description,
      awarded_at: parsed.data.awarded_at,
      awarded_by: userId,
    }).select("id").single();
  }
  if (result.error) return NextResponse.json({ error: "Could not save this ambassador record." }, { status: 500 });
  return NextResponse.json({ record: result.data }, { status: 201 });
}