"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { ProfileMediaImage } from "@/components/profile-media/profile-media-image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Bot,
  CalendarDays,
  Check,
  Code2,
  Cpu,
  Gamepad2,
  Globe2,
  LockKeyhole,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  Shapes,
  Sparkles,
  Trophy,
  Users,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import type {
  Team,
  TeamActivity,
  TeamAnnouncement,
  TeamCategory,
  TeamEvent,
  TeamInvitation,
  TeamJoinRequest,
  TeamMember,
  TeamMessage,
} from "@/lib/teams/types";
import { cn } from "@/lib/utils";

type Panel = "overview" | "chat" | "members" | "requests" | "events";
type FormFields = {
  name: string;
  username: string;
  category_id: string;
  description: string;
  purpose: string;
  custom_topic: string;
  focus_areas: string;
  focus_description: string;
  skills_required: string;
  rules: string;
  visibility: "public" | "private";
  max_members: string;
  website_url: string;
  facebook_url: string;
  discord_url: string;
  other_social_url: string;
  preferred_experience: "beginner" | "intermediate" | "advanced" | "any";
  beginners_welcome: boolean;
  is_recruiting: boolean;
  joining_mode: "open" | "request" | "invite_only";
};
type DirectoryLoadResult = { ok: true } | { ok: false; message: string; code?: string };
type RankedTeamResult = { team_id: string; member_count: number };
type TeamCreateDraft = { userId: string; requestKey: string; fields: FormFields };

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const TEAM_CREATE_REQUEST_KEY = "eventify.team.create-request-id";
const TEAM_CREATE_DRAFT_KEY = "eventify.team.create-draft";
const TEAM_REALTIME_DIAGNOSTICS = process.env.NODE_ENV === "development";
const TEAM_FOCUS_OPTIONS = [
  "Gaming tournaments",
  "Esports competitions",
  "Hackathons",
  "Robotics projects",
  "Software projects",
  "Learn programming",
  "Authorized cybersecurity research",
  "ICT competitions",
  "Student projects",
  "Other",
];
const TEAM_SKILL_OPTIONS = ["Programming", "UI/UX design", "Robotics", "Cybersecurity", "Project management", "Public speaking"];
const inputClass = "mt-1.5 min-h-10 w-full rounded-lg border bg-[var(--background)] px-3 text-xs outline-none transition focus:border-[var(--accent)]";
const textAreaClass = "mt-1.5 min-h-24 w-full rounded-lg border bg-[var(--background)] px-3 py-2.5 text-xs leading-5 outline-none transition focus:border-[var(--accent)]";

function initials(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "T";
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function mergeTeamMessage(messages: TeamMessage[], incoming: TeamMessage) {
  const existing = messages.find((message) => message.id === incoming.id);
  const merged = existing
    ? messages.map((message) => message.id === incoming.id
      ? { ...message, ...incoming, author: incoming.author ?? message.author }
      : message)
    : [...messages, incoming];
  return merged
    .sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id))
    .slice(-80);
}

function TeamMark({ team, className }: { team: Pick<Team, "name" | "logo_url">; className?: string }) {
  return team.logo_url ? (
    <Image src={team.logo_url} alt="" width={64} height={64} unoptimized className={cn("size-full rounded-xl object-cover", className)} />
  ) : (
    <span className={cn("grid size-full place-items-center rounded-xl bg-[var(--accent-soft)] text-sm font-bold text-[var(--accent)]", className)}>
      {initials(team.name)}
    </span>
  );
}

const categoryIcons: Record<string, LucideIcon> = {
  Bot,
  Code2,
  Cpu,
  Gamepad2,
  Shapes,
  ShieldCheck,
  Trophy,
  Users,
};

function CategoryGlyph({ category, size = 12 }: { category?: TeamCategory; size?: number }) {
  const Icon = category ? categoryIcons[category.icon_name ?? ""] ?? Users : Users;
  return <Icon aria-hidden="true" size={size} />;
}

function PersonMark({ member }: { member: TeamMember["profile"] }) {
  return member?.avatar_url ? (
    <ProfileMediaImage value={member.avatar_url} kind="avatar" ownerId={member?.id} width={40} height={40} alt="" className="size-full rounded-full object-cover" />
  ) : (
    <span className="grid size-full place-items-center rounded-full bg-[var(--surface-raised)] text-[10px] font-semibold text-[var(--accent)]">
      {initials(member?.full_name || member?.username || "Unnamed member")}
    </span>
  );
}

function parseSkills(value: string) {
  return [...new Set(value.split(",").map((skill) => skill.trim()).filter(Boolean).map((skill) => skill.slice(0, 60)))].slice(0, 30);
}

