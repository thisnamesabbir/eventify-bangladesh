"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, requireSuperAdmin, requireUser } from "@/lib/auth/current-user";
import { isEventAdmin } from "@/lib/events/queries";
import { isCommunityAdminForEvent } from "@/lib/community/queries";
import { announcementSchema, dateTimeLocalToIso, eventSchema } from "@/lib/events/schemas";
import type { EventActionState } from "@/lib/events/types";
import { createClient } from "@/lib/supabase/server";

function formString(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function formEventValues(data: FormData) {
  return {
    title: formString(data, "title"),
    slug: formString(data, "slug"),
    bannerImageUrl: formString(data, "bannerImageUrl"),
    description: formString(data, "description"),
    categoryId: formString(data, "categoryId"),
    eventType: formString(data, "eventType"),
    venue: formString(data, "venue"),
    meetingUrl: formString(data, "meetingUrl"),
    startsAt: formString(data, "startsAt"),
    endsAt: formString(data, "endsAt"),
    registrationDeadline: formString(data, "registrationDeadline"),
    maxParticipants: formString(data, "maxParticipants"),
    entryFee: formString(data, "entryFee"),
    prizeInformation: formString(data, "prizeInformation"),
    rules: formString(data, "rules"),
    contactInformation: formString(data, "contactInformation"),
  };
}

function validationState(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): EventActionState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  return { status: "error", message: "Review the highlighted fields.", fieldErrors };
}

function databaseMessage(message: string, code?: string) {
  if (code === "23505") return "That event slug is already in use. Choose a different slug.";
  if (code === "23503") return "The selected category or event is no longer available. Refresh and try again.";
  if (code === "42501") return "You do not have permission to perform this action.";
  return `The event could not be saved: ${message}`;
}

function eventValues(parsed: ReturnType<typeof eventSchema.parse>) {
  const generatedSlug = parsed.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  const slug = parsed.slug || generatedSlug || `event-${crypto.randomUUID().slice(0, 8)}`;

  return {
    slug,
    title: parsed.title,
    banner_image_url: parsed.bannerImageUrl || null,
    description: parsed.description,
    category_id: parsed.categoryId,
    event_type: parsed.eventType,
    venue: parsed.eventType === "Offline" ? parsed.venue : null,
    starts_at: dateTimeLocalToIso(parsed.startsAt),
    ends_at: dateTimeLocalToIso(parsed.endsAt),
    registration_deadline: dateTimeLocalToIso(parsed.registrationDeadline),
    max_participants: parsed.maxParticipants,
    entry_fee: parsed.entryFee ? Number(parsed.entryFee) : null,
    prize_information: parsed.prizeInformation,
    rules: parsed.rules,
    contact_information: parsed.contactInformation,
  };
}

export async function updateEvent(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await requireUser();
  const parsed = eventSchema.safeParse(formEventValues(formData));
  if (!parsed.success) return validationState(parsed.error);

  const eventId = formString(formData, "eventId");
  if (!eventId) return { status: "error", message: "The event could not be identified. Reopen it and try again." };

  const [adminRole, communityAdmin] = await Promise.all([
    isEventAdmin(user.id),
    isCommunityAdminForEvent(formString(formData, "eventId"), user.id),
  ]);
  if (!adminRole && !communityAdmin) return { status: "error", message: "You do not have permission to edit this event." };

  const supabase = await createClient();
  const { data: current, error: currentError } = await supabase
    .from("events")
    .select("status, organizer_id, rejection_reason, community_id")
    .eq("id", eventId)
    .maybeSingle();
  if (currentError || !current) return { status: "error", message: "This event could not be found." };

  if (current.community_id === null && !adminRole) {
    return { status: "error", message: "Only an active Super Admin can edit an official event." };
  }
  if (current.community_id !== null && !communityAdmin) {
    return { status: "error", message: "Only Community Owners and Administrators can edit community events." };
  }

  const update = {
    ...eventValues(parsed.data),
    status: adminRole || communityAdmin ? current.status : "Pending Approval",
    ...(adminRole || communityAdmin || current.status !== "Rejected" ? {} : { rejection_reason: null }),
  };
  const { error } = await supabase.from("events").update(update).eq("id", eventId);
  if (error) return { status: "error", message: databaseMessage(error.message, error.code) };

  const { data: savedPrivateDetails, error: privateDetailsError } = await supabase
    .from("event_private_details")
    .update({ online_meeting_url: parsed.data.meetingUrl || null })
    .eq("event_id", eventId)
    .select("event_id")
    .maybeSingle();
  if (privateDetailsError || !savedPrivateDetails) return { status: "error", message: "The event was updated, but its private meeting details could not be saved." };

  revalidatePath("/events");
  revalidatePath("/events/manage");
  redirect(`/events/${update.slug}`);
}

