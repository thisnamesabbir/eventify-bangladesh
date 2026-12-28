import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CommunityDashboard } from "@/components/community/community-workspace";
import { requireUser } from "@/lib/auth/current-user";
import { getCommunityBySlug, getCommunityChatChannels, getCommunityDashboardData, getCommunityMembership } from "@/lib/community/queries";

type Props = { params: Promise<{ slug: string }> };

export const metadata = { title: "Community" };

async function CommunityPageContent({ params }: Props) {
  await io();
  const [{ slug }, user] = await Promise.all([params, requireUser()]);
  const community = await getCommunityBySlug(slug);
  if (!community) notFound();
  const membership = await getCommunityMembership(community.id, user.id);
  const channels = membership.role
    ? await getCommunityChatChannels(community.id)
    : [];
  const canManage = membership.role === "owner" || membership.role === "admin";
  const data = await getCommunityDashboardData(community.id, canManage, user.id, Boolean(membership.role));
  return <section className="rise-in"><CommunityDashboard community={community} membership={membership} data={data} userId={user.id} channels={channels} /></section>;
}

export default function CommunityPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[40rem] w-full animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading community" />}>
      <CommunityPageContent params={params} />
    </Suspense>
  );
}
