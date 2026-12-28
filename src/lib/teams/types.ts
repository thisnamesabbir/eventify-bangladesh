export type TeamCategory = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon_name?: string;
};

export type Team = {
  id: string;
  name: string;
  username: string;
  logo_path: string | null;
  banner_path: string | null;
  description: string;
  category_id: string;
  skills_required: string[];
  rules: string;
  purpose: string;
  custom_topic: string;
  focus_areas: string[];
  focus_description: string;
  website_url: string;
  social_links: Record<string, string>;
  preferred_experience: "beginner" | "intermediate" | "advanced" | "any";
  beginners_welcome: boolean;
  is_recruiting: boolean;
  joining_mode: "open" | "request" | "invite_only";
  visibility: "public" | "private";
  max_members: number;
  leader_id: string;
  created_at: string;
  updated_at: string;
  category?: TeamCategory;
  logo_url?: string;
  banner_url?: string;
  member_count?: number;
  my_role?: "leader" | "admin" | "member";
  has_other_team?: boolean;
  has_pending_request?: boolean;
};

export type TeamMember = {
  team_id: string;
  user_id: string;
  role: "leader" | "admin" | "member";
  joined_at: string;
  profile?: {
    id: string;
    username: string;
    full_name: string;
    avatar_url: string | null;
    skills?: string[];
  };
};

export type TeamJoinRequest = {
  id: string;
  team_id: string;
  user_id: string;
  status: "pending" | "accepted" | "rejected" | "cancelled";
  message: string;
  application_reason: string;
  applicant_skills: string[];
  experience_level: "beginner" | "intermediate" | "advanced" | "any";
  created_at: string;
  user?: TeamMember["profile"];
};

export type TeamInvitation = {
  id: string;
  team_id: string;
  invited_user_id: string;
  invited_by: string;
  status: "pending" | "accepted" | "rejected" | "cancelled" | "expired";
  created_at: string;
  expires_at: string;
  invitee?: Pick<NonNullable<TeamMember["profile"]>, "id" | "username" | "full_name">;
  team?: Pick<Team, "name" | "username" | "visibility">;
};

export type TeamMessage = {
  id: string;
  team_id: string;
  author_id: string;
  body: string;
  edited_at: string | null;
  created_at: string;
  author?: TeamMember["profile"];
};

export type TeamAnnouncement = {
  id: string;
  team_id: string;
  author_id: string;
  title: string;
  body: string;
  created_at: string;
  author?: TeamMember["profile"];
};

export type TeamActivity = {
  id: string;
  team_id: string;
  actor_id: string | null;
  activity_type: string;
  details: Record<string, unknown>;
  created_at: string;
  actor?: TeamMember["profile"];
};

export type TeamEvent = {
  id: string;
  slug: string;
  title: string;
  starts_at: string;
  status: string;
};
