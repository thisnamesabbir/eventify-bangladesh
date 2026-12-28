import type { Metadata } from "next";
import { Suspense } from "react";
import { LockKeyhole } from "lucide-react";
import { ResetPasswordForm } from "@/components/auth/forms";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Choose a new password" };

async function ResetPasswordContent() {
  await requireUser();
  return (
    <section className="rise-in w-full max-w-md rounded-2xl border bg-[var(--surface)] p-6 sm:p-9">
      <span className="grid size-11 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><LockKeyhole size={20} /></span>
      <h1 className="mt-6 text-2xl font-semibold">Choose a new password</h1>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Set a new password for your Eventify account.</p>
      <div className="mt-7"><ResetPasswordForm /></div>
    </section>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<div className="h-96 w-full max-w-md animate-pulse rounded-2xl border bg-[var(--surface)]" aria-label="Loading password reset" />}><ResetPasswordContent /></Suspense>;
}