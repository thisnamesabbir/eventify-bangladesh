"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">Something went wrong</p>
      <h1 className="mt-3 text-3xl font-semibold">This page hit a snag.</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">Try loading this page again, or head back to your Eventify overview.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button onClick={retry} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-sm font-semibold text-white transition hover:brightness-110">
          <RefreshCw size={15} /> Try again
        </button>
        <Link href="/" className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-semibold transition hover:bg-[var(--surface-raised)]">Go home</Link>
      </div>
    </main>
  );
}