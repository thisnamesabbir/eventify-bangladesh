import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/auth-page";
import { getOrganizationIdentity } from "@/lib/organization/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Create account" };

async function RegisterContent() {
  const [identity, supabase] = await Promise.all([
    getOrganizationIdentity(),
    createClient(),
  ]);
  const { error: schemaError } = await supabase.rpc("is_username_available", {
    candidate_username: "eventify_setup_check",
  });

  if (schemaError && (schemaError.code === "PGRST202" || /Could not find the function|schema cache/i.test(schemaError.message))) {
    return (
      <main className="mx-auto flex min-h-[70vh] w-full max-w-[620px] items-center px-4 py-12">
        <section role="alert" className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Backend setup required</p>
          <h1 className="mt-3 text-2xl font-semibold">Registration is not ready yet</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            The connected Supabase project is missing Eventify&apos;s database migrations. Registration cannot create real accounts until the schema is installed.
          </p>
          <div className="mt-5 rounded-lg border border-amber-400/30 bg-amber-400/10 p-4">
            <p className="text-xs font-semibold">What is missing</p>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
              Apply every SQL file in <code>supabase/migrations/</code> in filename order using the Supabase SQL Editor.
            </p>
          </div>
          <p className="mt-5 text-[11px] leading-5 text-[var(--muted)]">
            A publishable/anon key cannot apply database migrations. Use a trusted Supabase project owner and complete the migrations before enabling registration.
          </p>
        </section>
      </main>
    );
  }

  return <AuthPage route="register" organizationName={identity.name} />;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="h-[420px] w-full max-w-md animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading registration" />}>
      <RegisterContent />
    </Suspense>
  );
}