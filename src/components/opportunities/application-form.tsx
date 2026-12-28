"use client";

import { useActionState } from "react";
import Link from "next/link";
import { submitOpportunityApplication, type OpportunityApplicationState } from "@/app/actions/opportunities";

const initialState: OpportunityApplicationState = { status: "idle", message: "" };

export function OpportunityApplicationForm({
  opportunityId,
  participationMode,
  requiredDocuments,
  applicationInstructions,
  teams,
  signedIn,
}: {
  opportunityId: string;
  participationMode: "individual" | "team";
  requiredDocuments: string[];
  applicationInstructions: string;
  teams: Array<{ id: string; name: string }>;
  signedIn: boolean;
}) {
  const [state, formAction, pending] = useActionState(submitOpportunityApplication, initialState);

  return (
    <form action={formAction} className="mt-5 space-y-4 border-t border-[var(--line)] pt-5">
      <input type="hidden" name="opportunityId" value={opportunityId} />
      {applicationInstructions && <p className="whitespace-pre-line text-sm leading-6 text-[var(--muted)]">{applicationInstructions}</p>}
      {!signedIn && <p className="text-sm text-[var(--muted)]"><Link href="/login" className="font-semibold text-[var(--accent)] underline">Sign in</Link> to submit an application.</p>}
      {participationMode === "team" ? (
        teams.length ? (
          <label className="block text-xs font-semibold">
            Team
            <select name="teamId" required defaultValue="" className="mt-1.5 h-11 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm">
              <option value="" disabled>Select a team you manage</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
        ) : (
          <p className="text-sm text-[var(--muted)]">You need to manage a team before you can submit a team application. <Link href="/teams" className="font-semibold text-[var(--accent)] underline">View teams</Link>.</p>
        )
      ) : null}
      <label className="block text-xs font-semibold">
        Application answers
        <textarea name="answers" required minLength={10} maxLength={10000} rows={6} className="mt-1.5 w-full border border-[var(--line)] bg-[var(--background)] p-3 text-sm leading-6 outline-none focus:border-[var(--accent)]" placeholder="Tell the organizer why you are a good fit and include any requested information." />
      </label>
      {requiredDocuments.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-xs font-semibold">Required document links</legend>
          {requiredDocuments.map((document) => (
            <label key={document} className="block text-xs">
              {document}
              <input name={`document:${document}`} type="url" required maxLength={2048} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" placeholder="https://" />
            </label>
          ))}
        </fieldset>
      )}
      <button type="submit" disabled={pending || !signedIn || (participationMode === "team" && teams.length === 0)} className="min-h-11 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
        {pending ? "Submitting…" : "Submit application"}
      </button>
      {state.status !== "idle" && <p role={state.status === "error" ? "alert" : "status"} className={`text-xs ${state.status === "error" ? "text-rose-600" : "text-emerald-700"}`}>{state.message}</p>}
    </form>
  );
}
