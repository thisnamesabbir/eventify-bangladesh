"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getCurrentUser } from "@/lib/auth/current-user";
import { applicationSchema, opportunityAdminSchema } from "@/lib/opportunities/schemas";
import { opportunityDateTimeInputToIso } from "@/lib/opportunities/dates";
import { createClient } from "@/lib/supabase/server";

export type OpportunityApplicationState = {
  status: "idle" | "success" | "error";
  message: string;
};

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function refreshOpportunityPages() {
  updateTag("opportunities");
  updateTag("opportunity-categories");
  revalidatePath("/opportunities");
  revalidatePath("/admin/opportunities");
}

async function getActiveSuperAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in with a Super Admin account." } as const;
  const supabase = await createClient();
  const [{ data: profile, error: profileError }, { data: role, error: roleError }] = await Promise.all([
    supabase.from("profiles").select("account_status").eq("id", user.id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "super_admin").maybeSingle(),
  ]);
  if (profileError || roleError) {
    console.error("Could not verify opportunity administrator permissions.", profileError ?? roleError);
    return { error: "We could not verify your permissions. Try again." } as const;
  }
  if (profile?.account_status !== "active" || !role) return { error: "Active Super Admin access is required." } as const;
  return { user, supabase } as const;
}

export async function submitOpportunityApplication(
  _previousState: OpportunityApplicationState,
  formData: FormData,
): Promise<OpportunityApplicationState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sign in to submit an application." };

  const rawDocuments: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("document:") && typeof value === "string" && value.trim()) {
      rawDocuments[key.slice("document:".length)] = value.trim();
    }
  }
  const parsed = applicationSchema.safeParse({
    opportunityId: formText(formData, "opportunityId"),
    answers: formText(formData, "answers"),
    teamId: formText(formData, "teamId"),
    documentLinks: rawDocuments,
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Review your application and try again." };

  const supabase = await createClient();
  const { data: opportunity, error: opportunityError } = await supabase
    .from("opportunities")
    .select("application_method,participation_mode,required_documents")
    .eq("id", parsed.data.opportunityId)
    .eq("is_published", true)
    .eq("status", "published")
    .maybeSingle();
  if (opportunityError) {
    console.error("Could not validate an opportunity application.", opportunityError);
    return { status: "error", message: "We could not verify that opportunity. Please try again." };
  }
  if (!opportunity) return { status: "error", message: "This opportunity is no longer accepting applications." };
  if (opportunity.application_method !== "internal") {
    return { status: "error", message: "This opportunity accepts applications through its external application link." };
  }
  if (opportunity.participation_mode === "team" && !parsed.data.teamId) {
    return { status: "error", message: "Select a team to submit a team application." };
  }
  if (opportunity.participation_mode === "individual" && parsed.data.teamId) {
    return { status: "error", message: "This opportunity accepts individual applications only." };
  }
  const requiredDocuments = Array.isArray(opportunity.required_documents) ? opportunity.required_documents : [];
  for (const item of requiredDocuments) {
    if (typeof item === "string" && item.trim() && !parsed.data.documentLinks[item]) {
      return { status: "error", message: `Add a link for the required document: ${item}.` };
    }
  }

  const { error } = await supabase.from("opportunity_applications").insert({
    applicant_id: user.id,
    opportunity_id: parsed.data.opportunityId,
    team_id: parsed.data.teamId || null,
    answers: { response: parsed.data.answers },
    document_links: parsed.data.documentLinks,
  });
  if (error) {
    if (error.code === "23505") return { status: "error", message: "You have already applied to this opportunity." };
    if (error.code === "23514") return { status: "error", message: error.message };
    if (error.code === "42501") return { status: "error", message: "Your session or team permissions could not be verified." };
    console.error("Could not submit an opportunity application.", error);
    return { status: "error", message: "Your application could not be submitted. Please try again." };
  }
  revalidatePath("/opportunities/applications");
  return { status: "success", message: "Application submitted. You can follow its status from your applications page." };
}

export async function setOpportunityBookmark(opportunityId: string, saved: boolean) {
  const user = await getCurrentUser();
  if (!user) return { saved: false, error: "Sign in to save opportunities." };
  const supabase = await createClient();
  if (saved) {
    const { error } = await supabase.from("opportunity_bookmarks").insert({ user_id: user.id, opportunity_id: opportunityId });
    if (error) {
      if (error.code === "23505") return { saved: true };
      console.error("Could not save an opportunity bookmark.", error);
      return { saved: false, error: "This opportunity could not be saved right now." };
    }
  } else {
    const { error } = await supabase
      .from("opportunity_bookmarks")
      .delete()
      .eq("user_id", user.id)
      .eq("opportunity_id", opportunityId);
    if (error) {
      console.error("Could not remove an opportunity bookmark.", error);
      return { saved: true, error: "This saved opportunity could not be removed right now." };
    }
  }
  revalidatePath("/opportunities/applications");
  return { saved };
}

export async function saveOpportunityAdmin(formData: FormData) {
  const access = await getActiveSuperAdmin();
  if ("error" in access) return { error: access.error };
  const rawDocuments = formText(formData, "requiredDocuments").split("\n").map((value) => value.trim()).filter(Boolean);
  const deadlineInput = formText(formData, "deadline");
  let deadline = "";
  if (deadlineInput) {
    const isoDeadline = opportunityDateTimeInputToIso(deadlineInput);
    if (!isoDeadline) return { error: "Enter a valid Bangladesh-time application deadline." };
    deadline = isoDeadline;
  }
  const parsed = opportunityAdminSchema.safeParse({
    id: formText(formData, "id"),
    title: formText(formData, "title"),
    slug: formText(formData, "slug"),
    categoryId: formText(formData, "categoryId"),
    summary: formText(formData, "summary"),
    description: formText(formData, "description"),
    requirements: formText(formData, "requirements"),
    eligibility: formText(formData, "eligibility"),
    location: formText(formData, "location"),
    locationMode: formText(formData, "locationMode"),
    deadline,
    applicationMethod: formText(formData, "applicationMethod"),
    applicationUrl: formText(formData, "applicationUrl"),
    participationMode: formText(formData, "participationMode"),
    maxParticipants: formText(formData, "maxParticipants"),
    allowDuplicateApplications: formData.get("allowDuplicateApplications") === "on",
    applicationInstructions: formText(formData, "applicationInstructions"),
    requiredDocuments: rawDocuments,
    isPublished: formData.get("isPublished") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Review the opportunity fields." };
  if (parsed.data.applicationMethod === "external" && !parsed.data.applicationUrl) {
    return { error: "An external application URL is required." };
  }
  const slug = (parsed.data.slug || parsed.data.title)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  if (!slug) return { error: "A valid slug could not be generated from the title." };

  const values = {
    title: parsed.data.title,
    slug,
    category_id: parsed.data.categoryId || null,
    summary: parsed.data.summary,
    description: parsed.data.description,
    requirements: parsed.data.requirements,
    eligibility: parsed.data.eligibility,
    location: parsed.data.location,
    location_mode: parsed.data.locationMode,
    deadline: parsed.data.deadline || null,
    application_method: parsed.data.applicationMethod,
    application_url: parsed.data.applicationUrl || null,
    participation_mode: parsed.data.participationMode,
    max_participants: parsed.data.maxParticipants === "" ? null : Number(parsed.data.maxParticipants),
    allow_duplicate_applications: parsed.data.allowDuplicateApplications,
    application_instructions: parsed.data.applicationInstructions,
    required_documents: parsed.data.requiredDocuments,
    is_published: parsed.data.isPublished,
    status: parsed.data.isPublished ? "published" : "draft",
  };
  const query = parsed.data.id
    ? access.supabase.from("opportunities").update(values).eq("id", parsed.data.id).select("id").maybeSingle()
    : access.supabase.from("opportunities").insert({ ...values, created_by: access.user.id }).select("id").maybeSingle();
  const { data: savedOpportunity, error } = await query;
  if (error) {
    if (error.code === "23505") return { error: "That opportunity slug is already in use." };
    if (error.code === "23503") return { error: "The selected opportunity category is unavailable." };
    console.error("Could not save an opportunity from Super Admin.", error);
    return { error: "The opportunity could not be saved. Check the database migration and try again." };
  }
  if (!savedOpportunity) return { error: "The opportunity could not be found." };
  refreshOpportunityPages();
  return { success: "Opportunity saved." };
}

export async function setOpportunityPublication(opportunityId: string, published: boolean) {
  const access = await getActiveSuperAdmin();
  if ("error" in access) return { error: access.error };
  if (!/^[0-9a-f-]{36}$/i.test(opportunityId)) return { error: "The opportunity identifier is invalid." };
  const { data, error } = await access.supabase
    .from("opportunities")
    .update({ is_published: published, status: published ? "published" : "draft" })
    .eq("id", opportunityId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not update opportunity publication.", error);
    return { error: "The publication status could not be changed." };
  }
  if (!data) return { error: "The opportunity could not be found." };
  refreshOpportunityPages();
  return { success: published ? "Opportunity published." : "Opportunity unpublished." };
}

export async function deleteOpportunity(opportunityId: string) {
  const access = await getActiveSuperAdmin();
  if ("error" in access) return { error: access.error };
  if (!/^[0-9a-f-]{36}$/i.test(opportunityId)) return { error: "The opportunity identifier is invalid." };
  const { data, error } = await access.supabase.from("opportunities").delete().eq("id", opportunityId).select("id").maybeSingle();
  if (error) {
    console.error("Could not delete an opportunity.", error);
    return { error: "The opportunity could not be deleted." };
  }
  if (!data) return { error: "The opportunity could not be found." };
  refreshOpportunityPages();
  return { success: "Opportunity deleted." };
}

export async function reviewOpportunityApplication(formData: FormData) {
  const access = await getActiveSuperAdmin();
  if ("error" in access) return { error: access.error };
  const applicationId = formText(formData, "applicationId");
  const status = formText(formData, "status");
  const adminNotes = formText(formData, "adminNotes").trim().slice(0, 5000);
  if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !["pending", "reviewing", "accepted", "rejected"].includes(status)) {
    return { error: "The application review request is invalid." };
  }
  const { data, error } = await access.supabase
    .from("opportunity_applications")
    .update({ status, admin_notes: adminNotes, reviewed_by: access.user.id, reviewed_at: new Date().toISOString() })
    .eq("id", applicationId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not review an opportunity application.", error);
    return { error: "The application status could not be updated." };
  }
  if (!data) return { error: "The application could not be found." };
  revalidatePath("/admin/opportunities");
  revalidatePath("/opportunities/applications");
  return { success: "Application review saved." };
}