export async function deleteEvent(formData: FormData) {
  const user = await requireUser();

  const eventId = formString(formData, "eventId");
  if (!eventId) throw new Error("The event could not be identified.");

  const supabase = await createClient();
  const { data: event, error: eventLookupError } = await supabase
    .from("events")
    .select("community_id")
    .eq("id", eventId)
    .maybeSingle();
  if (eventLookupError || !event) throw new Error("The event could not be found.");

  const [adminRole, communityAdmin] = await Promise.all([
    isEventAdmin(user.id),
    isCommunityAdminForEvent(eventId, user.id),
  ]);
  if (event.community_id === null && !adminRole) {
    throw new Error("Only an active Super Admin can delete an official event.");
  }
  if (event.community_id !== null && !communityAdmin) {
    throw new Error("Only Community Owners and Administrators can delete a community event.");
  }

  const { error } = await supabase.from("events").delete().eq("id", eventId);
  if (error) throw new Error(databaseMessage(error.message, error.code));

  revalidatePath("/events");
  revalidatePath("/events/manage");
  revalidatePath("/events/saved");
  revalidatePath("/events/registrations");
  redirect("/events/manage");
}

export async function registerForEvent(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to register for this event." };
  const eventId = formString(formData, "eventId");
  if (!eventId) return { status: "error", message: "This event could not be identified." };

  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("registration_mode")
    .eq("id", eventId)
    .maybeSingle();
  if (eventError || !event) return { status: "error", message: "This event could not be found." };
  const { data: fields, error: fieldsError } = await supabase
    .from("event_registration_fields")
    .select("id")
    .eq("event_id", eventId)
    .eq("is_published", true);
  if (fieldsError) return { status: "error", message: "The event registration form could not be verified. Please try again." };

  const answers = (fields ?? []).map(({ id }) => ({
    field_id: id,
    answer: formString(formData, `field_${id}`),
  }));
  const result = event.registration_mode === "team"
    ? await supabase.rpc("register_event_team_with_answers", {
      target_event_id: eventId,
      team_name: formString(formData, "teamName"),
      form_answers: answers,
    })
    : await supabase.rpc("register_for_event_with_answers", {
      target_event_id: eventId,
      form_answers: answers,
    });
  const { data, error } = result;
  if (error) return { status: "error", message: error.message };

  revalidatePath("/events");
  revalidatePath(`/events/${formString(formData, "slug")}`);
  revalidatePath("/events/registrations");
  if (event.registration_mode === "team") {
    return {
      status: "idle",
      message: `Your team registration was submitted. Share this team ID with your teammates: ${String(data)}`,
    };
  }
  return {
    status: "idle",
    message: data === "pending" ? "Your application was submitted and is awaiting review." : "You’re registered. Your spot is confirmed.",
  };
}

export async function reviewCommunityEventRegistration(formData: FormData) {
  const user = await requireUser();
  const eventId = formString(formData, "eventId");
  const targetUserId = formString(formData, "userId");
  const status = formString(formData, "status");
  if (!eventId || !targetUserId || !["confirmed", "rejected", "waitlisted"].includes(status)) {
    throw new Error("This registration review request is invalid.");
  }
  if (!await isCommunityAdminForEvent(eventId, user.id)) {
    throw new Error("Only community owners and administrators can review community event registrations.");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_event_registration", {
    target_event_id: eventId,
    target_user_id: targetUserId,
    next_status: status,
    reviewer_notes: "",
  });
  if (error) throw new Error(`Could not review community event registration: ${error.message}`);

  const { data: event, error: eventError } = await supabase.from("events").select("slug").eq("id", eventId).single();
  if (eventError) throw new Error(`Could not reload the community event: ${eventError.message}`);
  revalidatePath(`/events/${event.slug}`);
  revalidatePath("/events/manage");
  redirect(`/events/${event.slug}`);
}

