"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";

function getRealtimeErrorDetails(error: unknown, depth = 0): Record<string, unknown> | null {
  if (error == null) return null;
  if (depth >= 3) return { message: "Nested Realtime error details omitted." };
  if (typeof error === "string") return { message: error };
  if (typeof error !== "object") return { message: String(error) };

  const record = error as Record<string, unknown>;
  const details: Record<string, unknown> = {};
  for (const key of ["name", "message", "code", "details", "hint", "reason"]) {
    if (typeof record[key] === "string") details[key] = record[key];
  }
  if ("cause" in record && record.cause != null) {
    details.cause = getRealtimeErrorDetails(record.cause, depth + 1);
  }
  if (Object.keys(details).length === 0) {
    details.message = "Realtime returned an unstructured error.";
  }
  return details;
}

export function CommunityRealtimeSync({
  communityId,
  userId,
  canViewDashboard,
  hasOwnRequest,
}: {
  communityId: string;
  userId: string;
  canViewDashboard: boolean;
  hasOwnRequest: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => getSupabaseConfig() ? createClient() : null, []);

  useEffect(() => {
    if (!supabase || !communityId || (!canViewDashboard && !hasOwnRequest)) return;
    let active = true;
    let refreshFrame: number | null = null;
    let fallbackTimer: number | null = null;
    let fallbackWarningLogged = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const stopRefreshFallback = () => {
      if (fallbackTimer === null) return;
      window.clearInterval(fallbackTimer);
      fallbackTimer = null;
    };
    const startRefreshFallback = (status: string, error: unknown) => {
      if (fallbackTimer === null) {
        fallbackTimer = window.setInterval(() => {
          if (document.visibilityState === "visible") refresh();
        }, 15_000);
      }
      if (fallbackWarningLogged) return;
      fallbackWarningLogged = true;
      console.warn("Community workspace Realtime is unavailable; refreshing while the page is visible.", {
        status,
        topic,
        error: getRealtimeErrorDetails(error),
      });
    };
    const refresh = () => {
      if (!active || refreshFrame !== null) return;
      refreshFrame = window.requestAnimationFrame(() => {
        refreshFrame = null;
        if (active) router.refresh();
      });
    };
    const topic = canViewDashboard
      ? `community-dashboard:${communityId}`
      : `community-request:${communityId}:${userId}`;
    const startSubscription = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (error || !session || session.user.id !== userId) {
        console.error("Community workspace realtime subscription requires a matching authenticated session.", {
          topic,
          hasSession: Boolean(session),
          userMatches: session?.user.id === userId,
          error: error?.message ?? null,
        });
        return;
      }

      await supabase.realtime.setAuth(session.access_token);
      if (!active) return;
      const subscribedChannel = supabase.channel(topic, {
        config: { private: true },
      });

      if (canViewDashboard) {
        subscribedChannel
          .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "community_members",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "community_join_requests",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "community_join_requests",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "community_announcements",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "community_announcements",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "community_activities",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "community_activities",
            filter: `community_id=eq.${communityId}`,
          }, refresh)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "communities",
            filter: `id=eq.${communityId}`,
          }, refresh);
      } else {
        const refreshOwnRequest = (payload: { new: Record<string, unknown> }) => {
          if (payload.new.community_id === communityId) refresh();
        };
        subscribedChannel
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "community_join_requests",
            filter: `user_id=eq.${userId}`,
          }, refreshOwnRequest)
          .on("postgres_changes", {
            event: "UPDATE",
            schema: "public",
            table: "community_join_requests",
            filter: `user_id=eq.${userId}`,
          }, refreshOwnRequest);
      }

      if (!active) {
        void supabase.removeChannel(subscribedChannel);
        return;
      }
      channel = subscribedChannel;
      subscribedChannel.subscribe((status, subscriptionError) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          stopRefreshFallback();
          fallbackWarningLogged = false;
          refresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          startRefreshFallback(status, subscriptionError);
        }
      });
    };
    void startSubscription().catch((error: unknown) => {
      if (!active) return;
      console.error("Could not start community workspace realtime subscription.", {
        topic,
        error: getRealtimeErrorDetails(error),
      });
    });

    return () => {
      active = false;
      if (refreshFrame !== null) window.cancelAnimationFrame(refreshFrame);
      stopRefreshFallback();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [canViewDashboard, communityId, hasOwnRequest, router, supabase, userId]);

  return null;
}
