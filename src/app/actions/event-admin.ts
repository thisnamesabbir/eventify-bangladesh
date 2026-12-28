"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

const optionalUrl = z.string().trim().max(2048).refine(
  (value) => value === "" || z.url().safeParse(value).success,
  "Enter a valid URL.",
);

const eventSchema = z.object({
  title: z.string().trim().min(4).max(140),
  slug: z.string().trim().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).or(z.literal("")),
  categoryId: z.uuid(),
  description: z.string().trim().min(30).max(10000),
  objectives: z.string().max(5000),
  bannerUrl: optionalUrl,
  logoUrl: optionalUrl,
  meetingUrl: optionalUrl,
  galleryUrls: z.array(z.url().max(2048)).max(30),
  eventFormat: z.string().trim().max(80),
  eventType: z.enum(["Online", "Offline"]),
  venue: z.string().trim().max(240),
  district: z.string().trim().max(120),
  institution: z.string().trim().max(180),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  registrationDeadline: z.iso.datetime(),
  maxParticipants: z.number().int().min(1).max(100000),
  registrationMode: z.enum(["individual", "team"]),
  teamMinSize: z.number().int().min(1).max(100),
  teamMaxSize: z.number().int().min(1).max(100),
  registrationReviewRequired: z.boolean(),
  entryFee: z.number().min(0).nullable(),
  prizeInformation: z.string().max(4000),
  rules: z.string().max(6000),
  eligibility: z.string().max(5000),
  requiredDocuments: z.array(z.object({
    key: z.string().regex(/^[a-z][a-z0-9_-]{1,60}$/),
    label: z.string().trim().min(2).max(160),
  })).max(30),
  contactInformation: z.string().trim().min(3).max(500),
  organizerUserId: z.string().uuid().or(z.literal("")),
  registrationQuestions: z.array(z.object({
    field_key: z.string().regex(/^[a-z][a-z0-9_]{1,60}$/),
    label: z.string().trim().min(2).max(180),
    field_type: z.enum(["short_text", "paragraph", "select"]),
    is_required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  })).max(40),
});