function normalizeTeam(value: unknown): Team {
  const row = value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
  const visibility = row.visibility === "private" ? "private" : "public";
  const socialLinks = row.social_links;
  const preferredExperience = row.preferred_experience;
  const joiningMode = row.joining_mode;
  return {
    ...(row as unknown as Team),
    id: typeof row.id === "string" ? row.id : "",
    name: typeof row.name === "string" ? row.name : "Unnamed team",
    username: typeof row.username === "string" ? row.username : "",
    logo_path: typeof row.logo_path === "string" ? row.logo_path : null,
    banner_path: typeof row.banner_path === "string" ? row.banner_path : null,
    description: typeof row.description === "string" ? row.description : "",
    category_id: typeof row.category_id === "string" ? row.category_id : "",
    skills_required: Array.isArray(row.skills_required)
      ? row.skills_required.filter((skill): skill is string => typeof skill === "string")
      : [],
    rules: typeof row.rules === "string" ? row.rules : "",
    purpose: typeof row.purpose === "string" ? row.purpose : "",
    custom_topic: typeof row.custom_topic === "string" ? row.custom_topic : "",
    focus_areas: Array.isArray(row.focus_areas)
      ? row.focus_areas.filter((focus): focus is string => typeof focus === "string")
      : [],
    focus_description: typeof row.focus_description === "string" ? row.focus_description : "",
    website_url: typeof row.website_url === "string" ? row.website_url : "",
    social_links: socialLinks && typeof socialLinks === "object" && !Array.isArray(socialLinks)
      ? Object.fromEntries(Object.entries(socialLinks).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
      : {},
    preferred_experience: preferredExperience === "beginner"
      || preferredExperience === "intermediate"
      || preferredExperience === "advanced"
      ? preferredExperience
      : "any",
    beginners_welcome: typeof row.beginners_welcome === "boolean" ? row.beginners_welcome : true,
    is_recruiting: typeof row.is_recruiting === "boolean" ? row.is_recruiting : true,
    joining_mode: joiningMode === "open" || joiningMode === "invite_only"
      ? joiningMode
      : visibility === "private" ? "invite_only" : "request",
    visibility,
    max_members: typeof row.max_members === "number" ? row.max_members : 10,
    leader_id: typeof row.leader_id === "string" ? row.leader_id : "",
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
    category: row.category && typeof row.category === "object"
      ? row.category as TeamCategory
      : undefined,
  };
}

function isRankedTeamResult(value: unknown): value is RankedTeamResult {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.team_id === "string"
    && typeof row.member_count === "number"
    && Number.isInteger(row.member_count)
    && row.member_count >= 0;
}

function defaultFields(team?: Team | null, categories: TeamCategory[] = []): FormFields {
  return {
    name: team?.name ?? "",
    username: team?.username ?? "",
    category_id: team?.category_id ?? categories[0]?.id ?? "",
    description: team?.description ?? "",
    purpose: team?.purpose ?? "",
    custom_topic: team?.custom_topic ?? "",
    focus_areas: team?.focus_areas.join(", ") ?? "",
    focus_description: team?.focus_description ?? "",
    skills_required: team?.skills_required.join(", ") ?? "",
    rules: team?.rules ?? "",
    visibility: team?.visibility ?? "public",
    max_members: String(team?.max_members ?? 10),
    website_url: team?.website_url ?? "",
    facebook_url: team?.social_links?.facebook ?? "",
    discord_url: team?.social_links?.discord ?? "",
    other_social_url: team?.social_links?.other ?? "",
    preferred_experience: team?.preferred_experience ?? "any",
    beginners_welcome: team?.beginners_welcome ?? true,
    is_recruiting: team?.is_recruiting ?? true,
    joining_mode: team?.joining_mode ?? (team?.visibility === "private" ? "invite_only" : "request"),
  };
}

function logTeamCreate(stage: string, code?: string) {
  if (process.env.NODE_ENV !== "development") return;
  if (code) console.debug(`[TEAM_CREATE] ${stage}`, { code });
  else console.debug(`[TEAM_CREATE] ${stage}`);
}

export function TeamWorkspace({
  userId,
  initialUsername,
  initialTeam,
  initialTeamRole,
  initialLoadError,
  initialCreate = false,
  initialTab = "discover",
}: {
  userId: string;
  initialUsername?: string;
  initialTeam?: Team | null;
  initialTeamRole?: TeamMember["role"] | null;
  initialLoadError?: string;
  initialCreate?: boolean;
  initialTab?: "discover" | "mine";
}) {
  const router = useRouter();
  const realtimeInstanceId = useId();
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);
  const [categories, setCategories] = useState<TeamCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(!supabase);
  const [directory, setDirectory] = useState<Team[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [sentInvitations, setSentInvitations] = useState<TeamInvitation[]>([]);
  const [team, setTeam] = useState<Team | null>(() => initialTeam ? normalizeTeam(initialTeam) : null);
  const [teamRole, setTeamRole] = useState<TeamMember["role"] | null>(initialTeamRole ?? null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [requests, setRequests] = useState<TeamJoinRequest[]>([]);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [announcements, setAnnouncements] = useState<TeamAnnouncement[]>([]);
  const [activities, setActivities] = useState<TeamActivity[]>([]);
  const [achievements, setAchievements] = useState<Array<{ id: string; title: string; description: string; awarded_at: string }>>([]);
  const [achievementTitle, setAchievementTitle] = useState("");
  const [achievementDescription, setAchievementDescription] = useState("");
  const [events, setEvents] = useState<TeamEvent[]>([]);
  const [linkedEventIds, setLinkedEventIds] = useState<string[]>([]);
  const [pendingRequestId, setPendingRequestId] = useState("");
  const [joinFormOpen, setJoinFormOpen] = useState(false);
  const [joinTarget, setJoinTarget] = useState<Team | null>(null);
  const [joinReason, setJoinReason] = useState("");
  const [joinSkills, setJoinSkills] = useState("");
  const [joinMessage, setJoinMessage] = useState("");
  const [joinExperience, setJoinExperience] = useState<"beginner" | "intermediate" | "advanced" | "any">("any");
  const [submittingJoinRequest, setSubmittingJoinRequest] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [skillFilter, setSkillFilter] = useState("");
  const [recruitingOnly, setRecruitingOnly] = useState(false);
  const [sortMode, setSortMode] = useState<"recent" | "recruiting" | "members">("recent");
  const tab = initialTab;
  const [directoryPage, setDirectoryPage] = useState(0);
  const [hasMoreDirectory, setHasMoreDirectory] = useState(false);
  const [panel, setPanel] = useState<Panel>("overview");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(initialLoadError ?? "");
  const [isError, setIsError] = useState(Boolean(initialLoadError));
  const [formError, setFormError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [formStep, setFormStep] = useState<0 | 1 | 2 | 3>(0);
  const [portalMounted, setPortalMounted] = useState(false);
  const [editing, setEditing] = useState<Team | null>(null);
  const [createdTeamId, setCreatedTeamId] = useState<string | null>(null);
  const [formFields, setFormFields] = useState<FormFields>(() => defaultFields());
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [inviteUsername, setInviteUsername] = useState("");
  const [draft, setDraft] = useState("");
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const messageEndRef = useRef<HTMLDivElement>(null);
  const teamChannelRef = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const pendingTeamMessageBroadcastsRef = useRef(new Map<string, Set<string>>());
  const broadcastTeamMessageRef = useRef<((teamId: string, messageId: string) => void) | null>(null);
  const membersRef = useRef(members);
  const memberLoadIdRef = useRef(0);
  const requestLoadIdRef = useRef(0);
  const messageLoadIdRef = useRef(0);
  const directoryRequestId = useRef(0);
  const teamRequestId = useRef(0);
  const typingSentAt = useRef(0);
  const teamRef = useRef<Team | null>(null);
  const saveInFlightRef = useRef(false);
  const joinSubmitInFlightRef = useRef(false);
  const creationRequestIdRef = useRef<string | null>(null);
  const initialCreateOpenedRef = useRef(false);
  const teamFormDialogRef = useRef<HTMLDivElement>(null);
  const teamFormNameRef = useRef<HTMLInputElement>(null);
  const teamFormTriggerRef = useRef<HTMLElement | null>(null);
  const joinDialogRef = useRef<HTMLDivElement>(null);
  const joinReasonRef = useRef<HTMLTextAreaElement>(null);
  const isDetailPage = Boolean(initialUsername);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setPortalMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    teamRef.current = team;
  }, [team]);

  useEffect(() => {
    if (!initialCreate || !portalMounted || !categoriesLoaded || initialCreateOpenedRef.current) return;

    initialCreateOpenedRef.current = true;
    teamFormTriggerRef.current = null;
    creationRequestIdRef.current = null;
    setEditing(null);
    setFormStep(0);
    setCreatedTeamId(null);
    setFormError("");
    setFormFields(defaultFields(null, categories));
    setLogoFile(null);
    setBannerFile(null);
    setFormOpen(true);
  }, [initialCreate, portalMounted, categoriesLoaded, categories]);

  useEffect(() => {
    if (!formOpen) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : teamFormTriggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => teamFormNameRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault();
        setFormOpen(false);
      }
      if (event.key === "Tab" && teamFormDialogRef.current) {
        const focusable = Array.from(
          teamFormDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => !element.hasAttribute("hidden"));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      window.requestAnimationFrame(() => previouslyFocused?.focus());
    };
  }, [formOpen, saving]);

  useEffect(() => {
    if (!joinFormOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => joinReasonRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !joinSubmitInFlightRef.current) {
        event.preventDefault();
        setJoinFormOpen(false);
        setJoinTarget(null);
      }
      if (event.key === "Tab" && joinDialogRef.current) {
        const focusable = Array.from(
          joinDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((element) => !element.hasAttribute("hidden"));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      window.requestAnimationFrame(() => teamFormTriggerRef.current?.focus());
    };
  }, [joinFormOpen]);

  const fail = useCallback((message: string) => {
    setNotice(message);
    setIsError(true);
  }, []);

  const succeed = useCallback((message: string) => {
    setNotice(message);
    setIsError(false);
  }, []);

  const signAsset = useCallback(async (path: string | null) => {
    if (!supabase || !path) return undefined;
    const { data, error } = await supabase.storage.from("team-media").createSignedUrl(path, 60 * 30);
    if (error) {
      fail(error.message);
      return undefined;
    }
    return data.signedUrl;
  }, [fail, supabase]);

  const hydrateTeams = useCallback(async (rows: Array<Record<string, unknown>>, strict = false) => {
    if (!supabase || !rows.length) return [] as Team[];
    const teamIds = rows.map((row) => row.id as string);
    const [membershipsResult, requestsResult] = await Promise.all([
      supabase.from("team_members").select("team_id,user_id,role")
        .eq("user_id", userId).limit(100),
      supabase.from("team_join_requests").select("team_id")
        .eq("user_id", userId).eq("status", "pending").in("team_id", teamIds),
    ]);
    if (membershipsResult.error || requestsResult.error) {
      const message = membershipsResult.error?.message ?? requestsResult.error?.message ?? "Could not load team memberships.";
      if (strict) throw new Error(message);
      fail(message);
    }
    const roleById = new Map((membershipsResult.data ?? []).map((row) => [row.team_id, row.role as TeamMember["role"]]));
    const pendingIds = new Set((requestsResult.data ?? []).map((row) => row.team_id));
    return Promise.all(rows.map(async (row) => {
      const current = normalizeTeam(row);
      const [{ count, error: countError }, logoUrl, bannerUrl] = await Promise.all([
        supabase.from("team_members").select("user_id", { count: "exact", head: true }).eq("team_id", current.id),
        signAsset(current.logo_path),
        signAsset(current.banner_path),
      ]);
      if (countError) {
        if (strict) throw new Error(countError.message);
        fail(countError.message);
      }
      return {
        ...current,
        category: (row.category as TeamCategory | null) ?? undefined,
        logo_url: logoUrl,
        banner_url: bannerUrl,
        member_count: count ?? 0,
        my_role: roleById.get(current.id),
        has_other_team: (membershipsResult.data ?? []).some((membership) => membership.team_id !== current.id),
        has_pending_request: pendingIds.has(current.id),
      };
    }));
  }, [fail, signAsset, supabase, userId]);

  const loadCategories = useCallback(async () => {
    if (!supabase) {
      setCategoriesLoaded(true);
      return;
    }
    const { data, error } = await supabase.from("team_categories")
      .select("id,name,slug").eq("is_published", true).order("position").order("name");
    if (error) fail(error.message);
    else setCategories((data ?? []) as TeamCategory[]);
    setCategoriesLoaded(true);
  }, [fail, supabase]);

  const loadInvitations = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from("team_invitations")
      .select("id,team_id,invited_user_id,invited_by,status,created_at,expires_at")
      .eq("invited_user_id", userId).eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) {
      fail(error.message);
      return;
    }
    const rows = (data ?? []) as TeamInvitation[];
    const teamIds = [...new Set(rows.map((invitation) => invitation.team_id))];
    const { data: visibleTeams, error: teamError } = teamIds.length
      ? await supabase.from("teams").select("id,name,username,visibility").in("id", teamIds)
      : { data: [], error: null };
    if (teamError) {
      fail(teamError.message);
      return;
    }
    const teamMap = new Map((visibleTeams ?? []).map((item) => [item.id, item]));
    setInvitations(rows.map((invitation) => ({
      ...invitation,
      team: teamMap.get(invitation.team_id) ?? {
        name: "Private team",
        username: "",
        visibility: "private" as const,
      },
    })));
  }, [fail, supabase, userId]);

  const loadSentInvitations = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("team_invitations")
      .select("id,team_id,invited_user_id,invited_by,status,created_at,expires_at")
      .eq("team_id", teamId).eq("status", "pending").order("created_at", { ascending: false });
    if (error) {
      fail(error.message);
      return;
    }
    const rows = (data ?? []) as TeamInvitation[];
    const ids = [...new Set(rows.map((invitation) => invitation.invited_user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name").in("id", ids)
      : { data: [], error: null };
    if (profileError) {
      fail(profileError.message);
      return;
    }
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setSentInvitations(rows.map((invitation) => ({
      ...invitation,
      invitee: profileMap.get(invitation.invited_user_id),
    })));
  }, [fail, supabase]);

  const loadDirectory = useCallback(async (): Promise<DirectoryLoadResult> => {
    if (!supabase) return { ok: false, message: "Supabase is not configured." };
    if (isDetailPage) return { ok: false, message: "Directory refresh is unavailable on a team detail page." };
    const requestId = ++directoryRequestId.current;
    setLoading(true);
    try {
      if (tab === "mine") {
        const { data: membershipRows, error: membershipError } = await supabase.from("team_members")
          .select("team_id").eq("user_id", userId).order("joined_at", { ascending: false });
        if (requestId !== directoryRequestId.current) return { ok: false, message: "A newer team request replaced this one." };
        if (membershipError) {
          fail(membershipError.message);
          return { ok: false, message: membershipError.message, code: membershipError.code };
        }
        const ids = (membershipRows ?? []).map((row) => row.team_id);
        if (!ids.length) {
          setMyTeams([]);
          return { ok: true };
        }
          const { data, error } = await supabase.from("teams")
            .select("*,category:team_categories(id,name,slug)").in("id", ids).order("updated_at", { ascending: false });
        if (requestId !== directoryRequestId.current) return { ok: false, message: "A newer team request replaced this one." };
        if (error) {
          fail(error.message);
          return { ok: false, message: error.message, code: error.code };
        }
        const hydrated = await hydrateTeams((data ?? []) as unknown as Array<Record<string, unknown>>, true);
        if (requestId === directoryRequestId.current) setMyTeams(hydrated);
        return { ok: true };
      }
      let teamRows: Array<Record<string, unknown>> = [];
      if (sortMode === "members") {
        const { data: ranked, error } = await supabase.rpc("discover_public_teams_by_members", {
          category_filter: categoryFilter || null,
          search_query: search.trim(),
          skill_filters: parseSkills(skillFilter),
          only_recruiting: recruitingOnly,
          page_offset: directoryPage * 24,
          page_size: 25,
        });
        if (requestId !== directoryRequestId.current) return { ok: false, message: "A newer team request replaced this one." };
        if (error) {
          fail(error.message);
          return { ok: false, message: error.message, code: error.code };
        }
        if (!Array.isArray(ranked) || !ranked.every(isRankedTeamResult)) {
          throw new Error("The member-ranked team response was invalid.");
        }
        const rankedRows = ranked;
        setHasMoreDirectory(rankedRows.length > 24);
        const ids = rankedRows.slice(0, 24).map((row) => row.team_id);
        if (ids.length) {
          const { data, error: teamError } = await supabase.from("teams")
            .select("*,category:team_categories(id,name,slug)")
            .in("id", ids).eq("status", "active").eq("visibility", "public");
          if (requestId !== directoryRequestId.current) return { ok: false, message: "A newer team request replaced this one." };
          if (teamError) {
            fail(teamError.message);
            return { ok: false, message: teamError.message, code: teamError.code };
          }
          const byId = new Map((data ?? []).map((row) => [row.id, row]));
          teamRows = ids.flatMap((id) => {
            const row = byId.get(id);
            return row ? [row as unknown as Record<string, unknown>] : [];
          });
        }
      } else {
        let query = supabase.from("teams").select("*,category:team_categories(id,name,slug)")
          .eq("visibility", "public").eq("status", "active");
        if (recruitingOnly) query = query.eq("is_recruiting", true);
        if (sortMode === "recruiting") query = query.order("is_recruiting", { ascending: false });
        query = query.order("created_at", { ascending: false })
          .range(directoryPage * 24, directoryPage * 24 + 24);
        if (categoryFilter) query = query.eq("category_id", categoryFilter);
        if (search.trim()) query = query.textSearch("search_document", search.trim(), { type: "websearch", config: "simple" });
        const skillTerms = parseSkills(skillFilter);
        if (skillTerms.length) query = query.overlaps("skills_required", skillTerms);
        const { data, error } = await query;
        if (requestId !== directoryRequestId.current) return { ok: false, message: "A newer team request replaced this one." };
        if (error) {
          fail(error.message);
          return { ok: false, message: error.message, code: error.code };
        }
        setHasMoreDirectory((data ?? []).length > 24);
        teamRows = (data ?? []).slice(0, 24) as unknown as Array<Record<string, unknown>>;
      }
      const hydrated = await hydrateTeams(teamRows, true);
      if (requestId === directoryRequestId.current) setDirectory(hydrated);
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load teams.";
      if (requestId === directoryRequestId.current) fail(message);
      return { ok: false, message };
    } finally {
      if (requestId === directoryRequestId.current) setLoading(false);
    }
  }, [categoryFilter, directoryPage, fail, hydrateTeams, isDetailPage, recruitingOnly, search, skillFilter, sortMode, supabase, tab, userId]);

  const loadTeam = useCallback(async (username: string) => {
    if (!supabase || !username) return;
    const requestId = ++teamRequestId.current;
    setLoading(true);
    try {
      const { data, error } = await supabase.from("teams")
        .select("*,category:team_categories(id,name,slug)")
        .eq("username", username.toLowerCase())
        .maybeSingle();
      if (requestId !== teamRequestId.current) return;
      if (error) {
        fail(`Could not load this team. ${error.message}`);
        return;
      }
      if (!data) {
        setTeam(null);
        setTeamRole(null);
        setPendingRequestId("");
        return;
      }
      const [hydrated] = await hydrateTeams([data as unknown as Record<string, unknown>]);
      if (requestId !== teamRequestId.current) return;
      setTeam(hydrated);
      setTeamRole(hydrated?.my_role ?? null);
      if (hydrated) {
        const { data: requestRow, error: requestError } = await supabase.from("team_join_requests")
          .select("id,status").eq("team_id", hydrated.id).eq("user_id", userId)
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (requestId !== teamRequestId.current) return;
        if (requestError) fail(requestError.message);
        setPendingRequestId(requestRow?.status === "pending" ? requestRow.id : "");
      }
    } catch (error) {
      if (requestId === teamRequestId.current) {
        fail(error instanceof Error ? error.message : "Could not load this team.");
      }
    } finally {
      if (requestId === teamRequestId.current) setLoading(false);
    }
  }, [fail, hydrateTeams, supabase, userId]);

  const loadMembers = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const requestId = ++memberLoadIdRef.current;
    const { data, error } = await supabase.from("team_members")
      .select("team_id,user_id,role,joined_at").eq("team_id", teamId).order("joined_at");
    if (requestId !== memberLoadIdRef.current) return;
    if (error) {
      fail(error.message);
      return;
    }
    const ids = (data ?? []).map((row) => row.user_id);
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url,skills").in("id", ids)
      : { data: [], error: null };
    if (requestId !== memberLoadIdRef.current) return;
    if (profileError) fail(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setMembers((data ?? []).map((row) => ({
      ...row,
      profile: profileMap.get(row.user_id),
    })) as TeamMember[]);
  }, [fail, supabase]);

  const loadRequests = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const requestId = ++requestLoadIdRef.current;
    const { data, error } = await supabase.from("team_join_requests")
      .select("id,team_id,user_id,status,message,application_reason,applicant_skills,experience_level,created_at")
      .eq("team_id", teamId).eq("status", "pending").order("created_at");
    if (requestId !== requestLoadIdRef.current) return;
    if (error) {
      fail(error.message);
      return;
    }
    const ids = [...new Set((data ?? []).map((row) => row.user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url,skills").in("id", ids)
      : { data: [], error: null };
    if (requestId !== requestLoadIdRef.current) return;
    if (profileError) fail(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setRequests((data ?? []).map((row) => ({
      ...row,
      user: profileMap.get(row.user_id),
    })) as TeamJoinRequest[]);
  }, [fail, supabase]);

  const loadMessages = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const requestId = ++messageLoadIdRef.current;
    const { data, error } = await supabase.from("team_messages")
      .select("id,team_id,author_id,body,edited_at,created_at")
      .eq("team_id", teamId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(80);
    if (requestId !== messageLoadIdRef.current || teamRef.current?.id !== teamId) return;
    if (error) {
      fail(error.message);
      return;
    }
    const rows = [...(data ?? [])].reverse();
    const ids = [...new Set(rows.map((row) => row.author_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", ids)
      : { data: [], error: null };
    if (requestId !== messageLoadIdRef.current || teamRef.current?.id !== teamId) return;
    if (profileError) fail(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    const loadedMessages = rows.map((row) => ({ ...row, author: profileMap.get(row.author_id) })) as TeamMessage[];
    setMessages((current) => {
      const loadedIds = new Set(loadedMessages.map((message) => message.id));
      const liveMessages = current.filter((message) => message.team_id === teamId && !loadedIds.has(message.id));
      return [...loadedMessages, ...liveMessages]
        .sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id))
        .slice(-80);
    });
  }, [fail, supabase]);

  const loadAnnouncements = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("team_announcements")
      .select("id,team_id,author_id,title,body,created_at").eq("team_id", teamId)
      .order("created_at", { ascending: false }).limit(30);
    if (error) {
      fail(error.message);
      return;
    }
    const ids = [...new Set((data ?? []).map((item) => item.author_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", ids)
      : { data: [], error: null };
    if (profileError) fail(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setAnnouncements((data ?? []).map((item) => ({ ...item, author: profileMap.get(item.author_id) })) as TeamAnnouncement[]);
  }, [fail, supabase]);

  const loadActivity = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("team_activity")
      .select("id,team_id,actor_id,activity_type,details,created_at")
      .eq("team_id", teamId).order("created_at", { ascending: false }).limit(30);
    if (error) {
      fail(error.message);
      return;
    }
    const ids = [...new Set((data ?? []).flatMap((item) => item.actor_id ? [item.actor_id] : []))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", ids)
      : { data: [], error: null };
    if (profileError) fail(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setActivities((data ?? []).map((item) => ({ ...item, actor: item.actor_id ? profileMap.get(item.actor_id) : undefined })) as TeamActivity[]);
  }, [fail, supabase]);

  const loadEvents = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const [{ data: links, error: linkError }, { data: eventRows, error: eventError }] = await Promise.all([
      supabase.from("team_event_links").select("event_id").eq("team_id", teamId),
      supabase.from("events").select("id,slug,title,starts_at,status")
        .in("status", ["Published", "Ongoing", "Completed"]).order("starts_at", { ascending: false }).limit(100),
    ]);
    if (linkError || eventError) {
      fail(linkError?.message ?? eventError?.message ?? "Could not load team events.");
      return;
    }
    setLinkedEventIds((links ?? []).map((item) => item.event_id));
    setEvents((eventRows ?? []) as TeamEvent[]);
  }, [fail, supabase]);

  const loadAchievements = useCallback(async (teamId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase.from("team_achievements")
      .select("id,title,description,awarded_at").eq("team_id", teamId)
      .order("awarded_at", { ascending: false }).limit(10);
    if (error) fail(error.message);
    else setAchievements(data ?? []);
  }, [fail, supabase]);

  const addAchievement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !team || (teamRole !== "leader" && teamRole !== "admin")) return;
    const { error } = await supabase.rpc("add_team_achievement", {
      target_team_id: team.id,
      achievement_title: achievementTitle.trim(),
      achievement_description: achievementDescription.trim(),
      related_event_id: null,
    });
    if (error) fail(error.message);
    else {
      setAchievementTitle("");
      setAchievementDescription("");
      succeed("Team achievement recorded.");
      await Promise.all([loadAchievements(team.id), loadActivity(team.id)]);
    }
  };

  useEffect(() => {
    if (!supabase) return;
    const timer = setTimeout(() => void loadCategories(), 0);
    return () => clearTimeout(timer);
  }, [loadCategories, supabase]);

  useEffect(() => {
    if (isDetailPage || !supabase) return;
    const timer = setTimeout(() => void loadDirectory(), 0);
    return () => {
      clearTimeout(timer);
      directoryRequestId.current += 1;
    };
  }, [isDetailPage, loadDirectory, supabase]);

  useEffect(() => {
    if (!initialUsername || !supabase) return;
    const timer = setTimeout(() => void loadTeam(initialUsername), 0);
    return () => {
      clearTimeout(timer);
      teamRequestId.current += 1;
    };
  }, [initialUsername, loadTeam, supabase]);

  useEffect(() => {
    if (tab !== "mine" || !supabase) return;
    let active = true;
    let hasConnected = false;
    const timer = setTimeout(() => void loadInvitations(), 0);
    const channel = supabase.channel(`team-invitations:${userId}`, { config: { private: true } })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "team_invitations",
        filter: `invited_user_id=eq.${userId}`,
      }, () => void loadInvitations())
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "team_invitations",
        filter: `invited_user_id=eq.${userId}`,
      }, () => void loadInvitations())
      .subscribe((status, error) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          if (hasConnected) void loadInvitations();
          hasConnected = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Team invitation realtime subscription failed.", { status, error: error?.message });
        }
      });
    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [loadInvitations, supabase, tab, userId]);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    if (!team || !supabase) return;
    const timer = setTimeout(() => void Promise.all([
        loadMembers(team.id),
        loadAnnouncements(team.id),
        loadActivity(team.id),
        loadAchievements(team.id),
        loadEvents(team.id),
        ...(teamRole ? [loadMessages(team.id)] : []),
        ...(teamRole === "leader" || teamRole === "admin" ? [loadRequests(team.id)] : []),
        ...(teamRole === "leader" || teamRole === "admin" ? [loadSentInvitations(team.id)] : []),
      ]), 0);
    return () => clearTimeout(timer);
  }, [loadAchievements, loadActivity, loadAnnouncements, loadEvents, loadMembers, loadMessages, loadRequests, loadSentInvitations, supabase, team, teamRole]);

  const teamId = team?.id;
  const teamUsername = team?.username;
  const visibleMessages = messages.filter((message) => message.team_id === teamId);

  useEffect(() => {
    if (!supabase || !teamId || !teamUsername || !teamRole) return;
    let active = true;
    let hasConnected = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let broadcastPendingMessage: ((teamId: string, messageId: string) => void) | null = null;
    const debug = (event: string, details: Record<string, unknown> = {}) => {
      if (TEAM_REALTIME_DIAGNOSTICS) {
        console.debug("[TEAM_REALTIME]", event, {
          instance: realtimeInstanceId,
          teamId,
          userId,
          ...details,
        });
      }
    };
    const startSubscription = async () => {
      debug("session-check-started", { topic: `team:${teamId}` });
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (error || !session || session.user.id !== userId) {
        debug("session-check-failed", {
          sessionUserId: session?.user.id ?? null,
          error: error?.message ?? null,
        });
        console.error("Team realtime subscription requires a matching authenticated session.", error);
        fail("Team realtime connection needs a valid signed-in session. Refresh to check the latest team updates.");
        return;
      }

      debug("session-verified", { sessionUserId: session.user.id });
      await supabase.realtime.setAuth(session.access_token);
      if (!active) return;
      debug("realtime-auth-set");

      const topic = `team:${teamId}`;
      const existingChannels = supabase.getChannels().filter((existing) => existing.topic === topic);
      debug("channel-create", {
        topic,
        existingChannelCount: existingChannels.length,
        existingChannelStates: existingChannels.map((existing) => existing.state),
      });

      const handleMessageChange = (payload: { new: Record<string, unknown> }, event: "INSERT" | "UPDATE" | "BROADCAST") => {
        if (!active) {
          debug("message-event-ignored", { event, reason: "effect-inactive" });
          return;
        }
        const row = payload.new;
        debug("message-event-received", {
          event,
          id: typeof row.id === "string" ? row.id : null,
          rowTeamId: typeof row.team_id === "string" ? row.team_id : null,
          authorId: typeof row.author_id === "string" ? row.author_id : null,
        });
        if (
          row.team_id !== teamId
          || typeof row.id !== "string"
          || typeof row.author_id !== "string"
          || typeof row.body !== "string"
          || typeof row.created_at !== "string"
          || (row.edited_at !== null && typeof row.edited_at !== "string")
        ) {
          debug("message-event-rejected", {
            event,
            validTeam: row.team_id === teamId,
            hasId: typeof row.id === "string",
            hasAuthorId: typeof row.author_id === "string",
            hasBody: typeof row.body === "string",
            hasCreatedAt: typeof row.created_at === "string",
            editedAtValid: row.edited_at === null || typeof row.edited_at === "string",
          });
          return;
        }

        const authorProfile = membersRef.current.find((member) => member.user_id === row.author_id)?.profile;
        const message: TeamMessage = {
          id: row.id,
          team_id: teamId,
          author_id: row.author_id,
          body: row.body,
          edited_at: row.edited_at,
          created_at: row.created_at,
          author: authorProfile,
        };
        debug("message-state-merge-queued", { event, id: message.id, authorResolved: Boolean(authorProfile) });
        setMessages((current) => {
          const wasPresent = current.some((existing) => existing.id === message.id);
          const next = mergeTeamMessage(current, message);
          debug("message-state-merge-applied", {
            event,
            id: message.id,
            outcome: wasPresent ? "updated-existing" : "added",
            visibleInCurrentTeam: next.some((entry) => entry.id === message.id && entry.team_id === teamId),
          });
          return next;
        });
      };

      if (!active) return;
      const teamChannel = supabase.channel(topic, {
        config: {
          private: true,
          presence: { key: userId },
          broadcast: { ack: true, self: false },
        },
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_messages", filter: `team_id=eq.${teamId}` }, (payload) => {
        handleMessageChange(payload, "INSERT");
        void loadActivity(teamId);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_messages", filter: `team_id=eq.${teamId}` }, (payload) => {
        handleMessageChange(payload, "UPDATE");
        void loadActivity(teamId);
      })
      .on("broadcast", { event: "team-message" }, ({ payload }) => {
        const messageId = payload.messageId;
        if (payload.teamId !== teamId || typeof messageId !== "string") {
          debug("message-broadcast-rejected", {
            payloadTeamMatches: payload.teamId === teamId,
            hasMessageId: typeof messageId === "string",
          });
          return;
        }

        debug("message-broadcast-received", { messageId });
        void (async () => {
          try {
            const { data, error } = await supabase.from("team_messages")
              .select("id,team_id,author_id,body,edited_at,created_at")
              .eq("id", messageId)
              .eq("team_id", teamId)
              .maybeSingle();
            if (!active) return;
            if (error) {
              debug("message-broadcast-fetch-failed", { messageId, error: error.message });
              console.error("Could not verify a team message broadcast.", error);
              return;
            }
            if (!data) {
              debug("message-broadcast-row-not-visible", { messageId });
              return;
            }
            handleMessageChange({ new: data }, "BROADCAST");
          } catch (error: unknown) {
            if (!active) return;
            debug("message-broadcast-fetch-failed", {
              messageId,
              error: error instanceof Error ? error.message : "Unknown fetch error",
            });
            console.error("Could not load a broadcast team message.", error);
          }
        })();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_announcements", filter: `team_id=eq.${teamId}` }, () => {
        void loadAnnouncements(teamId);
        void loadActivity(teamId);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_announcements", filter: `team_id=eq.${teamId}` }, () => {
        void loadAnnouncements(teamId);
        void loadActivity(teamId);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "teams", filter: `id=eq.${teamId}` }, () => {
        void loadTeam(teamUsername);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "team_members", filter: `team_id=eq.${teamId}` }, () => {
        void loadMembers(teamId);
        void loadTeam(teamUsername);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_join_requests", filter: `team_id=eq.${teamId}` }, () => {
        if (teamRole === "leader" || teamRole === "admin") void loadRequests(teamId);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_join_requests", filter: `team_id=eq.${teamId}` }, () => {
        if (teamRole === "leader" || teamRole === "admin") void loadRequests(teamId);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_invitations", filter: `team_id=eq.${teamId}` }, () => {
        if (teamRole === "leader" || teamRole === "admin") void loadSentInvitations(teamId);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "team_invitations", filter: `team_id=eq.${teamId}` }, () => {
        if (teamRole === "leader" || teamRole === "admin") void loadSentInvitations(teamId);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_activity", filter: `team_id=eq.${teamId}` }, () => {
        void loadActivity(teamId);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_achievements", filter: `team_id=eq.${teamId}` }, () => {
        void loadAchievements(teamId);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "team_event_links", filter: `team_id=eq.${teamId}` }, () => {
        void loadEvents(teamId);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "team_event_links", filter: `team_id=eq.${teamId}` }, () => {
        void loadEvents(teamId);
      })
      .on("presence", { event: "sync" }, () => {
        const state = teamChannel.presenceState();
        setOnlineCount(Object.keys(state).length);
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (typeof payload.userId !== "string" || payload.userId === userId) return;
        const typingUser = membersRef.current.find((member) => member.user_id === payload.userId)?.profile;
        if (!typingUser) return;
        setTypingNames((current) => current.includes(typingUser.full_name) ? current : [...current, typingUser.full_name]);
        setTimeout(() => setTypingNames((current) => current.filter((name) => name !== typingUser.full_name)), 2200);
      });

      debug("handlers-registered", {
        topic,
        messageInsert: "public.team_messages",
        messageFilter: `team_id=eq.${teamId}`,
      });
      const subscribedChannel = teamChannel;
      channel = subscribedChannel;
      const sendPendingBroadcast = (targetTeamId: string, messageId: string) => {
        if (!active || targetTeamId !== teamId || subscribedChannel.state !== "joined") return;
        const pending = pendingTeamMessageBroadcastsRef.current.get(teamId);
        if (!pending?.has(messageId)) return;
        void subscribedChannel.send({
          type: "broadcast",
          event: "team-message",
          payload: { teamId, messageId },
        }).then((status) => {
          if (status === "ok") {
            pending.delete(messageId);
            if (pending.size === 0) pendingTeamMessageBroadcastsRef.current.delete(teamId);
            debug("message-broadcast-sent", { messageId });
            return;
          }
          debug("message-broadcast-send-failed", { messageId, status });
          console.error("Team message broadcast fallback failed.", { teamId, status });
        }).catch((broadcastError: unknown) => {
          debug("message-broadcast-send-failed", {
            messageId,
            error: broadcastError instanceof Error ? broadcastError.message : "Unknown broadcast error",
          });
          console.error("Team message broadcast fallback failed.", broadcastError);
        });
      };
      broadcastPendingMessage = sendPendingBroadcast;
      broadcastTeamMessageRef.current = sendPendingBroadcast;
      subscribedChannel.subscribe(async (status, subscriptionError) => {
        if (!active) return;
        debug("channel-status", {
          status,
          state: subscribedChannel.state,
          error: subscriptionError?.message ?? null,
          firstSubscription: !hasConnected,
        });
        if (status === "SUBSCRIBED") {
          if (hasConnected) {
            void Promise.all([
              loadMembers(teamId),
              loadAnnouncements(teamId),
              loadActivity(teamId),
              loadAchievements(teamId),
              loadEvents(teamId),
              loadTeam(teamUsername),
              ...(teamRole === "leader" || teamRole === "admin" ? [loadRequests(teamId)] : []),
              ...(teamRole === "leader" || teamRole === "admin" ? [loadSentInvitations(teamId)] : []),
            ]);
          }
          hasConnected = true;
          void loadMessages(teamId);
          for (const messageId of pendingTeamMessageBroadcastsRef.current.get(teamId) ?? []) {
            sendPendingBroadcast(teamId, messageId);
          }
          const trackResult = await subscribedChannel.track({ user_id: userId, online_at: new Date().toISOString() });
          if (active && trackResult !== "ok") fail(`Team presence update failed: ${trackResult}.`);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Team realtime subscription failed.", { status, error: subscriptionError?.message });
          fail(`Team realtime connection ${status.toLowerCase()}.`);
        }
      });
      teamChannelRef.current = subscribedChannel;
    };
    void startSubscription().catch((error: unknown) => {
      if (!active) return;
      debug("subscription-setup-failed", {
        error: error instanceof Error ? error.message : "Unknown setup error",
      });
      console.error("Could not start the team realtime subscription.", error);
      fail("Team realtime connection could not be established. Refresh to check the latest team updates.");
    });
    return () => {
      active = false;
      if (channel && teamChannelRef.current === channel) {
        teamChannelRef.current = null;
      }
      if (broadcastPendingMessage && broadcastTeamMessageRef.current === broadcastPendingMessage) {
        broadcastTeamMessageRef.current = null;
      }
      if (channel) {
        debug("channel-cleanup-started", { topic: channel.topic, state: channel.state });
        void supabase.removeChannel(channel).then((status) => {
          debug("channel-cleanup-finished", { topic: channel?.topic, status });
        });
      }
      setTypingNames([]);
      setOnlineCount(0);
    };
  }, [fail, loadAchievements, loadActivity, loadAnnouncements, loadEvents, loadMembers, loadMessages, loadRequests, loadSentInvitations, loadTeam, realtimeInstanceId, supabase, teamId, teamRole, teamUsername, userId]);

  useEffect(() => {
    if (!supabase || !teamId || !teamUsername) return;
    let active = true;
    let hasConnected = false;
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    const handleRequestChange = (payload: { new: Record<string, unknown> }) => {
      const request = payload.new;
      if (request.team_id !== teamId || typeof request.status !== "string") return;
      setPendingRequestId(request.status === "pending" && typeof request.id === "string" ? request.id : "");
      if (request.status === "accepted") {
        succeed("Your request to join this team was accepted.");
        void loadTeam(teamUsername);
      } else if (request.status === "rejected") {
        fail("Your request to join this team was rejected.");
      } else if (request.status === "cancelled") {
        succeed("Your team join request was cancelled.");
      }
    };
    const startSubscription = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (error || !session || session.user.id !== userId) {
        const detail = error?.message ?? (!session ? "No authenticated session was available." : "The authenticated user did not match this page.");
        console.error("Own team-request realtime subscription could not start.", detail);
        fail("Live join-request updates need a valid signed-in session. Refresh to check the latest request status.");
        return;
      }

      await supabase.realtime.setAuth(session.access_token);
      if (!active) return;
      channel = supabase.channel(`team-requests:${userId}`, { config: { private: true } })
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "team_join_requests",
          filter: `user_id=eq.${userId}`,
        }, handleRequestChange)
        .on("postgres_changes", {
          event: "UPDATE",
          schema: "public",
          table: "team_join_requests",
          filter: `user_id=eq.${userId}`,
        }, handleRequestChange)
        .subscribe((status, subscriptionError) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            if (hasConnected) void loadTeam(teamUsername);
            hasConnected = true;
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            const errorDetails = subscriptionError instanceof Error
              ? `${subscriptionError.name}: ${subscriptionError.message}`
              : subscriptionError ? JSON.stringify(subscriptionError) : "Realtime returned no error details.";
            console.error(`Own team-request realtime subscription failed (${status}): ${errorDetails}`, subscriptionError);
            fail(`Live join-request updates are unavailable (${status}). Refresh to check the latest request status.`);
          }
        });
    };
    void startSubscription().catch((error: unknown) => {
      if (!active) return;
      console.error("Own team-request realtime subscription could not start.", error);
      fail("Live join-request updates could not connect. Refresh to check the latest request status.");
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [fail, loadTeam, supabase, succeed, teamId, teamUsername, userId]);

  const closeTeamForm = () => {
    if (saving) return;
    setFormOpen(false);
  };

  const openCreateForm = () => {
    if (saving) return;
    teamFormTriggerRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    creationRequestIdRef.current = null;
    setEditing(null);
    setFormStep(0);
    setCreatedTeamId(null);
    setFormError("");
    setFormFields(defaultFields(null, categories));
    setLogoFile(null);
    setBannerFile(null);
    setFormOpen(true);
  };

  const continueTeamForm = () => {
    const fields = teamFormDialogRef.current?.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >(`[data-team-step="${formStep}"] input, [data-team-step="${formStep}"] textarea, [data-team-step="${formStep}"] select`);
    for (const field of fields ?? []) {
      if (!field.reportValidity()) return;
    }
    setFormStep((step) => Math.min(step + 1, 3) as 0 | 1 | 2 | 3);
  };

  const openEditForm = () => {
    if (!team) return;
    teamFormTriggerRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setEditing(team);
    setFormStep(0);
    setCreatedTeamId(null);
    setFormError("");
    setFormFields(defaultFields(team, categories));
    setLogoFile(null);
    setBannerFile(null);
    setFormOpen(true);
  };

  const uploadAsset = async (targetTeam: Team, file: File | null) => {
    if (!supabase || !file) return null;
    if (!IMAGE_TYPES.has(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
      throw new Error("Team images must be JPEG, PNG, or WebP under 5 MB.");
    }
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const matches = (...signature: number[]) => signature.every((byte, index) => header[index] === byte);
    const webp = new TextDecoder().decode(header.slice(0, 4)) === "RIFF"
      && new TextDecoder().decode(header.slice(8, 12)) === "WEBP";
    if (
      (file.type === "image/jpeg" && !matches(0xff, 0xd8, 0xff))
      || (file.type === "image/png" && !matches(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
      || (file.type === "image/webp" && !webp)
    ) {
      throw new Error("The selected image content does not match its file type.");
    }
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const path = `${targetTeam.id}/${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from("team-media").upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw new Error(error.message);
    return path;
  };

  const saveTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    logTeamCreate("Form submitted");
    setFormError("");
    const reportFormError = (message: string, reason: string) => {
      logTeamCreate("Validation failed", reason);
      setFormError(message);
      fail(message);
    };
    if (!supabase) {
      logTeamCreate("Supabase client unavailable");
      const message = "Team saving is unavailable because Supabase is not configured.";
      setFormError(message);
      fail(message);
      return;
    }
    logTeamCreate("Supabase client available");
    if (saveInFlightRef.current) {
      logTeamCreate("Submission ignored: request already in progress");
      return;
    }
    saveInFlightRef.current = true;
    if (!formFields.category_id) {
      reportFormError("Choose a team category.", "category_required");
      saveInFlightRef.current = false;
      return;
    }
    if (formFields.name.trim().length < 2 || formFields.name.trim().length > 80) {
      reportFormError("Team name must contain 2 to 80 characters.", "team_name_invalid");
      saveInFlightRef.current = false;
      return;
    }
    if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(formFields.username.trim().toLowerCase())) {
      reportFormError("Team username must be 3 to 30 lowercase letters, numbers, underscores, or hyphens.", "team_username_invalid");
      saveInFlightRef.current = false;
      return;
    }
    const memberLimit = Number(formFields.max_members);
    if (!Number.isInteger(memberLimit) || memberLimit < 2 || memberLimit > 100) {
      reportFormError("Maximum members must be between 2 and 100.", "member_limit_invalid");
      saveInFlightRef.current = false;
      return;
    }
    if (formFields.purpose.trim().length > 1500 || formFields.custom_topic.trim().length > 120
      || formFields.focus_description.trim().length > 1500 || formFields.website_url.trim().length > 2048) {
      reportFormError("Team purpose, topic, focus, or website exceeds its allowed length.", "team_profile_field_too_long");
      saveInFlightRef.current = false;
      return;
    }
    if (parseSkills(formFields.focus_areas).length > 20) {
      reportFormError("Add no more than 20 team focus areas.", "team_focus_limit_exceeded");
      saveInFlightRef.current = false;
      return;
    }
    const websiteUrl = formFields.website_url.trim();
    const socialLinks = {
      ...(formFields.facebook_url.trim() ? { facebook: formFields.facebook_url.trim() } : {}),
      ...(formFields.discord_url.trim() ? { discord: formFields.discord_url.trim() } : {}),
      ...(formFields.other_social_url.trim() ? { other: formFields.other_social_url.trim() } : {}),
    };
    if ([websiteUrl, ...Object.values(socialLinks)].some((url) => url && !/^https?:\/\/\S+$/i.test(url))) {
      reportFormError("Enter complete website or social URLs beginning with http:// or https://.", "team_profile_url_invalid");
      saveInFlightRef.current = false;
      return;
    }
    logTeamCreate("Validation passed");
    setSaving(true);
    const skills = parseSkills(formFields.skills_required);
    let targetTeam = editing;
    let createdDuringSave = Boolean(createdTeamId);
    let failureStage = "team creation";
    let failureCode: string | undefined;
    try {
      if (!editing) {
        try {
          const requestKey = creationRequestIdRef.current ?? crypto.randomUUID();
          creationRequestIdRef.current = requestKey;
          window.sessionStorage.setItem(TEAM_CREATE_REQUEST_KEY, requestKey);
          window.sessionStorage.setItem(TEAM_CREATE_DRAFT_KEY, JSON.stringify({
            userId,
            requestKey,
            fields: formFields,
          } satisfies TeamCreateDraft));
        } catch (storageError) {
          logTeamCreate("Creation recovery storage unavailable", storageError instanceof DOMException ? storageError.name : "storage_error");
          if (!createdTeamId) {
            throw new Error("This browser could not preserve a safe retry. Enable session storage and try again.");
          }
        }
      }
      if (!targetTeam) {
        let createdId = createdTeamId;
        if (!createdId) {
          const requestKey = creationRequestIdRef.current;
          if (!requestKey) throw new Error("The team creation request key is unavailable. Reopen the form and try again.");
          failureStage = "RPC";
          logTeamCreate("RPC started");
          const { data, error } = await supabase.rpc("create_team_idempotent", {
            request_key: requestKey,
            team_name: formFields.name.trim(),
            team_username: formFields.username.trim().toLowerCase(),
            team_category_id: formFields.category_id,
            team_description: formFields.description.trim(),
            required_skills: skills,
            team_rules: formFields.rules.trim(),
            team_visibility: formFields.visibility,
            member_limit: memberLimit,
          });
          if (error) {
            failureStage = "RPC";
            failureCode = error.code;
            logTeamCreate("RPC failed", error.code);
            throw new Error(error.message);
          }
          if (typeof data !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data)) {
            failureStage = "RPC";
            failureCode = "invalid_uuid_response";
            logTeamCreate("RPC failed", failureCode);
            throw new Error("Team creation returned an invalid team ID.");
          }
          createdId = data;
          createdDuringSave = true;
          setCreatedTeamId(createdId);
          logTeamCreate("RPC succeeded");
        }
        failureStage = "team retrieval";
        logTeamCreate("Team retrieval started");
        const { data: created, error: createdError } = await supabase.from("teams")
          .select("*,category:team_categories(id,name,slug)").eq("id", createdId).single();
        if (createdError) {
          failureCode = createdError.code;
          logTeamCreate("Team retrieval failed", createdError.code);
          throw new Error(createdError.message);
        }
        logTeamCreate("Team retrieval succeeded");
        failureStage = "team hydration";
        logTeamCreate("Team hydration started");
        try {
          [targetTeam] = await hydrateTeams([created as unknown as Record<string, unknown>], true);
          if (!targetTeam || targetTeam.my_role !== "leader") {
            failureCode = "leader_membership_unavailable";
            throw new Error("The new team was retrieved, but its leader membership could not be confirmed.");
          }
        } catch (error) {
          logTeamCreate("Team hydration failed", failureCode);
          throw error;
        }
        logTeamCreate("Team hydration succeeded");
      }
      if (!targetTeam) throw new Error("Could not load the created team.");
      if (editing || createdDuringSave || logoFile || bannerFile) {
        failureStage = "team settings update";
        failureCode = undefined;
        logTeamCreate("Team settings update started");
        const newPaths: string[] = [];
        try {
          const logoPath = logoFile ? await uploadAsset(targetTeam, logoFile) : editing?.logo_path ?? targetTeam.logo_path;
          if (logoPath && logoFile) newPaths.push(logoPath);
          const bannerPath = bannerFile ? await uploadAsset(targetTeam, bannerFile) : editing?.banner_path ?? targetTeam.banner_path;
          if (bannerPath && bannerFile) newPaths.push(bannerPath);
          const { error } = await supabase.rpc("update_team", {
            target_team_id: targetTeam.id,
            team_name: formFields.name.trim(),
            team_username: formFields.username.trim().toLowerCase(),
            team_category_id: formFields.category_id,
            team_description: formFields.description.trim(),
            required_skills: skills,
            team_rules: formFields.rules.trim(),
            team_visibility: formFields.visibility,
            member_limit: memberLimit,
            team_logo_path: logoPath,
            team_banner_path: bannerPath,
          });
          if (error) {
            failureCode = error.code;
            logTeamCreate("Team settings update failed", error.code);
            throw new Error(error.message);
          }
          logTeamCreate("Team settings update succeeded");
        } catch (assetError) {
          if (newPaths.length) {
            const { error: cleanupError } = await supabase.storage.from("team-media").remove(newPaths);
            if (cleanupError) throw new Error(`${assetError instanceof Error ? assetError.message : "Team settings could not be saved."} Image cleanup failed: ${cleanupError.message}`);
          }
          throw assetError;
        }
      } else if (!editing) {
        logTeamCreate("Team settings update skipped: creation RPC saved the submitted settings");
      }
      failureStage = "team profile settings";
      failureCode = undefined;
      logTeamCreate("Team profile update started");
      const { error: profileError } = await supabase.rpc("update_team_profile", {
        target_team_id: targetTeam.id,
        team_description: formFields.description.trim(),
        team_purpose: formFields.purpose.trim(),
        team_custom_topic: formFields.custom_topic.trim(),
        team_focus_areas: parseSkills(formFields.focus_areas),
        team_focus_description: formFields.focus_description.trim(),
        team_website_url: websiteUrl,
        team_social_links: socialLinks,
        team_preferred_experience: formFields.preferred_experience,
        team_beginners_welcome: formFields.beginners_welcome,
        team_is_recruiting: formFields.is_recruiting,
        team_joining_mode: formFields.visibility === "private" ? "invite_only" : formFields.joining_mode,
      });
      if (profileError) {
        failureCode = profileError.code;
        logTeamCreate("Team profile update failed", profileError.code);
        throw new Error(profileError.message);
      }
      logTeamCreate("Team profile update succeeded");
      if (!editing) {
        failureStage = "directory refresh";
        failureCode = undefined;
        logTeamCreate("Directory refresh started");
        const directoryResult = await loadDirectory();
        if (!directoryResult.ok) {
          failureCode = directoryResult.code ?? "directory_refresh_failed";
          logTeamCreate("Directory refresh failed", failureCode);
          throw new Error(directoryResult.message);
        }
        logTeamCreate("Directory refresh succeeded");
        failureStage = "team navigation";
        logTeamCreate("Navigation started");
        router.push(`/teams/${targetTeam.username}`);
      } else {
        await loadTeam(formFields.username.trim().toLowerCase());
        failureStage = "team navigation";
        logTeamCreate("Navigation started");
        router.replace(`/teams/${formFields.username.trim().toLowerCase()}`);
      }
      setFormOpen(false);
      setFormError("");
      setCreatedTeamId(null);
      setLogoFile(null);
      setBannerFile(null);
      try {
        window.sessionStorage.removeItem(TEAM_CREATE_REQUEST_KEY);
        window.sessionStorage.removeItem(TEAM_CREATE_DRAFT_KEY);
        creationRequestIdRef.current = null;
      } catch {
        logTeamCreate("Creation request key cleanup failed", "storage_error");
      }
      succeed(editing ? "Team settings saved." : "Your team is ready.");
    } catch (error) {
      logTeamCreate(
        failureStage === "team navigation" ? "Navigation failed" : `${failureStage} failed`,
        failureCode,
      );
      const message = error instanceof Error ? error.message : "Could not save this team.";
      if (createdDuringSave) {
        const failureMessage = failureStage === "team retrieval"
          ? `Your team was created, but could not be retrieved yet: ${message} Retry to recover it without creating another team.`
          : failureStage === "team hydration"
            ? `Your team was created, but its leader membership could not be confirmed: ${message} Retry to recover it without creating another team.`
            : failureStage === "directory refresh"
              ? `Your team was created, but the listing could not be refreshed: ${message}`
              : failureStage === "team navigation"
                ? `Your team was created, but opening its page failed: ${message} Retry safely; another team will not be created.`
                : `Your team was created, but its settings or images could not be saved: ${message} You can retry without creating another team.`;
        setFormError(failureMessage);
        fail(failureMessage);
      } else {
        setFormError(message);
        fail(message);
      }
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  const deleteTeam = async () => {
    if (!supabase || !team || teamRole !== "leader") return;
    if (!window.confirm(`Permanently delete ${team.name} and its team data?`)) return;
    const { error } = await supabase.rpc("delete_team", { target_team_id: team.id });
    if (error) fail(error.message);
    else {
      succeed(`${team.name} was deleted.`);
      router.push("/teams");
      setTeam(null);
      await loadDirectory();
    }
  };

  const requestToJoin = async (teamToJoin: Team) => {
    if (!supabase) return;
    if (teamToJoin.joining_mode !== "open") {
      teamFormTriggerRef.current = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
      setJoinTarget(teamToJoin);
      setJoinReason("");
      setJoinSkills("");
      setJoinMessage("");
      setJoinExperience("any");
      setJoinFormOpen(true);
      return;
    }
    const { error } = await supabase.rpc("join_open_team", { target_team_id: teamToJoin.id });
    if (error) fail(error.message);
    else {
      succeed(`You joined ${teamToJoin.name}.`);
      await loadDirectory();
      if (isDetailPage) await loadTeam(teamToJoin.username);
    }
  };

  const submitJoinRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !joinTarget || submittingJoinRequest) return;
    setSubmittingJoinRequest(true);
    joinSubmitInFlightRef.current = true;
    try {
      const { error } = await supabase.rpc("request_to_join_team_details", {
        target_team_id: joinTarget.id,
        request_reason: joinReason.trim(),
        applicant_skills: parseSkills(joinSkills),
        experience_level: joinExperience,
        request_message: joinMessage.trim(),
      });
      if (error) {
        fail(error.message);
        return;
      }
      succeed(`Join request sent to ${joinTarget.name}.`);
      setJoinFormOpen(false);
      setJoinTarget(null);
      await Promise.all([loadDirectory(), ...(isDetailPage ? [loadTeam(joinTarget.username)] : [])]);
    } catch (error) {
      fail(error instanceof Error ? error.message : "Could not send this join request.");
    } finally {
      joinSubmitInFlightRef.current = false;
      setSubmittingJoinRequest(false);
    }
  };

  const decideRequest = async (request: TeamJoinRequest, accept: boolean) => {
    if (!supabase || !team) return;
    const { error } = await supabase.rpc("respond_to_team_join_request", {
      target_request_id: request.id,
      accept_request: accept,
    });
    if (error) fail(error.message);
    else {
      succeed(accept ? `${request.user?.full_name ?? "Applicant"} joined the team.` : "Join request rejected.");
      await Promise.all([loadRequests(team.id), loadMembers(team.id), loadTeam(team.username)]);
    }
  };

  const inviteMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !team || !inviteUsername.trim()) return;
    const { error } = await supabase.rpc("invite_team_member", {
      target_team_id: team.id,
      target_username: inviteUsername.trim(),
    });
    if (error) fail(error.message);
    else {
      succeed(`Team invitation sent to @${inviteUsername.trim()}.`);
      setInviteUsername("");
      await Promise.all([loadMembers(team.id), loadTeam(team.username), loadActivity(team.id), loadSentInvitations(team.id)]);
    }
  };

  const cancelTeamInvitation = async (invitation: TeamInvitation) => {
    if (!supabase || !team) return;
    const { error } = await supabase.rpc("cancel_team_invitation", {
      target_invitation_id: invitation.id,
    });
    if (error) {
      fail(error.message);
      return;
    }
    succeed("Team invitation cancelled.");
    setSentInvitations((current) => current.filter((item) => item.id !== invitation.id));
  };

  const respondToInvitation = async (invitation: TeamInvitation, accept: boolean) => {
    if (!supabase) return;
    const { error } = await supabase.rpc("respond_to_team_invitation", {
      target_invitation_id: invitation.id,
      accept_invitation: accept,
    });
    if (error) {
      fail(error.message);
      return;
    }
    succeed(accept ? "You joined the invited team." : "Invitation declined.");
    setInvitations((current) => current.filter((item) => item.id !== invitation.id));
    await Promise.all([loadDirectory(), loadInvitations()]);
  };

  const removeMember = async (member: TeamMember) => {
    if (!supabase || !team || !window.confirm(`Remove ${member.profile?.full_name ?? "this member"} from ${team.name}?`)) return;
    const { error } = await supabase.rpc("remove_team_member", {
      target_team_id: team.id,
      target_user_id: member.user_id,
    });
    if (error) fail(error.message);
    else {
      succeed(`${member.profile?.full_name ?? "Member"} was removed.`);
      await Promise.all([loadMembers(team.id), loadTeam(team.username), loadActivity(team.id)]);
    }
  };

  const leaveTeam = async () => {
    if (!supabase || !team || teamRole === "leader" || !window.confirm(`Leave ${team.name}?`)) return;
    const { error } = await supabase.rpc("leave_team", { target_team_id: team.id });
    if (error) fail(error.message);
    else {
      succeed(`You left ${team.name}.`);
      router.push("/teams");
      setTeam(null);
      await loadDirectory();
    }
  };

  const changeRole = async (member: TeamMember, role: "admin" | "member") => {
    if (!supabase || !team) return;
    const { error } = await supabase.rpc("set_team_member_role", {
      target_team_id: team.id,
      target_user_id: member.user_id,
      new_role: role,
    });
    if (error) fail(error.message);
    else {
      succeed(`${member.profile?.full_name ?? "Member"} is now a team ${role === "admin" ? "co-leader" : role}.`);
      await Promise.all([loadMembers(team.id), loadTeam(team.username), loadActivity(team.id)]);
    }
  };

  const transferLeadership = async (member: TeamMember) => {
    if (!supabase || !team || !window.confirm(`Transfer leadership to ${member.profile?.full_name ?? "this member"}? You will become a co-leader.`)) return;
    const { error } = await supabase.rpc("transfer_team_leadership", {
      target_team_id: team.id,
      target_user_id: member.user_id,
    });
    if (error) fail(error.message);
    else {
      succeed("Team leadership transferred.");
      await Promise.all([loadMembers(team.id), loadTeam(team.username), loadActivity(team.id)]);
    }
  };

  const sendTeamMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !team || !draft.trim() || draft.trim().length > 4000) return;
    const body = draft.trim();
    const { data, error } = await supabase.from("team_messages")
      .insert({ team_id: team.id, author_id: userId, body })
      .select("id,team_id,author_id,body,edited_at,created_at").single();
    if (error) {
      fail(error.message);
      return;
    }
    if (teamRef.current?.id !== team.id) return;
    const profile = members.find((item) => item.user_id === userId)?.profile;
    setMessages((current) => mergeTeamMessage(current, { ...data, author: profile } as TeamMessage));
    setDraft("");
    requestAnimationFrame(() => messageEndRef.current?.scrollIntoView({ behavior: "smooth" }));
    let pendingBroadcasts = pendingTeamMessageBroadcastsRef.current.get(team.id);
    if (!pendingBroadcasts) {
      pendingBroadcasts = new Set<string>();
      pendingTeamMessageBroadcastsRef.current.set(team.id, pendingBroadcasts);
    }
    pendingBroadcasts.add(data.id);
    if (broadcastTeamMessageRef.current) {
      broadcastTeamMessageRef.current(team.id, data.id);
    } else if (TEAM_REALTIME_DIAGNOSTICS) {
      console.debug("[TEAM_REALTIME]", "message-broadcast-skipped", {
        teamId: team.id,
        reason: "channel-not-ready; queued-until-subscribed",
      });
    }
  };

  const broadcastTyping = () => {
    if (!teamChannelRef.current || Date.now() - typingSentAt.current < 1200) return;
    typingSentAt.current = Date.now();
    void teamChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { userId, name: members.find((member) => member.user_id === userId)?.profile?.full_name ?? "A teammate" },
    }).then((status) => {
      if (status !== "ok") fail(`Typing indicator update failed: ${status}.`);
    });
  };

  const postAnnouncement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !team) return;
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const body = String(formData.get("body") ?? "").trim();
    const { error } = await supabase.rpc("create_team_announcement", {
      target_team_id: team.id,
      announcement_title: title,
      announcement_body: body,
    });
    if (error) fail(error.message);
    else {
      succeed("Announcement posted.");
      setAnnouncementOpen(false);
      await Promise.all([loadAnnouncements(team.id), loadActivity(team.id)]);
    }
  };

  const linkEvent = async (eventId: string) => {
    if (!supabase || !team) return;
    const { error } = await supabase.rpc("link_team_event", {
      target_team_id: team.id,
      target_event_id: eventId,
    });
    if (error) fail(error.message);
    else {
      succeed("Event connected to the team.");
      await Promise.all([loadEvents(team.id), loadActivity(team.id)]);
    }
  };

  const shownTeams = tab === "discover" ? directory : myTeams;
  const renderTeamCard = (item: Team) => (
    <article key={item.id} className="group overflow-hidden rounded-2xl border bg-[var(--surface)] transition hover:-translate-y-0.5 hover:border-[var(--accent)]/50 hover:shadow-xl">
      <Link href={`/teams/${item.username}`} className="block">
        <div className="relative h-28 overflow-hidden bg-[var(--surface-raised)]">
          {item.banner_url && <Image src={item.banner_url} alt="" fill unoptimized className="object-cover transition group-hover:scale-[1.02]" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
          <div className="absolute bottom-3 left-3 size-12 rounded-xl border-2 border-[var(--surface)] shadow-lg">
            <TeamMark team={item} />
          </div>
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[9px] text-white">
            {item.visibility === "private" ? <LockKeyhole size={10} /> : <Globe2 size={10} />}
            {item.visibility}
          </span>
        </div>
        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold group-hover:text-[var(--accent)]">{item.name}</h3>
              <p className="mt-1 flex min-w-0 items-center gap-1 truncate text-[10px] text-[var(--muted)]">@{item.username} · <CategoryGlyph category={item.category} />{item.category?.name ?? "Team"}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[var(--muted)]"><Users size={12} /> {item.member_count ?? 0}/{item.max_members}</span>
          </div>
          <p className="mt-3 line-clamp-2 min-h-9 text-[11px] leading-5 text-[var(--muted)]">{item.description || "A team ready to build something together."}</p>
          {!!item.skills_required.length && <div className="mt-3 flex flex-wrap gap-1.5">{item.skills_required.slice(0, 4).map((skill) => <span key={skill} className="rounded-full border px-2 py-1 text-[9px] text-[var(--muted)]">{skill}</span>)}{item.skills_required.length > 4 && <span className="rounded-full border px-2 py-1 text-[9px] text-[var(--muted)]">+{item.skills_required.length - 4}</span>}</div>}
        </div>
      </Link>
      {item.my_role ? (
        <Link href={`/teams/${item.username}`} className="mx-4 mb-4 flex min-h-9 items-center justify-center gap-2 rounded-lg border text-[10px] font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)]">
          Open dashboard <ArrowRight size={13} />
        </Link>
      ) : (
        <button type="button" disabled={item.has_other_team || !item.is_recruiting || item.joining_mode === "invite_only" || item.has_pending_request || (item.member_count ?? 0) >= item.max_members} onClick={() => void requestToJoin(item)} className="mx-4 mb-4 flex min-h-9 w-[calc(100%-2rem)] items-center justify-center gap-2 rounded-lg bg-[var(--accent-strong)] text-[10px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
          <UserPlus size={13} /> {item.has_other_team ? "Already in another team" : item.has_pending_request ? "Request pending" : !item.is_recruiting ? "Not recruiting" : item.joining_mode === "invite_only" ? "Invitation only" : (item.member_count ?? 0) >= item.max_members ? "Team full" : item.joining_mode === "open" ? "Join now" : "Request to join"}
        </button>
      )}
    </article>
  );

  const activityDescription = (item: TeamActivity) => {
    const name = item.actor?.full_name ?? "A teammate";
    switch (item.activity_type) {
      case "team_created": return `${name} created the team.`;
      case "member_joined": return `${name} added a new teammate.`;
      case "member_left": return `${name} left the team.`;
      case "member_removed": return `${name} removed a member.`;
      case "role_changed": return `${name} updated a team role.`;
      case "announcement_posted": return `${name} posted an announcement.`;
      case "event_linked": return `${name} connected an event.`;
      default: return `${name} shared an update in team chat.`;
    }
  };

  const goBack = () => router.push("/teams");

  return (
    <section className="rise-in mx-auto w-full min-w-0 max-w-7xl">
      {notice && <div role={isError ? "alert" : "status"} className={cn("mb-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs", isError ? "border-rose-400/30 bg-rose-400/10 text-rose-300" : "border-emerald-300/25 bg-emerald-300/10 text-emerald-200")}><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss message"><X size={14} /></button></div>}
      {!supabase && <div role="alert" className="mb-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-xs text-rose-300">Connect Supabase by setting NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</div>}

      {!isDetailPage ? (
        <>
          <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Build your crew</p>
              <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">Find your team.</h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">Meet collaborators, find skills your next project needs, and make something worth showing up for.</p>
            </div>
            <div className="flex flex-col items-start gap-1 md:items-end">
              <button type="button" onClick={openCreateForm} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white transition hover:brightness-110"><Plus size={15} /> Create a team</button>
              {process.env.NODE_ENV === "development" && (
                <span role="status" aria-live="polite" className="text-[9px] text-[var(--muted)]">
                  Component {portalMounted ? "mounted" : "hydrating"} · Create action ready · Modal {formOpen ? "open" : "closed"}
                </span>
              )}
            </div>
          </header>
          <div className="mt-7 flex flex-wrap gap-2 border-b pb-3">
            <Link href="/teams" aria-current={tab === "discover" ? "page" : undefined} className={cn("rounded-lg px-4 py-2 text-xs font-semibold", tab === "discover" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--surface)]")}>Discover teams</Link>
            <Link href="/teams/my" aria-current={tab === "mine" ? "page" : undefined} className={cn("rounded-lg px-4 py-2 text-xs font-semibold", tab === "mine" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--surface)]")}>My teams</Link>
          </div>
          {tab === "discover" && (
            <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              <label className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={search} onChange={(event) => { setSearch(event.target.value); setDirectoryPage(0); }} placeholder="Search teams or projects" aria-label="Search teams" className="min-h-10 w-full rounded-lg border bg-[var(--surface)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" /></label>
              <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setDirectoryPage(0); }} aria-label="Filter by team category" className="min-h-10 rounded-lg border bg-[var(--surface)] px-3 text-xs outline-none focus:border-[var(--accent)]"><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
              <label className="relative"><Sparkles size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={skillFilter} onChange={(event) => { setSkillFilter(event.target.value); setDirectoryPage(0); }} placeholder="Match a skill" aria-label="Find teams by required skill" className="min-h-10 w-full rounded-lg border bg-[var(--surface)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]" /></label>
              <label className="flex min-h-10 items-center gap-2 rounded-lg border bg-[var(--surface)] px-3 text-xs">
                <input type="checkbox" checked={recruitingOnly} onChange={(event) => { setRecruitingOnly(event.target.checked); setDirectoryPage(0); }} />
                Recruiting
              </label>
              <select value={sortMode} onChange={(event) => { setSortMode(event.target.value as typeof sortMode); setDirectoryPage(0); }} aria-label="Sort teams" className="min-h-10 rounded-lg border bg-[var(--surface)] px-3 text-xs outline-none focus:border-[var(--accent)]">
                <option value="recent">Recently created</option>
                <option value="recruiting">Recruiting first</option>
                <option value="members">Most members</option>
              </select>
            </div>
          )}
          <div className="mt-6 flex items-end justify-between gap-3">
            <div><h2 className="text-lg font-semibold">{tab === "discover" ? "Teams worth meeting" : "Your teams"}</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{tab === "discover" ? `${directory.length} public teams · filter by skills to find an opening that fits` : `${myTeams.length} teams you belong to`}</p></div>
            {tab === "discover" && <button type="button" onClick={() => { setSearch(""); setCategoryFilter(""); setSkillFilter(""); setRecruitingOnly(false); setSortMode("recent"); setDirectoryPage(0); }} className="text-[10px] font-semibold text-[var(--accent)] hover:underline">Clear filters</button>}
          </div>
          {tab === "mine" && invitations.length > 0 && (
            <section aria-labelledby="team-invitations-title" className="mt-5 rounded-2xl border bg-[var(--surface)] p-4">
              <h3 id="team-invitations-title" className="text-sm font-bold">Team invitations</h3>
              <div className="mt-3 space-y-2">
                {invitations.map((invitation) => (
                  <article key={invitation.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-[var(--background)] p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{invitation.team?.name ?? "Private team invitation"}</p>
                      <p className="mt-1 text-[9px] text-[var(--muted)]">Invitation expires {dateLabel(invitation.expires_at)}</p>
                    </div>
                    <button type="button" onClick={() => void respondToInvitation(invitation, true)} className="min-h-9 rounded-lg bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white">Accept</button>
                    <button type="button" onClick={() => void respondToInvitation(invitation, false)} className="min-h-9 rounded-lg border px-3 text-[10px] font-semibold">Decline</button>
                  </article>
                ))}
              </div>
            </section>
          )}
          {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-72 animate-pulse rounded-2xl border bg-[var(--surface)]" />)}</div>
            : shownTeams.length ? <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{shownTeams.map(renderTeamCard)}</div>
              : <div className="mt-5 rounded-2xl border bg-[var(--surface)] px-6 py-16 text-center"><Users size={24} className="mx-auto text-[var(--muted)]" /><h3 className="mt-4 text-sm font-semibold">{tab === "mine" ? "No teams yet" : "No teams match these filters"}</h3><p className="mt-2 text-xs leading-5 text-[var(--muted)]">{tab === "mine" ? "Create a team or explore public teams to find your people." : "Try another search or start a team of your own."}</p>{tab === "mine" ? <button type="button" onClick={openCreateForm} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-[var(--accent)]"><Plus size={13} /> Create a team</button> : <button type="button" onClick={() => { setSearch(""); setCategoryFilter(""); setSkillFilter(""); }} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-[var(--accent)]">Clear filters</button>}</div>}
          {tab === "discover" && (directoryPage > 0 || hasMoreDirectory) && (
            <nav aria-label="Team discovery pages" className="mt-5 flex items-center justify-center gap-3">
              <button type="button" disabled={directoryPage === 0 || loading} onClick={() => setDirectoryPage((page) => Math.max(0, page - 1))} className="min-h-9 rounded-lg border px-3 text-xs disabled:opacity-50">Previous</button>
              <span className="text-[10px] text-[var(--muted)]">Page {directoryPage + 1}</span>
              <button type="button" disabled={!hasMoreDirectory || loading} onClick={() => setDirectoryPage((page) => page + 1)} className="min-h-9 rounded-lg border px-3 text-xs disabled:opacity-50">Next</button>
            </nav>
          )}
        </>
      ) : loading ? (
        <div className="h-[560px] animate-pulse rounded-2xl border bg-[var(--surface)]" />
      ) : !team ? (
        <div className="rounded-2xl border bg-[var(--surface)] px-6 py-20 text-center"><LockKeyhole size={25} className="mx-auto text-[var(--muted)]" /><h1 className="mt-4 text-xl font-semibold">Team unavailable</h1><p className="mt-2 text-xs text-[var(--muted)]">This team may be private, or the link may no longer be active. If you just created it, check your team access or open My Teams.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={goBack} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold"><ArrowLeft size={13} /> Back to teams</button><Link href="/teams/my" className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-[var(--accent)]"><Users size={13} /> My Teams</Link></div></div>
      ) : (
        <div className="overflow-hidden rounded-2xl border bg-[var(--background)] shadow-[0_16px_80px_rgba(0,0,0,0.10)]">
          <header className="relative">
            <div className="relative h-36 bg-[var(--surface-raised)] sm:h-52">
              {team.banner_url && <Image src={team.banner_url} alt="" fill unoptimized className="object-cover" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
              <button type="button" onClick={goBack} className="absolute left-4 top-4 inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/20 bg-black/30 px-3 text-[10px] font-semibold text-white backdrop-blur"><ArrowLeft size={13} /> Teams</button>
              {teamRole === "leader" && <button type="button" onClick={() => void deleteTeam()} className="absolute right-4 top-4 inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/20 bg-black/30 px-3 text-[10px] font-semibold text-white backdrop-blur hover:bg-rose-500/50">Delete team</button>}
            </div>
            <div className="flex min-w-0 flex-col gap-4 px-4 pb-4 sm:px-5 lg:flex-row lg:items-end lg:px-7">
              <div className="-mt-8 size-16 shrink-0 rounded-2xl border-4 border-[var(--background)] shadow-lg lg:-mt-12 lg:size-24"><TeamMark team={team} /></div>
              <div className="min-w-0 flex-1 sm:pb-1">
                <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold sm:text-2xl">{team.name}</h1><span className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[9px] text-[var(--muted)]">{team.visibility === "private" ? <LockKeyhole size={10} /> : <Globe2 size={10} />}{team.visibility}</span></div>
                <p className="mt-1 text-[10px] text-[var(--muted)]">@{team.username} · {team.category?.name} · {team.member_count ?? members.length}/{team.max_members} members</p>
              </div>
              <div className="flex min-w-0 flex-wrap gap-2 lg:pb-1">
                {teamRole === "leader" || teamRole === "admin" ? <button type="button" onClick={openEditForm} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-[var(--accent)]"><Settings2 size={13} /> Edit team</button> : teamRole ? <button type="button" onClick={() => void leaveTeam()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold hover:border-rose-400 hover:text-rose-300">Leave team</button> : team.visibility === "public" && <button type="button" disabled={team.has_other_team || Boolean(pendingRequestId) || !team.is_recruiting || team.joining_mode === "invite_only" || (team.member_count ?? 0) >= team.max_members} onClick={() => void requestToJoin(team)} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white disabled:opacity-60"><UserPlus size={13} /> {team.has_other_team ? "Already in another team" : pendingRequestId ? "Request pending" : !team.is_recruiting ? "Not recruiting" : team.joining_mode === "invite_only" ? "Invitation only" : team.joining_mode === "open" ? "Join now" : "Request to join"}</button>}
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-[10px] text-[var(--muted)]"><Users size={13} /> {onlineCount} online</span>
              </div>
            </div>
          </header>

          <div className="flex min-w-0 flex-col border-t lg:min-h-[650px] lg:flex-row">
            <aside className="border-b bg-[var(--surface)] p-3 lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
              <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Team dashboard">
                {([
                  ["overview", "Overview", Sparkles],
                  ...(teamRole ? [["chat", "Team chat", MessageCircle] as const] : []),
                  ["members", "Members", Users],
                  ...(teamRole === "leader" || teamRole === "admin" ? [["requests", `Join requests${requests.length ? ` · ${requests.length}` : ""}`, UserPlus] as const] : []),
                  ...(teamRole ? [["events", "Events", CalendarDays] as const] : []),
                ] as Array<[Panel, string, typeof Sparkles]>).map(([item, label, Icon]) => <button key={item} type="button" onClick={() => setPanel(item)} className={cn("flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-left text-[10px] font-semibold transition", panel === item ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--foreground)]")}><Icon size={14} />{label}</button>)}
              </nav>
              <div className="mt-5 hidden rounded-xl border bg-[var(--background)] p-3 lg:block">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">Team leader</p>
                {members.filter((member) => member.role === "leader").map((member) => <div key={member.user_id} className="mt-3 flex items-center gap-2"><span className="size-8"><PersonMark member={member.profile} /></span><div className="min-w-0"><p className="truncate text-[10px] font-semibold">{member.profile?.full_name ?? "Team leader"}</p><p className="truncate text-[9px] text-[var(--muted)]">@{member.profile?.username}</p></div></div>)}
              </div>
            </aside>

            <main className="min-w-0 flex-1">
              {panel === "overview" && (
                <div className="grid gap-5 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(250px,0.7fr)]">
                  <div className="space-y-5">
                    <section className="rounded-xl border bg-[var(--surface)] p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-bold">About the team</h2>{teamRole === "leader" || teamRole === "admin" ? <button type="button" onClick={openEditForm} className="text-[10px] font-semibold text-[var(--accent)]">Edit details</button> : null}</div>
                      <p className="mt-3 whitespace-pre-wrap text-xs leading-6 text-[var(--muted)]">{team.description || "This team has not added a description yet."}</p>
                      {team.purpose && <p className="mt-3 text-xs leading-5"><strong>Purpose:</strong> {team.purpose}</p>}
                      {team.category?.slug === "other" && team.custom_topic && <p className="mt-2 text-[10px] text-[var(--muted)]">Topic: {team.custom_topic}</p>}
                      {team.focus_areas.length > 0 && <div className="mt-3"><p className="text-[10px] font-semibold">Team focus</p><div className="mt-1 flex flex-wrap gap-1.5">{team.focus_areas.map((focus) => <span key={focus} className="rounded-full border bg-[var(--background)] px-2.5 py-1 text-[9px] text-[var(--muted)]">{focus}</span>)}</div></div>}
                      {team.focus_description && <p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-[var(--muted)]">{team.focus_description}</p>}
                      <div className="mt-4 flex flex-wrap gap-2">{team.skills_required.map((skill) => <span key={skill} className="rounded-full border bg-[var(--background)] px-2.5 py-1 text-[9px] text-[var(--muted)]">{skill}</span>)}</div>
                      <p className="mt-3 text-[9px] text-[var(--muted)]">
                        {team.is_recruiting ? "Recruiting now" : "Not currently recruiting"} · {team.preferred_experience === "any" ? "All experience levels" : `${team.preferred_experience} experience`}
                        {team.beginners_welcome ? " · Beginners welcome" : ""}
                      </p>
                      {(team.website_url || Object.keys(team.social_links).length > 0) && <nav aria-label="Team links" className="mt-3 flex flex-wrap gap-3 text-[10px]">{team.website_url && <a href={team.website_url} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">Website</a>}{team.social_links.facebook && <a href={team.social_links.facebook} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">Facebook</a>}{team.social_links.discord && <a href={team.social_links.discord} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">Discord</a>}{team.social_links.other && <a href={team.social_links.other} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">Other link</a>}</nav>}
                    </section>
                    <section className="rounded-xl border bg-[var(--surface)] p-4 sm:p-5">
                      <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Announcements</h2>{(teamRole === "leader" || teamRole === "admin") && <button type="button" onClick={() => setAnnouncementOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[9px] font-semibold hover:border-[var(--accent)]"><Plus size={12} /> Post</button>}</div>
                      {announcements.length ? <div className="mt-3 space-y-3">{announcements.slice(0, 5).map((item) => <article key={item.id} className="rounded-lg border bg-[var(--background)] p-3"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold">{item.title}</h3><time className="shrink-0 text-[9px] text-[var(--muted)]">{dateLabel(item.created_at)}</time></div><p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-[var(--muted)]">{item.body}</p><p className="mt-2 text-[9px] text-[var(--muted)]">By {item.author?.full_name ?? "Team admin"}</p></article>)}</div> : <p className="mt-3 rounded-lg border border-dashed p-5 text-center text-[10px] text-[var(--muted)]">No announcements yet.</p>}
                    </section>
                    <section className="rounded-xl border bg-[var(--surface)] p-4 sm:p-5">
                      <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Team achievements</h2><span className="text-[9px] text-[var(--muted)]">{achievements.length} recorded</span></div>
                      {teamRole === "leader" || teamRole === "admin" ? <form onSubmit={addAchievement} className="mt-3 space-y-2 rounded-lg border bg-[var(--background)] p-3"><label className="block text-[9px] font-semibold">Achievement<input value={achievementTitle} onChange={(event) => setAchievementTitle(event.target.value)} minLength={3} maxLength={120} required className="mt-1 min-h-9 w-full rounded-md border bg-[var(--surface)] px-2.5 text-[10px]" placeholder="e.g. National finalist" /></label><label className="block text-[9px] font-semibold">Details<textarea value={achievementDescription} onChange={(event) => setAchievementDescription(event.target.value)} minLength={5} maxLength={500} required rows={2} className="mt-1 w-full rounded-md border bg-[var(--surface)] px-2.5 py-2 text-[10px]" placeholder="Describe this achievement" /></label><button type="submit" className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-strong)] px-3 text-[9px] font-semibold text-white"><Plus size={12} /> Record achievement</button></form> : null}
                      {achievements.length ? <div className="mt-3 space-y-2">{achievements.map((item) => <article key={item.id} className="rounded-lg border bg-[var(--background)] p-3"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold">{item.title}</h3><time className="shrink-0 text-[9px] text-[var(--muted)]">{dateLabel(item.awarded_at)}</time></div><p className="mt-1 text-[10px] leading-5 text-[var(--muted)]">{item.description}</p></article>)}</div> : <p className="mt-3 text-[10px] text-[var(--muted)]">No achievements recorded yet.</p>}
                    </section>
                  </div>
                  <div className="space-y-5">
                    <section className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border bg-[var(--surface)] p-4"><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Members</p><p className="mt-2 text-2xl font-bold">{team.member_count ?? members.length}</p><p className="mt-1 text-[9px] text-[var(--muted)]">of {team.max_members} seats</p></div>
                      <div className="rounded-xl border bg-[var(--surface)] p-4"><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Requests</p><p className="mt-2 text-2xl font-bold">{teamRole === "leader" || teamRole === "admin" ? requests.length : "—"}</p><p className="mt-1 text-[9px] text-[var(--muted)]">awaiting a decision</p></div>
                    </section>
                    <section className="rounded-xl border bg-[var(--surface)] p-4"><div className="flex items-center justify-between"><h2 className="text-xs font-bold">Recent activity</h2><button type="button" onClick={() => void loadActivity(team.id)} className="text-[9px] text-[var(--accent)]">Refresh</button></div>{activities.length ? <div className="mt-3 space-y-3">{activities.slice(0, 7).map((item) => <div key={item.id} className="flex gap-2.5"><span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><Bell size={11} /></span><div className="min-w-0"><p className="text-[10px] leading-4">{activityDescription(item)}</p><p className="mt-0.5 text-[9px] text-[var(--muted)]">{dateLabel(item.created_at)} · {timeLabel(item.created_at)}</p></div></div>)}</div> : <p className="mt-3 text-[10px] text-[var(--muted)]">Team activity will appear here.</p>}</section>
                    <section className="rounded-xl border bg-[var(--surface)] p-4"><div className="flex items-center justify-between"><h2 className="text-xs font-bold">Team rules</h2><Shield size={14} className="text-[var(--accent)]" /></div><p className="mt-2 whitespace-pre-wrap text-[10px] leading-5 text-[var(--muted)]">{team.rules || "No team rules have been added."}</p></section>
                  </div>
                </div>
              )}

              {panel === "members" && <div className="p-4 sm:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-bold">Team members</h2><p className="mt-1 text-[10px] text-[var(--muted)]">{members.length} of {team.max_members} seats filled</p></div></div>
                {(teamRole === "leader" || teamRole === "admin") && <form onSubmit={inviteMember} className="mt-4 flex gap-2 rounded-xl border bg-[var(--surface)] p-3"><input value={inviteUsername} onChange={(event) => setInviteUsername(event.target.value)} placeholder="Invite by username" aria-label="Username to invite" className="min-h-9 min-w-0 flex-1 rounded-lg border bg-[var(--background)] px-3 text-[10px] outline-none focus:border-[var(--accent)]" /><button type="submit" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white"><UserPlus size={12} /> Send invite</button></form>}
                {(teamRole === "leader" || teamRole === "admin") && sentInvitations.length > 0 && <div className="mt-3 space-y-2"><h3 className="text-[10px] font-bold">Pending invitations</h3>{sentInvitations.map((invitation) => <div key={invitation.id} className="flex items-center gap-2 rounded-lg border bg-[var(--surface)] p-2.5"><span className="min-w-0 flex-1 truncate text-[10px]">@{invitation.invitee?.username ?? "Eventify user"}</span><span className="text-[9px] text-[var(--muted)]">Expires {dateLabel(invitation.expires_at)}</span><button type="button" onClick={() => void cancelTeamInvitation(invitation)} className="min-h-8 rounded-md border px-2 text-[9px] font-semibold">Cancel</button></div>)}</div>}
                <div className="mt-4 grid gap-2 md:grid-cols-2">{members.map((member) => <article key={member.user_id} className="flex min-w-0 items-center gap-3 rounded-xl border bg-[var(--surface)] p-3"><span className="size-10 shrink-0"><PersonMark member={member.profile} /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{member.profile?.full_name || member.profile?.username || "Unnamed member"}</p><p className="mt-0.5 truncate text-[9px] text-[var(--muted)]">@{member.profile?.username} · joined {dateLabel(member.joined_at)}</p>{!!member.profile?.skills?.length && <p className="mt-1 truncate text-[9px] text-[var(--muted)]">Skills: {member.profile.skills.slice(0, 4).join(", ")}</p>}</div><span className={cn("shrink-0 rounded-full border px-2 py-1 text-[9px]", member.role === "leader" ? "border-[var(--accent)]/40 text-[var(--accent)]" : "text-[var(--muted)]")}>{member.role === "admin" ? "Co-Leader" : member.role === "leader" ? "Leader" : "Member"}</span>{teamRole === "leader" && member.role !== "leader" && <details className="relative"><summary className="grid size-8 cursor-pointer list-none place-items-center rounded-lg border text-[var(--muted)]"><MoreHorizontal size={14} /></summary><div className="absolute right-0 top-9 z-20 min-w-40 rounded-lg border bg-[var(--background)] p-1 shadow-xl">{member.role === "member" ? <button type="button" onClick={() => void changeRole(member, "admin")} className="w-full rounded px-2 py-2 text-left text-[9px] hover:bg-[var(--surface-raised)]">Promote to co-leader</button> : <button type="button" onClick={() => void changeRole(member, "member")} className="w-full rounded px-2 py-2 text-left text-[9px] hover:bg-[var(--surface-raised)]">Change to member</button>}<button type="button" onClick={() => void transferLeadership(member)} className="w-full rounded px-2 py-2 text-left text-[9px] hover:bg-[var(--surface-raised)]">Transfer leadership</button><button type="button" onClick={() => void removeMember(member)} className="w-full rounded px-2 py-2 text-left text-[9px] text-rose-300 hover:bg-rose-400/10">Remove member</button></div></details>}{(teamRole === "leader" || teamRole === "admin") && member.role === "member" && <button type="button" onClick={() => void removeMember(member)} className="grid size-8 shrink-0 place-items-center rounded-lg border text-rose-300 hover:bg-rose-400/10" aria-label={`Remove ${member.profile?.full_name || member.profile?.username || "member"}`}><X size={13} /></button>}</article>)}</div>
              </div>}

              {panel === "requests" && <div className="p-4 sm:p-6"><div><h2 className="text-base font-bold">Join requests</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Review applicants before adding them to the roster.</p></div><div className="mt-4 space-y-2">{requests.map((request) => <article key={request.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-[var(--surface)] p-3"><span className="size-10 shrink-0"><PersonMark member={request.user} /></span><div className="min-w-0 flex-1"><p className="text-xs font-semibold">{request.user?.full_name ?? "Student"} <span className="font-normal text-[var(--muted)]">@{request.user?.username}</span></p><p className="mt-1 text-[9px] text-[var(--muted)]">Requested {dateLabel(request.created_at)}{request.message ? ` · ${request.message}` : ""}</p>{request.application_reason && <p className="mt-2 text-[10px] leading-5">Reason: {request.application_reason}</p>}{!!request.applicant_skills?.length && <p className="mt-1 text-[9px] text-[var(--muted)]">Applicant skills: {request.applicant_skills.join(", ")}</p>}<p className="mt-1 text-[9px] text-[var(--muted)]">Experience: {request.experience_level ?? "any"}</p>{!!request.user?.skills?.length && <p className="mt-1 text-[9px] text-[var(--muted)]">Profile skills: {request.user.skills.join(", ")}</p>}</div><button type="button" onClick={() => void decideRequest(request, true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent-strong)] px-3 text-[10px] font-semibold text-white"><Check size={13} /> Accept</button><button type="button" onClick={() => void decideRequest(request, false)} className="min-h-9 rounded-lg border px-3 text-[10px] font-semibold text-[var(--muted)]">Reject</button></article>)}{!requests.length && <div className="rounded-xl border border-dashed p-10 text-center text-xs text-[var(--muted)]">No pending join requests.</div>}</div></div>}

              {panel === "chat" && <div className="flex h-[min(650px,calc(100vh-280px))] min-h-[420px] flex-col"><header className="flex items-center justify-between border-b px-4 py-3"><div><h2 className="text-xs font-bold">Team chat</h2><p className="mt-0.5 text-[9px] text-[var(--muted)]">Real-time conversation for team members</p></div><span className="inline-flex items-center gap-1.5 text-[9px] text-[var(--muted)]"><span className="size-1.5 rounded-full bg-emerald-400" /> {onlineCount} online</span></header><div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">{visibleMessages.map((message) => <article key={message.id} className="flex gap-2.5"><span className="size-8 shrink-0"><PersonMark member={message.author} /></span><div className="min-w-0 max-w-[88%]"><div className="flex flex-wrap items-baseline gap-2"><span className="text-[10px] font-semibold">{message.author?.full_name ?? "Team member"}</span><time className="text-[9px] text-[var(--muted)]">{timeLabel(message.created_at)}</time></div><p className="mt-1 whitespace-pre-wrap break-words rounded-xl rounded-tl-sm bg-[var(--surface)] px-3 py-2 text-xs leading-5">{message.body}</p></div></article>)}{!visibleMessages.length && <div className="grid h-full place-items-center text-center"><div><MessageCircle size={22} className="mx-auto text-[var(--muted)]" /><p className="mt-3 text-xs font-semibold">Start your team conversation</p><p className="mt-1 text-[10px] text-[var(--muted)]">Share progress, ideas, and questions.</p></div></div>}{typingNames.length > 0 && <p className="text-[9px] text-[var(--muted)]">{typingNames.join(", ")} typing…</p>}<div ref={messageEndRef} /></div><form onSubmit={sendTeamMessage} className="flex items-end gap-2 border-t p-3"><textarea value={draft} onChange={(event) => { setDraft(event.target.value); broadcastTyping(); }} maxLength={4000} rows={1} placeholder="Message your team…" aria-label="Team message" className="max-h-28 min-h-10 min-w-0 flex-1 resize-y rounded-lg border bg-[var(--surface)] px-3 py-2.5 text-xs outline-none focus:border-[var(--accent)]" /><button type="submit" disabled={!draft.trim()} className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--accent-strong)] text-white disabled:opacity-50" aria-label="Send message"><Send size={15} /></button></form></div>}

              {panel === "events" && <div className="p-4 sm:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-bold">Events & competitions</h2><p className="mt-1 text-[10px] text-[var(--muted)]">Connect your team with published Eventify opportunities.</p></div></div><div className="mt-4 space-y-2">{events.filter((item) => linkedEventIds.includes(item.id)).map((item) => <Link key={item.id} href={`/events/${item.slug}`} className="flex items-center gap-3 rounded-xl border bg-[var(--surface)] p-3 hover:border-[var(--accent)]"><span className="grid size-10 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><CalendarDays size={16} /></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{item.title}</span><span className="mt-1 block text-[9px] text-[var(--muted)]">{item.status} · {dateLabel(item.starts_at)}</span></span><ArrowRight size={14} className="text-[var(--muted)]" /></Link>)}{!linkedEventIds.length && <p className="rounded-xl border border-dashed p-5 text-center text-[10px] text-[var(--muted)]">No events connected yet.</p>}</div>{(teamRole === "leader" || teamRole === "admin") && <div className="mt-6 border-t pt-5"><h3 className="text-xs font-bold">Link an event</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{events.filter((item) => !linkedEventIds.includes(item.id)).slice(0, 12).map((item) => <div key={item.id} className="flex min-w-0 items-center gap-2 rounded-lg border bg-[var(--surface)] p-2.5"><span className="min-w-0 flex-1 truncate text-[10px] font-medium">{item.title}</span><button type="button" onClick={() => void linkEvent(item.id)} className="min-h-8 shrink-0 rounded-md border px-2 text-[9px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]">Connect</button></div>)}</div></div>}</div>}
            </main>
          </div>
        </div>
      )}

      {formOpen && portalMounted && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeTeamForm();
          }}
        >
          <div
            ref={teamFormDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-form-title"
            className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border bg-[var(--background)] p-5 shadow-2xl sm:rounded-2xl sm:p-7"
          >
            <form onSubmit={saveTeam}>
              {formError && <p role="alert" className="mb-4 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2.5 text-xs leading-5 text-rose-300">{formError}</p>}
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-widest text-[var(--accent)]">{editing ? "Team settings" : "New team"}</p>
                  <h2 id="team-form-title" className="mt-1 text-lg font-bold">{editing ? `Edit ${editing.name}` : "Create your team"}</h2>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">Set up your team profile and tell people what you’re looking for.</p>
                </div>
                <button type="button" onClick={closeTeamForm} disabled={saving} aria-label="Close form" className="grid size-9 place-items-center rounded-lg border text-[var(--muted)] disabled:opacity-50"><X size={15} /></button>
              </div>
              <div aria-label={`Step ${formStep + 1} of 4`} className="mt-5">
                <p className="text-[9px] font-semibold text-[var(--muted)]">Step {formStep + 1} of 4 · {["Team information", "Team focus", "Requirements", "Review"][formStep]}</p>
                <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
                  {[0, 1, 2, 3].map((step) => <span key={step} className={cn("h-1 rounded-full", step <= formStep ? "bg-[var(--accent)]" : "bg-[var(--surface-raised)]")} />)}
                </div>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Team name
                  <input ref={teamFormNameRef} required minLength={2} maxLength={80} value={formFields.name} onChange={(event) => setFormFields((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. Robotics Lab" className={inputClass} />
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Unique team username
                  <div className="relative">
                    <span className="absolute left-3 top-[calc(50%+3px)] -translate-y-1/2 text-[10px] text-[var(--muted)]">@</span>
                    <input required minLength={3} maxLength={30} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,29}" value={formFields.username} onChange={(event) => setFormFields((value) => ({ ...value, username: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") }))} placeholder="robotics-lab" className={cn(inputClass, "pl-7")} />
                  </div>
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Category
                  <select required value={formFields.category_id} onChange={(event) => setFormFields((value) => ({ ...value, category_id: event.target.value }))} className={inputClass}>
                    <option value="" disabled>Select a category</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                  {categories.find((category) => category.id === formFields.category_id) && (
                    <span className="mt-1 flex items-center gap-1.5 text-[9px] font-normal text-[var(--muted)]">
                      <CategoryGlyph category={categories.find((category) => category.id === formFields.category_id)} />
                      {categories.find((category) => category.id === formFields.category_id)?.description}
                    </span>
                  )}
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Visibility
                  <select value={formFields.visibility} onChange={(event) => setFormFields((value) => ({ ...value, visibility: event.target.value as FormFields["visibility"] }))} className={inputClass}>
                    <option value="public">Public — discoverable and open to requests</option>
                    <option value="private">Private — invitation only</option>
                  </select>
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold sm:col-span-2">
                  Description
                  <textarea required minLength={10} maxLength={3000} value={formFields.description} onChange={(event) => setFormFields((value) => ({ ...value, description: event.target.value }))} placeholder="What are you building or practicing together?" className={textAreaClass} />
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold sm:col-span-2">
                  Team purpose
                  <textarea required minLength={5} maxLength={1500} value={formFields.purpose} onChange={(event) => setFormFields((value) => ({ ...value, purpose: event.target.value }))} placeholder="What does this team want to achieve?" className={textAreaClass} />
                </label>
                {categories.find((category) => category.id === formFields.category_id)?.slug === "other" && (
                  <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold sm:col-span-2">
                    Custom team topic
                    <input required maxLength={120} value={formFields.custom_topic} onChange={(event) => setFormFields((value) => ({ ...value, custom_topic: event.target.value }))} placeholder="Describe the team topic" className={inputClass} />
                  </label>
                )}
                <div data-team-step="1" hidden={formStep !== 1} className="text-[10px] font-semibold sm:col-span-2">
                  <label htmlFor="team-focus-areas">Team focus</label>
                  <input id="team-focus-areas" value={formFields.focus_areas} onChange={(event) => setFormFields((value) => ({ ...value, focus_areas: event.target.value }))} placeholder="Hackathons, software projects, learning together" className={inputClass} />
                  <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">Choose suggested focus areas or add your own, separated by commas.</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {TEAM_FOCUS_OPTIONS.map((focus) => {
                      const selected = parseSkills(formFields.focus_areas).includes(focus);
                      return <button key={focus} type="button" aria-pressed={selected} onClick={() => setFormFields((value) => {
                        const current = parseSkills(value.focus_areas);
                        return { ...value, focus_areas: (current.includes(focus) ? current.filter((item) => item !== focus) : [...current, focus]).join(", ") };
                      })} className={cn("rounded-full border px-2.5 py-1 text-[9px]", selected ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)]")}>{focus}</button>;
                    })}
                  </span>
                </div>
                <label data-team-step="1" hidden={formStep !== 1} className="text-[10px] font-semibold sm:col-span-2">
                  Focus details
                  <textarea maxLength={1500} value={formFields.focus_description} onChange={(event) => setFormFields((value) => ({ ...value, focus_description: event.target.value }))} placeholder="Describe the projects or activities the team plans to pursue." className={textAreaClass} />
                </label>
                <div data-team-step="2" hidden={formStep !== 2} className="text-[10px] font-semibold sm:col-span-2">
                  <label htmlFor="team-skills-required">Skills required</label>
                  <input id="team-skills-required" value={formFields.skills_required} onChange={(event) => setFormFields((value) => ({ ...value, skills_required: event.target.value }))} placeholder="React, UI design, robotics, public speaking" className={inputClass} />
                  <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">Choose common skills or add your own. Members can match their profile skills.</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {TEAM_SKILL_OPTIONS.map((skill) => {
                      const selected = parseSkills(formFields.skills_required).includes(skill);
                      return <button key={skill} type="button" aria-pressed={selected} onClick={() => setFormFields((value) => {
                        const current = parseSkills(value.skills_required);
                        return { ...value, skills_required: (current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill]).join(", ") };
                      })} className={cn("rounded-full border px-2.5 py-1 text-[9px]", selected ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)]")}>{skill}</button>;
                    })}
                  </span>
                </div>
                <label data-team-step="2" hidden={formStep !== 2} className="text-[10px] font-semibold sm:col-span-2">
                  Team rules
                  <textarea maxLength={6000} value={formFields.rules} onChange={(event) => setFormFields((value) => ({ ...value, rules: event.target.value }))} placeholder="Expectations, meeting cadence, and how the team works" className={textAreaClass} />
                </label>
                <label data-team-step="2" hidden={formStep !== 2} className="text-[10px] font-semibold">
                  Maximum members
                  <input required type="number" min={2} max={100} value={formFields.max_members} onChange={(event) => setFormFields((value) => ({ ...value, max_members: event.target.value }))} className={inputClass} />
                </label>
                <label data-team-step="2" hidden={formStep !== 2} className="text-[10px] font-semibold">
                  Preferred experience
                  <select value={formFields.preferred_experience} onChange={(event) => setFormFields((value) => ({ ...value, preferred_experience: event.target.value as FormFields["preferred_experience"] }))} className={inputClass}>
                    <option value="any">Any level</option>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </label>
                <label data-team-step="2" hidden={formStep !== 2} className="flex items-center gap-2 text-[10px] font-semibold">
                  <input type="checkbox" checked={formFields.beginners_welcome} onChange={(event) => setFormFields((value) => ({ ...value, beginners_welcome: event.target.checked }))} />
                  Beginners are welcome
                </label>
                <label data-team-step="2" hidden={formStep !== 2} className="flex items-center gap-2 text-[10px] font-semibold">
                  <input type="checkbox" checked={formFields.is_recruiting} onChange={(event) => setFormFields((value) => ({ ...value, is_recruiting: event.target.checked }))} />
                  Currently recruiting
                </label>
                <label data-team-step="2" hidden={formStep !== 2} className="text-[10px] font-semibold">
                  How can people join?
                  <select disabled={formFields.visibility === "private"} value={formFields.visibility === "private" ? "invite_only" : formFields.joining_mode} onChange={(event) => setFormFields((value) => ({ ...value, joining_mode: event.target.value as FormFields["joining_mode"] }))} className={inputClass}>
                    <option value="open">Open joining</option>
                    <option value="request">Request to join</option>
                    <option value="invite_only">Invitation only</option>
                  </select>
                  <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">Private teams are always invitation-only.</span>
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Team website
                  <input type="url" maxLength={2048} value={formFields.website_url} onChange={(event) => setFormFields((value) => ({ ...value, website_url: event.target.value }))} placeholder="https://example.com" className={inputClass} />
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Facebook link
                  <input type="url" maxLength={2048} value={formFields.facebook_url} onChange={(event) => setFormFields((value) => ({ ...value, facebook_url: event.target.value }))} placeholder="https://facebook.com/..." className={inputClass} />
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Discord invite link
                  <input type="url" maxLength={2048} value={formFields.discord_url} onChange={(event) => setFormFields((value) => ({ ...value, discord_url: event.target.value }))} placeholder="https://discord.gg/..." className={inputClass} />
                </label>
                <label data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Other social link
                  <input type="url" maxLength={2048} value={formFields.other_social_url} onChange={(event) => setFormFields((value) => ({ ...value, other_social_url: event.target.value }))} placeholder="https://..." className={inputClass} />
                </label>
                <div data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold">
                  Team logo
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-[9px] text-[var(--muted)] file:mr-2 file:min-h-9 file:rounded-lg file:border file:bg-[var(--surface)] file:px-3 file:text-[9px] file:font-semibold" />
                  <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">JPEG, PNG, or WebP · up to 5 MB</span>
                </div>
                <div data-team-step="0" hidden={formStep !== 0} className="text-[10px] font-semibold sm:col-span-2">
                  Team banner
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setBannerFile(event.target.files?.[0] ?? null)} className="mt-2 block w-full text-[9px] text-[var(--muted)] file:mr-2 file:min-h-9 file:rounded-lg file:border file:bg-[var(--surface)] file:px-3 file:text-[9px] file:font-semibold" />
                  <span className="mt-1 block text-[9px] font-normal text-[var(--muted)]">JPEG, PNG, or WebP · up to 5 MB</span>
                </div>
                <section data-team-step="3" hidden={formStep !== 3} aria-labelledby="team-review-title" className="sm:col-span-2">
                  <h3 id="team-review-title" className="text-sm font-bold">Review your team</h3>
                  <dl className="mt-3 grid gap-3 rounded-xl border bg-[var(--surface)] p-4 text-[10px] sm:grid-cols-2">
                    <div><dt className="font-semibold text-[var(--muted)]">Team</dt><dd className="mt-1">{formFields.name} · @{formFields.username}</dd></div>
                    <div><dt className="font-semibold text-[var(--muted)]">Category</dt><dd className="mt-1">{categories.find((category) => category.id === formFields.category_id)?.name ?? "Not selected"}{formFields.custom_topic && ` · ${formFields.custom_topic}`}</dd></div>
                    <div className="sm:col-span-2"><dt className="font-semibold text-[var(--muted)]">Description</dt><dd className="mt-1 whitespace-pre-wrap">{formFields.description || "No description"}</dd></div>
                    <div className="sm:col-span-2"><dt className="font-semibold text-[var(--muted)]">Purpose</dt><dd className="mt-1 whitespace-pre-wrap">{formFields.purpose || "No purpose"}</dd></div>
                    <div><dt className="font-semibold text-[var(--muted)]">Focus</dt><dd className="mt-1">{formFields.focus_areas || "Not specified"}</dd></div>
                    <div><dt className="font-semibold text-[var(--muted)]">Visibility and joining</dt><dd className="mt-1">{formFields.visibility} · {formFields.visibility === "private" ? "invitation only" : formFields.joining_mode.replace("_", " ")}</dd></div>
                    <div><dt className="font-semibold text-[var(--muted)]">Requirements</dt><dd className="mt-1">{formFields.max_members} members · {formFields.preferred_experience} experience · {formFields.beginners_welcome ? "beginners welcome" : "experience preferred"}</dd></div>
                    <div><dt className="font-semibold text-[var(--muted)]">Recruitment</dt><dd className="mt-1">{formFields.is_recruiting ? "Open" : "Closed"}</dd></div>
                  </dl>
                </section>
              </div>
              <div className="mt-6 flex justify-end gap-2 border-t pt-4">
                <button type="button" onClick={closeTeamForm} disabled={saving} className="min-h-10 rounded-lg border px-4 text-[10px] font-semibold disabled:opacity-50">Cancel</button>
                {formStep > 0 && <button type="button" onClick={() => setFormStep((step) => Math.max(step - 1, 0) as 0 | 1 | 2 | 3)} disabled={saving} className="min-h-10 rounded-lg border px-4 text-[10px] font-semibold disabled:opacity-50">Back</button>}
                {formStep < 3
                  ? <button type="button" onClick={continueTeamForm} disabled={saving} className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white disabled:opacity-50">Continue</button>
                  : <button type="submit" formNoValidate disabled={saving} className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Create team"}</button>}
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {joinFormOpen && joinTarget && portalMounted && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !submittingJoinRequest) {
              setJoinFormOpen(false);
              setJoinTarget(null);
            }
          }}
        >
          <div
            ref={joinDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="team-join-title"
            className="max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border bg-[var(--background)] p-5 shadow-2xl sm:rounded-2xl sm:p-7"
          >
            <form onSubmit={submitJoinRequest}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-widest text-[var(--accent)]">Join application</p>
                  <h2 id="team-join-title" className="mt-1 text-lg font-bold">Request to join {joinTarget.name}</h2>
                  <p className="mt-1 text-[10px] text-[var(--muted)]">Tell the team why you want to join and what you can contribute.</p>
                </div>
                <button type="button" onClick={() => { setJoinFormOpen(false); setJoinTarget(null); }} disabled={submittingJoinRequest} aria-label="Close join request" className="grid size-9 place-items-center rounded-lg border text-[var(--muted)] disabled:opacity-50"><X size={15} /></button>
              </div>
              <label className="mt-5 block text-[10px] font-semibold">
                Why do you want to join?
                <textarea ref={joinReasonRef} required minLength={5} maxLength={1000} value={joinReason} onChange={(event) => setJoinReason(event.target.value)} className={textAreaClass} />
              </label>
              <label className="mt-3 block text-[10px] font-semibold">
                Relevant skills
                <input required value={joinSkills} onChange={(event) => setJoinSkills(event.target.value)} placeholder="Separate skills with commas" className={inputClass} />
              </label>
              <label className="mt-3 block text-[10px] font-semibold">
                Experience level
                <select value={joinExperience} onChange={(event) => setJoinExperience(event.target.value as typeof joinExperience)} className={inputClass}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="any">Any level</option>
                </select>
              </label>
              <label className="mt-3 block text-[10px] font-semibold">
                Optional message
                <textarea maxLength={1000} value={joinMessage} onChange={(event) => setJoinMessage(event.target.value)} className={textAreaClass} />
              </label>
              <div className="mt-5 flex justify-end gap-2 border-t pt-4">
                <button type="button" onClick={() => { setJoinFormOpen(false); setJoinTarget(null); }} disabled={submittingJoinRequest} className="min-h-10 rounded-lg border px-4 text-[10px] font-semibold disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={submittingJoinRequest} className="min-h-10 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white disabled:opacity-50">{submittingJoinRequest ? "Sending…" : "Send request"}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {announcementOpen && <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-5"><form onSubmit={postAnnouncement} className="w-full max-w-lg rounded-t-2xl border bg-[var(--background)] p-5 shadow-2xl sm:rounded-2xl"><div className="flex items-center justify-between"><h2 className="text-sm font-bold">Post an announcement</h2><button type="button" onClick={() => setAnnouncementOpen(false)} aria-label="Close announcement form" className="grid size-8 place-items-center rounded-lg border"><X size={14} /></button></div><label className="mt-4 block text-[10px] font-semibold">Title<input name="title" required minLength={3} maxLength={120} className={inputClass} placeholder="An update for the team" /></label><label className="mt-3 block text-[10px] font-semibold">Announcement<textarea name="body" required minLength={5} maxLength={4000} className={textAreaClass} placeholder="Share an important update, deadline, or decision." /></label><button type="submit" className="mt-4 min-h-10 w-full rounded-lg bg-[var(--accent-strong)] text-[10px] font-semibold text-white">Publish announcement</button></form></div>}
    </section>
  );
}
