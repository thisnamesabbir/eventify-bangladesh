"use client";

import { useActionState } from "react";
import { saveProfile } from "@/app/actions/auth";
import { initialAuthFormState, type AuthFormState } from "@/lib/auth/schemas";
import type { ProfileRecord } from "@/lib/auth/profile-types";

function ProfileInput({
  label,
  name,
  defaultValue,
  error,
  hint,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
}) {
  const id = `profile-${name}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold">{label}</label>
      <input
        id={id}
        name={name}
        defaultValue={defaultValue}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="h-11 w-full rounded-md border bg-[var(--background)] px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] focus:outline-none"
        {...props}
      />
      {hint && !error && <p id={`${id}-hint`} className="text-[10px] leading-4 text-[var(--muted)]">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-[11px] leading-4 text-rose-300">{error}</p>}
    </div>
  );
}

function ProfileNotice({ state }: { state: AuthFormState }) {
  if (!state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} aria-live="polite" className={`rounded-lg border px-3.5 py-3 text-xs leading-5 ${state.status === "error" ? "border-rose-400/25 bg-rose-400/[0.07] text-[var(--foreground)]" : "border-emerald-300/25 bg-emerald-300/[0.07] text-[var(--foreground)]"}`}>
      {state.message}
    </p>
  );
}

function errorFor(state: AuthFormState, name: string) {
  return state.fieldErrors?.[name];
}

export function ProfileEditor({ profile }: { profile: ProfileRecord }) {
  const [state, formAction, pending] = useActionState(saveProfile, initialAuthFormState);

  return (
    <form action={formAction} className="space-y-7">
      <section className="grid gap-4 sm:grid-cols-2">
        <ProfileInput label="Full name" name="fullName" defaultValue={profile.full_name} autoComplete="name" required maxLength={80} error={errorFor(state, "fullName")} />
        <ProfileInput label="Username" name="username" defaultValue={profile.username} autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" hint="3–24 letters, numbers, or underscores." error={errorFor(state, "username")} />
        <ProfileInput label="School, college, or university" name="institution" defaultValue={profile.institution ?? ""} autoComplete="organization" maxLength={160} error={errorFor(state, "institution")} />
        <ProfileInput label="Location" name="location" defaultValue={profile.location ?? ""} autoComplete="address-level2" maxLength={120} placeholder="Optional" error={errorFor(state, "location")} />
        <ProfileInput label="Department / study field" name="department" defaultValue={profile.department ?? ""} maxLength={160} placeholder="Computer Science" error={errorFor(state, "department")} />
        <ProfileInput label="District" name="district" defaultValue={profile.district ?? ""} maxLength={120} placeholder="Dhaka" error={errorFor(state, "district")} />
        <ProfileInput label="Upload profile picture" name="avatarFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hint="JPEG, PNG, WebP, or GIF · max 5 MB." />
        <ProfileInput label="Upload cover image" name="coverFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hint="JPEG, PNG, WebP, or GIF · max 5 MB." />
      </section>

      <section className="space-y-1.5">
        <label htmlFor="profile-visibility" className="block text-xs font-semibold">Profile visibility</label>
        <select
          id="profile-visibility"
          name="profileVisibility"
          defaultValue={profile.profile_visibility === "public" ? "public" : "private"}
          className="h-11 w-full rounded-md border bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]"
        >
          <option value="public">Public - visible to all members</option>
          <option value="private">Private - visible to me only</option>
        </select>
        <p className="text-[10px] leading-4 text-[var(--muted)]">Controls who can view your profile picture and cover image.</p>
      </section>

      <section className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="profile-bio" className="block text-xs font-semibold">Bio</label>
          <textarea id="profile-bio" name="bio" defaultValue={profile.bio} rows={4} maxLength={500} aria-invalid={Boolean(errorFor(state, "bio"))} className="w-full resize-y rounded-lg border bg-[var(--background)] px-3 py-2.5 text-sm leading-5 text-[var(--foreground)] placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] focus:outline-none" placeholder="A little about you…" />
          {errorFor(state, "bio") && <p className="text-[11px] text-rose-300">{errorFor(state, "bio")}</p>}
        </div>
        <ProfileInput label="Skills" name="skills" defaultValue={profile.skills.join(", ")} maxLength={1000} placeholder="Design, Python, public speaking" hint="Separate skills with commas, up to 20." error={errorFor(state, "skills")} />
        <ProfileInput label="Interests" name="interests" defaultValue={profile.interests.join(", ")} maxLength={1000} placeholder="Robotics, music, debate" hint="Separate interests with commas, up to 20." error={errorFor(state, "interests")} />
        <ProfileInput label="Gaming interests" name="gamingInterests" defaultValue={(profile.gaming_interests ?? []).join(", ")} maxLength={1000} placeholder="Esports, game development, FPS" hint="Separate gaming interests with commas." error={errorFor(state, "gamingInterests")} />
      </section>

      <ProfileNotice state={state} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <p className="text-[10px] text-[var(--muted)]">Your ID and account creation date can’t be changed.</p>
        <button type="submit" disabled={pending} className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-65">
          {pending ? "Saving…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}