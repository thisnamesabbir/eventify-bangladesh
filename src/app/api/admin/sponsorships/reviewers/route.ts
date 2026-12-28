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
  if (roleError) {
    console.error("Could not load sponsorship reviewer roles.", roleError);
    return NextResponse.json({ error: "Could not load available reviewers." }, { status: 500 });
  }
  const userIds = [...new Set((roleRows ?? []).map(({ user_id }) => user_id))];
  if (!userIds.length) return NextResponse.json({ reviewers: [] });

  const [{ data: profiles, error: profilesError }, { data: activeAccounts, error: accountsError }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, username").in("id", userIds),
    supabase.from("profiles").select("id").in("id", userIds).eq("account_status", "active"),
  ]);
  if (profilesError || accountsError) {
    console.error("Could not load active sponsorship reviewers.", profilesError ?? accountsError);
    return NextResponse.json({ error: "Could not load available reviewers." }, { status: 500 });
  }
  const activeIds = new Set((activeAccounts ?? []).map(({ id }) => id));
  const reviewers = (profiles ?? [])
    .filter((profile) => activeIds.has(profile.id))
    .map(({ id, full_name, username }) => ({ id, name: full_name, username }));
  return NextResponse.json({ reviewers });
}
