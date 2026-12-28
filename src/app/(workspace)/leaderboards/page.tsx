import type { Metadata } from "next";
import { LeaderboardWorkspace } from "@/components/discovery/leaderboard-workspace";

export const metadata: Metadata = { title: "Leaderboards" };

export default function LeaderboardsPage() {
  return <LeaderboardWorkspace />;
}
