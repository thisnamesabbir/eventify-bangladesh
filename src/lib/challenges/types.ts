export const CHALLENGE_CATEGORIES = [
  "Gaming",
  "Esports",
  "Chess",
  "CTF",
  "Programming",
  "Hackathon",
  "Robotics",
  "ICT",
  "Quiz",
  "Other",
] as const;

export const CHALLENGE_TYPES = [
  "competition",
  "ctf",
  "chess",
  "programming",
  "hackathon",
  "quiz",
  "other",
] as const;

export type ChallengeCategory = (typeof CHALLENGE_CATEGORIES)[number];
export type ChallengeType = (typeof CHALLENGE_TYPES)[number];
export type ChallengeStatus = "draft" | "open" | "full" | "ongoing" | "completed" | "cancelled";
export type ChallengeFormat = "online" | "offline" | "hybrid";
export type ParticipationMode = "individual" | "team" | "either";

export type ChallengeGame = {
  id: string;
  name: string;
  is_custom: boolean;
};

export type ChallengeProfile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

export type ChallengeTeam = {
  id: string;
  name: string;
};

export type ChallengeOpponent = Pick<ChallengeProfile, "id" | "username" | "full_name">;

export type ChallengeRecord = {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  category: ChallengeCategory;
  challenge_type: ChallengeType;
  game_id: string | null;
  game_name: string | null;
  participation_mode: ParticipationMode;
  format: ChallengeFormat;
  starts_at: string;
  ends_at: string;
  registration_deadline: string;
  max_entries: number;
  entry_count: number;
  status: ChallengeStatus;
  effective_status: ChallengeStatus;
  cover_image_url: string | null;
  rules: string;
  requirements: string;
  prize_details: string;
  difficulty: string | null;
  external_url: string | null;
  team_size_min: number | null;
  team_size_max: number | null;
  tags: string[];
  ctf_category: string | null;
  ctf_instructions: string;
  ctf_max_attempts: number;
  chess_time_control: string | null;
  chess_format: "friendly" | "tournament" | null;
  target_opponent_id: string | null;
  created_at: string;
  updated_at: string;
  game?: ChallengeGame | null;
  creator?: ChallengeProfile | null;
  is_participant?: boolean;
};

export type ChallengeFilters = {
  search?: string;
  category?: string;
  format?: string;
  participation?: string;
  status?: string;
  game?: string;
  sort?: "newest" | "upcoming";
  page?: number;
  mine?: boolean;
};

export const POPULAR_GAMES = [
  "PUBG Mobile",
  "Free Fire",
  "Mobile Legends: Bang Bang",
  "Call of Duty: Mobile",
  "Valorant",
  "Counter-Strike 2",
  "Dota 2",
  "League of Legends",
  "Fortnite",
  "Minecraft",
  "Roblox",
  "eFootball",
  "EA SPORTS FC",
  "Rocket League",
  "Apex Legends",
  "Clash of Clans",
  "Clash Royale",
  "Brawl Stars",
  "Chess",
  "Among Us",
] as const;