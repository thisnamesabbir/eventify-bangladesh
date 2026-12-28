"use client";

import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Eye,
  Search,
  Shield,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { DEFAULT_ORGANIZATION_IDENTITY } from "@/lib/organization/identity";
import { cn } from "@/lib/utils";

type AdminStats = {
  total_users: number;
  active_users: number;
  total_events: number;
  pending_events: number;
  published_events: number;
  total_teams: number;
  total_registrations: number;
};

type AdminSection =
  | "overview" | "users" | "events" | "organizers" | "teams"
  | "announcements" | "analytics" | "settings" | "roles" | "audit";

type AnalyticsMonth = {
  month: string;
  users: number;
  events: number;
  teams: number;
  registrations: number;
  team_messages: number;
};

type AnnouncementDraft = {
  id: string;
  title: string;
  body: string;
  is_published: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAdminStats(value: unknown): AdminStats | null {
  if (!isRecord(value)) return null;
  const keys = ["total_users", "active_users", "total_events", "pending_events", "published_events", "total_teams", "total_registrations"] as const;
  if (!keys.every((key) => typeof value[key] === "number" && Number.isFinite(value[key]))) return null;
  return Object.fromEntries(keys.map((key) => [key, value[key]])) as unknown as AdminStats;
}

function parseAnalytics(value: unknown): AnalyticsMonth[] | null {
  if (!isRecord(value) || !Array.isArray(value.months)) return null;
  const numericKeys = ["users", "events", "teams", "registrations", "team_messages"] as const;
  const parsed: AnalyticsMonth[] = [];
  for (const month of value.months) {
    if (!isRecord(month) || typeof month.month !== "string") return null;
    if (!numericKeys.every((key) => typeof month[key] === "number" && Number.isFinite(month[key]))) return null;
    parsed.push({
      month: month.month,
      users: month.users as number,
      events: month.events as number,
      teams: month.teams as number,
      registrations: month.registrations as number,
      team_messages: month.team_messages as number,
    });
  }
  return parsed;
}

const sectionMeta: Record<AdminSection, { title: string; subtitle: string }> = {
  overview: { title: "Platform overview", subtitle: "Live operational health across your Eventify ecosystem." },
  users: { title: "User management", subtitle: "Search, verify, protect, and administer platform accounts." },
  events: { title: "Event management", subtitle: "Moderate submissions and manage published events." },
  organizers: { title: "Organizer management", subtitle: "Review organizer accounts and event ownership." },
  teams: { title: "Team management", subtitle: "Monitor teams, membership, and team leadership." },
  announcements: { title: "Platform announcements", subtitle: "Publish official Eventify notices." },
  analytics: { title: "Analytics", subtitle: "Real platform activity aggregated from database records." },
  settings: { title: "Platform settings", subtitle: "Configure identity, registration, maintenance, and policy links." },
  roles: { title: "Admin roles", subtitle: "Grant privileged platform roles with an auditable trail." },
  audit: { title: "Audit logs", subtitle: "An immutable record of privileged administrative actions." },
};

function metricValue(value: number) {
  return new Intl.NumberFormat("en").format(value);
}

function dateTime(value: unknown) {
  if (typeof value !== "string") return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function dateTimeLocal(value: unknown) {
  if (typeof value !== "string") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusStyle(value: unknown) {
  const status = String(value ?? "").toLowerCase();
  if (["published", "active", "approved", "reviewed", "verified"].some((part) => status.includes(part))) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300";
  if (["pending", "open"].some((part) => status.includes(part))) return "bg-amber-500/10 text-amber-700 dark:text-amber-300";
  if (["banned", "suspended", "rejected", "dismissed", "cancelled"].some((part) => status.includes(part))) return "bg-rose-500/10 text-rose-600 dark:text-rose-300";
  return "bg-slate-500/10 text-slate-500 dark:text-slate-300";
}

function humanize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function SuperAdminDashboard({ userId, initialSection = "overview" }: { userId: string; initialSection?: AdminSection }) {
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [analytics, setAnalytics] = useState<AnalyticsMonth[] | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [analyticsError, setAnalyticsError] = useState("");
  const statsRequestRef = useRef(0);
  const analyticsRequestRef = useRef(0);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [settingsReady, setSettingsReady] = useState(false);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "banner" | "favicon" | "hero" | null>(null);
  const [notice, setNotice] = useState("");
  const [errorNotice, setErrorNotice] = useState(false);
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AnnouncementDraft | null>(null);

  const notify = useCallback((message: string, isError = false) => {
    setNotice(message);
    setErrorNotice(isError);
  }, []);

  const loadStats = useCallback(async () => {
    if (!supabase) {
      setStats(null);
      setAnalytics(null);
      setStatsLoading(false);
      setAnalyticsLoading(false);
      setStatsError("Supabase is not configured.");
      setAnalyticsError("Supabase is not configured.");
      return;
    }

    const statsRequest = ++statsRequestRef.current;
    const analyticsRequest = ++analyticsRequestRef.current;

    setStatsLoading(true);
    setStatsError("");
    const statsTask = (async () => {
      try {
        const { data, error } = await supabase.rpc("admin_dashboard_stats");
        if (statsRequest !== statsRequestRef.current) return;
        if (error) {
          setStats(null);
          setStatsError(error.message || "Could not load dashboard statistics.");
        } else {
          const parsed = parseAdminStats(data);
          if (!parsed) {
            setStats(null);
            setStatsError("The database returned an invalid dashboard statistics response.");
          } else {
            setStats(parsed);
            setStatsError("");
          }
        }
      } catch (error: unknown) {
        if (statsRequest !== statsRequestRef.current) return;
        setStats(null);
        setStatsError(error instanceof Error ? error.message : "Could not load dashboard statistics.");
      } finally {
        if (statsRequest === statsRequestRef.current) setStatsLoading(false);
      }
    })();

    setAnalyticsLoading(true);
    setAnalyticsError("");
    const analyticsTask = (async () => {
      try {
        const { data, error } = await supabase.rpc("admin_analytics");
        if (analyticsRequest !== analyticsRequestRef.current) return;
        if (error) {
          setAnalytics(null);
          setAnalyticsError(error.message || "Could not load database analytics.");
        } else {
          const parsed = parseAnalytics(data);
          if (!parsed) {
            setAnalytics(null);
            setAnalyticsError("The database returned an invalid analytics response.");
          } else {
            setAnalytics(parsed);
            setAnalyticsError("");
          }
        }
      } catch (error: unknown) {
        if (analyticsRequest !== analyticsRequestRef.current) return;
        setAnalytics(null);
        setAnalyticsError(error instanceof Error ? error.message : "Could not load database analytics.");
      } finally {
        if (analyticsRequest === analyticsRequestRef.current) setAnalyticsLoading(false);
      }
    })();

    await Promise.all([statsTask, analyticsTask]);
  }, [supabase]);

  const loadRecords = useCallback(async (targetSection: AdminSection, userSearch = "") => {
    if (!supabase) {
      setLoading(false);
      return false;
    }
    setLoading(true);
    let result: { data: unknown[] | null; error: { message: string } | null } = { data: [], error: null };
    const limit = 100;
    try {
      switch (targetSection) {
      case "users":
        result = await supabase.rpc("admin_search_users", { search_text: userSearch, result_limit: limit });
        break;
      case "events":
        result = await supabase.from("events").select("id,slug,title,description,status,is_featured,organizer_id,starts_at,ends_at,registration_deadline,venue,created_at,registration_count,max_participants").order("created_at", { ascending: false }).limit(limit);
        break;
      case "organizers":
        result = await supabase.from("event_organizers").select("event_id,user_id,organizer_role,created_at").order("created_at", { ascending: false }).limit(limit);
        break;
      case "teams":
        result = await supabase.from("teams").select("id,name,username,leader_id,visibility,status,max_members,created_at").order("created_at", { ascending: false }).limit(limit);
        break;
      case "announcements": {
        const fullResult = await supabase.from("platform_announcements").select("id,title,body,is_published,is_pinned,published_at,updated_at,created_at,created_by").order("created_at", { ascending: false }).limit(limit);
        if (fullResult.error && /is_pinned|column/i.test(fullResult.error.message)) {
          const fallbackResult = await supabase.from("platform_announcements").select("id,title,body,is_published,published_at,updated_at,created_at,created_by").order("created_at", { ascending: false }).limit(limit);
          result = {
            data: (fallbackResult.data ?? []).map((row) => ({ ...row, is_pinned: false })) as unknown as Array<Record<string, unknown>>,
            error: fallbackResult.error,
          };
        } else {
          result = fullResult;
        }
        break;
      }
      case "settings":
        result = await supabase.from("platform_settings").select("key,value,updated_at,updated_by").order("key");
        break;
      case "roles":
        result = await supabase.from("user_roles").select("user_id,role,created_at").order("created_at", { ascending: false }).limit(limit);
        break;
      case "audit":
        result = await supabase.from("admin_audit_logs").select("id,actor_id,action,entity,entity_id,details,created_at").order("created_at", { ascending: false }).limit(limit);
        break;
        default:
          result = { data: [], error: null };
      }
    } catch (error) {
      console.error(`Could not load Super Admin ${targetSection} records.`, error);
      notify("Could not load records. Check the connection and try again.", true);
      setLoading(false);
      return false;
    }
    if (result.error) notify(result.error.message, true);
    else {
      const loaded = (result.data ?? []) as Array<Record<string, unknown>>;
      setRecords(loaded);
      if (targetSection === "settings") {
        setSettings(Object.fromEntries(loaded.map((row) => [String(row.key), row.value])));
        setSettingsReady(true);
      }
    }
    setLoading(false);
    return !result.error;
  }, [notify, supabase]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStats();
      if (section !== "users") void loadRecords(section);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadRecords, loadStats, section]);

  useEffect(() => {
    const interval = setInterval(() => {
      void loadStats();
      if (section === "users") void loadRecords("users", search);
      else void loadRecords(section);
    }, 30_000);
    return () => clearInterval(interval);
  }, [loadRecords, loadStats, search, section]);

  useEffect(() => {
    if (section !== "users") return;
    const timer = setTimeout(() => void loadRecords("users", search), 300);
    return () => clearTimeout(timer);
  }, [loadRecords, search, section]);

  const runAction = async (action: string, entity: string, id?: string, value: Record<string, unknown> = {}) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("admin_manage", {
      action_name: action,
      entity_name: entity,
      target_id: id ?? null,
      action_value: value,
    });
    if (error) {
      notify(error.message, true);
      return false;
    }
    notify("Administrative action completed and recorded.");
    await Promise.all([loadRecords(section), loadStats()]);
    return true;
  };

  const manageAnnouncement = async (action: string, id: string | null, value: Record<string, unknown> = {}) => {
    if (!supabase || announcementBusy) return false;
    setAnnouncementBusy(true);
    try {
      const rpcResult = await supabase.rpc("manage_eventify_announcement", {
        action_name: action,
        target_announcement_id: id,
        action_value: value,
      });
      let error = rpcResult.error;

      if (error?.code === "PGRST202") {
        if (action === "save") {
          const title = String(value.title ?? "").trim();
          const body = String(value.body ?? "").trim();
          const isPublished = value.is_published === true;
          if (!title || !body) {
            notify("Announcement title and message are required.", true);
            return false;
          }
          const fallback = id
            ? await supabase.from("platform_announcements").update({ title, body, is_published: isPublished, published_at: isPublished ? new Date().toISOString() : null }).eq("id", id)
            : await supabase.from("platform_announcements").insert({ title, body, is_published: isPublished, published_at: isPublished ? new Date().toISOString() : null, created_by: userId });
          error = fallback.error;
        } else if (action === "publish") {
          const fallback = await supabase.from("platform_announcements").update({ is_published: value.is_published === true }).eq("id", id ?? "");
          error = fallback.error;
        } else if (action === "pin") {
          const fallback = await supabase.from("platform_announcements").update({ is_pinned: value.is_pinned === true }).eq("id", id ?? "");
          error = fallback.error;
        } else if (action === "delete") {
          const fallback = await supabase.from("platform_announcements").delete().eq("id", id ?? "");
          error = fallback.error;
        }
      }

      if (error) {
        notify(error.message, true);
        return false;
      }
      notify("Official announcement saved and recorded.");
      await loadRecords("announcements");
      return true;
    } catch (error) {
      console.error("Could not manage an official Eventify announcement.", error);
      notify("Could not save this official announcement. Check the connection and try again.", true);
      return false;
    } finally {
      setAnnouncementBusy(false);
    }
  };

  const confirmAction = async (label: string, action: string, entity: string, id: string, value: Record<string, unknown> = {}) => {
    if (!window.confirm(`${label}\n\nThis action will be recorded in the platform audit log. Continue?`)) return;
    await runAction(action, entity, id, value);
  };

  const createAnnouncement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const saved = await manageAnnouncement("save", null, {
      title: String(formData.get("title") ?? ""),
      body: String(formData.get("body") ?? ""),
      is_published: formData.get("published") === "on",
    });
    if (saved) form.reset();
  };

  const saveOrganizationSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      notify("Connect Supabase before saving organization identity.", true);
      return;
    }

    const data = new FormData(event.currentTarget);
    const values: Array<[string, string]> = [
      ["platform_name", String(data.get("platform_name") ?? "")],
      ["organization_tagline", String(data.get("organization_tagline") ?? "")],
      ["homepage_headline", String(data.get("homepage_headline") ?? "")],
      ["organization_positioning", String(data.get("organization_positioning") ?? "")],
      ["organization_purpose", String(data.get("organization_purpose") ?? "")],
      ["organization_vision", String(data.get("organization_vision") ?? "")],
      ["organization_mission", String(data.get("organization_mission") ?? "")],
      ["organization_focus_areas", String(data.get("organization_focus_areas") ?? "")],
      ["organization_objectives", String(data.get("organization_objectives") ?? "")],
      ["logo_url", String(data.get("logo_url") ?? "")],
      ["homepage_banner_url", String(data.get("homepage_banner_url") ?? "")],
      ["favicon_url", String(data.get("favicon_url") ?? "")],
      ["homepage_hero_image_url", String(data.get("homepage_hero_image_url") ?? "")],
      ["organization_about", String(data.get("organization_about") ?? "")],
      ["organization_contact_email", String(data.get("organization_contact_email") ?? "")],
      ["organization_contact_phone", String(data.get("organization_contact_phone") ?? "")],
      ["organization_contact_address", String(data.get("organization_contact_address") ?? "")],
      ["homepage_primary_cta_label", String(data.get("homepage_primary_cta_label") ?? "")],
      ["homepage_primary_cta_href", String(data.get("homepage_primary_cta_href") ?? "")],
      ["homepage_secondary_cta_label", String(data.get("homepage_secondary_cta_label") ?? "")],
      ["homepage_secondary_cta_href", String(data.get("homepage_secondary_cta_href") ?? "")],
    ];

    setBusy(true);
    try {
      const { error } = await supabase.rpc("admin_save_organization_identity", {
        identity_settings: Object.fromEntries(values),
      });
      if (error) {
        notify(error.message, true);
        return;
      }

      const refreshed = await loadRecords("settings");
      if (refreshed) notify("Organization identity saved and recorded.");
    } catch (error) {
      console.error("Could not save Eventify organization identity.", error);
      notify("Could not save organization identity. Check the connection and try again.", true);
    } finally {
      setBusy(false);
    }
  };

  const uploadBrandAsset = async (asset: "logo" | "banner" | "favicon" | "hero", file: File | undefined) => {
    if (!file) return;
    if (!supabase) {
      notify("Connect Supabase before uploading organization brand assets.", true);
      return;
    }

    setUploadingAsset(asset);
    const formData = new FormData();
    formData.set("asset", asset);
    formData.set("file", file);

    try {
      const response = await fetch("/admin/organization-assets", { method: "POST", body: formData });
      const result = await response.json() as { url?: unknown; error?: unknown };
      if (!response.ok || typeof result.url !== "string") {
        notify(typeof result.error === "string" ? result.error : "Could not upload the image.", true);
        return;
      }

      const settingKeys = { logo: "logo_url", banner: "homepage_banner_url", favicon: "favicon_url", hero: "homepage_hero_image_url" } as const;
      const { error } = await supabase.rpc("admin_set_organization_setting", {
        setting_key: settingKeys[asset],
        setting_value: result.url,
      });
      if (error) {
        notify(error.message, true);
        return;
      }

      const refreshed = await loadRecords("settings");
      if (refreshed) notify(`${humanize(asset)} uploaded and saved.`);
    } catch (error) {
      console.error("Could not upload an Eventify brand asset.", error);
      notify("The image upload could not reach the server. Please try again.", true);
    } finally {
      setUploadingAsset(null);
    }
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values: Array<[string, unknown]> = [
      ["homepage_announcement", String(data.get("homepage_announcement") ?? "")],
      ["maintenance_mode", data.get("maintenance_mode") === "on"],
      ["registration_enabled", data.get("registration_enabled") === "on"],
      ["platform_policies", String(data.get("platform_policies") ?? "")],
    ];
    setBusy(true);
    for (const [key, value] of values) {
      const saved = await runAction("platform_setting", "setting", undefined, { key, value });
      if (!saved) {
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    await loadRecords("settings");
  };

  const setActiveSection = (next: AdminSection) => {
    setSection(next);
    const url = next === "overview" ? "/admin" : `/admin?section=${next}`;
    window.history.replaceState(null, "", url);
  };

  const filteredRecords = records.filter((row) => {
    const text = Object.entries(row).map(([key, value]) => {
          if (value && typeof value === "object") return `${key} ${JSON.stringify(value)}`; 
          return `${key} ${String(value ?? "")}`; 
    }).join(" ").toLowerCase();
    return text.includes(search.toLowerCase());
  });

  const pageTitle = sectionMeta[section];
  const metricGroups = [
    { title: "People", metrics: [["Total users", stats?.total_users], ["Active · 30 days", stats?.active_users]] },
    { title: "Events", metrics: [["All events", stats?.total_events], ["Awaiting review", stats?.pending_events], ["Published", stats?.published_events], ["Registrations", stats?.total_registrations]] },
    { title: "Teams", metrics: [["Teams", stats?.total_teams]] },
  ] as const;
  const maxChart = Math.max(1, ...(analytics ?? []).flatMap((item) => [item.users, item.events, item.teams, item.registrations, item.team_messages]));

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-[9px] font-bold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">Super admin control center</p><h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">{pageTitle.title}</h1><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{pageTitle.subtitle}</p></div>
        <div className="flex items-center gap-2"><span className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[9px] text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400"><span className="size-1.5 rounded-full bg-emerald-500" /> Auto-refresh · 30s</span><button type="button" onClick={() => { void loadStats(); void loadRecords(section); }} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-[9px] font-semibold hover:border-violet-400 dark:border-white/10 dark:bg-white/[0.03]">Refresh</button></div>
      </header>

      {notice && <div role={errorNotice ? "alert" : "status"} className={cn("flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs", errorNotice ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300" : "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300")}><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}
      {!supabase && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-700">Configure the Supabase public URL and publishable key to load live administration data.</div>}
      {statsError && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300">Dashboard statistics: {statsError}</div>}
      {analyticsError && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300">Database analytics: {analyticsError}</div>}
      {editingAnnouncement && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingAnnouncement(null); }}>
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-announcement-title"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!editingAnnouncement) return;
            const formData = new FormData(event.currentTarget);
            const saved = await manageAnnouncement("save", editingAnnouncement.id, {
              title: String(formData.get("title") ?? ""),
              body: String(formData.get("body") ?? ""),
              is_published: formData.get("published") === "on",
            });
            if (saved) setEditingAnnouncement(null);
          }}
          className="w-full max-w-xl rounded-2xl border bg-[var(--surface)] p-5 shadow-2xl sm:p-7"
        >
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="edit-announcement-title" className="text-sm font-bold">Edit official announcement</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Changes are recorded in the admin audit log.</p></div>
            <button type="button" onClick={() => setEditingAnnouncement(null)} aria-label="Close announcement editor" className="grid size-8 place-items-center rounded-lg border"><X size={14} /></button>
          </div>
          <label className="mt-4 block text-[10px] font-semibold">Headline<input name="title" defaultValue={editingAnnouncement.title} required minLength={3} maxLength={140} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" /></label>
          <label className="mt-3 block text-[10px] font-semibold">Message<textarea name="body" defaultValue={editingAnnouncement.body} required minLength={5} maxLength={5000} className="mt-1.5 min-h-36 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" /></label>
          <label className="mt-3 flex items-center gap-2 text-[10px]"><input name="published" type="checkbox" defaultChecked={editingAnnouncement.is_published} className="accent-violet-500" /> Published</label>
          <button type="submit" disabled={announcementBusy} className="mt-5 min-h-10 rounded-lg bg-violet-600 px-4 text-[10px] font-bold text-white disabled:opacity-50">{announcementBusy ? "Saving…" : "Save announcement"}</button>
        </form>
      </div>}

      {section === "overview" && <>
        <div className="grid border-y border-slate-200/80 bg-white dark:border-white/[0.07] dark:bg-white/[0.025] sm:grid-cols-3">
          {metricGroups.map((group, groupIndex) => (
            <section key={group.title} className={cn("px-4 py-4 sm:px-5 sm:py-5", groupIndex > 0 && "border-t border-slate-200/80 dark:border-white/[0.07] sm:border-l sm:border-t-0")}>
              <h2 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">{group.title}</h2>
              <dl className="mt-3 space-y-2.5">
                {group.metrics.map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4">
                    <dt className="text-[11px] text-slate-600 dark:text-slate-400">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums tracking-tight">{value === undefined ? statsLoading ? "—" : "Unavailable" : metricValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
          <section className="rounded-xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div className="flex items-start justify-between">
              <div><h2 className="text-xs font-bold">Platform pulse</h2><p className="mt-1 text-[9px] text-slate-500">Latest 12 months · records by creation month</p></div>
              <Activity size={15} className="text-violet-500" />
            </div>
            {analytics?.length ? <div className="mt-6 grid grid-cols-12 gap-2">{analytics.map((month) => (
              <div key={month.month} className="flex min-w-0 flex-col items-center gap-2">
                <div className="flex h-36 w-full items-end justify-center gap-0.5 sm:gap-1">
                  {[[month.users, "bg-violet-500"], [month.events, "bg-blue-500"], [month.teams, "bg-cyan-500"], [month.registrations, "bg-emerald-500"], [month.team_messages, "bg-pink-500"]].map(([value, color], index) => (
                    <span key={index} title={String(value)} className={cn("w-1 rounded-t-sm sm:w-2", String(color))} style={{ height: `${Math.max(3, Math.round(Number(value) / maxChart * 100))}%` }} />
                  ))}
                </div>
                <span className="truncate text-[8px] text-slate-500">{month.month}</span>
              </div>
            ))}</div> : <div className="grid h-44 place-items-center text-center"><div><Activity size={20} className="mx-auto text-slate-400" /><p className="mt-2 text-[10px] text-slate-500">{analyticsLoading ? "Loading database analytics…" : analyticsError ? "Database analytics are unavailable. Refresh to retry." : analytics === null ? "Analytics are unavailable. Refresh to retry." : "No platform activity recorded for this reporting period."}</p></div></div>}
            <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
              {[["Users", "bg-violet-500"], ["Events", "bg-blue-500"], ["Teams", "bg-cyan-500"], ["Registrations", "bg-emerald-500"], ["Team messages", "bg-pink-500"]].map(([label, color]) => (
                <span key={label} className="inline-flex items-center gap-1.5 text-[9px] text-slate-500"><span className={cn("size-2 rounded-sm", color)} />{label}</span>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div className="flex items-start justify-between"><div><h2 className="text-xs font-bold">Needs attention</h2><p className="mt-1 text-[9px] text-slate-500">Queues requiring an administrator</p></div><Shield size={15} className="text-amber-500" /></div>
            <button type="button" onClick={() => setActiveSection("events")} className="mt-4 flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left hover:border-violet-300 dark:border-white/[0.06]">
              <span className="grid size-8 place-items-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-300"><CalendarDays size={14} /></span>
              <span className="min-w-0 flex-1 text-[10px] font-medium">Pending event reviews</span>
              <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[9px] font-bold text-amber-700 dark:text-amber-300">{stats?.pending_events === undefined ? statsLoading ? "—" : "Unavailable" : metricValue(stats.pending_events)}</span>
              <ArrowUpRight size={13} className="text-slate-400" />
            </button>
            <div className="mt-4 rounded-xl bg-slate-50 p-3 dark:bg-white/[0.03]"><p className="text-[9px] font-semibold">Security status</p><p className="mt-1 text-[9px] leading-4 text-slate-500">This workspace is gated by a server-verified Super Admin role. Privileged database actions are role-checked and audited.</p></div>
          </section>
        </div>
      </>}

      {section === "analytics" && <section className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]"><h2 className="text-sm font-bold">Platform activity</h2><p className="mt-1 text-[10px] text-slate-500">Live database aggregates. No sample or simulated records.</p>{analytics?.length ? <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{analytics.map((month) => <article key={month.month} className="rounded-xl border border-slate-100 p-4 dark:border-white/[0.06]"><p className="text-[10px] font-bold">{month.month}</p><div className="mt-3 grid grid-cols-2 gap-3">{[["Users", month.users], ["Events", month.events], ["Teams", month.teams], ["Registrations", month.registrations], ["Team messages", month.team_messages]].map(([label, value]) => <div key={label}><p className="text-[9px] text-slate-500">{label}</p><p className="mt-1 text-sm font-bold">{metricValue(Number(value))}</p></div>)}</div></article>)}</div> : <p className="mt-5 py-10 text-center text-xs text-slate-500">{analyticsLoading ? "Loading database analytics…" : analyticsError ? "Database analytics are unavailable. Refresh to retry." : analytics === null ? "Analytics are unavailable. Refresh to retry." : analytics.length === 0 ? "No activity has been recorded for this period." : ""}</p>}</section>}

      {section === "announcements" && <>
        <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
          <form onSubmit={createAnnouncement} className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <h2 className="text-xs font-bold">Create announcement</h2><p className="mt-1 text-[9px] text-slate-500">Only an active Super Admin can publish official notices.</p>
            <label className="mt-4 block text-[9px] font-semibold">Headline<input name="title" required minLength={3} maxLength={140} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" /></label>
            <label className="mt-3 block text-[9px] font-semibold">Message<textarea name="body" required minLength={5} maxLength={5000} className="mt-1.5 min-h-32 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" /></label>
            <label className="mt-3 flex items-center gap-2 text-[9px]"><input name="published" type="checkbox" defaultChecked className="accent-violet-500" /> Publish immediately</label>
            <button type="submit" disabled={!supabase || announcementBusy} className="mt-4 min-h-10 w-full rounded-lg bg-violet-600 text-[10px] font-bold text-white hover:bg-violet-500 disabled:opacity-50">{announcementBusy ? "Saving…" : "Save announcement"}</button>
          </form>
          <RecordsTable
            section={section}
            records={filteredRecords}
            loading={loading}
            search={search}
            setSearch={setSearch}
            runAction={runAction}
            confirmAction={confirmAction}
            manageAnnouncement={manageAnnouncement}
            setEditingAnnouncement={(row) => setEditingAnnouncement({
              id: String(row.id ?? ""),
              title: String(row.title ?? ""),
              body: String(row.body ?? ""),
              is_published: row.is_published === true,
            })}
          />
        </div>
      </>}

      {section === "settings" && <div className="space-y-5">
        <form key={settingsReady ? "identity-loaded" : "identity-initial"} onSubmit={saveOrganizationSettings} className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
          <div className="mb-5">
            <h2 className="text-sm font-bold">Organization identity</h2>
            <p className="mt-1 max-w-3xl text-[10px] leading-5 text-slate-500">These approved details are shown publicly across Eventify. Keep copy grounded in the organization’s real purpose, work, and opportunities.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-[9px] font-semibold">Organization name
              <input name="platform_name" defaultValue={String(settings.platform_name ?? DEFAULT_ORGANIZATION_IDENTITY.name)} required maxLength={120} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Brand tagline
              <input name="organization_tagline" defaultValue={String(settings.organization_tagline ?? DEFAULT_ORGANIZATION_IDENTITY.tagline)} maxLength={160} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Homepage headline
              <input name="homepage_headline" defaultValue={String(settings.homepage_headline ?? DEFAULT_ORGANIZATION_IDENTITY.homepageHeadline)} maxLength={140} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Brand positioning
              <textarea name="organization_positioning" defaultValue={String(settings.organization_positioning ?? DEFAULT_ORGANIZATION_IDENTITY.positioning)} maxLength={500} className="mt-1.5 min-h-20 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Purpose
              <textarea name="organization_purpose" defaultValue={String(settings.organization_purpose ?? DEFAULT_ORGANIZATION_IDENTITY.purpose)} maxLength={1500} className="mt-1.5 min-h-24 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Vision
              <textarea name="organization_vision" defaultValue={String(settings.organization_vision ?? DEFAULT_ORGANIZATION_IDENTITY.vision)} maxLength={1500} className="mt-1.5 min-h-24 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Mission
              <textarea name="organization_mission" defaultValue={String(settings.organization_mission ?? DEFAULT_ORGANIZATION_IDENTITY.mission)} maxLength={3000} className="mt-1.5 min-h-28 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Focus areas <span className="font-normal text-slate-500">· one per line</span>
              <textarea name="organization_focus_areas" defaultValue={String(settings.organization_focus_areas ?? DEFAULT_ORGANIZATION_IDENTITY.focusAreas.join("\n"))} maxLength={2000} className="mt-1.5 min-h-52 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Core objectives <span className="font-normal text-slate-500">· one per line</span>
              <textarea name="organization_objectives" defaultValue={String(settings.organization_objectives ?? DEFAULT_ORGANIZATION_IDENTITY.objectives.join("\n"))} maxLength={4000} className="mt-1.5 min-h-52 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Logo image URL
              <input name="logo_url" type="url" defaultValue={String(settings.logo_url ?? "")} maxLength={2048} placeholder="Upload an image below or enter an HTTPS URL" className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Homepage banner image URL
              <input name="homepage_banner_url" type="url" defaultValue={String(settings.homepage_banner_url ?? "")} maxLength={2048} placeholder="Upload an image below or enter an HTTPS URL" className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Favicon URL
              <input name="favicon_url" type="url" defaultValue={String(settings.favicon_url ?? "")} maxLength={2048} placeholder="Upload an .ico or PNG below" className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Homepage hero image URL
              <input name="homepage_hero_image_url" type="url" defaultValue={String(settings.homepage_hero_image_url ?? "")} maxLength={2048} placeholder="Upload an image below or enter an HTTPS URL" className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">About us
              <textarea name="organization_about" defaultValue={String(settings.organization_about ?? "")} maxLength={5000} className="mt-1.5 min-h-28 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Public contact email
              <input name="organization_contact_email" type="email" defaultValue={String(settings.organization_contact_email ?? "")} maxLength={320} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Public contact phone
              <input name="organization_contact_phone" defaultValue={String(settings.organization_contact_phone ?? "")} maxLength={40} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Public contact address
              <textarea name="organization_contact_address" defaultValue={String(settings.organization_contact_address ?? "")} maxLength={500} className="mt-1.5 min-h-16 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs leading-5 outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Primary CTA label
              <input name="homepage_primary_cta_label" defaultValue={String(settings.homepage_primary_cta_label ?? DEFAULT_ORGANIZATION_IDENTITY.primaryCtaLabel)} maxLength={60} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Primary CTA link
              <input name="homepage_primary_cta_href" defaultValue={String(settings.homepage_primary_cta_href ?? DEFAULT_ORGANIZATION_IDENTITY.primaryCtaHref)} maxLength={500} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Secondary CTA label
              <input name="homepage_secondary_cta_label" defaultValue={String(settings.homepage_secondary_cta_label ?? DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaLabel)} maxLength={60} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold">Secondary CTA link
              <input name="homepage_secondary_cta_href" defaultValue={String(settings.homepage_secondary_cta_href ?? DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaHref)} maxLength={500} className="mt-1.5 min-h-10 w-full rounded-lg border bg-transparent px-3 text-xs outline-none focus:border-violet-400" />
            </label>
          </div>
          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.06] sm:grid-cols-2">
            {([
              ["logo", "Upload organization logo"],
              ["favicon", "Upload favicon"],
              ["banner", "Upload homepage banner"],
              ["hero", "Upload homepage hero image"],
            ] as const).map(([asset, label]) => (
              <label key={asset} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border border-dashed border-slate-300 px-3 text-[10px] font-semibold hover:border-violet-400 dark:border-white/15">
                <span className="inline-flex min-w-0 items-center gap-2"><Upload size={14} className="shrink-0 text-violet-500" />{uploadingAsset === asset ? "Uploading…" : label}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingAsset !== null || busy} onChange={(event) => { const file = event.currentTarget.files?.[0]; void uploadBrandAsset(asset, file); event.currentTarget.value = ""; }} className="sr-only" />
                <span className="shrink-0 text-[9px] text-slate-500">JPEG, PNG, WebP, ICO · up to 10 MB</span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[9px] leading-4 text-slate-500">Uploaded brand images are publicly visible. Only active Super Admins can upload or replace them.</p>
          <button type="submit" disabled={!supabase || busy || uploadingAsset !== null} className="mt-5 min-h-10 rounded-lg bg-violet-600 px-4 text-[10px] font-bold text-white disabled:opacity-50">{busy ? "Saving identity…" : "Save organization identity"}</button>
        </form>

        <form key={settingsReady ? "platform-loaded" : "platform-initial"} onSubmit={saveSettings} className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
          <div className="mb-5"><h2 className="text-sm font-bold">Platform operations</h2><p className="mt-1 text-[10px] text-slate-500">Operational controls remain separate from public organization identity.</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-[9px] font-semibold sm:col-span-2">Homepage announcement
              <textarea name="homepage_announcement" defaultValue={String(settings.homepage_announcement ?? "")} maxLength={2000} className="mt-1.5 min-h-20 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs outline-none focus:border-violet-400" />
            </label>
            <label className="text-[9px] font-semibold sm:col-span-2">Platform policies
              <textarea name="platform_policies" defaultValue={String(settings.platform_policies ?? "")} maxLength={8000} className="mt-1.5 min-h-28 w-full rounded-lg border bg-transparent px-3 py-2.5 text-xs outline-none focus:border-violet-400" />
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-5 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
            <label className="inline-flex items-center gap-2 text-[10px]"><input name="maintenance_mode" type="checkbox" defaultChecked={settings.maintenance_mode === true} className="accent-violet-500" /> Maintenance mode</label>
            <label className="inline-flex items-center gap-2 text-[10px]"><input name="registration_enabled" type="checkbox" defaultChecked={settings.registration_enabled !== false} className="accent-violet-500" /> New registrations enabled</label>
          </div>
          <button type="submit" disabled={busy} className="mt-5 min-h-10 rounded-lg bg-violet-600 px-4 text-[10px] font-bold text-white disabled:opacity-50">{busy ? "Saving settings…" : "Save platform settings"}</button>
        </form>
      </div>}

      {!["overview", "analytics", "announcements", "settings"].includes(section) && <RecordsTable section={section} records={filteredRecords} loading={loading} search={search} setSearch={setSearch} runAction={runAction} confirmAction={confirmAction} />}
      <p className="text-right text-[9px] text-slate-400">Session {userId.slice(0, 8)} · Statistics are queried directly from Supabase</p>
    </div>
  );
}

function RecordsTable({
  section,
  records,
  loading,
  search,
  setSearch,
  runAction,
  confirmAction,
  manageAnnouncement,
  setEditingAnnouncement,
}: {
  section: AdminSection;
  records: Array<Record<string, unknown>>;
  loading: boolean;
  search: string;
  setSearch: (value: string) => void;
  runAction: (action: string, entity: string, id?: string, value?: Record<string, unknown>) => Promise<boolean | undefined>;
  confirmAction: (label: string, action: string, entity: string, id: string, value?: Record<string, unknown>) => Promise<void>;
  manageAnnouncement?: (action: string, id: string | null, value?: Record<string, unknown>) => Promise<boolean>;
  setEditingAnnouncement?: (row: Record<string, unknown>) => void;
}) {
  const [targetUser, setTargetUser] = useState("");
  const [targetRole, setTargetRole] = useState("admin");
  const [editingEvent, setEditingEvent] = useState<Record<string, unknown> | null>(null);
  const columns = section === "users" ? ["full_name", "username", "institution", "account_status", "is_verified", "created_at"]
    : section === "events" ? ["title", "description", "status", "is_featured", "registration_count", "starts_at", "created_at"]
      : section === "organizers" ? ["user_id", "event_id", "organizer_role", "created_at"]
        : section === "teams" ? ["name", "username", "leader_id", "visibility", "status", "max_members"]
          : section === "roles" ? ["user_id", "role", "created_at"]
                    : section === "announcements" ? ["title", "is_published", "is_pinned", "published_at", "updated_at"]
                    : section === "settings" ? ["key", "value", "updated_at"]
                      : section === "audit" ? ["action", "entity", "entity_id", "actor_id", "created_at"]
                        : ["id", "status", "created_at"];
  const recordId = (row: Record<string, unknown>) => String(row.id ?? row.user_id ?? row.key ?? "");

  const actionsFor = (row: Record<string, unknown>) => {
    if (section === "users") return <>
      <ActionButton label={row.is_verified ? "Unverify account" : "Verify account"} onClick={() => void runAction("verify", "user", String(row.id), { verified: !row.is_verified })} />
      <select aria-label={`Set account status for ${String(row.username)}`} value={String(row.account_status ?? "active")} onChange={(event) => void confirmAction(`Set this account to ${event.target.value}?`, "account_status", "user", String(row.id), { status: event.target.value })} className="h-8 rounded-md border bg-transparent px-2 text-[9px]"><option value="active">Active</option><option value="suspended">Suspend</option><option value="banned">Ban</option></select>
      <button type="button" title="Manage roles" onClick={() => { setTargetUser(String(row.id)); document.getElementById("role-grant")?.scrollIntoView({ behavior: "smooth" }); }} className="grid size-8 place-items-center rounded-md border text-slate-500 hover:text-violet-500"><Shield size={13} /></button>
    </>;
    if (section === "events") return <div className="flex flex-wrap gap-1"><ActionButton label="Edit" onClick={() => setEditingEvent(row)} />{["Approved", "Rejected", "Published", "Cancelled"].map((status) => <ActionButton key={status} label={status} onClick={() => void confirmAction(`${status} this event?`, "event_status", "event", String(row.id), { status, reason: "Not approved by platform administration." })} />)}<ActionButton label={row.is_featured ? "Unfeature" : "Feature"} onClick={() => void runAction("feature_event", "event", String(row.id), { featured: !row.is_featured })} /><ActionButton label="Remove" danger onClick={() => void confirmAction("Permanently remove this event and registrations?", "delete_event", "event", String(row.id))} /></div>;
    if (section === "organizers") return <select aria-label={`Set organizer role for ${String(row.user_id)}`} value={String(row.organizer_role)} onChange={(event) => void confirmAction(`Set this event organizer to ${event.target.value}?`, "organizer_role", "event_organizer", String(row.event_id), { user_id: row.user_id, role: event.target.value })} className="h-8 rounded-md border bg-transparent px-2 text-[9px]"><option value="owner">Owner</option><option value="manager">Manager</option></select>;
    if (section === "teams") return <div className="flex flex-wrap gap-1"><ActionButton label={row.status === "suspended" ? "Restore" : "Suspend"} onClick={() => void confirmAction(`${row.status === "suspended" ? "Restore" : "Suspend"} this team?`, "team_status", "team", String(row.id), { status: row.status === "suspended" ? "active" : "suspended" })} /><ActionButton label="Change leader" onClick={() => { const memberId = window.prompt("Enter the UUID of an existing team member to become leader", String(row.leader_id ?? "")); if (memberId) void runAction("team_leader", "team", String(row.id), { user_id: memberId }); }} /><ActionButton label="Remove" danger onClick={() => void confirmAction("Permanently remove this team and its data?", "delete_team", "team", String(row.id))} /></div>;
    if (section === "roles") return <div className="flex gap-1"><ActionButton label="Remove role" danger onClick={() => void confirmAction(`Remove the ${String(row.role)} role from this user?`, "role", "user", String(row.user_id), { role: row.role, enabled: false })} /></div>;
    if (section === "announcements") return <div className="flex flex-wrap gap-1">
      <ActionButton label="Edit" onClick={() => setEditingAnnouncement?.(row)} />
      <ActionButton label={row.is_published ? "Unpublish" : "Publish"} onClick={() => void manageAnnouncement?.("publish", String(row.id), { is_published: !row.is_published })} />
      <ActionButton label={row.is_pinned ? "Unpin" : "Pin"} onClick={() => void manageAnnouncement?.("pin", String(row.id), { is_pinned: !row.is_pinned })} />
      <ActionButton label="Delete" danger onClick={() => {
        if (window.confirm("Delete this official announcement? This action will be recorded in the platform audit log.")) {
          void manageAnnouncement?.("delete", String(row.id));
        }
      }} />
    </div>;
    return null;
  };

  return <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-white dark:border-white/[0.07] dark:bg-white/[0.025]">
    <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-xs font-bold">{sectionMeta[section].title}</h2><p className="mt-1 text-[9px] text-slate-500">{records.length} records loaded from the database</p>{section === "events" ? <Link href="/admin/events" className="mt-2 inline-flex min-h-8 items-center rounded-md bg-violet-600 px-3 text-[9px] font-bold text-white">Open Event Control Center</Link> : null}</div><label className="relative w-full sm:max-w-xs"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search records" aria-label="Search admin records" className="h-9 w-full rounded-lg border bg-transparent pl-8 pr-3 text-[10px] outline-none focus:border-violet-400" /></label></div>
    {editingEvent && section === "events" && <form onSubmit={async (event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); const submitted = await runAction("edit_event", "event", String(editingEvent.id), { title: String(data.get("title")), description: String(data.get("description")), starts_at: new Date(String(data.get("starts_at"))).toISOString(), ends_at: new Date(String(data.get("ends_at"))).toISOString(), registration_deadline: new Date(String(data.get("registration_deadline"))).toISOString(), max_participants: Number(data.get("max_participants")), venue: String(data.get("venue") ?? "") }); if (submitted) setEditingEvent(null); }} className="grid gap-3 border-b border-slate-100 p-4 dark:border-white/[0.06] sm:grid-cols-2"><label className="text-[9px] font-semibold">Title<input name="title" defaultValue={String(editingEvent.title ?? "")} required minLength={4} maxLength={140} className="mt-1.5 h-9 w-full rounded-lg border bg-transparent px-3 text-[10px]" /></label><label className="text-[9px] font-semibold">Venue<input name="venue" defaultValue={String(editingEvent.venue ?? "")} maxLength={240} className="mt-1.5 h-9 w-full rounded-lg border bg-transparent px-3 text-[10px]" /></label><label className="text-[9px] font-semibold sm:col-span-2">Description<textarea name="description" defaultValue={String(editingEvent.description ?? "")} required minLength={30} maxLength={10000} className="mt-1.5 min-h-24 w-full rounded-lg border bg-transparent p-3 text-[10px]" /></label>{[["starts_at", "Starts"], ["ends_at", "Ends"], ["registration_deadline", "Registration deadline"]].map(([name, label]) => <label key={name} className="text-[9px] font-semibold">{label}<input type="datetime-local" name={name} defaultValue={dateTimeLocal(editingEvent[name])} required className="mt-1.5 h-9 w-full rounded-lg border bg-transparent px-3 text-[10px]" /></label>)}<label className="text-[9px] font-semibold">Maximum participants<input name="max_participants" type="number" defaultValue={Number(editingEvent.max_participants ?? 1)} min={1} required className="mt-1.5 h-9 w-full rounded-lg border bg-transparent px-3 text-[10px]" /></label><div className="flex items-end gap-2"><button type="submit" className="h-9 rounded-lg bg-violet-600 px-4 text-[9px] font-bold text-white">Save event</button><button type="button" onClick={() => setEditingEvent(null)} className="h-9 rounded-lg border px-4 text-[9px] font-semibold">Cancel</button></div></form>}
    {section === "roles" && <form id="role-grant" onSubmit={(event) => { event.preventDefault(); if (targetUser) void runAction("role", "user", targetUser, { role: targetRole, enabled: true }); }} className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-4 dark:border-white/[0.06]"><label className="min-w-56 flex-1 text-[9px] font-semibold">User ID<input value={targetUser} onChange={(event) => setTargetUser(event.target.value)} required className="mt-1.5 h-9 w-full rounded-lg border bg-transparent px-3 text-[10px]" placeholder="Select Manage roles on a user row or paste a UUID" /></label><label className="text-[9px] font-semibold">Role<select value={targetRole} onChange={(event) => setTargetRole(event.target.value)} className="mt-1.5 h-9 rounded-lg border bg-transparent px-3 text-[10px]"><option value="admin">Admin</option><option value="super_admin">Super Admin</option><option value="organizer">Organizer</option><option value="moderator">Moderator</option></select></label><button type="submit" className="h-9 rounded-lg bg-violet-600 px-3 text-[9px] font-bold text-white">Grant role</button></form>}
    {loading ? <div className="space-y-3 p-5">{[0, 1, 2, 3].map((item) => <div key={item} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-white/[0.04]" />)}</div> : records.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-left"><thead><tr className="border-b border-slate-100 dark:border-white/[0.06]">{columns.map((column) => <th key={column} className="px-4 py-3 text-[8px] font-bold uppercase tracking-wider text-slate-400">{humanize(column)}</th>)}<th className="px-4 py-3 text-[8px] font-bold uppercase tracking-wider text-slate-400">Actions</th></tr></thead><tbody>{records.map((row, index) => <tr key={`${recordId(row)}-${index}`} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70 dark:border-white/[0.04] dark:hover:bg-white/[0.02]">{columns.map((column) => <td key={column} className="max-w-64 px-4 py-3 text-[9px] text-slate-600 dark:text-slate-300">{column === "id" ? String(row[column] ?? "").slice(0, 8) : column.endsWith("_at") ? dateTime(row[column]) : column === "value" || column === "details" || column === "message" ? <span className="block max-w-48 truncate" title={JSON.stringify(row[column])}>{JSON.stringify(row[column])}</span> : column === "description" || column === "reason" ? <span className="block max-w-48 truncate" title={String(row[column] ?? "")}>{String(row[column] ?? "—")}</span> : column === "account_status" || column === "status" || column === "role" || column === "report_type" ? <span className={cn("rounded-full px-2 py-1 text-[8px] font-semibold", statusStyle(row[column]))}>{humanize(String(row[column] ?? "unknown"))}</span> : column === "is_verified" || column === "is_featured" || column === "is_published" || column === "is_private" ? String(row[column] ? "Yes" : "No") : <span className="block truncate" title={String(row[column] ?? "")}>{String(row[column] ?? "—")}</span>}</td>)}<td className="px-4 py-3">{actionsFor(row)}</td></tr>)}</tbody></table></div> : <div className="px-5 py-14 text-center"><Eye size={18} className="mx-auto text-slate-400" /><p className="mt-3 text-xs font-semibold">{search ? "No matching records" : "No records to display"}</p><p className="mt-1 text-[9px] text-slate-500">{search ? "Try a different search term." : "This list is backed by the live database and is currently empty."}</p></div>}
  </section>;
}

function ActionButton({ label, onClick, danger = false }: { label: string; onClick: () => void; danger?: boolean }) {
  return <button type="button" onClick={onClick} className={cn("min-h-7 rounded-md border px-2 text-[8px] font-semibold transition", danger ? "border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-400/20 dark:text-rose-300 dark:hover:bg-rose-400/10" : "border-slate-200 text-slate-600 hover:border-violet-300 hover:text-violet-600 dark:border-white/10 dark:text-slate-300 dark:hover:text-violet-300")}>{label}</button>;
}
