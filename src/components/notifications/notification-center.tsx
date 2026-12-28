"use client";

import Link from "next/link";
import { Bell, Check, CheckCheck, ExternalLink, Settings2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

type Notification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  is_read: boolean;
  created_at: string;
};

type Preferences = {
  teams: boolean;
  events: boolean;
  announcements: boolean;
  challenges: boolean;
};

const preferenceFields: Array<{ key: keyof Preferences; label: string; description: string }> = [
  { key: "teams", label: "Team activity", description: "Join requests, invitations, and decisions" },
  { key: "events", label: "Event updates", description: "Registration confirmations and event changes" },
  { key: "challenges", label: "Challenge activity", description: "Joins, updates, invitations, cancellations, and results" },
  { key: "announcements", label: "Official announcements", description: "Updates published by Eventify" },
];

const notificationMutationEvent = "eventify:notification-mutated";

function notifyNotificationMutation(userId: string) {
  window.dispatchEvent(new CustomEvent(notificationMutationEvent, { detail: userId }));
}

const kindStyle: Record<string, string> = {
  team_join_request: "bg-amber-500/10 text-amber-700",
  team_join_accepted: "bg-emerald-500/10 text-emerald-600",
  team_invitation: "bg-cyan-500/10 text-cyan-700",
  event_registration: "bg-emerald-500/10 text-emerald-600",
  event_update: "bg-blue-500/10 text-blue-600",
  event_approved: "bg-emerald-500/10 text-emerald-600",
  event_rejected: "bg-rose-500/10 text-rose-600",
  official_announcement: "bg-amber-500/10 text-amber-700",
  challenge_join: "bg-emerald-500/10 text-emerald-600",
  challenge_invitation: "bg-cyan-500/10 text-cyan-700",
  challenge_update: "bg-blue-500/10 text-blue-600",
  challenge_cancelled: "bg-rose-500/10 text-rose-600",
  challenge_result: "bg-amber-500/10 text-amber-700",
};

function timeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function NotificationBell() {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [userId, setUserId] = useState("");
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [errorMessage, setErrorMessage] = useState("");
  const visibleErrorMessage = errorMessage || (!supabase ? "Notifications are unavailable until Supabase is configured." : "");

  const load = useCallback(async () => {
    if (!supabase || !userId) {
      setLoading(false);
      setErrorMessage("Notifications are unavailable until you are signed in and Supabase is configured.");
      return;
    }
    const [{ data, error }, { count, error: countError }] = await Promise.all([
      supabase.from("notifications").select("id,kind,title,body,href,is_read,created_at").order("created_at", { ascending: false }).limit(7),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false),
    ]);
    if (error || countError) {
      const message = error?.message ?? countError?.message ?? "Could not load notifications.";
      console.error(message, error ?? countError);
      setErrorMessage(message);
      setLoading(false);
      return;
    }
    setItems((data ?? []) as Notification[]);
    setUnread(count ?? 0);
    setErrorMessage("");
    setLoading(false);
  }, [supabase, userId]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (error) {
        console.error("Could not read the signed-in user for notifications.", error);
        if (active) {
          setErrorMessage("Could not verify your session to load notifications.");
          setLoading(false);
        }
      }
      if (active) setUserId(data.user?.id ?? "");
    });
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !userId) return;
    let active = true;
    let hasConnected = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const notifyLocalViews = () => {
      void load();
      window.dispatchEvent(new CustomEvent("eventify:notifications-changed", { detail: userId }));
    };
    const startSubscription = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (error || !session) {
        console.error("Notification realtime subscription requires an authenticated session.", error);
        setErrorMessage("Could not verify your session to receive live notifications.");
        setLoading(false);
        return;
      }
      if (session.user.id !== userId) {
        setUserId(session.user.id);
        return;
      }

      await supabase.realtime.setAuth(session.access_token);
      if (!active) return;
      timer = setTimeout(() => void load(), 0);
      channel = supabase.channel(`notifications:${userId}`, { config: { private: true } })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, notifyLocalViews)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, notifyLocalViews)
        .subscribe((status, subscriptionError) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            if (hasConnected) notifyLocalViews();
            hasConnected = true;
          }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.error("Notification realtime subscription failed.", subscriptionError);
          }
        });
    };
    void startSubscription().catch((error: unknown) => {
      if (!active) return;
      console.error("Could not start the notification realtime subscription.", error);
      setErrorMessage("Could not connect live notifications.");
      setLoading(false);
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load, supabase, userId]);

  useEffect(() => {
    if (!userId) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const handleLocalMutation = (event: Event) => {
      if (event instanceof CustomEvent && event.detail === userId) void load();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener(notificationMutationEvent, handleLocalMutation);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener(notificationMutationEvent, handleLocalMutation);
    };
  }, [load, userId]);

  const markRead = async (item: Notification) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("set_notification_read", { target_notification_id: item.id, read_state: true });
    if (error) {
      console.error("Could not mark notification as read.", error);
      setErrorMessage("Could not mark this notification as read.");
      return;
    }
    notifyNotificationMutation(userId);
  };

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={unread ? `${unread} unread notifications` : "Notifications"} aria-expanded={open} className="relative grid size-10 place-items-center rounded-lg border bg-[var(--surface)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--foreground)]">
        <Bell size={17} />
        {unread > 0 && <span key={unread} className="notification-count-enter absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[8px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && <>
        <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
        <section className="dropdown-enter absolute right-0 top-12 z-40 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border bg-[var(--background)] shadow-2xl shadow-black/15">
          <div className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="text-xs font-bold">Notifications</h2><p className="mt-0.5 text-[9px] text-[var(--muted)]">{unread} unread</p></div><Link href="/notifications" onClick={() => setOpen(false)} aria-label="Open notification inbox" className="grid size-8 place-items-center rounded-lg hover:bg-[var(--surface-raised)]"><ExternalLink size={14} /></Link></div>
          <div className="max-h-[min(440px,65vh)] overflow-y-auto">
            {loading ? <p className="p-6 text-center text-[10px] text-[var(--muted)]">Loading notifications…</p> : visibleErrorMessage ? <p role="alert" className="p-5 text-center text-[10px] leading-5 text-rose-600">{visibleErrorMessage}</p> : items.length ? items.map((item) => <Link key={item.id} href={item.href ?? "/notifications"} onClick={() => { if (!item.is_read) void markRead(item); setOpen(false); }} className={cn("flex gap-3 border-b px-4 py-3 transition last:border-0 hover:bg-[var(--surface)]", !item.is_read && "bg-[var(--accent-soft)]/30")}><span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", kindStyle[item.kind] ?? "bg-slate-500/10 text-slate-500")}><Bell size={14} /></span><span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold">{item.title}</span><span className="mt-1 block line-clamp-2 text-[9px] leading-4 text-[var(--muted)]">{item.body || "You have a new update."}</span><span className="mt-1.5 block text-[8px] text-[var(--muted)]">{timeLabel(item.created_at)}</span></span>{!item.is_read && <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--accent)]" />}</Link>) : <div className="px-5 py-10 text-center"><Bell size={20} className="mx-auto text-[var(--muted)]" /><p className="mt-2 text-[10px] font-semibold">You’re all caught up</p><p className="mt-1 text-[9px] text-[var(--muted)]">Important updates will appear here.</p></div>}
          </div>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block border-t p-3 text-center text-[9px] font-semibold text-[var(--accent)] hover:bg-[var(--surface)]">View all notifications</Link>
        </section>
      </>}
    </div>
  );
}

