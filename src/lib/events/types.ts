export type EventCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
};

export type EventRecord = {
  id: string;
  slug: string;
  title: string;
  banner_image_url: string | null;
  description: string;
  category_id: string;
  event_type: "Online" | "Offline";
  venue: string | null;
  starts_at: string;
  ends_at: string;
  registration_deadline: string;
  max_participants: number;
  registration_count: number;
  entry_fee: number | null;
  prize_information: string;
  rules: string;
  organizer_id: string;
  community_id?: string | null;
  contact_information: string;
  status:
    | "Draft"
    | "Pending Approval"
    | "Approved"
    | "Rejected"
    | "Published"
    | "Ongoing"
    | "Completed"
    | "Cancelled";
  rejection_reason: string | null;
  created_at: string;
  is_featured?: boolean;
  registration_mode?: "individual" | "team";
  registration_review_required?: boolean;
  team_min_size?: number;
  team_max_size?: number;
  event_format?: string;
  objectives?: string;
  eligibility?: string;
  district?: string;
  institution?: string;
  gallery_urls?: string[];
  logo_url?: string | null;
  required_documents?: Array<{ key: string; label: string }>;
  organizer?: {
    full_name: string;
    username: string;
    avatar_url: string | null;
    institution: string | null;
  } | null;
  event_categories?: EventCategory | EventCategory[] | null;
};

export type EventActionState = {
  status: "idle" | "error";
  message: string;
  fieldErrors?: Record<string, string>;
};

export const initialEventActionState: EventActionState = {
  status: "idle",
  message: "",
};

export function formatEventDate(value: string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
    ...options,
  }).format(new Date(value));
}

export function getEventCategoryName(category: EventRecord["event_categories"]) {
  if (Array.isArray(category)) return category[0]?.name ?? null;
  return category?.name ?? null;
}

export function isEventRegistrationWindowOpen(deadline: string, startsAt: string) {
  const now = Date.now();
  return new Date(deadline).getTime() > now && new Date(startsAt).getTime() > now;
}
