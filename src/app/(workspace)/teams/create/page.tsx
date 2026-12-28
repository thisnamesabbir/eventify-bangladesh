import type { Metadata } from "next";
import { io } from "next/cache";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Create a Team",
  description: "Create a team and invite collaborators.",
};

export const instant = false;

export default async function CreateTeamPage() {
  await io();
  const user = await requireUser();

  return (
    <TeamWorkspace
      key="create"
      userId={user.id}
      initialCreate
    />
  );
}
