import { z } from "zod";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const httpUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!value) return true;
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, "Enter a valid http or https URL.");
const dateTimeLocal = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a valid date and time.");

export const eventSchema = z
  .object({
    title: z.string().trim().min(4, "Title must have at least 4 characters.").max(140),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(120)
      .refine((value) => !value || slugPattern.test(value), "Use lowercase letters, numbers, and hyphens for the slug."),
    bannerImageUrl: httpUrl,
    description: z.string().trim().min(30, "Description must have at least 30 characters.").max(10000),
    categoryId: z.string().uuid("Choose an event category."),
    eventType: z.enum(["Online", "Offline"]),
    venue: z.string().trim().max(240),
    meetingUrl: httpUrl,
    startsAt: dateTimeLocal,
    endsAt: dateTimeLocal,
    registrationDeadline: dateTimeLocal,
    maxParticipants: z.coerce.number().int().min(1).max(100000),
    entryFee: z.string().trim().refine((value) => value === "" || (/^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= 99999999), "Enter a non-negative fee with up to two decimals."),
    prizeInformation: z.string().trim().max(4000),
    rules: z.string().trim().max(6000),
    contactInformation: z.string().trim().min(3, "Add an organizer contact.").max(500),
  })
  .superRefine((value, context) => {
    const startsAt = new Date(value.startsAt);
    const endsAt = new Date(value.endsAt);
    const deadline = new Date(value.registrationDeadline);

    if ([startsAt, endsAt, deadline].some((date) => Number.isNaN(date.valueOf()))) {
      context.addIssue({ code: "custom", path: ["startsAt"], message: "Choose valid event dates." });
      return;
    }
    if (endsAt <= startsAt) {
      context.addIssue({ code: "custom", path: ["endsAt"], message: "The end must be after the start." });
    }
    if (deadline > startsAt) {
      context.addIssue({ code: "custom", path: ["registrationDeadline"], message: "The deadline cannot be after the event starts." });
    }
    if (value.eventType === "Offline" && !value.venue) {
      context.addIssue({ code: "custom", path: ["venue"], message: "Add the event venue." });
    }
    if (value.eventType === "Online" && !value.meetingUrl) {
      context.addIssue({ code: "custom", path: ["meetingUrl"], message: "Add the online meeting URL." });
    }
  });

export const announcementSchema = z.object({
  eventId: z.string().uuid(),
  title: z.string().trim().min(3).max(120),
  message: z.string().trim().min(5).max(3000),
});

export function dateInputValue(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function dateTimeLocalToIso(value: string) {
  const dateTimeLocal = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00` : value;
  return new Date(`${dateTimeLocal}+06:00`).toISOString();
}
