import type { Metadata } from "next";
import { connection } from "next/server";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Create a Team",
  description: "Create a team and invite collaborators.",
};


export default async function CreateTeamPage() {
  await connection();
  const user = await requireUser();

  return (
    <TeamWorkspace
      key="create"
      userId={user.id}
      initialCreate
    />
  );
}
