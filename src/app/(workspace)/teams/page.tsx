import type { Metadata } from "next";
import { io } from "next/cache";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Teams",
  description: "Discover teams, build your roster, and find collaborators by skill.",
};

export const instant = false;

export default async function TeamsPage() {
  await io();
  const user = await requireUser();
  return <TeamWorkspace key="discover" userId={user.id} />;
}
