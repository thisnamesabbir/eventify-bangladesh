import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { CommunityCard, CommunitySubnav } from "@/components/community/community-workspace";
import { getDiscoverableCommunities } from "@/lib/community/queries";
import { COMMUNITY_CATEGORIES } from "@/lib/community/types";

type Props = { searchParams: Promise<{ q?: string; category?: string; page?: string }> };

export const metadata = { title: "Explore communities" };

async function ExploreCommunitiesContent({ searchParams }: Props) {
  await io();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const category = COMMUNITY_CATEGORIES.find((item) => item === params.category) ?? "";
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const result = await getDiscoverableCommunities({ search: q, category, page });
  const pageCount = Math.ceil(result.totalCount / result.pageSize);
  const filterQuery = new URLSearchParams();
  if (q) filterQuery.set("q", q);
  if (category) filterQuery.set("category", category);
  if (page > Math.max(1, pageCount)) {
    filterQuery.set("page", String(Math.max(1, pageCount)));
    redirect(`/community/explore?${filterQuery.toString()}`);
  }
  return <section className="rise-in mx-auto w-full max-w-6xl">
    <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Community directory</p>
    <h1 className="mt-2 font-serif text-3xl font-normal sm:text-4xl">Explore communities</h1>
    <p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Browse public groups by topic, find upcoming events, and join communities you want to learn or build with.</p>
    <div className="mt-5"><CommunitySubnav current="explore" /></div>
    <form method="get" className="mt-5 grid gap-2 rounded-xl border bg-[var(--surface)] p-3 sm:grid-cols-[minmax(0,1fr)_220px_auto]">
      <label className="flex min-h-10 items-center gap-2 rounded-lg border bg-[var(--background)] px-3"><Search size={14} className="text-[var(--muted)]" /><input name="q" defaultValue={q} maxLength={80} placeholder="Search community names" className="min-w-0 flex-1 bg-transparent text-xs outline-none" /></label>
      <select name="category" defaultValue={category} aria-label="Filter by category" className="min-h-10 rounded-lg border bg-[var(--background)] px-3 text-xs"><option value="">All categories</option>{COMMUNITY_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
      <button className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-5 text-[10px] font-semibold text-white">Apply filters</button>
    </form>
    <p className="mt-4 text-[10px] text-[var(--muted)]">{result.totalCount} public communit{result.totalCount === 1 ? "y" : "ies"} found{q ? ` for “${q}”` : ""}</p>
    {result.communities.length ? <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{result.communities.map((community) => <CommunityCard key={community.id} community={community} />)}</div>
      : <div className="mt-3 rounded-xl border border-dashed p-10 text-center"><h2 className="text-sm font-semibold">No communities match those filters</h2><p className="mt-1 text-xs text-[var(--muted)]">Try another name or category, or create the first group in this topic.</p></div>}
    {pageCount > 1 && <nav aria-label="Community search pages" className="mt-6 flex items-center justify-between border-t pt-4 text-xs">
      {page > 1 ? <Link href={`/community/explore?${filterQuery.toString()}${filterQuery.size ? "&" : ""}page=${page - 1}`} className="font-semibold text-[var(--accent)]">Previous</Link> : <span />}
      <span className="text-[var(--muted)]">Page {page} of {pageCount}</span>
      {page < pageCount ? <Link href={`/community/explore?${filterQuery.toString()}${filterQuery.size ? "&" : ""}page=${page + 1}`} className="font-semibold text-[var(--accent)]">Next</Link> : <span />}
    </nav>}
  </section>;
}

export default function ExploreCommunitiesPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[40rem] w-full max-w-6xl animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading communities" />}>
      <ExploreCommunitiesContent searchParams={searchParams} />
    </Suspense>
  );
}
