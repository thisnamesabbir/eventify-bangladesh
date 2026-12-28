"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, CalendarDays, CheckCircle2, LoaderCircle, Megaphone, MessageSquareText, Plus, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AmbassadorProfile = {
  id: string;
  full_name: string;
  institution: string;
  district: string;
  city: string;
  assigned_region: string;
  status: "active" | "suspended" | "paused" | "alumni";
};
type Announcement = { id: string; title: string; body: string; published_at: string | null };
type Task = { id: string; title: string; description: string; due_date: string | null; status: "To Do" | "In Progress" | "Completed" };
type Activity = { id: string; activity_type: string; title: string; details: string; activity_date: string; recorded_by_admin: boolean };
type Achievement = { id: string; title: string; description: string; awarded_at: string };

const controlClass = "h-10 w-full border border-[var(--line)] bg-[var(--background)] px-3 text-xs";

export function CampusAmbassadorDashboard({ ambassador, userId }: { ambassador: AmbassadorProfile; userId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWorkspace = useCallback(async () => {
    setError("");
    const [announcementResult, taskResult, activityResult, achievementResult] = await Promise.all([
      supabase.from("campus_ambassador_announcements").select("id,title,body,published_at").eq("is_published", true).order("published_at", { ascending: false }).limit(50),
      supabase.from("campus_ambassador_tasks").select("id,title,description,due_date,status").eq("ambassador_id", ambassador.id).order("due_date", { ascending: true }),
      supabase.from("campus_ambassador_activities").select("id,activity_type,title,details,activity_date,recorded_by_admin").eq("ambassador_id", ambassador.id).order("activity_date", { ascending: false }).limit(100),
      supabase.from("campus_ambassador_achievements").select("id,title,description,awarded_at").eq("ambassador_id", ambassador.id).order("awarded_at", { ascending: false }),
    ]);
    if (announcementResult.error || taskResult.error || activityResult.error || achievementResult.error) {
      setError("Some ambassador workspace records could not be loaded. Refresh or contact the Eventify team.");
    }
    setAnnouncements((announcementResult.data ?? []) as Announcement[]);
    setTasks((taskResult.data ?? []) as Task[]);
    setActivities((activityResult.data ?? []) as Activity[]);
    setAchievements((achievementResult.data ?? []) as Achievement[]);
  }, [ambassador.id, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadWorkspace(); }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const updateTask = async (task: Task, status: Task["status"]) => {
    setBusy(true);
    const { error: updateError } = await supabase.from("campus_ambassador_tasks").update({ status }).eq("id", task.id);
    if (updateError) setError("Task progress could not be updated.");
    else {
      setNotice("Task progress updated.");
      setTasks((current) => current.map((item) => item.id === task.id ? { ...item, status } : item));
    }
    setBusy(false);
  };

  const logActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    const { error: insertError } = await supabase.from("campus_ambassador_activities").insert({
      ambassador_id: ambassador.id,
      actor_id: userId,
      activity_type: String(formData.get("activity_type") ?? "other"),
      title: String(formData.get("title") ?? ""),
      details: String(formData.get("details") ?? ""),
      activity_date: String(formData.get("activity_date") ?? ""),
      recorded_by_admin: false,
    });
    if (insertError) setError("Your activity could not be recorded.");
    else {
      setNotice("Activity recorded.");
      form.reset();
      await loadWorkspace();
    }
    setBusy(false);
  };

  const active = ambassador.status === "active";
  return <div className="mx-auto w-full max-w-5xl space-y-8">
    <header className="border-b border-[var(--line)] pb-6">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Eventify · Campus ambassador program</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4"><div><h1 className="font-serif text-3xl font-normal">Welcome, {ambassador.full_name}</h1><p className="mt-2 text-sm text-[var(--muted)]">Campus ambassador workspace</p></div><span className={`border px-2.5 py-1 text-[10px] font-semibold capitalize ${active ? "border-emerald-600/30 text-emerald-700 dark:text-emerald-300" : "border-rose-500/30 text-rose-700 dark:text-rose-300"}`}>{ambassador.status}</span></div>
    </header>
    {notice ? <p role="status" className="border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p> : null}
    {error ? <p role="alert" className="border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p> : null}

    <section className="grid gap-5 border-y border-[var(--line)] py-5 sm:grid-cols-3" aria-label="Assigned campus details">
      <div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Assigned institution</p><p className="mt-2 text-sm font-semibold">{ambassador.institution}</p></div>
      <div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Assigned region</p><p className="mt-2 text-sm font-semibold">{ambassador.assigned_region || "To be assigned"}</p></div>
      <div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Campus location</p><p className="mt-2 text-sm font-semibold">{[ambassador.city, ambassador.district].filter(Boolean).join(", ") || "Not specified"}</p></div>
    </section>

    {!active ? <div className="border-l-4 border-rose-500 bg-rose-500/5 px-4 py-4 text-xs leading-5 text-[var(--muted)]">Your ambassador access is currently {ambassador.status}. Contact the Eventify team if you think this is unexpected. Tasks and activity tools are unavailable while this profile is inactive.</div> : null}

    <section className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
      <div>
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-3"><div className="flex items-center gap-2"><Megaphone size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Official announcements</h2></div><span className="text-[10px] text-[var(--muted)]">{announcements.length}</span></div>
        {announcements.length ? <div className="divide-y divide-[var(--line)]">{announcements.map((announcement) => <article key={announcement.id} className="py-4"><h3 className="text-sm font-semibold">{announcement.title}</h3><time className="mt-1 block text-[9px] text-[var(--muted)]">{announcement.published_at ? new Date(announcement.published_at).toLocaleDateString("en-BD", { dateStyle: "medium" }) : ""}</time><p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{announcement.body}</p></article>)}</div> : <p className="py-8 text-xs text-[var(--muted)]">No official program announcements yet.</p>}
      </div>
      <aside className="h-fit border border-[var(--line)] p-4">
        <div className="flex items-center gap-2"><MessageSquareText size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Communication channel</h2></div>
        <p className="mt-2 text-xs leading-5 text-[var(--muted)]">Program updates are posted in official announcements. Contact the Eventify team through the support page if you need help.</p>
        <Link href="/support" className="mt-4 inline-flex min-h-9 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold hover:border-[var(--accent)]">Contact support <ArrowUpRight size={13} /></Link>
      </aside>
    </section>

    <section>
      <div className="flex items-center justify-between border-b border-[var(--line)] pb-3"><div className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Task list</h2></div><span className="text-[10px] text-[var(--muted)]">{tasks.filter((task) => task.status !== "Completed").length} open</span></div>
      {tasks.length ? <div className="divide-y divide-[var(--line)]">{tasks.map((task) => <article key={task.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_150px] sm:items-center"><div><h3 className="text-xs font-semibold">{task.title}</h3>{task.description ? <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{task.description}</p> : null}{task.due_date ? <p className="mt-2 flex items-center gap-1 text-[10px] text-[var(--muted)]"><CalendarDays size={12} /> Due {new Date(`${task.due_date}T00:00:00`).toLocaleDateString("en-BD", { dateStyle: "medium" })}</p> : null}</div><select disabled={!active || busy} aria-label={`Update status for ${task.title}`} value={task.status} onChange={(event) => void updateTask(task, event.currentTarget.value as Task["status"])} className={controlClass}><option>To Do</option><option>In Progress</option><option>Completed</option></select></article>)}</div> : <p className="py-8 text-xs text-[var(--muted)]">No tasks assigned at this time.</p>}
    </section>

    <section className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
      <form onSubmit={logActivity} className="h-fit space-y-3 border border-[var(--line)] p-4">
        <div className="flex items-center gap-2"><Plus size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Record an activity</h2></div>
        <label className="block text-[10px] font-semibold">Activity type<select name="activity_type" className={`${controlClass} mt-1.5`} disabled={!active}><option value="outreach">Campus outreach</option><option value="event">Event participation</option><option value="community">Campus engagement</option><option value="task">Task</option><option value="other">Other</option></select></label>
        <label className="block text-[10px] font-semibold">Title<input name="title" required minLength={2} maxLength={180} disabled={!active} className={`${controlClass} mt-1.5`} /></label>
        <label className="block text-[10px] font-semibold">Date<input name="activity_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} disabled={!active} className={`${controlClass} mt-1.5`} /></label>
        <label className="block text-[10px] font-semibold">Details<textarea name="details" maxLength={5000} rows={3} disabled={!active} className="mt-1.5 w-full resize-y border border-[var(--line)] bg-[var(--background)] px-3 py-2 text-xs leading-5" /></label>
        <button disabled={!active || busy} className="min-h-9 border border-[var(--line)] px-3 text-xs font-semibold disabled:opacity-50">{busy ? "Saving" : "Save activity"}</button>
      </form>
      <div>
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3"><CalendarDays size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Activities and event participation</h2></div>
        {activities.length ? <div className="divide-y divide-[var(--line)]">{activities.map((activity) => <article key={activity.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold">{activity.title}</p><time className="text-[9px] text-[var(--muted)]">{new Date(`${activity.activity_date}T00:00:00`).toLocaleDateString("en-BD", { dateStyle: "medium" })}</time></div><p className="mt-1 text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">{activity.activity_type.replaceAll("_", " ")}{activity.recorded_by_admin ? " · Eventify recorded" : " · Your activity"}</p>{activity.details ? <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{activity.details}</p> : null}</article>)}</div> : <p className="py-8 text-xs text-[var(--muted)]">Your recorded activities and event participation will appear here.</p>}
      </div>
    </section>

    <section className="border-t border-[var(--line)] pt-6">
      <div className="flex items-center gap-2"><Trophy size={15} className="text-[var(--accent)]" /><h2 className="text-sm font-semibold">Achievement records</h2></div>
      <p className="mt-1 text-[10px] leading-5 text-[var(--muted)]">Records are maintained by Eventify. Certificates or other recognition are provided only when separately approved.</p>
      {achievements.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{achievements.map((achievement) => <article key={achievement.id} className="border-l-2 border-[var(--accent)] py-1 pl-3"><p className="text-xs font-semibold">{achievement.title}</p><time className="mt-1 block text-[9px] text-[var(--muted)]">{new Date(`${achievement.awarded_at}T00:00:00`).toLocaleDateString("en-BD", { dateStyle: "medium" })}</time>{achievement.description ? <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[var(--muted)]">{achievement.description}</p> : null}</article>)}</div> : <p className="mt-3 text-xs text-[var(--muted)]">No achievement records yet.</p>}
    </section>
    {busy ? <p className="sr-only" role="status"><LoaderCircle size={12} /> Saving</p> : null}
  </div>;
}