import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { EventForm } from "@/components/events/event-form";
import { requireUser } from "@/lib/auth/current-user";
import { getEventBySlug, getEventCategories, isEventAdmin } from "@/lib/events/queries";
import { isCommunityAdminForEvent } from "@/lib/community/queries";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ slug: string }> };

async function EditEventContent({ params }: Props) {
  await io();
  const [{ slug }, user] = await Promise.all([params, requireUser()]);
  const event = await getEventBySlug(slug);
  if (!event) notFound();

  const [admin, communityAdmin, categories, supabase] = await Promise.all([
    isEventAdmin(user.id),
    isCommunityAdminForEvent(event.id, user.id),
    getEventCategories(),
    createClient(),
  ]);
  if (!admin && !communityAdmin) notFound();

  const { data: privateDetails, error } = await supabase
    .from("event_private_details")
    .select("online_meeting_url")
    .eq("event_id", event.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load private event details: ${error.message}`);

  return (
    <section className="rise-in mx-auto w-full max-w-4xl">
      <Link href={`/events/${event.slug}`} className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"><ArrowLeft size={14} /> Back to event</Link>
      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">Organizer workspace</p>
        <h1 className="mt-2 text-3xl font-semibold">Edit event</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Changes by organizers return to pending approval before publication.</p>
      </div>
      <div className="mt-6 rounded-2xl border bg-[var(--surface)] p-5 sm:p-8">
        <EventForm categories={categories} event={event} meetingUrl={privateDetails?.online_meeting_url ?? ""} />
      </div>
    </section>
  );
}

export default function EditEventPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto h-[520px] w-full max-w-4xl animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading event editor" />}>
      <EditEventContent params={params} />
    </Suspense>
  );
}
