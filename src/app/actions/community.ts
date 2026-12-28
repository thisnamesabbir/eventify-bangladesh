"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { communityActivitySchema, communityAnnouncementSchema, communitySchema } from "@/lib/community/schemas";
import { createClient } from "@/lib/supabase/server";

export type CommunityFormState = {
  status: "idle" | "error";
  message: string;
  fieldErrors?: Record<string, string>;
};

function formString(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function validationState(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): CommunityFormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { status: "error", message: "Review the highlighted fields.", fieldErrors };
}

async function uploadCommunityImage(fileValue: FormDataEntryValue | null, userId: string, slug: string) {
  if (!(fileValue instanceof File) || fileValue.size === 0) return null;
  if (fileValue.size > 10 * 1024 * 1024) throw new Error("Community images must be 10 MB or smaller.");
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
  };
  const extension = extensions[fileValue.type];
  if (!extension) throw new Error("Choose a JPEG, PNG, WebP, or AVIF image.");
  const supabase = await createClient();
  const path = `${userId}/${slug}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("community-assets").upload(path, fileValue, {
    contentType: fileValue.type,
    upsert: false,
  });
  if (error) throw new Error(`Could not upload community image: ${error.message}`);
  const { data } = supabase.storage.from("community-assets").getPublicUrl(path);
  return { path, url: data.publicUrl };
}

async function cleanUploadedFiles(paths: string[]) {
  if (!paths.length) return;
  const supabase = await createClient();
  const { error } = await supabase.storage.from("community-assets").remove(paths);
  if (error) console.error("Could not clean up community image uploads after a failed save.", error);
}

export async function createCommunity(
  _previousState: CommunityFormState,
  formData: FormData,
): Promise<CommunityFormState> {
  const user = await requireUser();
  const parsed = communitySchema.safeParse({
    name: formString(formData, "name"),
    slug: formString(formData, "slug"),
    shortDescription: formString(formData, "shortDescription"),
    description: formString(formData, "description"),
    category: formString(formData, "category"),
    rules: formString(formData, "rules"),
    visibility: formString(formData, "visibility"),
    location: formString(formData, "location"),
    websiteUrl: formString(formData, "websiteUrl"),
    discordUrl: formString(formData, "discordUrl"),
  });
  if (!parsed.success) return validationState(parsed.error);

  const uploaded: string[] = [];
  let createdSlug = "";
  try {
    const logo = await uploadCommunityImage(formData.get("logo"), user.id, parsed.data.slug);
    if (logo) uploaded.push(logo.path);
    const cover = await uploadCommunityImage(formData.get("cover"), user.id, parsed.data.slug);
    if (cover) uploaded.push(cover.path);

    const supabase = await createClient();
    const { data: community, error } = await supabase.from("communities").insert({
      name: parsed.data.name,
      slug: parsed.data.slug,
      short_description: parsed.data.shortDescription,
      description: parsed.data.description,
      category: parsed.data.category,
      rules: parsed.data.rules,
      visibility: parsed.data.visibility,
      location: parsed.data.location || null,
      website_url: parsed.data.websiteUrl || null,
      discord_url: parsed.data.discordUrl || null,
      logo_url: logo?.url ?? null,
      cover_image_url: cover?.url ?? null,
      owner_id: user.id,
    }).select("id,slug").single();
    if (error || !community) {
      await cleanUploadedFiles(uploaded);
      if (error?.code === "23505") return { status: "error", message: "That community URL is already taken.", fieldErrors: { slug: "Choose a unique URL." } };
      return { status: "error", message: `Could not create the community: ${error?.message ?? "No community was returned."}` };
    }

    createdSlug = community.slug;
  } catch (error) {
    await cleanUploadedFiles(uploaded);
    return { status: "error", message: error instanceof Error ? error.message : "Could not create the community." };
  }
  revalidatePath("/community");
  revalidatePath("/community/my-communities");
  redirect(`/community/${createdSlug}`);
}

export async function joinCommunity(formData: FormData) {
  await requireUser();
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  if (!communityId || !slug) throw new Error("The community could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_community", {
    target_community_id: communityId,
    request_message: formString(formData, "message"),
  });
  if (error) throw new Error(`Could not join or request access: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  revalidatePath("/community/my-communities");
  redirect(`/community/${slug}`);
}

