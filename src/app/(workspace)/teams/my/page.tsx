import type { Metadata } from "next";
import { io } from "next/cache";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "My Teams",
  description: "Manage your teams and team memberships.",
};

export const instant = false;

export default async function MyTeamsPage() {
  await io();
  const user = await requireUser();
  return <TeamWorkspace key="mine" userId={user.id} initialTab="mine" />;
}