function formString(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function parseJson<T>(value: string, schema: z.ZodType<T>, label: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value || "[]");
  } catch {
    throw new Error(`${label} must be valid JSON.`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new Error(`${label} is invalid: ${result.error.issues[0]?.message ?? "check the supplied values"}`);
  return result.data;
}

function eventValues(data: FormData) {
  const parseDate = (key: string) => {
    const raw = formString(data, key);
    const date = new Date(raw);
    if (!raw || Number.isNaN(date.getTime())) throw new Error(`A valid ${key} is required.`);
    return date.toISOString();
  };
  const parsed = eventSchema.safeParse({
    title: formString(data, "title"),
    slug: formString(data, "slug"),
    categoryId: formString(data, "categoryId"),
    description: formString(data, "description"),
    objectives: formString(data, "objectives"),
    bannerUrl: formString(data, "bannerUrl"),
    logoUrl: formString(data, "logoUrl"),
    meetingUrl: formString(data, "meetingUrl"),
    galleryUrls: parseJson(formString(data, "galleryUrls"), z.array(z.url().max(2048)).max(30), "Gallery URLs"),
    eventFormat: formString(data, "eventFormat"),
    eventType: formString(data, "eventType"),
    venue: formString(data, "venue"),
    district: formString(data, "district"),
    institution: formString(data, "institution"),
    startsAt: parseDate("startsAt"),
    endsAt: parseDate("endsAt"),
    registrationDeadline: parseDate("registrationDeadline"),
    maxParticipants: Number(formString(data, "maxParticipants")),
    registrationMode: formString(data, "registrationMode"),
    teamMinSize: Number(formString(data, "teamMinSize") || 1),
    teamMaxSize: Number(formString(data, "teamMaxSize") || 1),
    registrationReviewRequired: formString(data, "registrationReviewRequired") === "on",
    entryFee: formString(data, "entryFee") === "" ? null : Number(formString(data, "entryFee")),
    prizeInformation: formString(data, "prizeInformation"),
    rules: formString(data, "rules"),
    eligibility: formString(data, "eligibility"),
    requiredDocuments: parseJson(formString(data, "requiredDocuments"), z.array(z.object({
      key: z.string().regex(/^[a-z][a-z0-9_-]{1,60}$/),
      label: z.string().trim().min(2).max(160),
    })).max(30), "Required documents"),
    contactInformation: formString(data, "contactInformation"),
    organizerUserId: formString(data, "organizerUserId"),
    registrationQuestions: parseJson(formString(data, "registrationQuestions"), z.array(z.object({
      field_key: z.string().regex(/^[a-z][a-z0-9_]{1,60}$/),
      label: z.string().trim().min(2).max(180),
      field_type: z.enum(["short_text", "paragraph", "select"]),
      is_required: z.boolean(),
      options: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
    })).max(40), "Registration questions"),
  });
  if (!parsed.success) throw new Error(`Event validation failed: ${parsed.error.issues[0]?.message ?? "check the event details"}`);
  const value = parsed.data;
  if (new Date(value.endsAt) <= new Date(value.startsAt)) throw new Error("The event end must be after its start.");
  if (new Date(value.registrationDeadline) > new Date(value.startsAt)) throw new Error("The registration deadline must be before the event starts.");
  if (value.eventType === "Offline" && !value.venue) throw new Error("An offline event requires a venue.");
  if (value.registrationMode === "team" && value.teamMinSize > value.teamMaxSize) throw new Error("The minimum team size cannot exceed the maximum.");
  if (value.registrationMode === "individual" && (value.teamMinSize !== 1 || value.teamMaxSize !== 1)) {
    throw new Error("Individual events must use a team size of one.");
  }
  const slug = value.slug || value.title.toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
  if (!slug) throw new Error("A valid event slug could not be generated.");
  return {
    values: {
      slug,
      title: value.title,
      category_id: value.categoryId,
      description: value.description,
      objectives: value.objectives,
      banner_image_url: value.bannerUrl || null,
      logo_url: value.logoUrl || null,
      gallery_urls: value.galleryUrls,
      event_format: value.eventFormat,
      event_type: value.eventType,
      venue: value.eventType === "Offline" ? value.venue : null,
      district: value.district,
      institution: value.institution,
      starts_at: value.startsAt,
      ends_at: value.endsAt,
      registration_deadline: value.registrationDeadline,
      max_participants: value.maxParticipants,
      registration_mode: value.registrationMode,
      team_min_size: value.registrationMode === "team" ? value.teamMinSize : 1,
      team_max_size: value.registrationMode === "team" ? value.teamMaxSize : 1,
      registration_review_required: value.registrationReviewRequired,
      entry_fee: value.entryFee,
      prize_information: value.prizeInformation,
      rules: value.rules,
      eligibility: value.eligibility,
      required_documents: value.requiredDocuments,
      contact_information: value.contactInformation,
    },
    meetingUrl: value.meetingUrl || null,
    organizerUserId: value.organizerUserId,
    registrationQuestions: value.registrationQuestions,
  };
}

function revalidateEventPages(slug?: string) {
  revalidatePath("/admin/events");
  revalidatePath("/admin?section=events");
  revalidatePath("/events");
  revalidatePath("/events/manage");
  revalidatePath("/events/registrations");
  if (slug) revalidatePath(`/events/${slug}`);
}

export async function createOfficialEvent(data: FormData) {
  const admin = await requireSuperAdmin();
  const { values, meetingUrl, organizerUserId, registrationQuestions } = eventValues(data);
  const supabase = await createClient();
  const reviewedAt = new Date().toISOString();
  const { data: event, error } = await supabase.from("events").insert({
    ...values,
    community_id: null,
    organizer_id: admin.id,
    status: "Approved",
    reviewed_by: admin.id,
    reviewed_at: reviewedAt,
    published_at: null,
  }).select("id,slug").single();
  if (error) throw new Error(`Could not create event: ${error.message}`);
  const { error: meetingError } = await supabase.from("event_private_details")
    .update({ online_meeting_url: meetingUrl })
    .eq("event_id", event.id);
  if (meetingError) throw new Error(`The draft was created, but its private meeting link could not be saved: ${meetingError.message}`);

  if (organizerUserId && organizerUserId !== admin.id) {
    const { error: organizerError } = await supabase.from("event_organizers").insert({
      event_id: event.id,
      user_id: organizerUserId,
      organizer_role: "manager",
    });
    if (organizerError) throw new Error(`The event was created as a draft, but the organizer assignment failed: ${organizerError.message}`);
  }
  if (registrationQuestions.length) {
    const { error: questionsError } = await supabase.from("event_registration_fields").insert(
      registrationQuestions.map((question, position) => ({
        event_id: event.id,
        ...question,
        is_published: true,
        position,
      })),
    );
    if (questionsError) throw new Error(`The draft was created, but registration questions could not be saved: ${questionsError.message}`);
  }
  const { error: publishError } = await supabase.from("events")
    .update({ status: "Published", published_at: new Date().toISOString() })
    .eq("id", event.id)
    .is("community_id", null);
  if (publishError) throw new Error(`The event was created, but it could not be published: ${publishError.message}`);
  revalidateEventPages(event.slug);
  redirect(`/admin/events?event=${event.id}`);
}

export async function updateOfficialEvent(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  if (!eventId) throw new Error("Choose an event to update.");
  const { values, meetingUrl, registrationQuestions } = eventValues(data);
  const supabase = await createClient();
  const { data: event, error } = await supabase.from("events")
    .update(values)
    .eq("id", eventId)
    .is("community_id", null)
    .select("slug")
    .maybeSingle();
  if (error || !event) throw new Error(`Could not update event: ${error?.message ?? "event not found"}`);
  const { error: hideQuestionsError } = await supabase.from("event_registration_fields")
    .update({ is_published: false })
    .eq("event_id", eventId);
  if (hideQuestionsError) throw new Error(`Event changes were saved, but old registration questions could not be retired: ${hideQuestionsError.message}`);
  const { error: meetingError } = await supabase.from("event_private_details")
    .update({ online_meeting_url: meetingUrl })
    .eq("event_id", eventId);
  if (meetingError) throw new Error(`Event changes were saved, but its private meeting link could not be updated: ${meetingError.message}`);
  if (registrationQuestions.length) {
    const { error: questionsError } = await supabase.from("event_registration_fields").upsert(
      registrationQuestions.map((question, position) => ({
        event_id: eventId,
        ...question,
        is_published: true,
        position,
      })),
      { onConflict: "event_id,field_key" },
    );
    if (questionsError) throw new Error(`Event changes were saved, but registration questions could not be updated: ${questionsError.message}`);
  }
  revalidateEventPages(event.slug);
  redirect(`/admin/events?event=${eventId}`);
}

export async function deleteOfficialEvent(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  if (!eventId) throw new Error("Choose an event to delete.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_manage", {
    action_name: "delete_event",
    entity_name: "event",
    target_id: eventId,
    action_value: {},
  });
  if (error) throw new Error(`Could not delete event and its associated records: ${error.message}`);
  revalidateEventPages();
  redirect("/admin/events");
}

export async function setOfficialEventFeatured(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  if (!eventId) throw new Error("Choose an event to update.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_manage", {
    action_name: "feature_event",
    entity_name: "event",
    target_id: eventId,
    action_value: { featured: formString(data, "featured") === "true" },
  });
  if (error) throw new Error(`Could not update featured event status: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function setOfficialEventStatus(data: FormData) {
  const admin = await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const status = formString(data, "status");
  const allowed = ["Published", "Ongoing", "Completed", "Cancelled"];
  if (!eventId || !allowed.includes(status)) throw new Error("Choose a valid event status.");

  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase.from("events")
    .select("slug,status,community_id").eq("id", eventId).maybeSingle();
  if (eventError || !event) throw new Error(`Could not find event: ${eventError?.message ?? "not found"}`);
  if (event.community_id !== null) throw new Error("Only official Eventify events can use this status workflow.");
  if (status === "Published") {
    const publishedAt = new Date().toISOString();
    if (event.status !== "Approved" && event.status !== "Published") {
      const { error: prepareError } = await supabase.from("events").update({
        status: "Approved",
        reviewed_by: admin.id,
        reviewed_at: publishedAt,
        rejection_reason: null,
      }).eq("id", eventId).is("community_id", null);
      if (prepareError) throw new Error(`Could not prepare the event for publication: ${prepareError.message}`);
    }
    const { error: publishError } = await supabase.from("events").update({
      status: "Published",
      published_at: publishedAt,
      rejection_reason: null,
    }).eq("id", eventId).is("community_id", null);
    if (publishError) throw new Error(`Could not publish the event: ${publishError.message}`);
  } else {
    const { error } = await supabase.from("events").update({ status }).eq("id", eventId).is("community_id", null);
    if (error) throw new Error(`Could not update event status: ${error.message}`);
  }
  revalidateEventPages(event.slug);
  redirect(`/admin/events?event=${eventId}`);
}

export async function reviewOfficialRegistration(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const userId = formString(data, "userId");
  const status = formString(data, "status");
  if (!eventId || !userId || !["confirmed", "rejected", "waitlisted"].includes(status)) {
    throw new Error("This registration review request is invalid.");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_event_registration", {
    target_event_id: eventId,
    target_user_id: userId,
    next_status: status,
    reviewer_notes: formString(data, "reviewNotes").slice(0, 2000),
  });
  if (error) throw new Error(`Could not review registration: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function setOfficialEventAttendance(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const userId = formString(data, "userId");
  const attended = formString(data, "attended") === "true";
  if (!eventId || !userId) throw new Error("This attendance record is invalid.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_event_attendance", {
    target_event_id: eventId,
    target_user_id: userId,
    is_present: attended,
  });
  if (error) throw new Error(`Could not update attendance: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function assignEventOrganizer(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const userId = formString(data, "userId");
  if (!eventId || !z.string().uuid().safeParse(userId).success) throw new Error("Enter a valid organizer user ID.");
  const supabase = await createClient();
  const { error } = await supabase.from("event_organizers").upsert(
    { event_id: eventId, user_id: userId, organizer_role: formString(data, "role") === "owner" ? "owner" : "manager" },
    { onConflict: "event_id,user_id" },
  );
  if (error) throw new Error(`Could not assign organizer: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function addOfficialEventSchedule(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const title = formString(data, "title");
  const startsAt = new Date(formString(data, "startsAt"));
  const endsAt = new Date(formString(data, "endsAt"));
  if (!eventId || title.length < 2 || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw new Error("Enter a valid schedule item and time range.");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("event_schedule").insert({
    event_id: eventId,
    title,
    description: formString(data, "description"),
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    location: formString(data, "location"),
    position: Number(formString(data, "position") || 0),
  });
  if (error) throw new Error(`Could not add schedule item: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function deleteOfficialEventSchedule(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const scheduleId = formString(data, "scheduleId");
  if (!eventId || !scheduleId) throw new Error("Choose a schedule item to delete.");
  const supabase = await createClient();
  const { error } = await supabase.from("event_schedule").delete()
    .eq("event_id", eventId)
    .eq("id", scheduleId);
  if (error) throw new Error(`Could not delete the schedule item: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function addOfficialEventWinner(data: FormData) {
  await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const userId = formString(data, "userId");
  const teamId = formString(data, "teamId");
  const placement = formString(data, "placement");
  if (!eventId || (!userId && !teamId) || (userId && teamId) || !placement) {
    throw new Error("Select exactly one real participant or registered team and specify a placement.");
  }
  const supabase = await createClient();
  const verified = userId
    ? await supabase.from("event_registrations").select("user_id")
      .eq("event_id", eventId).eq("user_id", userId).eq("status", "confirmed").maybeSingle()
    : await supabase.from("event_registrations").select("user_id")
      .eq("event_id", eventId).eq("registration_team_id", teamId).eq("status", "confirmed").limit(1).maybeSingle();
  if (verified.error || !verified.data) throw new Error("Only a real, confirmed event participant or team can be recorded as a winner.");
  const { error } = await supabase.from("event_winners").insert({
    event_id: eventId,
    user_id: userId || null,
    team_id: teamId || null,
    placement,
    achievement: formString(data, "achievement"),
    is_published: formString(data, "publish") === "on",
  });
  if (error) throw new Error(`Could not record event result: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}

export async function issueEventCertificate(data: FormData) {
  const admin = await requireSuperAdmin();
  const eventId = formString(data, "eventId");
  const userId = formString(data, "userId");
  const certificateUrl = formString(data, "certificateUrl");
  if (!eventId || !z.string().uuid().safeParse(userId).success || !z.url().safeParse(certificateUrl).success) {
    throw new Error("Provide a valid participant ID and certificate URL.");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("event_certificates").upsert({
    event_id: eventId,
    user_id: userId,
    certificate_url: certificateUrl,
    issued_by: admin.id,
  }, { onConflict: "event_id,user_id" });
  if (error) throw new Error(`Could not issue certificate: ${error.message}`);
  revalidateEventPages();
  redirect(`/admin/events?event=${eventId}`);
}