export async function leaveCommunity(formData: FormData) {
  await requireUser();
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  if (!communityId || !slug) throw new Error("The community could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("leave_community", { target_community_id: communityId });
  if (error) throw new Error(`Could not leave community: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  revalidatePath("/community/my-communities");
  redirect(`/community/${slug}`);
}

export async function reviewCommunityJoinRequest(formData: FormData) {
  await requireUser();
  const requestId = formString(formData, "requestId");
  const slug = formString(formData, "slug");
  const approve = formString(formData, "decision") === "approve";
  if (!requestId || !slug) throw new Error("The membership request could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_community_join_request", {
    target_request_id: requestId,
    approve,
  });
  if (error) throw new Error(`Could not review membership request: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function manageCommunityMember(formData: FormData) {
  await requireUser();
  const communityId = formString(formData, "communityId");
  const targetUserId = formString(formData, "userId");
  const slug = formString(formData, "slug");
  const role = formString(formData, "role");
  if (!communityId || !targetUserId || !slug || !role) throw new Error("The community member could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("manage_community_member", {
    target_community_id: communityId,
    target_user_id: targetUserId,
    requested_role: role,
  });
  if (error) throw new Error(`Could not update community membership: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function transferCommunityOwnership(formData: FormData) {
  await requireUser();
  const communityId = formString(formData, "communityId");
  const targetUserId = formString(formData, "userId");
  const slug = formString(formData, "slug");
  if (!communityId || !targetUserId || !slug) throw new Error("The new owner could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("transfer_community_ownership", {
    target_community_id: communityId,
    target_user_id: targetUserId,
  });
  if (error) throw new Error(`Could not transfer community ownership: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  revalidatePath("/community/my-communities");
  redirect(`/community/${slug}`);
}

export async function saveCommunityAnnouncement(formData: FormData) {
  const user = await requireUser();
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  const announcementId = formString(formData, "announcementId");
  const parsed = communityAnnouncementSchema.safeParse({
    title: formString(formData, "title"),
    body: formString(formData, "body"),
  });
  if (!communityId || !slug) throw new Error("The community could not be identified.");
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid announcement.");
  const supabase = await createClient();
  const result = announcementId
    ? await supabase.from("community_announcements").update({
      title: parsed.data.title,
      body: parsed.data.body,
      is_pinned: formString(formData, "isPinned") === "on",
    }).eq("community_id", communityId).eq("id", announcementId)
    : await supabase.from("community_announcements").insert({
      community_id: communityId,
      author_id: user.id,
      title: parsed.data.title,
      body: parsed.data.body,
      is_pinned: formString(formData, "isPinned") === "on",
    });
  if (result.error) throw new Error(`Could not save community announcement: ${result.error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function deleteCommunityAnnouncement(formData: FormData) {
  await requireUser();
  const id = formString(formData, "announcementId");
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  if (!id || !communityId || !slug) throw new Error("The announcement could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.from("community_announcements").delete().eq("id", id).eq("community_id", communityId);
  if (error) throw new Error(`Could not delete community announcement: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function createCommunityActivity(formData: FormData) {
  const user = await requireUser();
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  const localToIso = (value: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? `${value}:00+06:00`
    : value;
  const parsed = communityActivitySchema.safeParse({
    title: formString(formData, "title"),
    description: formString(formData, "description"),
    category: formString(formData, "category"),
    startsAt: localToIso(formString(formData, "startsAt")),
    endsAt: localToIso(formString(formData, "endsAt")),
    registrationInformation: formString(formData, "registrationInformation"),
  });
  if (!communityId || !slug) throw new Error("The community could not be identified.");
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid activity details.");
  const supabase = await createClient();
  const { error } = await supabase.from("community_activities").insert({
    community_id: communityId,
    organizer_id: user.id,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    starts_at: parsed.data.startsAt,
    ends_at: parsed.data.endsAt,
    registration_information: parsed.data.registrationInformation,
    status: "open",
  });
  if (error) throw new Error(`Could not create community activity: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function updateCommunityActivityStatus(formData: FormData) {
  await requireUser();
  const activityId = formString(formData, "activityId");
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  const status = formString(formData, "status");
  if (!activityId || !communityId || !slug) throw new Error("The activity could not be identified.");
  if (!["open", "in_progress", "completed", "cancelled"].includes(status)) throw new Error("The activity status is invalid.");
  const supabase = await createClient();
  const { error } = await supabase.from("community_activities").update({ status })
    .eq("id", activityId).eq("community_id", communityId);
  if (error) throw new Error(`Could not update community activity: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function joinCommunityActivity(formData: FormData) {
  await requireUser();
  const activityId = formString(formData, "activityId");
  const slug = formString(formData, "slug");
  if (!activityId || !slug) throw new Error("The activity could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_community_activity", { target_activity_id: activityId });
  if (error) throw new Error(`Could not register for activity: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function leaveCommunityActivity(formData: FormData) {
  const user = await requireUser();
  const activityId = formString(formData, "activityId");
  const slug = formString(formData, "slug");
  if (!activityId || !slug) throw new Error("The activity could not be identified.");
  const supabase = await createClient();
  const { error } = await supabase.from("community_activity_participants").delete()
    .eq("activity_id", activityId).eq("user_id", user.id);
  if (error) throw new Error(`Could not leave activity: ${error.message}`);
  revalidatePath(`/community/${slug}`);
  redirect(`/community/${slug}`);
}

export async function updateCommunitySettings(formData: FormData) {
  const user = await requireUser();
  const communityId = formString(formData, "communityId");
  const slug = formString(formData, "slug");
  if (!communityId || !slug) throw new Error("The community could not be identified.");
  const parsed = communitySchema.safeParse({
    name: formString(formData, "name"),
    slug: formString(formData, "slug"),
    shortDescription: formString(formData, "shortDescription"),
    description: formString(formData, "description"),
    category: formString(formData, "category"),
    rules: formString(formData, "rules"),
    visibility: formString(formData, "visibility"),
    location: formString(formData, "location"),
    websiteUrl: formString(formData, "websiteUrl"),
    discordUrl: formString(formData, "discordUrl"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid community settings.");
  const supabase = await createClient();
  const { data: current, error: currentError } = await supabase.from("communities")
    .select("slug,logo_url,cover_image_url").eq("id", communityId).single();
  if (currentError) throw new Error(`Could not load community settings: ${currentError.message}`);
  if (parsed.data.slug !== current.slug) throw new Error("Community URLs cannot be changed after creation.");
  const uploaded: string[] = [];
  try {
    const logo = await uploadCommunityImage(formData.get("logo"), user.id, parsed.data.slug);
    if (logo) uploaded.push(logo.path);
    const cover = await uploadCommunityImage(formData.get("cover"), user.id, parsed.data.slug);
    if (cover) uploaded.push(cover.path);
    const { error } = await supabase.from("communities").update({
      name: parsed.data.name,
      short_description: parsed.data.shortDescription,
      description: parsed.data.description,
      category: parsed.data.category,
      rules: parsed.data.rules,
      visibility: parsed.data.visibility,
      location: parsed.data.location || null,
      website_url: parsed.data.websiteUrl || null,
      discord_url: parsed.data.discordUrl || null,
      logo_url: logo?.url ?? current.logo_url,
      cover_image_url: cover?.url ?? current.cover_image_url,
    }).eq("id", communityId);
    if (error) {
      await cleanUploadedFiles(uploaded);
      throw new Error(`Could not update community settings: ${error.message}`);
    }
  } catch (error) {
    await cleanUploadedFiles(uploaded);
    throw error;
  }
  revalidatePath(`/community/${slug}`);
  revalidatePath("/community");
  redirect(`/community/${parsed.data.slug}`);
}
