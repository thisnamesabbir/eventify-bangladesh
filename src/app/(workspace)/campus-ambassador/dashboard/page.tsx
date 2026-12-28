import type { Metadata } from "next";
import { CampusAmbassadorDashboard } from "@/components/campus-ambassador/member-dashboard";
import { getCurrentUser, requireUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Campus ambassador dashboard",
  description: "Your Eventify Campus Ambassador workspace.",
};

export default async function CampusAmbassadorDashboardPage() {
  await requireUser();
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: linkedAccess, error: linkedAccessError } = user
    ? await supabase.from("campus_ambassador_access").select("ambassador_id").eq("user_id", user.id).maybeSingle()
    : { data: null, error: null };
  const { data: emailAccess, error: emailAccessError } = !linkedAccess && user?.email
    ? await supabase.from("campus_ambassador_access").select("ambassador_id").ilike("email", user.email).maybeSingle()
    : { data: null, error: null };
  const access = linkedAccess ?? emailAccess;
  const { data: ambassador, error } = access
    ? await supabase.from("campus_ambassadors")
      .select("id,full_name,institution,district,city,assigned_region,status")
      .eq("id", access.ambassador_id).maybeSingle()
    : { data: null, error: linkedAccessError ?? emailAccessError };

  if (error) console.error("Could not load a campus ambassador profile.", error);
  if (!ambassador) return <section className="mx-auto w-full max-w-3xl border-y border-[var(--line)] py-16 text-center">
    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Campus network</p>
    <h1 className="mt-3 font-serif text-3xl">Ambassador access is not available</h1>
    <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[var(--muted)]">This signed-in email is not linked to a selected Eventify Campus Ambassador profile. Application submission alone does not grant dashboard access.</p>
  </section>;

  return <CampusAmbassadorDashboard ambassador={ambassador} userId={user?.id ?? ""} />;
}