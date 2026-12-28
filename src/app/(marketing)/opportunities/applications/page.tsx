import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { formatOpportunityDate } from "@/lib/opportunities/dates";

export const metadata: Metadata = {
  title: "My opportunities",
  description: "Track your opportunity applications and saved listings.",
};

async function ApplicantDashboard() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="mt-8 border-y border-[var(--line)] py-12 text-center">
        <h2 className="font-serif text-2xl">Sign in to see your opportunities</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Your saved opportunities and application status are private to your account.</p>
        <Link href="/login" className="mt-5 inline-flex min-h-10 items-center bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Sign in</Link>
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data: applications, error: applicationsError }, { data: bookmarks, error: bookmarksError }] = await Promise.all([
    supabase.from("opportunity_applications").select("id,opportunity_id,status,submitted_at,admin_notes").eq("applicant_id", user.id).order("submitted_at", { ascending: false }).limit(100),
    supabase.from("opportunity_bookmarks").select("opportunity_id,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
  ]);
  if (applicationsError || bookmarksError) {
    console.error("Could not load the applicant opportunity dashboard.", applicationsError ?? bookmarksError);
    return <p role="alert" className="mt-8 border border-rose-500/20 p-4 text-sm text-rose-700">We could not load your opportunity dashboard. Please try again later.</p>;
  }
  const ids = [...new Set([...(applications ?? []).map((item) => item.opportunity_id), ...(bookmarks ?? []).map((item) => item.opportunity_id)])];
  const { data: opportunities, error: opportunitiesError } = ids.length
    ? await supabase.from("opportunities").select("id,title,slug,summary,deadline,location,application_method").in("id", ids)
    : { data: [], error: null };
  if (opportunitiesError) {
    console.error("Could not load linked opportunity details.", opportunitiesError);
    return <p role="alert" className="mt-8 border border-rose-500/20 p-4 text-sm text-rose-700">We could not load opportunity details. Please try again later.</p>;
  }
  const byId = new Map((opportunities ?? []).map((item) => [item.id, item]));

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-2">
      <section>
        <h2 className="border-b border-[var(--line)] pb-3 font-serif text-2xl">My applications <span className="font-sans text-xs text-[var(--muted)]">({applications?.length ?? 0})</span></h2>
        {applications?.length ? <ul className="divide-y divide-[var(--line)]">
          {applications.map((application) => {
            const opportunity = byId.get(application.opportunity_id);
            return <li key={application.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  {opportunity ? <Link href={`/opportunities/${opportunity.slug}`} className="font-serif text-xl hover:text-[var(--accent)]">{opportunity.title}</Link> : <p className="font-serif text-xl">Opportunity no longer available</p>}
                  <p className="mt-1 text-[10px] text-[var(--muted)]">Submitted {formatOpportunityDate(application.submitted_at) ?? "date unavailable"}</p>
                </div>
                <span className="border border-[var(--line)] px-2.5 py-1 text-[10px] font-semibold capitalize">{application.status}</span>
              </div>
              {application.admin_notes && <p className="mt-3 whitespace-pre-line border-l-2 border-[var(--accent)] pl-3 text-xs leading-5 text-[var(--muted)]">Organizer feedback: {application.admin_notes}</p>}
            </li>;
          })}
        </ul> : <p className="py-8 text-sm text-[var(--muted)]">You have not submitted any applications yet.</p>}
      </section>
      <section>
        <h2 className="border-b border-[var(--line)] pb-3 font-serif text-2xl">Saved opportunities <span className="font-sans text-xs text-[var(--muted)]">({bookmarks?.length ?? 0})</span></h2>
        {bookmarks?.length ? <ul className="divide-y divide-[var(--line)]">
          {bookmarks.map((bookmark) => {
            const opportunity = byId.get(bookmark.opportunity_id);
            if (!opportunity) return null;
            return <li key={bookmark.opportunity_id} className="py-4">
              <Link href={`/opportunities/${opportunity.slug}`} className="font-serif text-xl hover:text-[var(--accent)]">{opportunity.title}</Link>
              <p className="mt-1 line-clamp-2 text-xs leading-5 text-[var(--muted)]">{opportunity.summary}</p>
              {opportunity.deadline && <p className="mt-2 text-[10px] text-[var(--muted)]">Deadline: {formatOpportunityDate(opportunity.deadline) ?? "date unavailable"}</p>}
            </li>;
          })}
        </ul> : <p className="py-8 text-sm text-[var(--muted)]">Save opportunities to keep them handy here.</p>}
      </section>
    </div>
  );
}

export default function MyOpportunitiesPage() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
      <header className="border-b border-[var(--line)] pb-6">
        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Your participation</p>
        <h1 className="mt-2 font-serif text-4xl font-normal sm:text-5xl">My opportunities</h1>
        <Link href="/opportunities" className="mt-3 inline-block text-xs font-semibold text-[var(--accent)] underline underline-offset-4">Explore opportunities</Link>
      </header>
      <Suspense fallback={<div className="mt-8 h-64 animate-pulse border-y border-[var(--line)]" aria-label="Loading applications" />}>
        <ApplicantDashboard />
      </Suspense>
    </main>
  );
}
