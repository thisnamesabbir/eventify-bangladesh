"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ZodError } from "zod";
import {
  emailSchemaForRecovery,
  loginSchema,
  passwordSchema,
  profileSchema,
  registerSchema,
  type AuthFormState,
} from "@/lib/auth/schemas";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

function validationState(error: ZodError): AuthFormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  return { status: "error", message: "Check the highlighted fields.", fieldErrors };
}

function configError(): AuthFormState {
  return {
    status: "error",
    message: "Authentication is not configured yet. Add your Supabase URL and publishable key, then try again.",
  };
}

function authCallbackUrl(nextPath: "/events" | "/reset-password") {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const callback = new URL("/auth/callback", baseUrl);
  callback.searchParams.set("next", nextPath);
  return callback.toString();
}

export async function register(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = registerSchema.safeParse({
    fullName: formData.get("fullName"),
    username: formData.get("username"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    institution: formData.get("institution") ?? "",
    terms: formData.get("terms") === "on",
  });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const supabase = await createClient();
  const { data: isAvailable, error: usernameError } = await supabase.rpc("is_username_available", {
    candidate_username: parsed.data.username,
  });

  if (usernameError) {
    if (usernameError.code === "PGRST202" || /Could not find the function|schema cache/i.test(usernameError.message)) {
      return {
        status: "error",
        message: "Registration is unavailable because the Supabase database migrations have not been applied. Apply every SQL file in supabase/migrations/ in filename order using a trusted Supabase project owner account.",
      };
    }
    return { status: "error", message: `Username setup could not be checked: ${usernameError.message}` };
  }
  if (!isAvailable) {
    return { status: "error", message: "That username is already taken.", fieldErrors: { username: "Choose another username." } };
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: authCallbackUrl("/events"),
      data: {
        username: parsed.data.username,
        full_name: parsed.data.fullName,
        institution: parsed.data.institution || null,
        terms_accepted: true,
      },
    },
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("database error saving new user") || message.includes("terms acceptance") || message.includes("registration") && message.includes("disabled")) {
      return { status: "error", message: "Registration could not finish because the Supabase Auth profile trigger or platform settings migration is missing or invalid. Apply all database migrations in timestamp order." };
    }
    if (message.includes("already registered") || message.includes("already been registered") || message.includes("duplicate")) {
      return { status: "error", message: "An account already exists for this email.", fieldErrors: { email: "Use another email or sign in." } };
    }
    if (message.includes("password")) {
      return { status: "error", message: "The password was rejected. Use at least 10 characters with uppercase, lowercase, and a number." };
    }
    if (message.includes("email")) {
      return { status: "error", message: "The email address could not be accepted. Check it and try again.", fieldErrors: { email: "Enter a valid, deliverable email address." } };
    }
    return { status: "error", message: `Registration failed: ${error.message}` };
  }
  if (data.session) {
    if (!data.user) {
      await supabase.auth.signOut();
      return { status: "error", message: "Registration succeeded, but your account identity could not be confirmed." };
    }
    const { error: profileError } = await supabase
      .from("profiles")
      .upsert({
        id: data.user.id,
        username: parsed.data.username,
        full_name: parsed.data.fullName,
        institution: parsed.data.institution || null,
      }, { onConflict: "id" });
    if (profileError) {
      await supabase.auth.signOut();
      return { status: "error", message: "Registration succeeded, but your profile could not be created. Please sign in and try saving it again." };
    }
    redirect("/events");
  }

  return {
    status: "success",
    message: "Account created. Check your email for a verification link before signing in.",
    email: parsed.data.email,
  };
}

export async function signIn(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("email not confirmed")) {
      return { status: "error", message: "Please confirm your email before signing in. Use the verification email or resend it from registration." };
    }
    if (message.includes("invalid login credentials")) {
      return { status: "error", message: "Email or password is incorrect.", fieldErrors: { email: "Check your email.", password: "Check your password." } };
    }
    if (message.includes("database") || message.includes("profile")) {
      return { status: "error", message: "Sign-in could not load your account profile. Supabase database migrations may be missing or incomplete." };
    }
    return { status: "error", message: `Sign-in failed: ${error.message}` };
  }

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (typeof userId === "string") {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("account_status")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) {
      await supabase.auth.signOut();
      return { status: "error", message: "Sign-in could not verify your account profile. Please try again." };
    }
    if (!profile || profile.account_status !== "active") {
      await supabase.auth.signOut();
      redirect("/login?error=account_disabled");
    }
  }

  const requestedNext = formData.get("next");
  let destination = "/events";

  if (
    typeof requestedNext === "string" &&
    requestedNext.startsWith("/events/") &&
    !requestedNext.startsWith("//") &&
    !requestedNext.includes("\\")
  ) {
    try {
      const candidate = new URL(requestedNext, "https://eventify.invalid");
      if (candidate.origin === "https://eventify.invalid" && candidate.pathname.startsWith("/events/")) {
        destination = `${candidate.pathname}${candidate.search}${candidate.hash}`;
      }
    } catch {
      // Keep the safe default destination.
    }
  }

  redirect(destination);
}

