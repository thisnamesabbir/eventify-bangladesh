import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { UsersRound } from "lucide-react";
import { CommunityCard, CommunitySubnav } from "@/components/community/community-workspace";
import { requireUser } from "@/lib/auth/current-user";
import { getMyCommunities } from "@/lib/community/queries";
import type { CommunityRecord } from "@/lib/community/types";

export const metadata = { title: "My communities" };

async function MyCommunitiesContent() {
  await io();
  const user = await requireUser();
  const communities = await getMyCommunities(user.id);
  return <section className="rise-in mx-auto w-full max-w-6xl">
    <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Your groups</p><h1 className="mt-2 font-serif text-3xl font-normal sm:text-4xl">My communities</h1><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Manage your memberships, contribute to projects, and keep up with official community events.</p>
    <div className="mt-5"><CommunitySubnav current="my-communities" /></div>
    {communities.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{communities.map((community) => <div key={community.id} className="relative"><CommunityCard community={community as CommunityRecord} /><span className="absolute right-3 top-3 rounded-full border bg-[var(--background)]/90 px-2.5 py-1 text-[8px] font-semibold capitalize">{community.role}</span></div>)}</div>
      : <div className="mt-5 rounded-xl border border-dashed p-10 text-center"><UsersRound size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 text-sm font-semibold">You have not joined any communities yet</h2><p className="mt-1 text-xs text-[var(--muted)]">Explore public groups or request access to a private community.</p><Link href="/community/explore" className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white">Explore communities</Link></div>}
  </section>;
}

export default function MyCommunitiesPage() {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[32rem] w-full max-w-6xl animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading your communities" />}>
      <MyCommunitiesContent />
    </Suspense>
  );
}
