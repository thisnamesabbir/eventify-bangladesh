"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export type TypingUser = {
  userId: string;
  name: string;
};

export function useTypingIndicator({
  supabase,
  conversationType,
  conversationId,
  userId,
  enabled = true,
}: {
  supabase: SupabaseClient | null;
  conversationType: "community" | "team";
  conversationId: string;
  userId: string;
  enabled?: boolean;
}) {
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingRef = useRef(false);
  const receiveTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const receiveVersionsRef = useRef(new Map<string, number>());
  const nameCacheRef = useRef(new Map<string, string>());

  const clearSendTimers = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (inactivityRef.current) clearTimeout(inactivityRef.current);
    debounceRef.current = null;
    inactivityRef.current = null;
  }, []);

  const sendTyping = useCallback((isTyping: boolean) => {
    void channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId, typing: isTyping },
    });
  }, [userId]);

  const stopTyping = useCallback(() => {
    clearSendTimers();
    if (typingRef.current) sendTyping(false);
    typingRef.current = false;
  }, [clearSendTimers, sendTyping]);

  useEffect(() => {
    stopTyping();
    const receiveTimers = receiveTimersRef.current;
    const receiveVersions = receiveVersionsRef.current;
    receiveTimers.forEach((timer) => clearTimeout(timer));
    receiveTimers.clear();
    receiveVersions.clear();
    queueMicrotask(() => setTypingUsers([]));

    if (!supabase || !enabled || !conversationId) {
      if (channelRef.current) {
        void supabase?.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      return;
    }

    let active = true;
    const topic = `typing:${conversationType}:${conversationId}`;
    const channel = supabase.channel(topic, {
      config: { private: true, broadcast: { ack: true, self: false } },
    });

    const resolveName = async (senderId: string) => {
      const cached = nameCacheRef.current.get(senderId);
      if (cached) return cached;
      const { data } = await supabase
        .from("profiles")
        .select("id,full_name,username")
        .eq("id", senderId)
        .maybeSingle();
      const name = typeof data?.full_name === "string" && data.full_name.trim()
        ? data.full_name.trim()
        : typeof data?.username === "string" && data.username.trim()
          ? data.username.trim()
          : conversationType === "team" ? "A teammate" : "A member";
      nameCacheRef.current.set(senderId, name);
      return name;
    };

    channel
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!active || !payload || typeof payload !== "object") return;
        const senderId = typeof payload.userId === "string" ? payload.userId : "";
        if (!senderId || senderId === userId || typeof payload.typing !== "boolean") return;

        const currentTimer = receiveTimers.get(senderId);
        if (currentTimer) clearTimeout(currentTimer);
        const receiveVersion = (receiveVersions.get(senderId) ?? 0) + 1;
        receiveVersions.set(senderId, receiveVersion);

        if (!payload.typing) {
          receiveTimers.delete(senderId);
          setTypingUsers((current) => current.filter((user) => user.userId !== senderId));
          return;
        }

        void resolveName(senderId).then((name) => {
          if (!active || receiveVersions.get(senderId) !== receiveVersion) return;
          setTypingUsers((current) => {
            const remaining = current.filter((user) => user.userId !== senderId);
            return [...remaining, { userId: senderId, name }];
          });
          receiveTimers.set(senderId, setTimeout(() => {
            if (receiveVersions.get(senderId) !== receiveVersion) return;
            receiveTimers.delete(senderId);
            receiveVersions.delete(senderId);
            setTypingUsers((current) => current.filter((user) => user.userId !== senderId));
          }, 2800));
        });
      })
      .subscribe();

    channelRef.current = channel;

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") stopTyping();
    };

    window.addEventListener("blur", stopTyping);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      stopTyping();
      receiveTimers.forEach((timer) => clearTimeout(timer));
      receiveTimers.clear();
      receiveVersions.clear();
      window.removeEventListener("blur", stopTyping);
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [conversationId, conversationType, enabled, stopTyping, supabase, userId]);

  const markTyping = useCallback((value: string) => {
    if (!enabled || !channelRef.current) return;
    if (!value.trim()) {
      stopTyping();
      return;
    }

    clearSendTimers();
    debounceRef.current = setTimeout(() => {
      if (!channelRef.current) return;
      typingRef.current = true;
      sendTyping(true);
    }, 350);
    inactivityRef.current = setTimeout(() => stopTyping(), 2600);
  }, [clearSendTimers, enabled, sendTyping, stopTyping]);

  return { typingUsers, markTyping, stopTyping };
}