export async function joinEventTeam(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to join an event team." };
  const teamId = formString(formData, "teamId");
  const eventId = formString(formData, "eventId");
  if (!teamId || !eventId) return { status: "error", message: "Enter the team ID shared by its organizer." };
  const supabase = await createClient();
  const { data: fields, error: fieldsError } = await supabase.from("event_registration_fields")
    .select("id").eq("event_id", eventId).eq("is_published", true);
  if (fieldsError) return { status: "error", message: "The event registration form could not be verified." };
  const answers = (fields ?? []).map(({ id }) => ({
    field_id: id,
    answer: formString(formData, `field_${id}`),
  }));
  const { data, error } = await supabase.rpc("join_event_team_with_answers", {
    target_event_id: eventId,
    target_team_id: teamId,
    form_answers: answers,
  });
  if (error) return { status: "error", message: error.message };
  revalidatePath("/events");
  revalidatePath(`/events/${formString(formData, "slug")}`);
  revalidatePath("/events/registrations");
  return {
    status: "idle",
    message: data === "pending" ? "Your team application is awaiting review." : "You joined the team and your place is confirmed.",
  };
}

export async function submitEventRegistrationDocument(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in before uploading event documents." };
  const eventId = formString(formData, "eventId");
  const documentKey = formString(formData, "documentKey");
  const file = formData.get("file");
  if (!eventId || !documentKey || !(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Select a required document and a file to upload." };
  }
  if (file.size > 10 * 1024 * 1024) return { status: "error", message: "Documents must be 10 MB or smaller." };
  const extensionByType: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const extension = extensionByType[file.type];
  if (!extension) return { status: "error", message: "Upload a PDF, JPEG, PNG, or WebP document." };

  const supabase = await createClient();
  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("required_documents")
    .eq("id", eventId)
    .maybeSingle();
  if (eventError || !event) return { status: "error", message: "The event could not be verified." };
  const documents = Array.isArray(event.required_documents) ? event.required_documents : [];
  const isRequired = documents.some((document) =>
    typeof document === "object" && document !== null && "key" in document && document.key === documentKey,
  );
  if (!isRequired) return { status: "error", message: "That document is not required for this event." };

  const { data: registration, error: registrationError } = await supabase
    .from("event_registrations")
    .select("status")
    .eq("event_id", eventId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (registrationError || !registration || !["pending", "confirmed"].includes(registration.status)) {
    return { status: "error", message: "Submit an active registration before uploading event documents." };
  }

  const storagePath = `${eventId}/${user.id}/${documentKey}.${extension}`;
  const { error: storageError } = await supabase.storage
    .from("event-registration-documents")
    .upload(storagePath, file, { contentType: file.type, upsert: true });
  if (storageError) return { status: "error", message: `Could not upload the document: ${storageError.message}` };

  const { error: recordError } = await supabase.from("event_registration_documents").upsert({
    event_id: eventId,
    user_id: user.id,
    document_key: documentKey,
    storage_path: storagePath,
  }, { onConflict: "event_id,user_id,document_key" });
  if (recordError) return { status: "error", message: `The file uploaded but its document record could not be saved: ${recordError.message}` };
  revalidatePath(`/events/${formString(formData, "slug")}`);
  return { status: "idle", message: "Required event document uploaded securely." };
}

export async function cancelEventRegistration(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to manage your registration." };
  const eventId = formString(formData, "eventId");
  if (!eventId) return { status: "error", message: "This event could not be identified." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_event_registration", { target_event_id: eventId });
  if (error) return { status: "error", message: error.message };

  revalidatePath("/events");
  revalidatePath(`/events/${formString(formData, "slug")}`);
  revalidatePath("/events/registrations");
  return { status: "idle", message: "Your registration has been cancelled." };
}

export async function updateEventBookmark(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to save events." };
  const eventId = formString(formData, "eventId");
  const slug = formString(formData, "slug");
  const intent = formString(formData, "intent");
  if (!eventId || !["save", "remove"].includes(intent)) {
    return { status: "error", message: "This bookmark request is invalid." };
  }

  const supabase = await createClient();
  const result = intent === "save"
    ? await supabase.from("event_bookmarks").upsert(
      { event_id: eventId, user_id: user.id },
      { onConflict: "event_id,user_id", ignoreDuplicates: true },
    )
    : await supabase.from("event_bookmarks").delete().eq("event_id", eventId).eq("user_id", user.id);
  if (result.error) return { status: "error", message: "The event could not be saved right now. Try again." };

  revalidatePath("/events");
  revalidatePath(`/events/${slug}`);
  revalidatePath("/events/saved");
  return { status: "idle", message: intent === "save" ? "Event added to your saved list." : "Event removed from your saved list." };
}

export async function createAnnouncement(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const parsed = announcementSchema.safeParse({
    eventId: formString(formData, "eventId"),
    title: formString(formData, "title"),
    message: formString(formData, "message"),
  });
  if (!parsed.success) return validationState(parsed.error);

  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to post an announcement." };
  const supabase = await createClient();
  const { error } = await supabase.from("event_announcements").insert({
    event_id: parsed.data.eventId,
    author_id: user.id,
    title: parsed.data.title,
    message: parsed.data.message,
  });
  if (error) return { status: "error", message: databaseMessage(error.message, error.code) };

  revalidatePath("/events");
  revalidatePath(`/events/${formString(formData, "slug")}`);
  return { status: "idle", message: "Announcement posted." };
}

export async function reviewEvent(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await requireSuperAdmin();
  const eventId = formString(formData, "eventId");
  const status = formString(formData, "status");
  const rejectionReason = formString(formData, "rejectionReason").trim();
  if (!eventId || !["Approved", "Published", "Rejected"].includes(status)) {
    return { status: "error", message: "Choose an approval decision." };
  }
  if (status === "Rejected" && (rejectionReason.length < 5 || rejectionReason.length > 1000)) {
    return { status: "error", message: "Add a rejection reason between 5 and 1,000 characters." };
  }

  const supabase = await createClient();

  const requiredStatus = status === "Published" ? "Approved" : "Pending Approval";
  const { data: reviewedEvent, error } = await supabase
    .from("events")
    .update({
      status,
      rejection_reason: status === "Rejected" ? rejectionReason : null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      published_at: status === "Published" ? new Date().toISOString() : null,
    })
    .eq("id", eventId)
    .eq("status", requiredStatus)
    .is("community_id", null)
    .select("id")
    .maybeSingle();
  if (error) return { status: "error", message: databaseMessage(error.message, error.code) };
  if (!reviewedEvent) return { status: "error", message: "This event is no longer waiting for review." };

  revalidatePath("/events");
  revalidatePath("/events/manage");
  revalidatePath("/admin/events");
  const message = status === "Approved"
    ? "Event approved. Publish it when it is ready to go live."
    : status === "Published"
      ? "Approved event published."
      : "Event rejected with feedback.";
  return { status: "idle", message };
}

export async function updateOperationalEventStatus(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to manage this event." };
  const eventId = formString(formData, "eventId");
  const status = formString(formData, "status");
  if (!eventId || !["Ongoing", "Completed", "Cancelled"].includes(status)) {
    return { status: "error", message: "Choose a valid event status." };
  }

  const supabase = await createClient();
  const [adminRole, communityAdmin] = await Promise.all([
    isEventAdmin(user.id),
    isCommunityAdminForEvent(eventId, user.id),
  ]);

  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("status, slug, community_id")
    .eq("id", eventId)
    .maybeSingle();
  if (eventError || !event) return { status: "error", message: "This event could not be found." };
  if (event.community_id === null && !adminRole) {
    return { status: "error", message: "Only an active Super Admin can change an official event status." };
  }
  if (event.community_id !== null && !communityAdmin) {
    return { status: "error", message: "Only Community Owners and Administrators can change a community event status." };
  }

  if (communityAdmin && event.community_id !== null) {
    const allowed =
      (event.status === "Published" && ["Ongoing", "Completed", "Cancelled"].includes(status)) ||
      (event.status === "Ongoing" && ["Completed", "Cancelled"].includes(status));
    if (!allowed) return { status: "error", message: `An event cannot move from ${event.status} to ${status}.` };
  }

  const { data: updatedEvent, error } = await supabase
    .from("events")
    .update({ status })
    .eq("id", eventId)
    .select("id")
    .maybeSingle();
  if (error) return { status: "error", message: databaseMessage(error.message, error.code) };
  if (!updatedEvent) return { status: "error", message: "This event could not be updated." };

  revalidatePath("/events");
  revalidatePath("/events/manage");
  revalidatePath(`/events/${event.slug}`);
  return { status: "idle", message: `Event status updated to ${status}.` };
}
