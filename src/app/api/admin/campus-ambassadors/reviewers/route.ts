import { NextResponse } from "next/server";
import { authorizeSponsorshipAdmin } from "@/lib/sponsorship/admin";

export async function GET() {
  const authorization = await authorizeSponsorshipAdmin();
  if (!authorization.ok) return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  const { supabase } = authorization;
  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role", ["admin", "super_admin"]);
  if (roleError) return NextResponse.json({ error: "Could not load administrators." }, { status: 500 });
  const userIds = [...new Set((roleRows ?? []).map((row) => row.user_id))];
  if (!userIds.length) return NextResponse.json({ reviewers: [] });
  const [{ data: profiles, error: profileError }, { data: activeAccounts, error: accountError }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,username").in("id", userIds).order("full_name"),
    supabase.from("profiles").select("id").in("id", userIds).eq("account_status", "active"),
  ]);
  if (profileError || accountError) return NextResponse.json({ error: "Could not load active administrators." }, { status: 500 });
  const activeIds = new Set((activeAccounts ?? []).map((profile) => profile.id));
  return NextResponse.json({ reviewers: (profiles ?? []).filter((profile) => activeIds.has(profile.id)).map((profile) => ({
    id: profile.id,
    name: profile.full_name,
    username: profile.username,
  })) });
}