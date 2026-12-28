export const COMMUNITY_CATEGORIES = [
  "Technology",
  "Programming",
  "AI & Machine Learning",
  "Cybersecurity",
  "Robotics",
  "Entrepreneurship",
  "Design",
  "Gaming",
  "Education",
  "Science",
  "Other",
] as const;

export const COMMUNITY_ACTIVITY_CATEGORIES = [
  "Coding challenge",
  "Hackathon",
  "Workshop",
  "Study group",
  "Team project",
  "Learning session",
  "Competition",
  "Community meetup",
  "Other",
] as const;

export type CommunityRole = "owner" | "admin" | "moderator" | "member";
export type CommunityRecord = {
  id: string;
  name: string;
  slug: string;
  short_description: string;
  description: string;
  logo_url: string | null;
  cover_image_url: string | null;
  category: (typeof COMMUNITY_CATEGORIES)[number];
  rules: string;
  visibility: "public" | "private";
  location: string | null;
  website_url: string | null;
  discord_url: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
  member_count?: number;
  upcoming_event_count?: number;
};
