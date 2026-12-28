"use client";

import { useActionState } from "react";
import { Bookmark, BookmarkCheck, CalendarPlus, UserRoundCheck, UserRoundX } from "lucide-react";
import { cancelEventRegistration, joinEventTeam, registerForEvent, submitEventRegistrationDocument, updateEventBookmark } from "@/app/actions/events";
import { initialEventActionState } from "@/lib/events/types";

function RequiredDocumentForm({
  eventId,
  slug,
  document,
}: {
  eventId: string;
  slug: string;
  document: { key: string; label: string };
}) {
  const [state, action, pending] = useActionState(submitEventRegistrationDocument, initialEventActionState);
  return (
    <form action={action} className="space-y-2 border-t border-[var(--line)] pt-3">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="documentKey" value={document.key} />
      <label className="block text-xs font-medium">{document.label}
        <input className="mt-1.5 block w-full text-xs" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required />
      </label>
      <button disabled={pending} className="min-h-9 rounded-lg border px-3 text-xs font-semibold disabled:opacity-60">{pending ? "Uploading…" : "Upload securely"}</button>
      {state.message ? <p role="status" className={`text-xs ${state.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>{state.message}</p> : null}
    </form>
  );
}

export function EventInteractions({
  eventId,
  slug,
  isRegistered,
  registrationStatus,
  registrationMode,
  requiredDocuments,
  isBookmarked,
  canRegister,
  registrationFields,
}: {
  eventId: string;
  slug: string;
  isRegistered: boolean;
  registrationStatus: string | null;
  registrationMode: "individual" | "team";
  requiredDocuments: Array<{ key: string; label: string }>;
  isBookmarked: boolean;
  canRegister: boolean;
  registrationFields: Array<{
    id: string;
    label: string;
    field_type: "short_text" | "paragraph" | "select";
    is_required: boolean;
    options: string[];
  }>;
}) {
  const [registrationState, registrationAction, registrationPending] = useActionState(
    isRegistered ? cancelEventRegistration : registerForEvent,
    initialEventActionState,
  );
  const [bookmarkState, bookmarkAction, bookmarkPending] = useActionState(
    updateEventBookmark,
    initialEventActionState,
  );
  const [joinState, joinAction, joinPending] = useActionState(joinEventTeam, initialEventActionState);
  const registrationLabel = registrationStatus === "pending"
    ? "Application pending review"
    : registrationStatus === "waitlisted"
      ? "You are on the waitlist"
      : "You’re registered";

  return (
    <div className="space-y-3">
      {canRegister ? (
        <form action={registrationAction}>
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="slug" value={slug} />
          {!isRegistered && registrationMode === "team" ? (
            <label className="mb-3 block text-xs font-medium">
              Team name
              <input name="teamName" required minLength={2} maxLength={120} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />
            </label>
          ) : null}
          {!isRegistered && registrationFields.map((field) => (
            <label key={field.id} className="mb-3 block text-xs font-medium">
              {field.label}{field.is_required ? <span className="ml-1 text-rose-500" aria-hidden="true">*</span> : null}
              {field.field_type === "paragraph" ? (
                <textarea name={`field_${field.id}`} required={field.is_required} maxLength={5000} rows={3} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" />
              ) : field.field_type === "select" ? (
                <select name={`field_${field.id}`} required={field.is_required} defaultValue="" className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]">
                  <option value="">Choose an option</option>
                  {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              ) : (
                <input name={`field_${field.id}`} type="text" required={field.is_required} maxLength={5000} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />
              )}
            </label>
          ))}
          <button disabled={registrationPending} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
            {isRegistered ? <UserRoundX size={16} /> : <CalendarPlus size={16} />}
            {registrationPending ? "Updating…" : isRegistered
              ? registrationStatus === "pending" ? "Withdraw application" : "Cancel registration"
              : registrationMode === "team" ? "Create team and register" : "Register for event"}
          </button>
        </form>
      ) : isRegistered ? (
        <div className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 text-sm font-semibold text-[var(--success)]">
          <UserRoundCheck size={16} /> {registrationLabel}
        </div>
      ) : (
        <div className="rounded-lg border bg-[var(--surface-raised)] px-4 py-3 text-center text-xs text-[var(--muted)]">
          Registration is closed for this event.
        </div>
      )}
      {registrationMode === "team" && !isRegistered && canRegister ? (
        <form action={joinAction} className="space-y-2 rounded-lg border p-3">
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="slug" value={slug} />
          <label className="block text-xs font-medium">Join an existing team
            <input name="teamId" required className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" placeholder="Paste the team ID shared by its leader" />
          </label>
          {registrationFields.map((field) => (
            <label key={field.id} className="block text-xs font-medium">
              {field.label}{field.is_required ? <span className="ml-1 text-rose-500" aria-hidden="true">*</span> : null}
              {field.field_type === "paragraph" ? (
                <textarea name={`field_${field.id}`} required={field.is_required} maxLength={5000} rows={3} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" />
              ) : field.field_type === "select" ? (
                <select name={`field_${field.id}`} required={field.is_required} defaultValue="" className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]">
                  <option value="">Choose an option</option>
                  {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              ) : (
                <input name={`field_${field.id}`} type="text" required={field.is_required} maxLength={5000} className="mt-1.5 h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-sm outline-none focus:border-[var(--accent)]" />
              )}
            </label>
          ))}
          <button disabled={joinPending} className="min-h-10 w-full rounded-lg border px-3 text-xs font-semibold disabled:opacity-60">
            {joinPending ? "Joining…" : "Join team"}
          </button>
        </form>
      ) : null}
      {isRegistered && requiredDocuments.length ? (
        <section className="space-y-3 rounded-lg border bg-[var(--surface)] p-3">
          <div><h3 className="text-xs font-semibold">Required documents</h3><p className="mt-1 text-[10px] text-[var(--muted)]">Private uploads are limited to PDF, JPEG, PNG, or WebP files up to 10 MB.</p></div>
          {requiredDocuments.map((document) => <RequiredDocumentForm key={document.key} eventId={eventId} slug={slug} document={document} />)}
        </section>
      ) : null}
      <form action={bookmarkAction}>
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="intent" value={isBookmarked ? "remove" : "save"} />
        <button disabled={bookmarkPending} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-[var(--surface)] px-4 text-sm font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60">
          {isBookmarked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
          {bookmarkPending ? "Updating…" : isBookmarked ? "Saved to your events" : "Save event"}
        </button>
      </form>
      {registrationState.message ? (
        <p role="status" className={`text-xs leading-5 ${registrationState.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>
          {registrationState.message}
        </p>
      ) : null}
      {joinState.message ? (
        <p role="status" className={`text-xs leading-5 ${joinState.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>
          {joinState.message}
        </p>
      ) : null}
      {bookmarkState.message ? (
        <p role="status" className={`text-xs leading-5 ${bookmarkState.status === "error" ? "text-rose-400" : "text-[var(--success)]"}`}>
          {bookmarkState.message}
        </p>
      ) : null}
    </div>
  );
}
