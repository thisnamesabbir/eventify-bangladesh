import type { Metadata } from "next";
import { CampusAmbassadorApplicationForm } from "@/components/campus-ambassador/application-form";

export const metadata: Metadata = { title: "Campus ambassador application" };

export default function AmbassadorApplicationPage() {
  return <main className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-12 sm:px-7 lg:grid-cols-[0.65fr_1.35fr] lg:px-10 lg:py-20"><header className="h-fit border-b border-[var(--line)] pb-6 lg:sticky lg:top-24"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Campus network</p><h1 className="mt-2 font-serif text-4xl font-normal">Apply as a campus ambassador</h1><p className="mt-3 text-sm leading-6 text-[var(--muted)]">Submit your information for review. Applications are not automatically accepted. Only authorized Eventify administrators can select ambassadors.</p></header><CampusAmbassadorApplicationForm /></main>;
}
