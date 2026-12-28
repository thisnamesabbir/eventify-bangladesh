export const CAMPUS_AMBASSADOR_STATUSES = [
  "Submitted",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Selected",
  "Rejected",
  "Withdrawn",
] as const;

export type CampusAmbassadorStatus = (typeof CAMPUS_AMBASSADOR_STATUSES)[number];

export const CAMPUS_AMBASSADOR_STATUS_LABELS: Record<CampusAmbassadorStatus, string> = {
  Submitted: "Submitted",
  "Under Review": "Under Review",
  Shortlisted: "Shortlisted",
  Interview: "Interview",
  Selected: "Selected",
  Rejected: "Rejected",
  Withdrawn: "Withdrawn",
};