import type { Metadata } from "next";
import { io } from "next/cache";
import { TeamWorkspace } from "@/components/teams/team-workspace";
import { requireUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import type { Team, TeamMember } from "@/lib/teams/types";

type PageProps = {
  params: Promise<{ username: string }>;
};

export const metadata: Metadata = {
  title: "Team Profile",
  description: "Explore a team profile, membership, activity, and events on Eventify.",
};

export const instant = false;

export default async function TeamProfilePage({ params }: PageProps) {
  await io();
  const user = await requireUser();
  const { username } = await params;
  const supabase = await createClient();
  const { data: team, error: teamError } = await supabase.from("teams")
    .select("*,category:team_categories(id,name,slug)")
    .eq("username", username.toLowerCase())
    .maybeSingle();

  if (teamError) {
    console.error("[TeamProfilePage] Could not load team", { code: teamError.code });
    return (
      <TeamWorkspace
        key={username.toLowerCase()}
        userId={user.id}
        initialUsername={username}
        initialLoadError="We could not load this team right now. Refresh the page to retry."
      />
    );
  }

  let initialTeamRole: TeamMember["role"] | null = null;
  let initialLoadError: string | undefined;
  if (team) {
    const { data: membership, error: membershipError } = await supabase.from("team_members")
      .select("role")
      .eq("team_id", team.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (membershipError) {
      console.error("[TeamProfilePage] Could not load team membership", { code: membershipError.code });
      initialLoadError = "Team details loaded, but membership controls could not be verified. Refresh the page to retry.";
    } else {
      initialTeamRole = membership?.role === "leader" || membership?.role === "admin" || membership?.role === "member"
        ? membership.role
        : null;
    }
  }

  return (
    <TeamWorkspace
      userId={user.id}
      initialUsername={username}
      initialTeam={team as unknown as Team | null}
      initialTeamRole={initialTeamRole}
      initialLoadError={initialLoadError}
    />
  );
}
