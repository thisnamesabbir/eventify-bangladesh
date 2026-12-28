import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { ProfileEditor } from "@/components/auth/profile-editor";
import { requireUser } from "@/lib/auth/current-user";
import type { ProfileRecord } from "@/lib/auth/profile-types";
import { createClient } from "@/lib/supabase/server";
import { resolveProfileMediaUrl } from "@/lib/profile-media/server";

export const metadata: Metadata = { title: "Your profile" };

async function ProfileContent() {
  await io();
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();

  if (error) {
    return <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-400/[0.07] p-4 text-sm text-rose-200">Your profile couldn’t be loaded. Please try again.</p>;
  }

  const profile: ProfileRecord = data
    ? (data as ProfileRecord)
    : {
        id: user.id,
        username: "",
        full_name: "",
        avatar_url: null,
        cover_image_url: null,
        bio: "",
        institution: null,
        skills: [],
        interests: [],
        location: null,
        profile_visibility: "public",
        created_at: "",
      };

  const [resolvedAvatarUrl, resolvedCoverUrl] = await Promise.all([
    resolveProfileMediaUrl(supabase, user.id, profile.id, profile.avatar_url, "avatar"),
    resolveProfileMediaUrl(supabase, user.id, profile.id, profile.cover_image_url, "cover"),
  ]);

  const resolvedProfile: ProfileRecord = {
    ...profile,
    avatar_url: resolvedAvatarUrl,
    cover_image_url: resolvedCoverUrl,
  };

  return (
    <section className="rise-in mx-auto w-full max-w-4xl">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">Your account</p>
      <h1 className="mt-2 text-3xl font-semibold">Your profile</h1>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Manage the details used for your account and event participation.</p>
      <div className="mt-7 rounded-xl border bg-[var(--surface)] p-5 sm:mt-9 sm:p-7">
        <div className="mb-6 grid gap-3 border-b pb-5 text-xs sm:grid-cols-2">
          <div>
            <p className="font-semibold text-[var(--muted)]">User ID</p>
            <code className="mt-1 block break-all text-[10px] text-[var(--foreground)]">{profile.id}</code>
          </div>
          <div>
            <p className="font-semibold text-[var(--muted)]">Created at</p>
            <p className="mt-1 text-[var(--foreground)]">{profile.created_at ? profile.created_at.slice(0, 10) : "Created when you save your profile"}</p>
          </div>
        </div>
        <ProfileEditor profile={resolvedProfile} />
      </div>
    </section>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="mx-auto h-[520px] w-full max-w-4xl animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading profile" />}>
      <ProfileContent />
    </Suspense>
  );
}