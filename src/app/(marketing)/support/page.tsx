import type { Metadata } from "next";
import { PublicSubmissionForm } from "@/components/cms/public-submission-form";

export const metadata: Metadata = { title: "Support" };

export default function SupportPage() {
  return <main className="mx-auto w-full max-w-[1000px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20"><header className="max-w-2xl border-b border-[var(--line)] pb-6"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Help desk</p><h1 className="mt-2 font-serif text-4xl font-normal">How can we help?</h1><p className="mt-3 text-sm leading-6 text-[var(--muted)]">Describe the issue or question. Support requests are stored privately for the Super Admin team.</p></header><div className="mt-7 max-w-2xl"><PublicSubmissionForm kind="support" /></div></main>;
}
