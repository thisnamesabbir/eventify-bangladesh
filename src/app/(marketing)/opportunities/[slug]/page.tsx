import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import { OpportunityApplicationForm } from "@/components/opportunities/application-form";
import { OpportunityBookmarkButton } from "@/components/opportunities/bookmark-button";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getOpportunityBookmarkIds, getPublishedOpportunity } from "@/lib/opportunities/queries";
import { formatOpportunityDate } from "@/lib/opportunities/dates";
import { createClient } from "@/lib/supabase/server";

type Props = PageProps<"/opportunities/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = await getPublishedOpportunity(slug);
  return item ? { title: item.title, description: item.summary } : { title: "Opportunity" };
}

async function ApplicantTeams(userId: string | null) {
  if (!userId) return [];
  const supabase = await createClient();
  const { data: memberships, error: membershipError } = await supabase
    .from("team_members")
    .select("team_id")
    .eq("user_id", userId)
    .in("role", ["leader", "admin"]);
  if (membershipError) {
    console.error("Could not load applicant-managed teams.", membershipError);
    return [];
  }
  const teamIds = [...new Set((memberships ?? []).map((membership) => membership.team_id))];
  if (!teamIds.length) return [];
  const { data: teams, error: teamsError } = await supabase.from("teams").select("id,name").in("id", teamIds).order("name");
  if (teamsError) {
    console.error("Could not load applicant-managed team names.", teamsError);
    return [];
  }
  return teams ?? [];
}

async function OpportunityDetails({ slug }: { slug: string }) {
  await io();
  const opportunity = await getPublishedOpportunity(slug);
  if (!opportunity) notFound();
  const categoryRelation = opportunity.opportunity_categories;
  const category = Array.isArray(categoryRelation) ? categoryRelation[0]?.name : categoryRelation?.name;
  const docs = Array.isArray(opportunity.required_documents)
    ? opportunity.required_documents.filter((value: unknown): value is string => typeof value === "string" && value.trim().length > 0)
    : [];
  const deadlineDate = opportunity.deadline ? new Date(opportunity.deadline) : null;
  const deadline = opportunity.deadline ? formatOpportunityDate(opportunity.deadline, true) : null;
  const user = await getCurrentUser();
  const [teams, savedState] = await Promise.all([
    opportunity.participation_mode === "team" ? ApplicantTeams(user?.id ?? null) : Promise.resolve([]),
    user ? getOpportunityBookmarkIds(user.id, [opportunity.id]) : Promise.resolve({ ids: new Set<string>(), error: null }),
  ]);
  const isClosed = Boolean(deadlineDate && deadlineDate <= new Date());

  return (
    <main className="mx-auto w-full max-w-[1000px] px-4 py-10 sm:px-7 sm:py-14 lg:px-10 lg:py-18">
      <Link href="/opportunities" className="inline-flex items-center gap-2 text-xs text-[var(--muted)] hover:text-[var(--accent)]"><ArrowLeft size={14} />All opportunities</Link>
      <article className="mt-7 border-y border-[var(--line)] py-7 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{category ?? opportunity.opportunity_type} · {opportunity.location_mode === "unspecified" ? "Format not specified" : opportunity.location_mode}</p>
          <OpportunityBookmarkButton opportunityId={opportunity.id} initialSaved={savedState.ids.has(opportunity.id)} />
        </div>
        {savedState.error && <p role="status" className="mt-3 text-xs text-rose-600">{savedState.error}</p>}
        <h1 className="mt-3 max-w-4xl font-serif text-4xl font-normal leading-tight sm:text-5xl">{opportunity.title}</h1>
        <p className="mt-5 max-w-3xl text-lg leading-8 text-[var(--muted)]">{opportunity.summary}</p>
        <div className="mt-6 flex flex-wrap gap-5 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-2"><CalendarDays size={14} />{deadline ? `Deadline ${deadline}` : "Deadline not provided"}</span>
          {opportunity.location && <span className="inline-flex items-center gap-2"><MapPin size={14} />{opportunity.location}</span>}
          {opportunity.max_participants && <span>{opportunity.max_participants} participant limit</span>}
          <span>{opportunity.participation_mode === "team" ? "Team registration" : "Individual registration"}</span>
        </div>
        {opportunity.description && <section className="mt-8 whitespace-pre-line text-sm leading-7">{opportunity.description}</section>}
        {opportunity.eligibility && <section className="mt-8 border-t border-[var(--line)] pt-6"><h2 className="font-serif text-2xl">Eligibility</h2><p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--muted)]">{opportunity.eligibility}</p></section>}
        {opportunity.requirements && <section className="mt-8 border-t border-[var(--line)] pt-6"><h2 className="font-serif text-2xl">Requirements</h2><p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--muted)]">{opportunity.requirements}</p></section>}
        {docs.length > 0 && <section className="mt-8 border-t border-[var(--line)] pt-6"><h2 className="font-serif text-2xl">Required documents</h2><ul className="mt-3 list-inside list-disc space-y-1 text-sm leading-6 text-[var(--muted)]">{docs.map((document: string) => <li key={document}>{document}</li>)}</ul></section>}
        {isClosed ? (
          <p className="mt-8 border border-[var(--line)] p-4 text-xs text-[var(--muted)]">The published application deadline has passed.</p>
        ) : opportunity.application_method === "external" && opportunity.application_url ? (
          <div className="mt-8">
            <a href={opportunity.application_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white">Continue to external application <ArrowUpRight size={14} /></a>
            <p className="mt-2 text-[10px] text-[var(--muted)]">External applications are completed with the organizer. Eventify cannot verify the external submission or status.</p>
          </div>
        ) : (
          <section className="mt-8 border-t border-[var(--line)] pt-6">
            <h2 className="font-serif text-2xl">Apply for this opportunity</h2>
            <OpportunityApplicationForm
              opportunityId={opportunity.id}
              participationMode={opportunity.participation_mode}
              requiredDocuments={docs}
              applicationInstructions={opportunity.application_instructions}
              teams={teams}
              signedIn={Boolean(user)}
            />
          </section>
        )}
      </article>
    </main>
  );
}

export default async function OpportunityDetailPage({ params }: Props) {
  const { slug } = await params;
  return <Suspense fallback={<main className="mx-auto min-h-[50vh] max-w-[1000px] animate-pulse px-4 py-14" aria-label="Loading opportunity" />}>
    <OpportunityDetails slug={slug} />
  </Suspense>;
}
