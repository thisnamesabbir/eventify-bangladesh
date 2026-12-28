import type { Metadata } from "next";
import { io } from "next/cache";
import { Megaphone } from "lucide-react";
import { requireUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";
import { AnnouncementCard } from "@/components/announcements/announcement-card";

export const metadata: Metadata = { title: "Official announcements" };

export default async function AnnouncementsPage() {
  await io();
  await requireUser();
  const supabase = await createClient();
  const { data: announcementsWithPin, error: pinError } = await supabase.from("platform_announcements")
    .select("id,title,body,published_at,is_pinned")
    .eq("is_published", true)
    .order("is_pinned", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(50);
  let announcements = announcementsWithPin as Array<{ id: string; title: string; body: string; published_at: string | null; is_pinned: boolean }> | null;
  let error = pinError;
  if (pinError && /is_pinned|column/i.test(pinError.message)) {
    const fallback = await supabase.from("platform_announcements")
      .select("id,title,body,published_at")
      .eq("is_published", true)
      .order("published_at", { ascending: false })
      .limit(50);
    announcements = (fallback.data ?? []).map((item) => ({ ...item, is_pinned: false })) as typeof announcements;
    error = fallback.error;
  }

  return <section className="rise-in mx-auto w-full max-w-4xl">
    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">EVENTIFY UPDATES</p>
    <h1 className="mt-2 text-3xl font-semibold">Official announcements</h1>
    <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Important notices published by Eventify administrators.</p>
    {error ? <p role="alert" className="mt-6 rounded-lg border border-rose-400/30 bg-rose-400/10 p-4 text-xs text-rose-600">Announcements could not be loaded: {error.message}</p>
      : announcements?.length ? <div className="mt-6 space-y-3">{announcements.map((announcement) => <AnnouncementCard key={announcement.id} announcement={announcement} />)}</div>
        : <div className="mt-6 rounded-2xl border bg-[var(--surface)] px-5 py-16 text-center"><Megaphone size={22} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 text-sm font-semibold">No announcements yet</h2><p className="mt-1 text-xs text-[var(--muted)]">Official Eventify news will appear here.</p></div>}
  </section>;
}
