export const SPONSORSHIP_TYPES = [
  "Event Sponsor",
  "Title Sponsor",
  "Gold Sponsor",
  "Silver Sponsor",
  "Technology Partner",
  "Gaming Partner",
  "Community Partner",
  "Education Partner",
  "Media Partner",
  "Strategic Partner",
  "In-kind Sponsor",
] as const;

export const SPONSORSHIP_STATUSES = [
  "new",
  "under_review",
  "shortlisted",
  "contacted",
  "negotiating",
  "approved",
  "rejected",
  "closed",
] as const;

export const SPONSORSHIP_STATUS_LABELS: Record<(typeof SPONSORSHIP_STATUSES)[number], string> = {
  new: "New",
  under_review: "Under Review",
  shortlisted: "Shortlisted",
  contacted: "Contacted",
  negotiating: "Negotiating",
  approved: "Approved",
  rejected: "Rejected",
  closed: "Closed",
};

export const SPONSORSHIP_INDUSTRIES = [
  "Technology & ICT",
  "Gaming & Esports",
  "Education",
  "Telecommunications",
  "Banking & Finance",
  "Consumer goods",
  "Media & Entertainment",
  "Manufacturing",
  "Healthcare",
  "Other",
] as const;

export type SponsorshipEmailTemplateKey =
  | "application_received"
  | "under_review"
  | "shortlisted"
  | "approved"
  | "rejected";
