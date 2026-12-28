"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

export type CreateTeamActionState = {
  error: string | null;
  values?: Partial<Record<
    "team_name" | "team_username" | "category_id" | "description" | "skills_required" | "rules" | "visibility" | "max_members",
    string
  >>;
};

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string");
}

function failure(message: string, formData: FormData): CreateTeamActionState {
  return {
    error: message,
    values: {
      team_name: readText(formData, "team_name"),
      team_username: readText(formData, "team_username"),
      category_id: readText(formData, "category_id"),
      description: readText(formData, "description"),
      skills_required: readText(formData, "skills_required"),
      rules: readText(formData, "rules"),
      visibility: readText(formData, "visibility"),
      max_members: readText(formData, "max_members"),
    },
  };
}

function parseSkills(value: string) {
  return [...new Set(value.split(",").map((skill) => skill.trim()).filter(Boolean).map((skill) => skill.slice(0, 60)))];
}

function matchesCreateRequest(
  existingTeam: Record<string, unknown>,
  userId: string,
  request: {
    teamName: string;
    categoryId: string;
    description: string;
    skills: string[];
    rules: string;
    visibility: string;
    memberLimit: number;
  },
) {
  const storedSkills: unknown = existingTeam.skills_required;
  const existingSkills = isStringArray(storedSkills) ? [...storedSkills].sort() : null;
  const requestedSkills = [...request.skills].sort();
  return existingTeam.leader_id === userId
    && existingTeam.name === request.teamName
    && existingTeam.category_id === request.categoryId
    && existingTeam.description === request.description
    && existingTeam.rules === request.rules
    && existingTeam.visibility === request.visibility
    && existingTeam.max_members === request.memberLimit
    && existingSkills !== null
    && existingSkills.length === requestedSkills.length
    && existingSkills.every((skill, index) => skill === requestedSkills[index]);
}

export async function createTeamAction(
  _previousState: CreateTeamActionState,
  formData: FormData,
): Promise<CreateTeamActionState> {
  const user = await requireUser();
  const teamName = readText(formData, "team_name");
  const teamUsername = readText(formData, "team_username").toLowerCase();
  const categoryId = readText(formData, "category_id");
  const description = readText(formData, "description");
  const skillsText = readText(formData, "skills_required");
  if (skillsText.length > 2000) {
    return failure("Required skills must not exceed 2000 characters.", formData);
  }
  const skills = parseSkills(skillsText);
  const rules = readText(formData, "rules");
  const visibility = readText(formData, "visibility");
  const memberLimit = Number(readText(formData, "max_members"));

  if (teamName.length < 2 || teamName.length > 80) {
    return failure("Team name must contain 2 to 80 characters.", formData);
  }
  if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(teamUsername)) {
    return failure("Team username must be 3 to 30 lowercase letters, numbers, underscores, or hyphens.", formData);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(categoryId)) {
    return failure("Choose an available team category.", formData);
  }
  if (description.length < 10 || description.length > 3000) {
    return failure("Team description must contain 10 to 3000 characters.", formData);
  }
  if (skills.length > 30) {
    return failure("Add no more than 30 required skills.", formData);
  }
  if (rules.length > 6000) {
    return failure("Team rules cannot exceed 6000 characters.", formData);
  }
  if (visibility !== "public" && visibility !== "private") {
    return failure("Choose public or private visibility.", formData);
  }
  if (!Number.isInteger(memberLimit) || memberLimit < 2 || memberLimit > 100) {
    return failure("Maximum members must be between 2 and 100.", formData);
  }

  const supabase = await createClient();
  const { data: category, error: categoryError } = await supabase
    .from("team_categories")
    .select("id")
    .eq("id", categoryId)
    .eq("is_published", true)
    .maybeSingle();
  if (categoryError) {
    return failure("Could not verify the selected category. Please try again.", formData);
  }
  if (!category) {
    return failure("That team category is no longer available.", formData);
  }

  const { data: existingTeam, error: existingError } = await supabase
    .from("teams")
    .select("id,leader_id,name,category_id,description,skills_required,rules,visibility,max_members")
    .eq("username", teamUsername)
    .maybeSingle();
  if (existingError) {
    return failure("Could not check whether this team was already created. Please try again.", formData);
  }
  if (existingTeam) {
    if (matchesCreateRequest(existingTeam, user.id, {
      teamName,
      categoryId,
      description,
      skills,
      rules,
      visibility,
      memberLimit,
    })) {
      const { data: membership, error: membershipError } = await supabase.from("team_members")
        .select("role").eq("team_id", existingTeam.id).eq("user_id", user.id).maybeSingle();
      if (membershipError) {
        return failure("Your team already exists, but its leader access could not be verified.", formData);
      }
      if (membership?.role === "leader") redirect(`/teams/${teamUsername}`);
      return failure("Your team already exists, but your leader access is not ready yet. Please retry after the team access setup is checked.", formData);
    }
    return failure("That team username is already in use. Choose another username.", formData);
  }

  const { data: createdId, error } = await supabase.rpc("create_team", {
    team_name: teamName,
    team_username: teamUsername,
    team_category_id: categoryId,
    team_description: description,
    required_skills: skills,
    team_rules: rules,
    team_visibility: visibility,
    member_limit: memberLimit,
  });
  if (error) {
    if (error.code === "23505") {
      const { data: racedTeam, error: racedLookupError } = await supabase
        .from("teams")
        .select("id,leader_id,name,category_id,description,skills_required,rules,visibility,max_members")
        .eq("username", teamUsername)
        .maybeSingle();
      if (racedLookupError) {
        return failure("Could not verify whether the team was created. Retry with the same details.", formData);
      }
      if (racedTeam && matchesCreateRequest(racedTeam, user.id, {
        teamName,
        categoryId,
        description,
        skills,
        rules,
        visibility,
        memberLimit,
      })) {
        const { data: membership, error: membershipError } = await supabase.from("team_members")
          .select("role").eq("team_id", racedTeam.id).eq("user_id", user.id).maybeSingle();
        if (membershipError) {
          return failure("Your team already exists, but its leader access could not be verified.", formData);
        }
        if (membership?.role === "leader") redirect(`/teams/${teamUsername}`);
        return failure("Your team already exists, but your leader access is not ready yet. Please retry after the team access setup is checked.", formData);
      }
      return failure("That team username is already in use. Choose another username.", formData);
    }
    if (error.code === "23503") {
      return failure("That team category is no longer available. Refresh and choose another.", formData);
    }
    if (error.code === "42501" || error.code === "28000") {
      return failure("Your session cannot create a team. Sign in again and retry.", formData);
    }
    return failure("Team creation failed. Please review the details and try again.", formData);
  }
  if (
    typeof createdId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(createdId)
  ) {
    return failure("The team may have been created, but confirmation failed. Retry with the same details to recover it safely.", formData);
  }

  const [{ data: createdTeam, error: teamReadError }, { data: leaderMembership, error: membershipReadError }] = await Promise.all([
    supabase.from("teams").select("id,leader_id").eq("id", createdId).maybeSingle(),
    supabase.from("team_members").select("role").eq("team_id", createdId).eq("user_id", user.id).maybeSingle(),
  ]);
  if (teamReadError || membershipReadError) {
    return failure("The team was created, but its access could not be verified. Please retry after the team access setup is checked.", formData);
  }
  if (createdTeam?.leader_id !== user.id || leaderMembership?.role !== "leader") {
    return failure("The team was created, but your leader access is not ready yet. Please retry after the team access setup is checked.", formData);
  }

  redirect(`/teams/${teamUsername}`);
}
