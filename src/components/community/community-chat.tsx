"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUp,
  Check,
  Hash,
  LockKeyhole,
  Menu,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  Smile,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import Image from "next/image";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { getMessageListState, isCurrentMessageRequest } from "@/lib/community/chat-client-state";
import type { CommunityRole } from "@/lib/community/types";

type Channel = {
  id: string;
  community_id: string;
  name: string;
  description: string;
  is_private: boolean;
  position: number;
  archived_at: string | null;
};

type Member = {
  user_id: string;
  role: CommunityRole;
  profile: { full_name: string | null; username: string | null; avatar_url?: string | null; institution?: string | null } | null;
};

type Message = {
  id: string;
  channel_id: string;
  author_id: string;
  reply_to: string | null;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  edited_at: string | null;
  deleted_at: string | null;
  is_pinned: boolean;
  created_at: string;
  profile: { full_name: string | null; username: string | null; avatar_url: string | null } | null;
  attachment_url: string | null;
  reactions: { emoji: string; count: number; reacted: boolean }[];
};

type MessageCursor = { created_at: string; id: string };
type ChatMessageRecord = Pick<Message,
  | "id"
  | "channel_id"
  | "author_id"
  | "reply_to"
  | "body"
  | "attachment_path"
  | "attachment_name"
  | "attachment_mime"
  | "attachment_size"
  | "edited_at"
  | "created_at"
> & Partial<Pick<Message, "deleted_at" | "is_pinned">>;

const FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "application/zip",
];
const EMOJIS = ["👍", "❤️", "😂", "🎉", "👀", "🔥"];
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const CHAT_REQUEST_TIMEOUT_MS = 20_000;
const communityChatHeight = "h-[calc(100dvh-180px)] md:h-[calc(100dvh-119px)]";
const fieldClass = "min-h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] px-3 text-xs outline-none focus:border-[var(--accent)]";
const messageTimeFormatter = new Intl.DateTimeFormat("en-BD", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Dhaka",
});
const messageDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Dhaka",
});
const messageDateFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Dhaka",
});

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function databaseErrorText(error: { message: string; code?: string; details?: string | null; hint?: string | null }) {
  return [
    error.message,
    error.code && `SQLSTATE ${error.code}`,
    error.details,
    error.hint && `Hint: ${error.hint}`,
  ].filter(Boolean).join(" · ");
}

function withTimeout<T>(request: PromiseLike<T>, label: string) {
  let timeout: ReturnType<typeof setTimeout>;
  return Promise.race([
    Promise.resolve(request),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error(`${label} timed out after ${CHAT_REQUEST_TIMEOUT_MS / 1000} seconds.`)), CHAT_REQUEST_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timeout));
}

async function signedAttachmentUrl(supabase: ReturnType<typeof createClient>, path: string) {
  const primary = await withTimeout(
    supabase.storage.from("community-chat-files").createSignedUrl(path, 3600),
    "Loading the attachment",
  );
  if (!primary.error) return { url: primary.data.signedUrl, error: null };
  const legacy = await withTimeout(
    supabase.storage.from("community-uploads").createSignedUrl(path, 3600),
    "Loading the legacy attachment",
  );
  return legacy.error
    ? { url: null, error: new Error(`${primary.error.message}; legacy attachment access also failed: ${legacy.error.message}`) }
    : { url: legacy.data.signedUrl, error: null };
}

function messageTime(value: string) {
  return messageTimeFormatter.format(new Date(value));
}

function messageDateKey(value: string) {
  const dateParts = messageDateKeyFormatter.formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function messageDateLabel(value: string) {
  const dayKey = messageDateKey(value);
  const todayKey = messageDateKey(new Date().toISOString());
  const yesterdayKey = new Date(Date.parse(`${todayKey}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  if (dayKey === todayKey) return "Today";
  if (dayKey === yesterdayKey) return "Yesterday";
  return messageDateFormatter.format(new Date(value));
}

function displayName(profile: Message["profile"], userId: string, fallbackName?: string) {
  return profile?.full_name || profile?.username || fallbackName || `Member ${userId.slice(0, 6)}`;
}

function messageReactions(
  rows: { message_id: string; user_id: string; emoji: string }[],
  messageId: string,
  userId: string,
) {
  return EMOJIS.flatMap((emoji) => {
    const matching = rows.filter((reaction) => reaction.message_id === messageId && reaction.emoji === emoji);
    return matching.length ? [{
      emoji,
      count: matching.length,
      reacted: matching.some((reaction) => reaction.user_id === userId),
    }] : [];
  });
}

function ProfileAvatar({ profile, userId, fallbackName }: { profile: Message["profile"]; userId: string; fallbackName?: string }) {
  const name = displayName(profile, userId, fallbackName);
  const avatar = <span className="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">
    {profile?.avatar_url
      ? <Image src={profile.avatar_url} alt="" width={36} height={36} unoptimized className="size-full object-cover" />
      : name !== `Member ${userId.slice(0, 6)}`
        ? name.slice(0, 1).toUpperCase()
        : <UserRound size={16} aria-hidden="true" />}
  </span>;

  return profile?.username
    ? <Link href={`/users/${encodeURIComponent(profile.username)}`} aria-label={`View ${name}'s profile`} className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">{avatar}</Link>
    : avatar;
}

function AttachmentImagePreview({ file }: { file: File }) {
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") setPreviewUrl(reader.result);
    });
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);

  return previewUrl
    ? <Image src={previewUrl} alt="Attachment preview" width={48} height={48} unoptimized className="size-12 shrink-0 rounded-lg object-cover" />
    : <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--accent)]"><Paperclip size={15} /></span>;
}

function isMissingChatColumn(error: { code?: string; message: string } | null, columns: string[]) {
  return Boolean(
    error
    && ["42703", "PGRST204"].includes(error.code ?? "")
    && columns.some((column) => error.message.includes(column)),
  );
}

