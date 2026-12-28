"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowLeft, Users } from "lucide-react";
import { createTeamAction } from "@/app/(workspace)/teams/create/actions";
import type { CreateTeamActionState } from "@/app/(workspace)/teams/create/actions";
import type { TeamCategory } from "@/lib/teams/types";

const inputClass = "mt-1.5 min-h-11 w-full rounded-lg border bg-[var(--background)] px-3 text-sm outline-none transition focus:border-[var(--accent)]";
const textAreaClass = "mt-1.5 min-h-28 w-full rounded-lg border bg-[var(--background)] px-3 py-2.5 text-sm leading-6 outline-none transition focus:border-[var(--accent)]";
const initialState: CreateTeamActionState = { error: null };

export function CreateTeamForm({ categories }: { categories: TeamCategory[] }) {
  const [state, formAction, pending] = useActionState(createTeamAction, initialState);

  return (
    <section className="mx-auto w-full max-w-2xl rounded-2xl border bg-[var(--surface)] p-5 shadow-xl sm:p-8">
      <Link href="/teams" className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--accent)]">
        <ArrowLeft size={14} /> Back to teams
      </Link>
      <div className="mt-5 flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Users size={19} />
        </span>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Create a team</p>
          <h1 className="mt-1 text-2xl font-semibold">Start building together.</h1>
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">Your team will be created under your account and its leader membership is added by the database.</p>
        </div>
      </div>

      <form action={formAction} className="mt-6 space-y-4">
        {state.error && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2.5 text-xs leading-5 text-rose-300">{state.error}</p>}

        <label className="block text-xs font-semibold">
          Team name
          <input name="team_name" required minLength={2} maxLength={80} defaultValue={state.values?.team_name} autoComplete="organization" className={inputClass} placeholder="What should your team be called?" />
        </label>

        <label className="block text-xs font-semibold">
          Team username
          <input name="team_username" required minLength={3} maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,29}" defaultValue={state.values?.team_username} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={inputClass} placeholder="e.g. campus-builders" />
          <span className="mt-1 block text-[10px] font-normal text-[var(--muted)]">Used in your team link. Letters, numbers, underscores, and hyphens only.</span>
        </label>

        <label className="block text-xs font-semibold">
          Category
          <select name="category_id" required defaultValue={state.values?.category_id ?? ""} className={inputClass}>
            <option value="" disabled>Choose a category</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>

        <label className="block text-xs font-semibold">
          Description
          <textarea name="description" required minLength={10} maxLength={3000} defaultValue={state.values?.description} className={textAreaClass} placeholder="What are you building or practicing together?" />
        </label>

        <label className="block text-xs font-semibold">
          Skills needed
          <input name="skills_required" maxLength={2000} defaultValue={state.values?.skills_required} className={inputClass} placeholder="Programming, design, project management" />
          <span className="mt-1 block text-[10px] font-normal text-[var(--muted)]">Separate skills with commas (up to 30).</span>
        </label>

        <label className="block text-xs font-semibold">
          Team rules
          <textarea name="rules" maxLength={6000} defaultValue={state.values?.rules} className={textAreaClass} placeholder="Optional expectations and how the team works." />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-semibold">
            Visibility
            <select name="visibility" defaultValue={state.values?.visibility ?? "public"} className={inputClass}>
              <option value="public">Public</option>
              <option value="private">Private — invitation only</option>
            </select>
          </label>
          <label className="block text-xs font-semibold">
            Maximum members
            <input name="max_members" required type="number" min={2} max={100} defaultValue={state.values?.max_members ?? "10"} className={inputClass} />
          </label>
        </div>

        <button type="submit" disabled={pending || !categories.length} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--accent-strong)] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
          {pending ? "Creating team…" : "Create team"}
        </button>
        {!categories.length && <p role="alert" className="text-xs text-rose-300">Team categories could not be loaded. Refresh the page and try again.</p>}
      </form>
    </section>
  );
}
