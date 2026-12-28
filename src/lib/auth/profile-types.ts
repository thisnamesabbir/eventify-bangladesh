export type ProfileRecord = {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  cover_image_url: string | null;
  bio: string;
  institution: string | null;
  skills: string[];
  interests: string[];
  location: string | null;
  department?: string | null;
  district?: string | null;
  gaming_interests?: string[];
  profile_visibility?: "public" | "private";
  created_at: string;
};