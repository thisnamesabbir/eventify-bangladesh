import "server-only";
import { createClient } from "@/lib/supabase/server";

type AuthorizationResult =
  | { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; userId: string }
  | { ok: false; status: 401 | 403 | 500; message: string };

export async function authorizeApplicationInboxAdmin(): Promise<AuthorizationResult> {
  const supabase = await createClient();
  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (claimsError) {
    console.error("Could not verify the application inbox administrator session.", claimsError);
    return { ok: false, status: 500, message: "Could not verify your session." };
  }
  if (typeof userId !== "string") {
    return { ok: false, status: 401, message: "Sign in with a Super Admin account." };
  }
  const [{ data: profile, error: profileError }, { data: role, error: roleError }] = await Promise.all([
    supabase.from("profiles").select("account_status").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin").maybeSingle(),
  ]);
  if (profileError || roleError) {
    console.error("Could not verify application inbox permissions.", profileError ?? roleError);
    return { ok: false, status: 500, message: "Could not verify your permissions." };
  }
  if (profile?.account_status !== "active" || !role) {
    return { ok: false, status: 403, message: "Active Super Admin access is required." };
  }
  return { ok: true, supabase, userId };
}
