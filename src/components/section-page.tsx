import Link from "next/link";
import { ArrowUpRight, Bell, UserRound } from "lucide-react";
import type { WorkspaceSection } from "@/lib/navigation";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export function SectionPage({ section }: { section: WorkspaceSection }) {
  return (
    <section className="rise-in mx-auto w-full max-w-5xl">
      <p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-[var(--accent)]">Your account</p>
      <h1 className="mt-2 font-serif text-4xl font-normal leading-tight sm:text-5xl">{section.label}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">
        Keep your profile and notification preferences up to date.
      </p>

      <div className="mt-9 border-t border-[var(--line)]">
        <Link href="/profile" className="group grid gap-2 border-b border-[var(--line)] py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold"><UserRound size={16} className="text-[var(--accent)]" />Profile</span>
            <span className="mt-1 block pl-6 text-xs leading-5 text-[var(--muted)]">Update the details and interests other students can see.</span>
          </span>
          <span className="inline-flex items-center gap-2 pl-6 text-xs font-semibold text-[var(--muted)] transition group-hover:text-[var(--accent)] sm:pl-0">Manage profile <ArrowUpRight size={14} /></span>
        </Link>
        <Link href="/notifications" className="group grid gap-2 border-b border-[var(--line)] py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <span>
            <span className="flex items-center gap-2 text-sm font-semibold"><Bell size={16} className="text-[var(--accent)]" />Notifications</span>
            <span className="mt-1 block pl-6 text-xs leading-5 text-[var(--muted)]">Review updates and manage the alerts you receive.</span>
          </span>
          <span className="inline-flex items-center gap-2 pl-6 text-xs font-semibold text-[var(--muted)] transition group-hover:text-[var(--accent)] sm:pl-0">View notifications <ArrowUpRight size={14} /></span>
        </Link>
        <div className="grid gap-3 border-b border-[var(--line)] py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <span>
            <span className="text-sm font-semibold">Appearance</span>
            <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">Choose a light or dark workspace theme.</span>
          </span>
          <ThemeToggle />
        </div>
      </div>
    </section>
  );
}