export async function sendPasswordReset(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = emailSchemaForRecovery.safeParse({ email: formData.get("email") });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: authCallbackUrl("/reset-password"),
  });
  if (error) return { status: "error", message: "We couldn't send a reset email right now. Please try again." };

  return {
    status: "success",
    message: "If an account exists for that address, a password reset link will arrive shortly.",
  };
}

export async function resendVerification(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = emailSchemaForRecovery.safeParse({ email: formData.get("email") });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: authCallbackUrl("/events") },
  });
  if (error) return { status: "error", message: "We couldn't resend the verification email. Please try again." };

  return { status: "success", message: "If verification is still needed, a new link will arrive shortly." };
}

export async function updatePassword(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = passwordSchema.safeParse({ password: formData.get("password"), confirmPassword: formData.get("confirmPassword") });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const supabase = await createClient();
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Your reset link has expired. Request a new one and try again." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { status: "error", message: "We couldn't update your password. Request a new reset link and try again." };

  redirect("/events");
}

export async function signOut() {
  if (getSupabaseConfig()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}

export async function saveProfile(_previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = profileSchema.safeParse({
    username: formData.get("username"),
    fullName: formData.get("fullName"),
    profileVisibility: formData.get("profileVisibility") ?? "public",
    bio: formData.get("bio") ?? "",
    institution: formData.get("institution") ?? "",
    skills: formData.get("skills") ?? "",
    interests: formData.get("interests") ?? "",
    location: formData.get("location") ?? "",
    department: formData.get("department") ?? "",
    district: formData.get("district") ?? "",
    gamingInterests: formData.get("gamingInterests") ?? "",
  });
  if (!parsed.success) return validationState(parsed.error);
  if (!getSupabaseConfig()) return configError();

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const { data: currentProfile, error: profileError } = await supabase
    .from("profiles")
    .select("username,avatar_url,cover_image_url")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) return { status: "error", message: "We couldn't load your profile. Please try again." };

  if (currentProfile?.username !== parsed.data.username) {
    const { data: available, error } = await supabase.rpc("is_username_available", {
      candidate_username: parsed.data.username,
    });
    if (error) return { status: "error", message: "Username availability could not be checked. Please try again." };
    if (!available) return { status: "error", message: "That username is already taken.", fieldErrors: { username: "Choose another username." } };
  }

  const avatarFile = formData.get("avatarFile");
  const coverFile = formData.get("coverFile");
  const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  const mimeExtensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };

  const validateMedia = async (file: FormDataEntryValue | null, label: string) => {
    if (!(file instanceof File) || file.size === 0) return null;
    if (!allowedImageTypes.has(file.type)) throw new Error(`${label} must be a JPEG, PNG, WebP, or GIF image.`);
    if (file.size > 5 * 1024 * 1024) throw new Error(`${label} must be 5 MB or smaller.`);

    const bytes = new Uint8Array(await file.arrayBuffer());
    let detectedMime: string | null = null;
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) detectedMime = "image/jpeg";
    else if (bytes.length >= 8 && bytes[0] === 0x89 && String.fromCharCode(...bytes.slice(1, 4)) === "PNG") detectedMime = "image/png";
    else if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") detectedMime = "image/webp";
    else if (bytes.length >= 6 && (String.fromCharCode(...bytes.slice(0, 6)) === "GIF87a" || String.fromCharCode(...bytes.slice(0, 6)) === "GIF89a")) detectedMime = "image/gif";

    if (!detectedMime || detectedMime !== file.type) throw new Error(`${label} content does not match its declared image type.`);
    return file;
  };

  let avatarFileSafe: File | null;
  let coverFileSafe: File | null;
  try {
    avatarFileSafe = await validateMedia(avatarFile, "Profile image");
    coverFileSafe = await validateMedia(coverFile, "Cover image");
  } catch (mediaError) {
    return { status: "error", message: mediaError instanceof Error ? mediaError.message : "The selected image is invalid." };
  }

  let avatarUrl = currentProfile?.avatar_url ?? null;
  let coverUrl = currentProfile?.cover_image_url ?? null;
  const uploadedPaths: string[] = [];

  const uploadMedia = async (file: File, kind: "avatar" | "cover") => {
    const extension = mimeExtensions[file.type];
    if (!extension) throw new Error("Unsupported profile media type.");
    const path = `${user.id}/${kind}-${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from("profile-media").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) throw uploadError;
    uploadedPaths.push(path);
    return path;
  };

  const rollbackUploads = async () => {
    if (!uploadedPaths.length) return false;
    const { error: rollbackError } = await supabase.storage.from("profile-media").remove(uploadedPaths);
    if (rollbackError) {
      console.error("Profile media rollback cleanup failed", rollbackError);
      return false;
    }
    return true;
  };

  try {
    if (avatarFileSafe) avatarUrl = await uploadMedia(avatarFileSafe, "avatar");
    if (coverFileSafe) coverUrl = await uploadMedia(coverFileSafe, "cover");
  } catch (uploadError) {
    const rolledBack = await rollbackUploads();
    console.error("Profile media upload failed", uploadError);
    return {
      status: "error",
      message: rolledBack
        ? "Profile image or cover upload failed. Please try again."
        : "Profile image or cover upload failed and temporary upload cleanup was incomplete.",
    };
  }

  const profileChanges = {
    username: parsed.data.username,
    full_name: parsed.data.fullName,
    profile_visibility: parsed.data.profileVisibility,
    avatar_url: avatarUrl,
    cover_image_url: coverUrl,
    bio: parsed.data.bio,
    institution: parsed.data.institution || null,
    skills: parsed.data.skills,
    interests: parsed.data.interests,
    location: parsed.data.location || null,
    department: parsed.data.department || null,
    district: parsed.data.district || null,
    gaming_interests: parsed.data.gamingInterests,
  };

  const { error } = currentProfile
    ? await supabase.from("profiles").update(profileChanges).eq("id", user.id)
    : await supabase.from("profiles").insert({ id: user.id, ...profileChanges });

  if (error?.code === "23505") {
    const rolledBack = await rollbackUploads();
    return {
      status: "error",
      message: rolledBack
        ? "That username is already taken."
        : "That username is already taken, and temporary upload cleanup was incomplete.",
      fieldErrors: { username: "Choose another username." },
    };
  }
  if (error) {
    const rolledBack = await rollbackUploads();
    return {
      status: "error",
      message: rolledBack
        ? "We couldn't save your profile. Please try again."
        : "We couldn't save your profile, and temporary upload cleanup was incomplete.",
    };
  }

  const canonicalPathFor = (
    value: string | null | undefined,
    kind: "avatar" | "cover",
  ) => {
    if (!value || value.startsWith("http://") || value.startsWith("https://")) return null;
    if (!value.startsWith(`${user.id}/${kind}-`)) return null;
    if (!/^[-a-zA-Z0-9]+\/(avatar|cover)-[a-zA-Z0-9-]+\.[a-z0-9]+$/.test(value)) return null;
    return value;
  };

  const oldMediaPaths: string[] = [];
  if (avatarFileSafe) {
    const oldAvatarPath = canonicalPathFor(currentProfile?.avatar_url, "avatar");
    if (oldAvatarPath && !uploadedPaths.includes(oldAvatarPath)) oldMediaPaths.push(oldAvatarPath);
  }
  if (coverFileSafe) {
    const oldCoverPath = canonicalPathFor(currentProfile?.cover_image_url, "cover");
    if (oldCoverPath && !uploadedPaths.includes(oldCoverPath)) oldMediaPaths.push(oldCoverPath);
  }

  let cleanupWarning = false;
  if (oldMediaPaths.length) {
    const { error: cleanupError } = await supabase.storage.from("profile-media").remove(oldMediaPaths);
    if (cleanupError) {
      cleanupWarning = true;
      console.error("Old profile media cleanup failed", cleanupError);
    }
  }

  revalidatePath("/profile");
  return {
    status: "success",
    message: cleanupWarning
      ? "Your profile was updated, but old media cleanup could not be completed."
      : "Your profile has been updated.",
  };
}