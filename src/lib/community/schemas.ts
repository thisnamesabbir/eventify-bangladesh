import { z } from "zod";
import { COMMUNITY_ACTIVITY_CATEGORIES, COMMUNITY_CATEGORIES } from "@/lib/community/types";

const optionalHttpsUrl = z.string().trim().max(2048).refine(
  (value) => {
    if (!value) return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  },
  "Use a complete HTTPS link.",
);

export const communitySchema = z.object({
  name: z.string().trim().min(3).max(100),
  slug: z.string().trim().toLowerCase().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens."),
  shortDescription: z.string().trim().min(10).max(240),
  description: z.string().trim().min(20).max(8000),
  category: z.enum(COMMUNITY_CATEGORIES),
  rules: z.string().trim().max(6000),
  visibility: z.enum(["public", "private"]),
  location: z.string().trim().max(160),
  websiteUrl: optionalHttpsUrl,
  discordUrl: optionalHttpsUrl,
});

export const communityAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(5).max(5000),
});

export const communityActivitySchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(10).max(5000),
  category: z.enum(COMMUNITY_ACTIVITY_CATEGORIES),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  registrationInformation: z.string().trim().max(2000),
}).refine((value) => new Date(value.endsAt) > new Date(value.startsAt), {
  path: ["endsAt"],
  message: "The end time must be after the start time.",
});
