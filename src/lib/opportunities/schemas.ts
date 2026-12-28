import { z } from "zod";

export const applicationSchema = z.object({
  opportunityId: z.uuid(),
  answers: z.string().trim().min(10, "Please provide a little more detail.").max(10000),
  teamId: z.union([z.literal(""), z.uuid()]).optional(),
  documentLinks: z.record(z.string(), z.string().trim().max(2048)).default({}).refine(
    (documents) => Object.keys(documents).length <= 30,
    "You can submit up to 30 document links.",
  ),
}).superRefine((value, context) => {
  for (const [label, link] of Object.entries(value.documentLinks)) {
    try {
      const url = new URL(link);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("Unsupported protocol");
    } catch {
      context.addIssue({ code: "custom", path: ["documentLinks", label], message: `Enter a valid document URL for ${label}.` });
    }
  }
});

export const opportunityAdminSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]).optional(),
  title: z.string().trim().min(4).max(180),
  slug: z.string().trim().max(120),
  categoryId: z.union([z.literal(""), z.uuid()]),
  summary: z.string().trim().min(10).max(1200),
  description: z.string().max(20000),
  requirements: z.string().max(10000),
  eligibility: z.string().max(10000),
  location: z.string().max(180),
  locationMode: z.enum(["online", "offline", "hybrid", "unspecified"]),
  deadline: z.union([z.literal(""), z.iso.datetime()]),
  applicationMethod: z.enum(["internal", "external"]),
  applicationUrl: z.union([z.literal(""), z.url().max(2048)]),
  participationMode: z.enum(["individual", "team"]),
  maxParticipants: z.union([z.literal(""), z.coerce.number().int().min(1).max(100000)]),
  allowDuplicateApplications: z.boolean(),
  applicationInstructions: z.string().max(5000),
  requiredDocuments: z.array(z.string().trim().min(1).max(120)).max(30),
  isPublished: z.boolean(),
});
