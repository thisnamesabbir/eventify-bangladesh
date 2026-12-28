"use client";

import { useActionState } from "react";
import { createCommunity } from "@/app/actions/community";
import type { CommunityFormState } from "@/app/actions/community";
import { COMMUNITY_CATEGORIES } from "@/lib/community/types";

const initialCommunityFormState: CommunityFormState = { status: "idle", message: "" };

const fieldClass = "mt-1.5 min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]";
const textClass = `${fieldClass} min-h-24 py-2.5 leading-5`;

export function CreateCommunityForm() {
  const [state, formAction, pending] = useActionState(createCommunity, initialCommunityFormState);
  return <form action={formAction} className="space-y-6">
    {state.message && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-600">{state.message}</p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-[11px] font-semibold sm:col-span-2">Community name
        <input name="name" required minLength={3} maxLength={100} className={fieldClass} placeholder="e.g. Dhaka Robotics Lab" />
        {state.fieldErrors?.name && <span className="mt-1 block text-[10px] text-rose-500">{state.fieldErrors.name}</span>}
      </label>
      <label className="text-[11px] font-semibold">Community URL
        <div className="mt-1.5 flex min-h-10 items-center overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs"><span className="shrink-0 text-[var(--muted)]">/community/</span><input name="slug" required minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" className="min-w-0 flex-1 bg-transparent outline-none" placeholder="dhaka-robotics" /></div>
        {state.fieldErrors?.slug && <span className="mt-1 block text-[10px] text-rose-500">{state.fieldErrors.slug}</span>}
      </label>
      <label className="text-[11px] font-semibold">Category
        <select name="category" required defaultValue="" className={fieldClass}><option value="" disabled>Select category</option>{COMMUNITY_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select>
      </label>
      <label className="text-[11px] font-semibold sm:col-span-2">Short description
        <textarea name="shortDescription" required minLength={10} maxLength={240} className={`${textClass} min-h-20`} placeholder="Tell people what this community is about." />
        {state.fieldErrors?.shortDescription && <span className="mt-1 block text-[10px] text-rose-500">{state.fieldErrors.shortDescription}</span>}
      </label>
      <label className="text-[11px] font-semibold sm:col-span-2">Full description
        <textarea name="description" required minLength={20} maxLength={8000} className={`${textClass} min-h-36`} placeholder="Describe the community's goals, activities, and who should join." />
        {state.fieldErrors?.description && <span className="mt-1 block text-[10px] text-rose-500">{state.fieldErrors.description}</span>}
      </label>
      <label className="text-[11px] font-semibold">Community logo
        <input name="logo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" className={`${fieldClass} py-2`} />
        <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">Optional · JPEG, PNG, WebP or AVIF · max 10 MB</span>
      </label>
      <label className="text-[11px] font-semibold">Cover image
        <input name="cover" type="file" accept="image/jpeg,image/png,image/webp,image/avif" className={`${fieldClass} py-2`} />
        <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">Optional · JPEG, PNG, WebP or AVIF · max 10 MB</span>
      </label>
      <label className="text-[11px] font-semibold sm:col-span-2">Community rules
        <textarea name="rules" maxLength={6000} className={textClass} placeholder="Share participation guidelines and safety expectations." />
      </label>
      <label className="text-[11px] font-semibold">Visibility
        <select name="visibility" defaultValue="public" className={fieldClass}><option value="public">Public · anyone can join</option><option value="private">Private · approval required</option></select>
      </label>
      <label className="text-[11px] font-semibold">Location <span className="font-normal text-[var(--muted)]">(optional)</span>
        <input name="location" maxLength={160} className={fieldClass} placeholder="Dhaka, Bangladesh" />
      </label>
      <label className="text-[11px] font-semibold">Website <span className="font-normal text-[var(--muted)]">(optional)</span>
        <input name="websiteUrl" type="url" maxLength={2048} className={fieldClass} placeholder="https://example.org" />
      </label>
      <label className="text-[11px] font-semibold">Discord invite <span className="font-normal text-[var(--muted)]">(optional)</span>
        <input name="discordUrl" type="url" maxLength={2048} className={fieldClass} placeholder="https://discord.gg/..." />
      </label>
    </div>
    <button type="submit" disabled={pending} className="min-h-11 w-full rounded-lg bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50 sm:w-auto">{pending ? "Creating community…" : "Create community"}</button>
  </form>;
}