export function CommunityChat({
  communityId,
  userId,
  userName,
  role,
  channels: initialChannels,
  members,
  communityInfo,
}: {
  communityId: string;
  userId: string;
  userName: string;
  role: CommunityRole;
  channels: Channel[];
  members: Member[];
  communityInfo: ReactNode;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedChannelId = searchParams.get("channel");
  const initialChannelId = initialChannels.find((channel) => channel.id === requestedChannelId)?.id
    ?? initialChannels[0]?.id
    ?? "";
  const [channels, setChannels] = useState(initialChannels);
  const [activeChannelId, setActiveChannelId] = useState(initialChannelId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingId, setEditingId] = useState("");
  const [editingBody, setEditingBody] = useState("");
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [channelName, setChannelName] = useState("");
  const [channelDescription, setChannelDescription] = useState("");
  const [channelPrivate, setChannelPrivate] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [manageChannel, setManageChannel] = useState(false);
  const [grantedMembers, setGrantedMembers] = useState<string[]>([]);
  const [memberToGrant, setMemberToGrant] = useState("");
  const [olderCursor, setOlderCursor] = useState<{ created_at: string; id: string } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [notice, setNotice] = useState("");
  const [showCommunitySidebar, setShowCommunitySidebar] = useState(false);
  const [pendingReactionKeys, setPendingReactionKeys] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<RealtimeChannel | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const autoScrollRef = useRef(true);
  const searchRef = useRef(search);
  const messageRequestRef = useRef(0);
  const activeChannelIdRef = useRef(initialChannelId);
  const channelSelectionRef = useRef(0);
  const sendInFlightRef = useRef(false);
  const createChannelInFlightRef = useRef(false);
  const reactionInFlightRef = useRef(new Set<string>());
  const messagesRef = useRef(messages);
  const activeChannel = channels.find((channel) => channel.id === activeChannelId) ?? null;
  const messageListState = getMessageListState(loading, loadError, messages.length);
  const canAdmin = role === "owner" || role === "admin";
  const canModerate = role === "owner" || role === "admin" || role === "moderator";

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const loadChannelRows = useCallback(async (
    channelId: string,
    searchTerm = "",
    cursor?: MessageCursor,
  ) => {
    const fetchRows = async (includeChatExtensions: boolean) => {
      let query = supabase.from("community_messages")
        .select(includeChatExtensions
          ? "id,channel_id,author_id,reply_to,body,attachment_path,attachment_name,attachment_mime,attachment_size,edited_at,deleted_at,is_pinned,created_at"
          : "id,channel_id,author_id,reply_to,body,attachment_path,attachment_name,attachment_mime,attachment_size,edited_at,created_at")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(searchTerm ? 100 : 50);
      if (includeChatExtensions) query = query.is("deleted_at", null);
      if (cursor) {
        query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
      }
      if (searchTerm) {
        query = includeChatExtensions
          ? query.textSearch("search_vector", searchTerm, { config: "simple", type: "websearch" })
          : query.ilike("body", `%${searchTerm.replace(/[%_,]/g, " ")}%`);
      }
      return query.abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
    };

    let result = await fetchRows(true);
    if (isMissingChatColumn(result.error, ["deleted_at", "is_pinned", "search_vector"])) {
      result = await fetchRows(false);
    }

    const rows = (result.data ?? []) as unknown as ChatMessageRecord[];
    return {
      data: rows.map((row) => ({
        ...row,
        deleted_at: row.deleted_at ?? null,
        is_pinned: row.is_pinned ?? false,
      })),
      error: result.error,
    };
  }, [supabase]);

  const refreshUnreadCounts = useCallback(async (isStillCurrent?: () => boolean) => {
    if (!channels.length) {
      if (isStillCurrent && !isStillCurrent()) return;
      setUnreadByChannel({});
      return;
    }
    try {
      const { data, error: unreadError } = await supabase.from("community_chat_notifications")
        .select("channel_id")
        .eq("recipient_id", userId)
        .is("read_at", null)
        .in("channel_id", channels.map((channel) => channel.id))
        .abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
      if (isStillCurrent && !isStillCurrent()) return;
      if (unreadError) {
        setNotice(`Could not refresh unread messages: ${unreadError.message}`);
        return;
      }
      const counts: Record<string, number> = {};
      for (const notification of data ?? []) counts[notification.channel_id] = (counts[notification.channel_id] ?? 0) + 1;
      setUnreadByChannel(counts);
    } catch (requestError) {
      if (!isStillCurrent || isStillCurrent()) {
        setNotice(`Could not refresh unread messages: ${errorText(requestError)}`);
      }
    }
  }, [channels, supabase, userId]);

  const loadMessages = useCallback(async (channelId: string, searchTerm = "") => {
    if (activeChannelIdRef.current !== channelId) return;
    const requestId = ++messageRequestRef.current;
    const isCurrentRequest = () => isCurrentMessageRequest(
      requestId,
      messageRequestRef.current,
      channelId,
      activeChannelIdRef.current,
    );
    setError("");
    setLoadError("");
    setLoading(true);
    setLoadingOlder(false);
    try {
      const { data: canAccess, error: accessError } = await supabase.rpc(
        "can_access_community_channel",
        { target_channel_id: channelId },
      ).abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
      if (!isCurrentRequest()) return;
      if (accessError) {
        setLoadError(`Could not verify channel access: ${databaseErrorText(accessError)}`);
        return;
      }
      if (!canAccess) {
        setLoadError("You no longer have access to this channel.");
        return;
      }
      const { data: rows, error: rowsError } = await loadChannelRows(channelId, searchTerm);
      if (!isCurrentRequest()) return;
      if (rowsError) {
        setLoadError(`Could not load messages: ${databaseErrorText(rowsError)}`);
        return;
      }
      const visibleRows = (rows ?? []).filter((row) => !row.deleted_at);
      const authorIds = [...new Set(visibleRows.map((row) => row.author_id))];
      const messageIds = visibleRows.map((row) => row.id);
      const [profilesResult, reactionsResult] = await Promise.all([
        authorIds.length
          ? supabase.from("profiles").select("id,full_name,username,avatar_url").in("id", authorIds)
            .abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS))
          : Promise.resolve({ data: [], error: null }),
        messageIds.length
          ? supabase.from("community_message_reactions").select("message_id,user_id,emoji").in("message_id", messageIds)
            .abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS))
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (!isCurrentRequest()) return;
      const secondaryError = profilesResult.error ?? reactionsResult.error;
      if (secondaryError) {
        setLoadError(`Could not load message details: ${databaseErrorText(secondaryError)}`);
        return;
      }
      const profileMap = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
      const attachmentWarnings: string[] = [];
      const mapped: Message[] = await Promise.all(visibleRows.map(async (row) => {
        let attachmentUrl: string | null = null;
        if (row.attachment_path) {
          try {
            const result = await signedAttachmentUrl(supabase, row.attachment_path);
            if (result.error) attachmentWarnings.push(result.error.message);
            else attachmentUrl = result.url;
          } catch (error) {
            attachmentWarnings.push(errorText(error));
          }
        }
        return {
          ...row,
          profile: profileMap.get(row.author_id) ?? null,
          attachment_url: attachmentUrl,
          reactions: messageReactions(reactionsResult.data ?? [], row.id, userId),
        };
      }));
      if (!isCurrentRequest()) return;
      if (attachmentWarnings.length) {
        setNotice(`An attachment could not be opened: ${attachmentWarnings[0]}`);
      }
      const chronological = mapped.reverse();
      setMessages(chronological);
      setOlderCursor(chronological.length ? { created_at: chronological[0].created_at, id: chronological[0].id } : null);
      if (!searchTerm) {
        try {
          const { error: readError } = await supabase.rpc("mark_community_channel_read", { target_channel_id: channelId })
            .abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
          if (!isCurrentRequest()) return;
          if (readError) setNotice(`Messages loaded, but the read receipt could not be saved: ${readError.message}`);
        } catch (readRequestError) {
          if (!isCurrentRequest()) return;
          setNotice(`Messages loaded, but the read receipt could not be saved: ${errorText(readRequestError)}`);
        }
        await refreshUnreadCounts(isCurrentRequest);
      }
    } catch (requestError) {
      if (isCurrentRequest()) setLoadError(`Could not load messages: ${errorText(requestError)}`);
    } finally {
      if (isCurrentRequest()) setLoading(false);
    }
  }, [loadChannelRows, refreshUnreadCounts, supabase, userId]);

  const refreshMessageReactions = useCallback(async (messageId: string, expectedChannelId: string) => {
    const selection = channelSelectionRef.current;
    const { data, error: reactionLoadError } = await supabase.from("community_message_reactions")
      .select("message_id,user_id,emoji")
      .eq("message_id", messageId)
      .abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
    if (channelSelectionRef.current !== selection || activeChannelIdRef.current !== expectedChannelId) return;
    if (reactionLoadError) {
      setNotice(`Could not refresh reactions: ${reactionLoadError.message}`);
      return;
    }
    setMessages((current) => current.map((item) => item.id === messageId
      ? { ...item, reactions: messageReactions(data ?? [], messageId, userId) }
      : item));
  }, [supabase, userId]);

  useEffect(() => {
    if (!activeChannelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadMessages(activeChannelId);
      return undefined;
    });
    return () => { cancelled = true; };
  }, [activeChannelId, loadMessages]);

  useEffect(() => {
    if (!activeChannelId) return;
    const params = new URLSearchParams(searchParams.toString());
    if (params.get("channel") === activeChannelId) return;
    params.set("channel", activeChannelId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [activeChannelId, pathname, router, searchParams]);

  useEffect(() => {
    searchRef.current = search;
  }, [search]);

  useEffect(() => {
    if (!activeChannelId) return;
    const channelSelection = channelSelectionRef.current;
    const isCurrentSelection = () => channelSelectionRef.current === channelSelection
      && activeChannelIdRef.current === activeChannelId;
    let roomActive = true;
    let hasConnected = false;
    let typingTimer: ReturnType<typeof setTimeout>;
    const room = supabase.channel(`channel:${activeChannelId}`, {
      config: { private: true, presence: { key: userId } },
    })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "community_messages",
        filter: `channel_id=eq.${activeChannelId}`,
      }, () => void loadMessages(activeChannelId, searchRef.current))
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "community_messages",
        filter: `channel_id=eq.${activeChannelId}`,
      }, () => void loadMessages(activeChannelId, searchRef.current))
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "community_message_reactions",
      }, (payload) => {
        const row = payload.eventType === "DELETE" ? payload.old : payload.new;
        const messageId = typeof row.message_id === "string" ? row.message_id : "";
        if (roomActive && messageId && messagesRef.current.some((message) => message.id === messageId)) {
          void refreshMessageReactions(messageId, activeChannelId);
        }
      })
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "community_chat_notifications",
        filter: `recipient_id=eq.${userId}`,
      }, () => void refreshUnreadCounts(isCurrentSelection))
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!roomActive || payload.user_id === userId || typeof payload.user_name !== "string") return;
        setTypingUsers((users) => [...new Set([...users, payload.user_name])]);
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => setTypingUsers([]), 2500);
      })
      .on("presence", { event: "sync" }, () => {
        if (roomActive) setOnlineCount(Object.keys(room.presenceState()).length);
      });

    roomRef.current = room;
    room.subscribe(async (status) => {
      if (!roomActive) return;
      if (status === "SUBSCRIBED") {
        if (hasConnected) {
          void loadMessages(activeChannelId, searchRef.current);
          void refreshUnreadCounts(isCurrentSelection);
        }
        hasConnected = true;
        const presenceStatus = await room.track({
          user_id: userId,
          online_at: new Date().toISOString(),
        });
        if (roomActive && presenceStatus !== "ok") setNotice(`Live presence is unavailable (${presenceStatus}).`);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setNotice("Live updates are temporarily unavailable. Messages can still be refreshed.");
      }
    });

    return () => {
      roomActive = false;
      clearTimeout(typingTimer);
      roomRef.current = null;
      void supabase.removeChannel(room);
      setTypingUsers([]);
      setOnlineCount(0);
    };
  }, [activeChannelId, loadMessages, refreshMessageReactions, refreshUnreadCounts, supabase, userId]);

  useEffect(() => {
    if (!autoScrollRef.current) {
      autoScrollRef.current = true;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  useEffect(() => {
    if (!activeChannelId || !draft.trim()) return;
    const timer = setTimeout(() => {
      void roomRef.current?.send({
        type: "broadcast",
        event: "typing",
        payload: { user_id: userId, user_name: userName },
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [activeChannelId, draft, userId, userName]);

  async function loadOlder() {
    if (!activeChannelId || !olderCursor || loadingOlder || search) return;
    const requestId = messageRequestRef.current;
    setLoadingOlder(true);
    const { data: rows, error: olderError } = await loadChannelRows(activeChannelId, "", olderCursor);
    if (requestId !== messageRequestRef.current || activeChannelIdRef.current !== activeChannelId) return;
    if (olderError) {
      setError(`Could not load older messages: ${olderError.message}`);
      setLoadingOlder(false);
      return;
    }
    if (!rows?.length) {
      setOlderCursor(null);
      setLoadingOlder(false);
      return;
    }
    const authorIds = [...new Set(rows.map((row) => row.author_id))];
    const messageIds = rows.map((row) => row.id);
    const [profilesResult, reactionsResult] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username,avatar_url").in("id", authorIds),
      supabase.from("community_message_reactions").select("message_id,user_id,emoji").in("message_id", messageIds),
    ]);
    if (requestId !== messageRequestRef.current || activeChannelIdRef.current !== activeChannelId) return;
    const detailError = profilesResult.error ?? reactionsResult.error;
    if (detailError) {
      setError(`Could not load older message details: ${detailError.message}`);
      setLoadingOlder(false);
      return;
    }
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const attachmentWarnings: string[] = [];
    const mapped = await Promise.all(rows.reverse().map(async (row): Promise<Message> => {
      const reactions = (reactionsResult.data ?? []).filter((reaction) => reaction.message_id === row.id);
      let attachmentUrl: string | null = null;
      if (row.attachment_path) {
        try {
          const result = await signedAttachmentUrl(supabase, row.attachment_path);
          if (result.error) attachmentWarnings.push(result.error.message);
          else attachmentUrl = result.url;
        } catch (requestError) {
          attachmentWarnings.push(errorText(requestError));
        }
      }
      return {
        ...row,
        profile: profiles.get(row.author_id) ?? null,
        attachment_url: attachmentUrl,
        reactions: EMOJIS.flatMap((emoji) => {
          const matching = reactions.filter((reaction) => reaction.emoji === emoji);
          return matching.length ? [{
            emoji,
            count: matching.length,
            reacted: matching.some((reaction) => reaction.user_id === userId),
          }] : [];
        }),
      };
    }));
    if (requestId !== messageRequestRef.current || activeChannelIdRef.current !== activeChannelId) return;
    if (attachmentWarnings.length) {
      setNotice(`An attachment could not be opened: ${attachmentWarnings[0]}`);
    }
    autoScrollRef.current = false;
    setMessages((current) => [...mapped, ...current]);
    setOlderCursor(mapped[0] ? { created_at: mapped[0].created_at, id: mapped[0].id } : null);
    setLoadingOlder(false);
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeChannel || activeChannel.archived_at || sending || sendInFlightRef.current) return;
    const channelId = activeChannel.id;
    const channelSelection = channelSelectionRef.current;
    const isCurrentSelection = () => channelSelectionRef.current === channelSelection
      && activeChannelIdRef.current === channelId;
    if (!draft.trim() && !file) {
      setError("Write a message or attach a file.");
      return;
    }
    if (draft.length > 4000) {
      setError("Messages must be 4,000 characters or fewer.");
      return;
    }
    if (file && (!FILE_TYPES.includes(file.type) || file.size > MAX_FILE_SIZE)) {
      setError("Attach a JPEG, PNG, WebP, GIF, PDF, TXT, or ZIP file up to 10 MiB.");
      return;
    }
    sendInFlightRef.current = true;
    setSending(true);
    setError("");
    setNotice("");
    let attachmentPath: string | null = null;
    try {
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-180) || "attachment";
      attachmentPath = `${activeChannel.id}/${userId}/${crypto.randomUUID()}-${safeName}`;
      const currentAttachmentPath = attachmentPath;
      const uploadRequest = supabase.storage.from("community-chat-files").upload(currentAttachmentPath, file, {
        contentType: file.type,
        upsert: false,
      });
      const { error: uploadError } = await withTimeout(
        uploadRequest,
        "Uploading the attachment",
      ).catch((uploadRequestError: unknown) => {
        void uploadRequest.then(async ({ error: lateUploadError }) => {
          if (lateUploadError) return;
          try {
            const { error: cleanupError } = await withTimeout(
              supabase.storage.from("community-chat-files").remove([currentAttachmentPath]),
              "Cleaning up the timed-out attachment",
            );
            if (cleanupError && isCurrentSelection()) {
              setNotice(`The timed-out upload completed but could not be cleaned up: ${cleanupError.message}`);
            }
          } catch (cleanupRequestError) {
            if (isCurrentSelection()) {
              setNotice(`The timed-out upload completed but could not be cleaned up: ${errorText(cleanupRequestError)}`);
            }
          }
        }, () => undefined);
        throw uploadRequestError;
      });
      if (uploadError) {
        sendInFlightRef.current = false;
        if (isCurrentSelection()) {
          setError(`Could not upload attachment: ${uploadError.message}`);
          setSending(false);
        }
        return;
      }
    }
    if (!isCurrentSelection()) {
      sendInFlightRef.current = false;
      if (attachmentPath) {
        const { error: cleanupError } = await withTimeout(
          supabase.storage.from("community-chat-files").remove([attachmentPath]),
          "Cleaning up the uploaded attachment",
        );
        if (cleanupError && isCurrentSelection()) setNotice(`The uploaded file could not be cleaned up: ${cleanupError.message}`);
      }
      return;
    }
    const { error: sendError } = await supabase.rpc("send_community_message", {
      target_channel_id: channelId,
      message_body: draft,
      reply_message_id: replyTo?.id ?? null,
      file_path: attachmentPath,
      file_name: file?.name ?? null,
      file_mime: file?.type ?? null,
      file_size: file?.size ?? null,
    }).abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
    if (sendError) {
      sendInFlightRef.current = false;
      if (attachmentPath) {
        const { error: cleanupError } = await withTimeout(
          supabase.storage.from("community-chat-files").remove([attachmentPath]),
          "Cleaning up the uploaded attachment",
        );
        if (cleanupError && isCurrentSelection()) setNotice(`The message failed and its uploaded file could not be cleaned up: ${cleanupError.message}`);
      }
      if (isCurrentSelection()) {
        setError(`Could not send message: ${sendError.message}`);
        setSending(false);
      }
      return;
    }
    if (!isCurrentSelection()) {
      sendInFlightRef.current = false;
      return;
    }
    sendInFlightRef.current = false;
    setDraft("");
    setFile(null);
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    setReplyTo(null);
    setSending(false);
    await loadMessages(channelId, search);
    } catch (sendRequestError) {
      sendInFlightRef.current = false;
      if (attachmentPath) {
        try {
          const { error: cleanupError } = await withTimeout(
            supabase.storage.from("community-chat-files").remove([attachmentPath]),
            "Cleaning up the uploaded attachment",
          );
          if (cleanupError && isCurrentSelection()) {
            setNotice(`The message failed and its uploaded file could not be cleaned up: ${cleanupError.message}`);
          }
        } catch (cleanupRequestError) {
          if (isCurrentSelection()) {
            setNotice(`The message failed and its uploaded file could not be cleaned up: ${errorText(cleanupRequestError)}`);
          }
        }
      }
      if (isCurrentSelection()) {
        setError(`Could not send message: ${errorText(sendRequestError)}`);
        setSending(false);
      }
    }
  }

  async function react(message: Message, emoji: string) {
    if (!activeChannel || activeChannel.archived_at) return;
    const channelId = activeChannel.id;
    const channelSelection = channelSelectionRef.current;
    const pendingKey = `${message.id}:${emoji}`;
    if (reactionInFlightRef.current.has(pendingKey)) return;
    reactionInFlightRef.current.add(pendingKey);
    setPendingReactionKeys((current) => [...current, pendingKey]);
    setError("");
    try {
      const currentMessage = messagesRef.current.find((item) => item.id === message.id) ?? message;
      const reacted = currentMessage.reactions.find((item) => item.emoji === emoji)?.reacted ?? false;
      const { error: reactionError } = await supabase.rpc("set_community_message_reaction", {
        target_message_id: message.id,
        reaction_emoji: emoji,
        should_react: !reacted,
      }).abortSignal(AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS));
      if (channelSelectionRef.current !== channelSelection || activeChannelIdRef.current !== channelId) return;
      if (reactionError) {
        setError(`Could not save reaction: ${reactionError.message}`);
        return;
      }
      await refreshMessageReactions(message.id, channelId);
    } catch (reactionRequestError) {
      if (channelSelectionRef.current === channelSelection && activeChannelIdRef.current === channelId) {
        setError(`Could not save reaction: ${errorText(reactionRequestError)}`);
      }
    } finally {
      reactionInFlightRef.current.delete(pendingKey);
      setPendingReactionKeys((current) => current.filter((key) => key !== pendingKey));
    }
  }

  async function saveEdit(messageId: string) {
    if (!activeChannel || activeChannel.archived_at) return;
    const channelId = activeChannel.id;
    const channelSelection = channelSelectionRef.current;
    const { error: editError } = await supabase.rpc("edit_community_message", {
      target_message_id: messageId,
      message_body: editingBody,
    });
    if (channelSelectionRef.current !== channelSelection || activeChannelIdRef.current !== channelId) return;
    if (editError) {
      setError(`Could not edit message: ${editError.message}`);
      return;
    }
    setEditingId("");
    await loadMessages(activeChannelId, search);
  }

  async function removeMessage(message: Message) {
    if (!activeChannel || activeChannel.archived_at) return;
    const channelId = activeChannel.id;
    const channelSelection = channelSelectionRef.current;
    if (!window.confirm("Delete this message?")) return;
    const { error: removeError } = await supabase.rpc("delete_community_message", { target_message_id: message.id });
    if (channelSelectionRef.current !== channelSelection || activeChannelIdRef.current !== channelId) return;
    if (removeError) {
      setError(`Could not delete message: ${removeError.message}`);
      return;
    }
    if (message.attachment_path) {
      const [currentBucket, legacyBucket] = await Promise.all([
        supabase.storage.from("community-chat-files").remove([message.attachment_path]),
        supabase.storage.from("community-uploads").remove([message.attachment_path]),
      ]);
      const fileError = currentBucket.error ?? legacyBucket.error;
      if (fileError
        && channelSelectionRef.current === channelSelection
        && activeChannelIdRef.current === channelId) {
        setNotice(`The message was deleted, but its file could not be removed: ${fileError.message}`);
      }
    }
    if (channelSelectionRef.current !== channelSelection || activeChannelIdRef.current !== channelId) return;
    await loadMessages(channelId, search);
  }

  async function pinMessage(message: Message) {
    if (!activeChannel || activeChannel.archived_at) return;
    const channelId = activeChannel.id;
    const channelSelection = channelSelectionRef.current;
    const { error: pinError } = await supabase.rpc("pin_community_message", {
      target_message_id: message.id,
      should_pin: !message.is_pinned,
    });
    if (pinError
      && channelSelectionRef.current === channelSelection
      && activeChannelIdRef.current === channelId) {
      setError(`Could not update pinned message: ${pinError.message}`);
    }
  }

  async function saveChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedName = channelName.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(normalizedName)) {
      setError("Channel names must use lowercase letters, numbers, and hyphens (40 characters or fewer).");
      return;
    }
    if (channelDescription.trim().length > 300) {
      setError("Channel descriptions must be 300 characters or fewer.");
      return;
    }
    if (creatingChannel || createChannelInFlightRef.current) return;
    createChannelInFlightRef.current = true;
    setCreatingChannel(true);
    setError("");
    const { data, error: createError } = await supabase.rpc("create_community_channel", {
      target_community_id: communityId,
      channel_name: normalizedName,
      channel_description: channelDescription.trim(),
      channel_is_private: channelPrivate,
    });
    setCreatingChannel(false);
    if (createError) {
      createChannelInFlightRef.current = false;
      setError(`Could not create channel: ${createError.message}`);
      return;
    }
    const createdId = data as string;
    const { data: channel, error: channelError } = await supabase.from("community_channels")
      .select("id,community_id,name,description,is_private,position,archived_at").eq("id", createdId).single();
    if (channelError) {
      createChannelInFlightRef.current = false;
      setError(`Channel created, but could not reload it: ${channelError.message}`);
      return;
    }
    createChannelInFlightRef.current = false;
    setChannels((current) => [...current, channel].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)));
    messageRequestRef.current += 1;
    channelSelectionRef.current += 1;
    activeChannelIdRef.current = createdId;
    setMessages([]);
    setLoading(true);
    setLoadingOlder(false);
    setLoadError("");
    setError("");
    setReplyTo(null);
    setDraft("");
    setFile(null);
    setActiveChannelId(createdId);
    setChannelName("");
    setChannelDescription("");
    setChannelPrivate(false);
    setShowChannelForm(false);
  }

  async function updateCurrentChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeChannel || activeChannel.archived_at) return;
    const formData = new FormData(event.currentTarget);
    const { error: updateError } = await supabase.rpc("update_community_channel", {
      target_channel_id: activeChannel.id,
      channel_name: String(formData.get("name") ?? "").trim().toLowerCase(),
      channel_description: String(formData.get("description") ?? "").trim(),
      channel_is_private: formData.get("private") === "on",
    });
    if (updateError) {
      setError(`Could not update channel: ${updateError.message}`);
      return;
    }
    const { data: updated, error: reloadError } = await supabase.from("community_channels")
      .select("id,community_id,name,description,is_private,position,archived_at").eq("id", activeChannel.id).single();
    if (reloadError) {
      setError(`Channel updated, but could not reload it: ${reloadError.message}`);
      return;
    }
    setChannels((current) => current.map((channel) => channel.id === updated.id ? updated : channel));
    setManageChannel(false);
  }

  async function changePrivateAccess(userToGrant: string, allowed: boolean) {
    if (!activeChannel || activeChannel.archived_at || !userToGrant) return;
    const { error: grantError } = await supabase.rpc("manage_community_channel_member", {
      target_channel_id: activeChannel.id,
      target_user_id: userToGrant,
      grant_access: allowed,
    });
    if (grantError) {
      setError(`Could not update private-channel access: ${grantError.message}`);
      return;
    }
    setGrantedMembers((current) => allowed
      ? [...new Set([...current, userToGrant])]
      : current.filter((id) => id !== userToGrant));
    setMemberToGrant("");
  }

  async function archiveChannel(channel: Channel) {
    if (!window.confirm(`Archive #${channel.name}? Its messages and attachments will be preserved and remain readable, but no one will be able to post or change the channel.`)) return;
    setError("");
    setNotice("");
    const { error: archiveError } = await supabase.rpc("archive_community_channel", { target_channel_id: channel.id });
    if (archiveError) {
      setError(`Could not archive channel: ${archiveError.message}`);
      return;
    }
    setChannels((current) => current.map((item) => item.id === channel.id
      ? { ...item, archived_at: new Date().toISOString() }
      : item));
    setManageChannel(false);
    setEditingId("");
    setEditingBody("");
    setReplyTo(null);
    setDraft("");
    setFile(null);
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
  }

  function selectChannel(channelId: string) {
    if (channelId === activeChannelId) {
      if (searching) {
        setSearch("");
        setSearching(false);
        setError("");
        setLoadError("");
        setNotice("");
        void loadMessages(channelId);
      }
      return;
    }
    messageRequestRef.current += 1;
    channelSelectionRef.current += 1;
    activeChannelIdRef.current = channelId;
    setMessages([]);
    setLoading(true);
    setSending(false);
    setError("");
    setLoadError("");
    setNotice("");
    setDraft("");
    setFile(null);
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    setReplyTo(null);
    setEditingId("");
    setEditingBody("");
    setOlderCursor(null);
    setLoadingOlder(false);
    setSearch("");
    setSearching(false);
    setManageChannel(false);
    setShowChannelForm(false);
    setGrantedMembers([]);
    setMemberToGrant("");
    setShowCommunitySidebar(false);
    setActiveChannelId(channelId);
  }

  useEffect(() => {
    if (!activeChannelId || !canAdmin) return;
    let cancelled = false;
    void supabase.from("community_channel_members").select("user_id").eq("channel_id", activeChannelId)
      .then(({ data, error: grantsError }) => {
        if (cancelled || activeChannelIdRef.current !== activeChannelId) return;
        if (grantsError) setError(`Could not load private-channel access: ${grantsError.message}`);
        else setGrantedMembers((data ?? []).map((grant) => grant.user_id));
      });
    return () => { cancelled = true; };
  }, [activeChannelId, canAdmin, supabase]);

  if (!channels.length || !activeChannel) {
    return <section aria-label="Community chat" className={`relative ${communityChatHeight} w-full overflow-hidden rounded-none border-y border-[var(--line)] bg-[var(--surface)] md:rounded-2xl md:border`}>
      <div className="relative grid h-full min-h-0 w-full grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
        {showCommunitySidebar && <button type="button" aria-label="Close community sidebar" onClick={() => setShowCommunitySidebar(false)} className="absolute inset-0 z-20 bg-black/40 md:hidden" />}
        <aside className={`${showCommunitySidebar ? "flex" : "hidden"} absolute inset-y-0 left-0 z-30 w-[min(88vw,22rem)] flex-col overflow-y-auto border-r border-[var(--line)] bg-[var(--surface)] p-3 md:static md:flex md:min-h-0 md:w-auto`}>
          {communityInfo}
          <section className="mt-4 border-t border-[var(--line)] pt-3">
            <div className="flex items-center justify-between px-1">
              <div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Channels</p><p className="mt-1 text-[9px] text-[var(--muted)]">{onlineCount} online</p></div>
              {canAdmin && <button type="button" onClick={() => setShowChannelForm((shown) => !shown)} aria-label="Create channel" title="Create channel" className="grid size-8 place-items-center rounded-lg border hover:border-[var(--accent)]"><Plus size={14} /></button>}
            </div>
            {canAdmin && showChannelForm && <form onSubmit={saveChannel} className="mt-3 space-y-2">
              <label className="block text-[9px] font-semibold">Channel name<input required pattern="[a-z0-9][a-z0-9-]{0,39}" value={channelName} onChange={(event) => setChannelName(event.target.value)} className={`${fieldClass} mt-1`} placeholder="general" /></label>
              <label className="block text-[9px] font-semibold">Description<input maxLength={300} value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} className={`${fieldClass} mt-1`} /></label>
              <label className="flex items-center gap-2 text-[9px]"><input type="checkbox" checked={channelPrivate} onChange={(event) => setChannelPrivate(event.target.checked)} />Private channel</label>
              <button disabled={creatingChannel} className="min-h-8 w-full rounded-lg bg-[var(--accent-strong)] text-[9px] font-semibold text-white disabled:cursor-wait disabled:opacity-65">{creatingChannel ? "Creating…" : "Create channel"}</button>
            </form>}
          </section>
        </aside>
        <main className="flex min-h-0 min-w-0 flex-col items-center justify-center p-5 text-center">
          <button type="button" onClick={() => setShowCommunitySidebar(true)} className="absolute left-3 top-3 grid size-9 place-items-center rounded-lg border md:hidden" aria-label="Open community sidebar"><Menu size={16} /></button>
          <Hash className="mx-auto text-[var(--accent)]" size={22} />
          <h2 className="mt-2 text-sm font-semibold">Community chat is ready to set up</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">{canAdmin ? "Create a channel to start the community chat." : "A community administrator can create chat channels."}</p>
          {error && <p role="alert" className="mx-auto mt-3 max-w-sm rounded-lg border border-rose-400/40 bg-rose-400/10 p-2 text-left text-[10px] text-rose-600">{error}</p>}
        </main>
      </div>
    </section>;
  }

  return <section aria-label="Community chat" className={`relative ${communityChatHeight} w-full overflow-hidden rounded-none border-y border-[var(--line)] bg-[var(--surface)] md:rounded-2xl md:border`}>
    <div className="relative grid h-full min-h-0 w-full grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
      {showCommunitySidebar && <button type="button" aria-label="Close community sidebar" onClick={() => setShowCommunitySidebar(false)} className="absolute inset-0 z-20 bg-black/40 md:hidden" />}
      <aside className={`${showCommunitySidebar ? "flex" : "hidden"} absolute inset-y-0 left-0 z-30 w-[min(88vw,22rem)] flex-col overflow-y-auto border-r border-[var(--line)] bg-[var(--surface)] p-3 md:static md:flex md:min-h-0 md:w-auto`}>
        {communityInfo}
        <section className="mt-4 border-t border-[var(--line)] pt-3">
          <div className="flex items-center justify-between px-1">
            <div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Channels</p><p className="mt-1 text-[9px] text-[var(--muted)]">{onlineCount} online</p></div>
            {canAdmin && <button type="button" onClick={() => setShowChannelForm((shown) => !shown)} aria-label="Create channel" title="Create channel" className="grid size-8 place-items-center rounded-lg border hover:border-[var(--accent)]"><Plus size={14} /></button>}
          </div>
          {canAdmin && showChannelForm && <form onSubmit={saveChannel} className="mt-3 space-y-2">
            <label className="block text-[9px] font-semibold">Channel name<input required pattern="[a-z0-9][a-z0-9-]{0,39}" value={channelName} onChange={(event) => setChannelName(event.target.value)} className={`${fieldClass} mt-1`} placeholder="general" /></label>
            <label className="block text-[9px] font-semibold">Description<input maxLength={300} value={channelDescription} onChange={(event) => setChannelDescription(event.target.value)} className={`${fieldClass} mt-1`} /></label>
            <label className="flex items-center gap-2 text-[9px]"><input type="checkbox" checked={channelPrivate} onChange={(event) => setChannelPrivate(event.target.checked)} />Private channel</label>
            <button className="min-h-8 w-full rounded-lg bg-[var(--accent-strong)] text-[9px] font-semibold text-white">Create channel</button>
          </form>}
        </section>
        <div className="mt-2 flex flex-col gap-1">
          {channels.map((channel) => <button key={channel.id} type="button" onClick={() => selectChannel(channel.id)}
            className={`flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-left text-[10px] font-medium ${channel.id === activeChannelId ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--background)]"}`}>
            {channel.is_private ? <LockKeyhole size={12} /> : <Hash size={12} />}
            <span className="min-w-0 flex-1 truncate">{channel.name}</span>
            {channel.archived_at && <span className="text-[8px] uppercase tracking-wide text-[var(--muted)]">Archived</span>}
            {(unreadByChannel[channel.id] ?? 0) > 0 && <span className="ml-auto min-w-4 rounded-full bg-[var(--accent-soft)] px-1 text-center text-[8px] text-[var(--accent)]">{unreadByChannel[channel.id]}</span>}
          </button>)}
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-[58px] items-center justify-between gap-3 border-b border-[var(--line)] px-3 py-2 sm:px-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 truncate text-xs font-bold"><button type="button" onClick={() => setShowCommunitySidebar(true)} className="mr-1 grid size-8 shrink-0 place-items-center rounded-lg border md:hidden" aria-label="Open community sidebar"><Menu size={14} /></button>{activeChannel.is_private ? <LockKeyhole size={13} /> : <Hash size={13} />}{activeChannel.name}{activeChannel.archived_at && <span className="rounded bg-[var(--background)] px-1.5 py-0.5 text-[8px] font-medium text-[var(--muted)]">Archived</span>}{(unreadByChannel[activeChannel.id] ?? 0) > 0 && <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[8px] text-[var(--accent)]">{unreadByChannel[activeChannel.id]}</span>}</h2>
            <p className="mt-1 truncate text-[9px] text-[var(--muted)]">{activeChannel.description || "A place for this community to talk."}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <form onSubmit={(event) => { event.preventDefault(); setSearching(Boolean(search.trim())); void loadMessages(activeChannel.id, search.trim()); }} className="flex items-center gap-1">
              <input aria-label="Search messages" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" className="h-8 w-20 rounded-lg border bg-[var(--background)] px-2 text-[9px] sm:w-32" />
              <button aria-label="Search channel messages" className="grid size-8 place-items-center rounded-lg border"><Search size={13} /></button>
              {searching && <button type="button" aria-label="Clear search" onClick={() => { setSearching(false); setSearch(""); void loadMessages(activeChannel.id); }} className="grid size-8 place-items-center rounded-lg border"><X size={13} /></button>}
            </form>
            {canAdmin && <button type="button" onClick={() => setManageChannel((open) => !open)} className="min-h-8 rounded-lg border px-2 text-[9px] font-semibold">Manage</button>}
          </div>
        </header>

        {manageChannel && canAdmin && <div className="grid gap-3 border-b border-[var(--line)] bg-[var(--background)] p-3 sm:grid-cols-2">
          <form onSubmit={updateCurrentChannel} className="space-y-2">
            <p className="text-[9px] font-bold">Channel settings</p>
            <input name="name" required pattern="[a-z0-9][a-z0-9-]{0,39}" defaultValue={activeChannel.name} disabled={Boolean(activeChannel.archived_at)} className={fieldClass} />
            <input name="description" maxLength={300} defaultValue={activeChannel.description} disabled={Boolean(activeChannel.archived_at)} className={fieldClass} />
            <label className="flex items-center gap-2 text-[9px]"><input name="private" type="checkbox" defaultChecked={activeChannel.is_private} disabled={Boolean(activeChannel.archived_at)} />Private channel</label>
            {!activeChannel.archived_at && <>
              <button className="min-h-8 rounded-lg border px-3 text-[9px] font-semibold">Save settings</button>
              <button type="button" onClick={() => void archiveChannel(activeChannel)} className="ml-2 inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-400/40 px-3 text-[9px] text-amber-700">Archive channel</button>
            </>}
            {activeChannel.archived_at && <p className="text-[9px] text-[var(--muted)]">This channel is archived. Its history remains available to authorized members.</p>}
          </form>
          <div className="space-y-2">
            <p className="text-[9px] font-bold">Private channel members</p>
            {activeChannel.is_private ? <>
              <div className="flex gap-2">
                <select value={memberToGrant} onChange={(event) => setMemberToGrant(event.target.value)} className={fieldClass}>
                  <option value="">Choose a community member</option>
                  {members.filter((member) => !grantedMembers.includes(member.user_id)).map((member) => <option key={member.user_id} value={member.user_id}>{member.profile?.full_name || member.profile?.username || member.user_id.slice(0, 8)}</option>)}
                </select>
                <button type="button" onClick={() => void changePrivateAccess(memberToGrant, true)} disabled={Boolean(activeChannel.archived_at) || !memberToGrant} className="min-h-9 rounded-lg border px-3 text-[9px] font-semibold disabled:opacity-50">Add</button>
              </div>
              <div className="flex flex-wrap gap-1">{grantedMembers.map((id) => <button key={id} type="button" onClick={() => void changePrivateAccess(id, false)} disabled={Boolean(activeChannel.archived_at)} className="rounded-full border px-2 py-1 text-[8px] hover:border-rose-400 disabled:opacity-50">{members.find((member) => member.user_id === id)?.profile?.full_name || id.slice(0, 8)} ×</button>)}</div>
              <p className="text-[8px] text-[var(--muted)]">Owners, admins and moderators retain access automatically.</p>
            </> : <p className="text-[9px] text-[var(--muted)]">Turn on Private channel to restrict access.</p>}
          </div>
        </div>}

        {error && <p role="alert" className="m-3 rounded-lg border border-rose-400/40 bg-rose-400/10 p-2 text-[10px] text-rose-600">{error}</p>}
        {notice && <p role="status" className="m-3 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2 text-[10px] text-amber-700">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice" className="float-right"><X size={12} /></button></p>}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5">
          {searching && <p className="mb-3 text-[9px] text-[var(--muted)]">Search results for “{search}”</p>}
          {messageListState === "loading" && <div role="status" aria-live="polite" className="grid min-h-56 place-items-center text-xs text-[var(--muted)]">Loading channel messages…</div>}
          {messageListState === "error" && <div role="alert" className="mx-auto my-8 flex max-w-md flex-col items-center gap-3 rounded-xl border border-rose-400/40 bg-rose-400/10 p-4 text-center text-[10px] text-rose-600">
            <p>{loadError}</p>
            <button type="button" onClick={() => void loadMessages(activeChannel.id, searching ? search : "")} className="min-h-8 rounded-lg border border-rose-400/50 px-3 font-semibold">Retry loading messages</button>
          </div>}
          {messageListState === "empty" && <div className="grid min-h-64 place-items-center text-center"><div className="max-w-xs"><span className="mx-auto grid size-12 place-items-center rounded-full border border-[var(--line)] bg-[var(--background)] text-[var(--accent)]"><Hash size={20} /></span><p className="mt-3 text-sm font-semibold">{searching ? "No messages matched your search" : `Welcome to #${activeChannel.name}`}</p><p className="mt-1 text-[10px] leading-5 text-[var(--muted)]">{searching ? "Try another phrase or clear your search." : "Start the conversation. Your community is here."}</p></div></div>}
          {messageListState === "messages" && !searching && <button type="button" onClick={() => void loadOlder()} disabled={!olderCursor || loadingOlder} className="mx-auto mb-3 flex min-h-8 items-center gap-1 rounded-lg border px-3 text-[9px] text-[var(--muted)] disabled:opacity-50"><ArrowUp size={11} />{loadingOlder ? "Loading…" : olderCursor ? "Load older messages" : "Beginning of channel"}</button>}
          <div className="space-y-1">
            {messageListState === "messages" && messages.map((message, index) => {
              const previous = messages[index - 1];
              const startsNewDay = !previous || messageDateKey(previous.created_at) !== messageDateKey(message.created_at);
              const grouped = previous?.author_id === message.author_id
                && !startsNewDay
                && new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < 5 * 60 * 1000;
              const isOwn = message.author_id === userId;
              const canEdit = isOwn || canModerate;
              const reply = message.reply_to ? messages.find((candidate) => candidate.id === message.reply_to) : null;
              const messageName = displayName(message.profile, message.author_id, isOwn ? userName : undefined);
              return <Fragment key={message.id}>
                {startsNewDay && <div className="flex items-center gap-3 py-4" role="separator" aria-label={messageDateLabel(message.created_at)}>
                  <span className="h-px flex-1 bg-[var(--line)]" />
                  <time dateTime={message.created_at} className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-[9px] font-semibold text-[var(--muted)]">{messageDateLabel(message.created_at)}</time>
                  <span className="h-px flex-1 bg-[var(--line)]" />
                </div>}
                <article className={`group flex items-start gap-2.5 py-1 ${isOwn ? "flex-row-reverse" : ""}`}>
                  {grouped
                    ? <span aria-hidden="true" className="size-9 shrink-0" />
                    : <ProfileAvatar profile={message.profile} userId={message.author_id} fallbackName={isOwn ? userName : undefined} />}
                  <div className={`flex min-w-0 max-w-[min(88%,42rem)] flex-col ${isOwn ? "items-end" : "items-start"}`}>
                    {!grouped && <div className={`mb-1 flex min-w-0 items-baseline gap-1.5 px-1 ${isOwn ? "flex-row-reverse" : ""}`}>
                      {message.profile?.username
                        ? <Link href={`/users/${encodeURIComponent(message.profile.username)}`} className="truncate text-[10px] font-semibold hover:text-[var(--accent)]">{messageName}</Link>
                        : <strong className="truncate text-[10px] font-semibold">{messageName}</strong>}
                      {message.profile?.username && <span className="truncate text-[9px] text-[var(--muted)]">@{message.profile.username}</span>}
                      {message.is_pinned && <span className="inline-flex shrink-0 items-center gap-1 text-[8px] text-amber-600"><Pin size={9} />Pinned</span>}
                    </div>}
                    {reply && <button type="button" onClick={() => document.getElementById(`message-${reply.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} className="mb-1 max-w-full truncate rounded-lg border-l-2 border-[var(--accent)] bg-[var(--background)] px-2.5 py-1.5 text-left text-[9px] text-[var(--muted)]">↳ {displayName(reply.profile, reply.author_id)}: {reply.body}</button>}
                    <div id={`message-${message.id}`} className={`min-w-0 rounded-2xl border px-3 py-2 ${isOwn ? "rounded-tr-md border-[var(--accent)]/20 bg-[var(--accent-soft)]" : "rounded-tl-md border-[var(--line)] bg-[var(--background)]"} ${message.is_pinned ? "ring-1 ring-amber-400/50" : ""}`}>
                      {editingId === message.id
                        ? <div className="flex gap-2"><textarea value={editingBody} onChange={(event) => setEditingBody(event.target.value)} maxLength={4000} className="min-h-16 flex-1 rounded-lg border bg-[var(--surface)] p-2 text-xs" /><button type="button" onClick={() => void saveEdit(message.id)} aria-label="Save edit" className="text-[var(--accent)]"><Check size={15} /></button><button type="button" onClick={() => setEditingId("")} aria-label="Cancel edit"><X size={15} /></button></div>
                        : message.body && <p className="whitespace-pre-wrap break-words text-[11px] leading-[1.55]">{message.body}</p>}
                      {message.attachment_url && <a href={message.attachment_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 text-[9px] text-[var(--accent)] hover:border-[var(--accent)]">
                        {message.attachment_mime?.startsWith("image/") ? <Image src={message.attachment_url} alt={message.attachment_name ?? "Community attachment"} width={640} height={360} unoptimized className="h-auto max-h-52 max-w-[min(100%,320px)] rounded-lg object-contain" /> : <><Paperclip size={13} /><span className="max-w-56 truncate">{message.attachment_name}</span><span className="text-[var(--muted)]">{Math.ceil((message.attachment_size ?? 0) / 1024)} KB</span></>}
                      </a>}
                      <div className={`mt-1.5 flex items-center justify-end gap-1.5 text-[8px] text-[var(--muted)] ${isOwn ? "flex-row-reverse" : ""}`}>
                        {message.edited_at && <span>edited</span>}
                        <time dateTime={message.created_at}>{messageTime(message.created_at)}</time>
                      </div>
                    </div>
                    {!message.deleted_at && <div className={`mt-1 flex max-w-full flex-wrap items-center gap-1 ${isOwn ? "justify-end" : ""}`}>
                      {message.reactions.map((reaction) => {
                        const pending = pendingReactionKeys.includes(`${message.id}:${reaction.emoji}`);
                        return <button key={reaction.emoji} type="button" disabled={Boolean(activeChannel.archived_at) || pending} onClick={() => void react(message, reaction.emoji)} aria-label={`${reaction.emoji} reaction, ${reaction.count}${reaction.reacted ? ", selected" : ""}`} aria-pressed={reaction.reacted} className={`rounded-full border px-2 py-1 text-[9px] transition-colors disabled:cursor-wait disabled:opacity-60 ${reaction.reacted ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]"}`}>{reaction.emoji} {reaction.count}</button>;
                      })}
                      {!activeChannel.archived_at && <div className="flex items-center gap-1 md:invisible md:group-hover:visible md:focus-within:visible">
                        <details className="relative"><summary aria-label="Add reaction" className="grid size-7 cursor-pointer list-none place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--accent)]"><Smile size={13} /></summary><div className={`absolute bottom-8 z-10 flex gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-lg ${isOwn ? "right-0" : "left-0"}`}>{EMOJIS.map((emoji) => {
                          const pending = pendingReactionKeys.includes(`${message.id}:${emoji}`);
                          return <button key={emoji} type="button" disabled={pending} onClick={() => void react(message, emoji)} aria-label={`React with ${emoji}`} className="grid size-7 place-items-center rounded-lg hover:bg-[var(--background)] disabled:cursor-wait disabled:opacity-50">{emoji}</button>;
                        })}</div></details>
                        <button type="button" onClick={() => setReplyTo(message)} title="Reply" className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[8px] hover:border-[var(--accent)]">Reply</button>
                        {canEdit && <button type="button" onClick={() => { setEditingId(message.id); setEditingBody(message.body); }} title="Edit message" className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[8px]">Edit</button>}
                        {canModerate && <button type="button" onClick={() => void pinMessage(message)} title={message.is_pinned ? "Unpin message" : "Pin message"} className="rounded-full border border-[var(--line)] bg-[var(--surface)] p-1.5"><Pin size={11} /></button>}
                        {canEdit && <button type="button" onClick={() => void removeMessage(message)} title="Delete message" className="rounded-full border border-rose-400/30 bg-[var(--surface)] p-1.5 text-rose-500"><Trash2 size={11} /></button>}
                      </div>}
                    </div>}
                  </div>
                </article>
              </Fragment>;
            })}
          </div>
          <div ref={bottomRef} />
        </div>

        <div className="min-h-5 px-4 text-[9px] text-[var(--muted)]" aria-live="polite">{typingUsers.length ? `${typingUsers.join(", ")} typing…` : `${onlineCount} member${onlineCount === 1 ? "" : "s"} online`}</div>
        {activeChannel.archived_at
          ? <div className="border-t border-[var(--line)] p-4 text-center text-[10px] text-[var(--muted)]">This channel is archived. You can read its history, but posting and other changes are disabled.</div>
          : <form onSubmit={submitMessage} className="border-t border-[var(--line)] p-3 sm:px-5">
          {replyTo && <div className="mb-2 flex items-center justify-between rounded-lg bg-[var(--background)] px-2 py-1.5 text-[9px]"><span className="truncate">Replying to {displayName(replyTo.profile, replyTo.author_id)}: {replyTo.body}</span><button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X size={12} /></button></div>}
          {file && <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--background)] p-2">
            {file.type.startsWith("image/")
              ? <AttachmentImagePreview file={file} />
              : <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--accent)]"><Paperclip size={15} /></span>}
            <span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-medium">{file.name}</span><span className="mt-0.5 block text-[9px] text-[var(--muted)]">{file.type || "File"} · {Math.ceil(file.size / 1024)} KB</span></span>
            <button type="button" onClick={() => { setFile(null); if (attachmentInputRef.current) attachmentInputRef.current.value = ""; }} aria-label="Remove attachment" className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-rose-500"><X size={12} /></button>
          </div>}
          <div className="flex items-end gap-2 rounded-xl border bg-[var(--background)] p-2">
            <label className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)]" title="Attach file"><Paperclip size={15} /><input ref={attachmentInputRef} type="file" accept={FILE_TYPES.join(",")} className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} rows={1} placeholder={activeChannel.name === "announcements" && !canModerate ? "Only moderators can post announcements" : `Message #${activeChannel.name}`} disabled={activeChannel.name === "announcements" && !canModerate} className="max-h-32 min-h-8 flex-1 resize-y bg-transparent py-2 text-[11px] outline-none placeholder:text-[var(--muted)] disabled:cursor-not-allowed" />
            <button disabled={sending || (!draft.trim() && !file) || (activeChannel.name === "announcements" && !canModerate)} aria-label="Send message" className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-strong)] text-white disabled:opacity-50">{sending ? <span className="text-[9px]">…</span> : <Send size={14} />}</button>
          </div>
          <p className="mt-1 px-1 text-[8px] text-[var(--muted)]">Messages are visible to channel members. Files up to 10 MiB.</p>
          </form>}
      </div>
    </div>
  </section>;
}
