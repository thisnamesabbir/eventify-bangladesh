import type { Metadata } from "next";
import { connection } from "next/server";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "My Teams",
  description: "Manage your teams and team memberships.",
};


export default async function MyTeamsPage() {
  await connection();
  const user = await requireUser();
  return <TeamWorkspace key="mine" userId={user.id} initialTab="mine" />;
}
