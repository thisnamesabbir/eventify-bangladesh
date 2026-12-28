import { io } from "next/cache";
import Link from "next/link";
import { ArrowRight, Compass, UsersRound } from "lucide-react";
import { CommunityCard, CommunitySubnav } from "@/components/community/community-workspace";
import { getDiscoverableCommunities } from "@/lib/community/queries";

export const metadata = { title: "Community" };

export default async function CommunityHomePage() {
  await io();
  const { communities } = await getDiscoverableCommunities({ pageSize: 6 });
  return <section className="rise-in mx-auto w-full max-w-6xl">
    <div className="flex flex-col gap-5 rounded-2xl border bg-[var(--surface)] p-5 sm:flex-row sm:items-end sm:justify-between sm:p-8">
      <div className="max-w-2xl"><p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Build something together</p><h1 className="mt-2 font-serif text-3xl font-normal sm:text-4xl">Find your community.</h1><p className="mt-3 text-xs leading-5 text-[var(--muted)]">Join organized student groups, learn together, share official updates, and turn ideas into community events and projects.</p></div>
      <div className="flex flex-wrap gap-2"><Link href="/community/explore" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white"><Compass size={14} />Explore communities</Link><Link href="/community/create" className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 text-[10px] font-semibold hover:border-[var(--accent)]"><UsersRound size={14} />Create a community</Link></div>
    </div>
    <div className="mt-5"><CommunitySubnav current="explore" /></div>
    <div className="mt-7 flex items-end justify-between"><div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Public groups</p><h2 className="mt-1 text-lg font-semibold">Discover what students are building</h2></div><Link href="/community/explore" className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent)]">Browse all <ArrowRight size={13} /></Link></div>
    {communities.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{communities.map((community) => <CommunityCard key={community.id} community={community} />)}</div> : <div className="mt-4 rounded-xl border border-dashed p-10 text-center"><UsersRound size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 text-sm font-semibold">Be the first to start a community</h2><p className="mt-1 text-xs text-[var(--muted)]">Create a space for a topic, project, or learning group.</p><Link href="/community/create" className="mt-4 inline-flex min-h-9 items-center rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white">Create a community</Link></div>}
  </section>;
}
