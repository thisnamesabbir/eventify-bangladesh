"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

export default function CommunityError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Community page failed to load.", error);
  }, [error]);

  return (
    <section role="alert" className="mx-auto w-full max-w-3xl rounded-xl border bg-[var(--surface)] p-6 sm:p-8">
      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-rose-500">Community unavailable</p>
      <h1 className="mt-2 text-xl font-semibold">We couldn’t load this community page.</h1>
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
        Your account and community data have not been changed. Try again, or return to community discovery.
      </p>
      {error.digest && <p className="mt-2 text-[9px] text-[var(--muted)]">Reference: {error.digest}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={retry}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-[10px] font-semibold text-white"
        >
          <RefreshCw size={13} /> Try again
        </button>
        <Link
          href="/community/explore"
          className="inline-flex min-h-9 items-center rounded-lg border px-4 text-[10px] font-semibold hover:border-[var(--accent)]"
        >
          Explore communities
        </Link>
      </div>
    </section>
  );
}
