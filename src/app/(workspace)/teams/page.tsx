import type { Metadata } from "next";
import { connection } from "next/server";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Teams",
  description: "Discover teams, build your roster, and find collaborators by skill.",
};


export default async function TeamsPage() {
  await connection();
  const user = await requireUser();
  return <TeamWorkspace key="discover" userId={user.id} />;
}
