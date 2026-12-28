import { Suspense } from "react";
import { connection } from "next/server";
import { WorkspaceShell } from "@/components/workspace-shell";
import { requireUser } from "@/lib/auth/current-user";
import { getOrganizationIdentity } from "@/lib/organization/server";
import { createClient } from "@/lib/supabase/server";

async function ProtectedWorkspace({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const user = await requireUser();
  const [identity, supabase] = await Promise.all([getOrganizationIdentity(), createClient()]);
  const { data: eventAdminRole, error: eventAdminError } = await supabase.from("user_roles")
    .select("role").eq("user_id", user.id).in("role", ["admin", "super_admin"]).limit(1).maybeSingle();
  if (eventAdminError) throw new Error(`Could not verify event administrator permissions: ${eventAdminError.message}`);
  const { data: eventAssignment, error: eventAssignmentError } = await supabase.from("event_organizers")
    .select("event_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (eventAssignmentError) throw new Error(`Could not verify event organizer permissions: ${eventAssignmentError.message}`);
  const { data: linkedAccess } = await supabase.from("campus_ambassador_access")
    .select("ambassador_id").eq("user_id", user.id).maybeSingle();
  const { data: emailAccess } = !linkedAccess && user.email
    ? await supabase.from("campus_ambassador_access").select("ambassador_id").ilike("email", user.email).maybeSingle()
    : { data: null };
  const access = linkedAccess ?? emailAccess;
  const { data: activeAmbassador } = access
    ? await supabase.from("campus_ambassadors").select("id").eq("id", access.ambassador_id).maybeSingle()
    : { data: null };
  return <WorkspaceShell identity={identity} showAmbassadorDashboard={Boolean(activeAmbassador)} showEventManagement={Boolean(eventAdminRole || eventAssignment)}>{children}</WorkspaceShell>;
}

function WorkspaceLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading workspace" className="flex min-h-screen animate-pulse bg-[var(--background)]">
      <aside aria-hidden="true" className="hidden w-64 shrink-0 border-r border-white/[0.08] bg-[#101b2a] p-5 md:block">
        <div className="h-9 w-36 rounded bg-white/10" />
        <div className="mt-12 space-y-3">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-10 rounded bg-white/[0.06]" />)}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header aria-hidden="true" className="flex h-[66px] items-center justify-between border-b px-4 sm:px-7 lg:px-10">
          <div className="h-4 w-32 rounded bg-[var(--surface-raised)]" />
          <div className="size-9 rounded-full bg-[var(--surface-raised)]" />
        </header>
        <main aria-hidden="true" className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-7 lg:px-10">
          <div className="h-3 w-28 rounded bg-[var(--surface-raised)]" />
          <div className="mt-5 h-9 max-w-sm rounded bg-[var(--surface-raised)]" />
          <div className="mt-3 h-4 max-w-xl rounded bg-[var(--surface-raised)]" />
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((item) => <div key={item} className="h-44 rounded-xl border bg-[var(--surface)]" />)}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <ProtectedWorkspace>{children}</ProtectedWorkspace>
    </Suspense>
  );
}