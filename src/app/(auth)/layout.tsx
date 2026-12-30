import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/landing/brand";
import { connection } from "next/server";
import { getOrganizationIdentity } from "@/lib/organization/server";

async function AuthLayoutContent({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const identity = await getOrganizationIdentity();
  return (
    <main className="auth-winter grid min-h-screen lg:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.18fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#101b2a] p-10 text-white lg:flex xl:p-14">
        <div className="absolute inset-y-0 right-0 w-px bg-white/10" />
        <Brand inverse name={identity.name} logoUrl={identity.logoUrl} tagline={identity.tagline} />
        <div className="relative max-w-lg py-16">
          <p className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.2em] text-[#c7b9ff]"><span className="h-px w-7 bg-[#c7b9ff]" />Student innovation across Bangladesh</p>
          <p className="mt-6 font-serif text-5xl leading-[1.04] xl:text-6xl">Make space for what’s next.</p>
          <p className="mt-5 max-w-sm text-sm leading-7 text-slate-300">{identity.positioning}</p>
        </div>
        <p className="text-[9px] font-medium uppercase tracking-[0.18em] text-slate-500">{identity.tagline}</p>
      </aside>
      <div className="auth-panel m-3 flex min-h-[calc(100vh-24px)] flex-col px-5 py-6 sm:m-5 sm:px-8 lg:m-0 lg:min-h-screen lg:border-y-0 lg:border-r-0 lg:px-12">
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between">
          <div className="lg:hidden"><Brand name={identity.name} logoUrl={identity.logoUrl} tagline={identity.tagline} /></div>
          <span className="hidden text-[9px] font-semibold uppercase tracking-[0.17em] text-[var(--muted)] lg:block">Your next chapter starts here</span>
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] transition hover:text-[var(--foreground)]">
            <ArrowLeft size={14} /> <span className="hidden sm:inline">Back to {identity.name}</span><ArrowUpRight size={13} className="sm:hidden" />
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
        <footer className="mx-auto w-full max-w-3xl border-t pt-4 text-[10px] text-[var(--muted)]">
          <span>{identity.name} · {identity.tagline}</span>
        </footer>
      </div>
    </main>
  );
}

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<div className="min-h-screen animate-pulse bg-[var(--background)]" aria-label="Loading authentication" />}>
      <AuthLayoutContent>{children}</AuthLayoutContent>
    </Suspense>
  );
}