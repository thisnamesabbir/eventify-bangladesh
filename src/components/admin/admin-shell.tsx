"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Bell,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  Users,
  UsersRound,
  UserCog,
  X,
  CalendarDays,
  BriefcaseBusiness,
  Handshake,
  GraduationCap,
} from "lucide-react";
import { useState } from "react";
import { signOut } from "@/app/actions/auth";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { OrganizationIdentity } from "@/lib/organization/identity";

const adminSections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "User management", icon: Users },
  { id: "events", label: "Event management", icon: CalendarDays },
  { id: "organizers", label: "Organizer management", icon: BriefcaseBusiness },
  { id: "teams", label: "Team management", icon: UsersRound },
  { id: "announcements", label: "Announcements", icon: Bell },
  { id: "analytics", label: "Analytics", icon: Activity },
  { id: "settings", label: "Platform settings", icon: Settings2 },
  { id: "cms", label: "Website content", icon: FileText },
  { id: "sponsorships", label: "Sponsorships", icon: Handshake },
  { id: "campus-ambassadors", label: "Campus ambassadors", icon: GraduationCap },
  { id: "roles", label: "Admin roles", icon: UserCog },
  { id: "audit", label: "Audit logs", icon: FileText },
];

export function AdminShell({ children, identity }: Readonly<{ children: React.ReactNode; identity: OrganizationIdentity }>) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeSection = searchParams.get("section") ?? "overview";
  const [mobileOpen, setMobileOpen] = useState(false);
  const title = adminSections.find(({ id }) => id === activeSection)?.label ?? "Platform overview";

  const sidebar = (
    <>
      <div className="flex h-[72px] items-center justify-between border-b border-white/10 px-5">
        <Link href="/admin" className="flex min-w-0 items-center gap-3" aria-label={`${identity.name} administration home`}>
          <span aria-hidden="true" className="relative grid size-9 shrink-0 place-items-center overflow-hidden border border-white/15 bg-white/[0.06] text-[#c7b9ff]">
            {identity.logoUrl ? <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${identity.logoUrl}")` }} /> : <ShieldCheck size={17} />}
          </span>
          <span className="min-w-0"><span className="block truncate text-[12px] font-semibold tracking-[0.13em] text-white">{identity.name}<span className="text-[#c7b9ff]">.</span></span><span className="mt-0.5 block text-[9px] font-medium uppercase tracking-[0.18em] text-slate-400">Control center</span></span>
        </Link>
        <button type="button" aria-label="Close admin navigation" onClick={() => setMobileOpen(false)} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 md:hidden"><X size={17} /></button>
      </div>
      <div className="px-3 pt-5">
        <p className="px-3 pb-2 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">Platform</p>
        <nav className="space-y-0.5" aria-label="Super admin navigation">
          {adminSections.map(({ id, label, icon: Icon }) => {
            const href = id === "overview" ? "/admin" : id === "cms" ? "/admin/cms" : id === "sponsorships" ? "/admin/sponsorships" : id === "campus-ambassadors" ? "/admin/campus-ambassadors" : id === "challenges" ? "/admin/challenges" : `/admin?section=${id}`;
            const active = id === "cms" ? pathname === "/admin/cms" : id === "sponsorships" ? pathname === "/admin/sponsorships" : id === "campus-ambassadors" ? pathname === "/admin/campus-ambassadors" : id === "challenges" ? pathname === "/admin/challenges" : pathname === "/admin" && activeSection === id;
            return <Link key={id} href={href} onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn("relative flex min-h-9 items-center gap-3 px-3 text-[11px] font-medium transition", active ? "bg-white/[0.08] text-white before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:bg-[#b7a3f4]" : "text-slate-400 hover:bg-white/[0.05] hover:text-white")}>
              <Icon size={15} strokeWidth={1.8} /><span>{label}</span>
              {id === "overview" && <span className="ml-auto size-1.5 rounded-full bg-[#b7a3f4]" />}
            </Link>;
          })}
        </nav>
      </div>
      <div className="mt-auto border-t border-white/10 p-3">
        <div className="mb-3 flex items-center gap-2 rounded-lg bg-white/[0.05] p-3">
          <span className="grid size-8 place-items-center rounded-lg bg-emerald-400/10 text-emerald-300"><ShieldCheck size={15} /></span>
          <span className="min-w-0 flex-1"><span className="block text-[10px] font-semibold text-slate-200">Super Admin</span><span className="mt-0.5 block text-[9px] text-slate-500">Verified access</span></span>
          <ChevronDown size={13} className="text-slate-500" />
        </div>
        <Link href="/events" className="mb-1 flex min-h-9 items-center gap-3 rounded-lg px-3 text-[10px] font-medium text-slate-400 hover:bg-white/[0.06] hover:text-white"><ArrowUpRight size={14} /> Open user website</Link>
        <form action={signOut}><button type="submit" className="flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-[10px] font-medium text-slate-400 hover:bg-rose-400/10 hover:text-rose-300"><LogOut size={14} /> Sign out</button></form>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <button
        type="button"
        aria-label="Close sidebar overlay"
        aria-hidden={!mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        onClick={() => setMobileOpen(false)}
        className={cn("fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 md:hidden", mobileOpen ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside className={cn("fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col bg-[#101b2a] transition-transform duration-200 ease-out md:translate-x-0", mobileOpen ? "translate-x-0" : "-translate-x-full")}>{sidebar}</aside>
      <div className="flex min-h-screen flex-col md:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b bg-[var(--surface)] px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open admin navigation" onClick={() => setMobileOpen(true)} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-300 md:hidden"><Menu size={17} /></button>
            <div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{identity.name} / Admin</p><p className="mt-0.5 text-xs font-semibold">{title}</p></div>
          </div>
          <div className="flex items-center gap-2"><span className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[9px] font-semibold text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300 sm:inline-flex"><span className="size-1.5 rounded-full bg-emerald-500" /> Secure session</span><ThemeToggle /></div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-page py-workspace-block sm:px-page-wide lg:px-page-wide-lg">{children}</main>
        <footer className="border-t px-5 py-4 text-[9px] tracking-wide text-[var(--muted)]">{identity.name} administration · Actions are recorded in the platform audit log.</footer>
      </div>
    </div>
  );
}