export function NotificationsWorkspace({ userId }: { userId: string }) {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [items, setItems] = useState<Notification[]>([]);
  const [preferences, setPreferences] = useState<Preferences>({
    teams: true, events: true, announcements: true, challenges: true,
  });
  const [loading, setLoading] = useState(true);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setErrorMessage("Notifications are unavailable until Supabase is configured.");
      setLoading(false);
      return;
    }
    const [{ data, error }, { data: preferenceData, error: preferenceError }] = await Promise.all([
      supabase.from("notifications").select("id,kind,title,body,href,is_read,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("notification_preferences").select("teams,events,announcements,challenges").eq("user_id", userId).maybeSingle(),
    ]);
    if (error || preferenceError) setErrorMessage(error?.message ?? preferenceError?.message ?? "Could not load notification settings.");
    else {
      setItems((data ?? []) as Notification[]);
      if (preferenceData) setPreferences(preferenceData as Preferences);
    }
    setLoading(false);
  }, [supabase, userId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const handleNotificationChange = (event: Event) => {
      if (event instanceof CustomEvent && event.detail === userId) void load();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("eventify:notifications-changed", handleNotificationChange);
    window.addEventListener(notificationMutationEvent, handleNotificationChange);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("eventify:notifications-changed", handleNotificationChange);
      window.removeEventListener(notificationMutationEvent, handleNotificationChange);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [load, userId]);

  const updatePreference = async (key: keyof Preferences, value: boolean) => {
    if (!supabase) return;
    const before = preferences[key];
    setPreferences((current) => ({ ...current, [key]: value }));
    setSavingPreferences(true);
    const { error } = await supabase.from("notification_preferences")
      .upsert({ user_id: userId, [key]: value }, { onConflict: "user_id" });
    if (error) {
      setPreferences((current) => ({ ...current, [key]: before }));
      setErrorMessage(error.message);
    }
    setSavingPreferences(false);
  };

  const markOne = async (item: Notification) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("set_notification_read", { target_notification_id: item.id, read_state: !item.is_read });
    if (error) setErrorMessage(error.message);
    else notifyNotificationMutation(userId);
  };

  const markAll = async () => {
    if (!supabase) return;
    const { error } = await supabase.rpc("set_all_notifications_read", { read_state: true });
    if (error) setErrorMessage(error.message);
    else notifyNotificationMutation(userId);
  };

  const deleteOne = async (notificationId: string) => {
    if (!supabase) return;
    const { error } = await supabase.from("notifications").delete().eq("id", notificationId);
    if (error) setErrorMessage(error.message);
    else {
      setItems((current) => current.filter((item) => item.id !== notificationId));
      notifyNotificationMutation(userId);
    }
  };

  const unreadCount = items.filter((item) => !item.is_read).length;
  return <section className="rise-in mx-auto w-full max-w-5xl">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Your updates</p><h1 className="mt-2 text-3xl font-semibold">Notifications</h1><p className="mt-2 text-sm text-[var(--muted)]">{unreadCount} unread · Live updates from your Eventify activity</p></div><button type="button" disabled={!unreadCount} onClick={() => void markAll()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold hover:border-[var(--accent)] disabled:opacity-50"><CheckCheck size={14} /> Mark all read</button></div>
    {errorMessage && <p role="alert" className="mt-5 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-600">{errorMessage}</p>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
      <div className="overflow-hidden rounded-2xl border bg-[var(--surface)]">
        {loading ? <div className="space-y-3 p-5">{[0, 1, 2, 3].map((row) => <div key={row} className="h-16 animate-pulse rounded-lg bg-[var(--surface-raised)]" />)}</div> : errorMessage ? <p role="alert" className="p-5 text-xs leading-5 text-rose-600">{errorMessage}</p> : items.length ? items.map((item) => <article key={item.id} className={cn("flex gap-3 border-b p-4 last:border-0", !item.is_read && "bg-[var(--accent-soft)]/25")}><span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", kindStyle[item.kind] ?? "bg-slate-500/10 text-slate-500")}><Bell size={15} /></span><div className="min-w-0 flex-1"><h2 className="text-xs font-semibold">{item.title}</h2><p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">{item.body || "You have a new update."}</p><time className="mt-2 block text-[9px] text-[var(--muted)]">{timeLabel(item.created_at)}</time>{item.href && <Link href={item.href} className="mt-2 inline-flex text-[10px] font-semibold text-[var(--accent)] hover:underline">Open update</Link>}</div><div className="flex shrink-0 items-start gap-1"><button type="button" onClick={() => void markOne(item)} aria-label={item.is_read ? "Mark as unread" : "Mark as read"} title={item.is_read ? "Mark unread" : "Mark read"} className="grid size-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--background)]">{item.is_read ? <Bell size={13} /> : <Check size={14} />}</button><button type="button" onClick={() => void deleteOne(item.id)} aria-label="Delete notification" title="Delete notification" className="grid size-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-rose-400/10 hover:text-rose-500"><Trash2 size={13} /></button></div></article>) : <div className="px-5 py-16 text-center"><Bell size={24} className="mx-auto text-[var(--muted)]" /><h2 className="mt-3 text-sm font-semibold">No notifications yet</h2><p className="mt-1 text-xs text-[var(--muted)]">When there’s news, we’ll let you know here.</p></div>}
      </div>
      <aside className="rounded-2xl border bg-[var(--surface)] p-5"><div className="flex items-center gap-2"><Settings2 size={15} className="text-[var(--accent)]" /><h2 className="text-xs font-bold">Notification preferences</h2></div><p className="mt-1 text-[9px] text-[var(--muted)]">Choose which activity can notify you.{savingPreferences ? " Saving…" : ""}</p><div className="mt-4 divide-y">{preferenceFields.map(({ key, label, description }) => <label key={key} className="flex cursor-pointer items-center justify-between gap-3 py-3"><span><span className="block text-[10px] font-semibold">{label}</span><span className="mt-0.5 block text-[9px] leading-4 text-[var(--muted)]">{description}</span></span><input type="checkbox" checked={preferences[key]} onChange={(event) => void updatePreference(key, event.target.checked)} className="size-4 shrink-0 accent-[var(--accent-strong)]" /></label>)}</div></aside>
    </div>
  </section>;
}
