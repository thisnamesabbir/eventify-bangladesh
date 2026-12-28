import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata: Metadata = {
  title: "Applications",
  description: "Submit an innovation, volunteer, or organizer application to Eventify.",
};

const pathways = [
  {
    href: "/applications/innovation",
    title: "Share an innovation",
    description: "Tell us about a student-built idea, project, or prototype.",
  },
  {
    href: "/applications/volunteer",
    title: "Volunteer",
    description: "Tell us how you would like to contribute to student opportunities.",
  },
  {
    href: "/applications/organizer",
    title: "Organize with Eventify",
    description: "Introduce your student group and the activities you would like to run.",
  },
];

export default function ApplicationsPage() {
  return <main className="mx-auto w-full max-w-[1000px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
    <header className="max-w-2xl border-b border-[var(--line)] pb-6">
      <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Get involved</p>
      <h1 className="mt-2 font-serif text-4xl font-normal">Applications and submissions</h1>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">Choose the application that fits what you want to contribute. Eventify reviews each submission; applying does not guarantee selection or support.</p>
    </header>
    <ul className="mt-8 divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {pathways.map((pathway) => <li key={pathway.href}>
        <Link href={pathway.href} className="group flex items-center justify-between gap-5 py-5">
          <span><span className="block text-base font-semibold">{pathway.title}</span><span className="mt-1 block text-sm leading-6 text-[var(--muted)]">{pathway.description}</span></span>
          <ArrowRight size={17} className="shrink-0 text-[var(--accent)] transition-transform group-hover:translate-x-1" />
        </Link>
      </li>)}
    </ul>
  </main>;
}
