"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

export default function EventsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="mx-auto w-full max-w-4xl border-y border-[var(--line)] py-14 sm:py-20">
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-rose-600 dark:text-rose-300">Event workspace unavailable</p>
      <h1 className="mt-3 max-w-xl font-serif text-3xl font-normal leading-tight sm:text-4xl">We couldn’t load this event page.</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--muted)]">Your event or registration data hasn’t changed. Retry the request, or return to the workspace and try again later.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={retry} className="inline-flex min-h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-xs font-semibold text-white transition hover:brightness-110">
          <RefreshCw size={14} /> Retry
        </button>
        <Link href="/" className="inline-flex min-h-10 items-center border px-4 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]">Workspace overview</Link>
      </div>
    </section>
  );
}
