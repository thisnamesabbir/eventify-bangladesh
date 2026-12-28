"use client";

import { useSyncExternalStore } from "react";

const COOKIE_NOTICE_EVENT = "eventify-cookie-notice-change";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(COOKIE_NOTICE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(COOKIE_NOTICE_EVENT, callback);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem("eventify-cookie-notice-accepted") !== "true";
  } catch (error) {
    console.error("Could not read the Eventify cookie notice preference.", error);
    return true;
  }
}

function getServerSnapshot() {
  return false;
}

export function CookieNotice({ notice }: { notice: string }) {
  const visible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (!notice || !visible) return null;
  return <aside className="fixed inset-x-3 bottom-3 z-[70] mx-auto flex max-w-3xl flex-col gap-3 border border-[var(--line)] bg-[var(--background)] p-4 shadow-xl sm:flex-row sm:items-center sm:justify-between">
    <p className="whitespace-pre-line text-xs leading-5 text-[var(--muted)]">{notice}</p>
    <button type="button" onClick={() => {
      try {
        window.localStorage.setItem("eventify-cookie-notice-accepted", "true");
      } catch (error) {
        console.error("Could not store the Eventify cookie notice preference.", error);
      }
      window.dispatchEvent(new Event(COOKIE_NOTICE_EVENT));
    }} className="min-h-9 shrink-0 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white">Accept</button>
  </aside>;
}
