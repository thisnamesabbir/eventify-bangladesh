"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, Bell, CalendarDays, Compass, GraduationCap, LogOut, Menu, Search, Settings2, UserRound, UsersRound, X } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { homeNavigation, workspaceNavigation, workspaceSections } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { NotificationBell } from "@/components/notifications/notification-center";
import type { OrganizationIdentity } from "@/lib/organization/identity";

function Brand({ identity }: { identity: OrganizationIdentity }) {
  return (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-3" aria-label={`${identity.name} dashboard`}>
      <span aria-hidden="true" className="relative grid size-9 shrink-0 place-items-center overflow-hidden border border-white/15 bg-white/[0.06] font-serif text-lg font-semibold text-[#c7b9ff]">
        {identity.logoUrl ? <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${identity.logoUrl}")` }} /> : <><span>{identity.name.slice(0, 1)}</span><span className="absolute bottom-1 right-1 h-2.5 w-px bg-[#c7b9ff]" /></>}
      </span>
      <span className="truncate text-[13px] font-semibold tracking-[0.13em] text-white">
        {identity.name}<span className="text-[#c7b9ff]">.</span>
      </span>
    </Link>
  );
}

export function WorkspaceShell({ children, identity, showAmbassadorDashboard = false, showEventManagement = false }: Readonly<{ children: React.ReactNode; identity: OrganizationIdentity; showAmbassadorDashboard?: boolean; showEventManagement?: boolean }>) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isEventsRoute = pathname === "/events" || pathname.startsWith("/events/");
  const isCommunityRoute = pathname === "/community" || pathname.startsWith("/community/");
  const isCommunityDetailRoute = /^\/community\/[^/]+$/.test(pathname)
    && !["/community/create", "/community/explore", "/community/my-communities"].includes(pathname);
  const isTeamsRoute = pathname === "/teams" || pathname.startsWith("/teams/");
  const isAccountRoute = ["/profile", "/settings", "/notifications"].includes(pathname);
  const isSearchRoute = pathname === "/search";
  const isAmbassadorRoute = pathname === "/campus-ambassador/dashboard";
  const currentPage =
    pathname === "/dashboard"
      ? homeNavigation.label
      : (pathname === "/campus-ambassador/dashboard" ? "Campus Ambassador" : workspaceSections.find((section) => `/${section.slug}` === pathname)?.label
        ?? (pathname === "/announcements" ? "Announcements" : pathname.startsWith("/teams/") ? "Teams" : isCommunityRoute ? "Community" : "Workspace"));

  const navLinks = isCommunityRoute
    ? [
        { href: "/community", label: "Community home", icon: UsersRound },
        { href: "/community/explore", label: "Explore communities", icon: Compass },
        { href: "/community/my-communities", label: "My communities", icon: UsersRound },
        { href: "/community/create", label: "Create a community", icon: CalendarDays },
      ]
    : isEventsRoute
        ? [
            { href: "/events", label: "Browse events", icon: CalendarDays },
            ...(showEventManagement ? [
              { href: "/events/manage", label: "Manage events", icon: CalendarDays },
            ] : []),
            { href: "/events/registrations", label: "Registrations", icon: UsersRound },
            { href: "/events/saved", label: "Saved events", icon: UserRound },
          ]
        : isTeamsRoute
          ? [{ href: "/teams", label: "Teams", icon: UsersRound }]
          : isAccountRoute
            ? [
                { href: "/profile", label: "Profile", icon: UserRound },
                { href: "/notifications", label: "Notifications", icon: Bell },
                { href: "/settings", label: "Settings", icon: Settings2 },
              ]
            : isSearchRoute
              ? [
                  { href: "/events", label: "Events", icon: CalendarDays },
                  { href: "/teams", label: "Teams", icon: UsersRound },
                ]
        : isAmbassadorRoute && showAmbassadorDashboard
          ? [{
      href: "/campus-ambassador/dashboard",
      label: "Campus Ambassador",
      icon: GraduationCap,
          }]
          : [];
  const showContextNavigation = navLinks.length > 0;

  return (
    <div className="winter-workspace flex min-h-screen">
      <button
        className={cn("fixed inset-0 z-40 bg-black/55 transition-opacity duration-200 md:hidden", showContextNavigation && mobileOpen ? "opacity-100" : "pointer-events-none opacity-0")}
        aria-label="Close navigation"
        aria-hidden={!showContextNavigation || !mobileOpen}
        tabIndex={showContextNavigation && mobileOpen ? 0 : -1}
        onClick={() => setMobileOpen(false)}
      />
      {showContextNavigation && <aside
        aria-label={isCommunityRoute ? "Community navigation" : isEventsRoute ? "Events navigation" : isTeamsRoute ? "Teams navigation" : isAccountRoute ? "Account navigation" : isSearchRoute ? "Discovery navigation" : "Campus Ambassador navigation"}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[256px] flex-col border-r border-cyan-100/10 bg-[#091c2b]/95 px-4 py-5 shadow-[18px_0_60px_rgba(2,12,24,0.34)] backdrop-blur-2xl transition-transform duration-200 ease-out md:sticky md:top-0 md:z-20 md:h-screen md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-11 items-center justify-between px-2">
          <Brand identity={identity} />
          <button
            className="grid size-9 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-raised)] md:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <p className="mb-3 mt-9 px-3 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-500">
          {isCommunityRoute ? "Community" : isEventsRoute ? "Events" : isTeamsRoute ? "Teams" : isAccountRoute ? "Account" : isSearchRoute ? "Discovery" : "Campus Ambassador"}
        </p>
        <nav className="flex flex-1 flex-col gap-1" aria-label={isCommunityRoute ? "Community navigation" : isEventsRoute ? "Events navigation" : isTeamsRoute ? "Teams navigation" : isAccountRoute ? "Account navigation" : isSearchRoute ? "Discovery navigation" : "Workspace navigation"}>
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "relative flex min-h-10 items-center gap-3 px-3 text-[12px] font-medium transition-colors",
                active
                  ? "bg-cyan-100/[0.11] text-white before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:bg-cyan-300 shadow-[0_8px_24px_rgba(3,17,30,0.18)]"
                  : "text-slate-400 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
            </Link>;
          })}
        </nav>
        <form action={signOut} className="mt-3">
          <button type="submit" className="flex min-h-10 w-full items-center gap-3 px-3 text-[12px] font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-white">
            <LogOut size={17} strokeWidth={1.8} />
            Sign out
          </button>
        </form>
      </aside>}

      <div className={cn("flex min-w-0 flex-1 flex-col", isCommunityDetailRoute && "min-h-0")}>
        <header className="sticky top-0 z-30 flex h-[66px] items-center justify-between border-b border-cyan-100/10 bg-[#091c2b]/78 px-4 backdrop-blur-2xl sm:px-7 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              hidden={!showContextNavigation}
              className="grid size-10 shrink-0 place-items-center rounded-lg border bg-[var(--surface)] text-[var(--muted)] md:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={18} />
            </button>
            <div className="md:hidden"><Brand identity={identity} /></div>
            <div className="hidden md:block"><p className="text-[9px] font-semibold uppercase tracking-[0.17em] text-[var(--muted)]">{identity.name} / Workspace</p><p className="mt-0.5 text-[12px] font-medium">{currentPage}</p></div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/search" aria-label={`Search ${identity.name}`} title={`Search ${identity.name}`} className="grid size-10 place-items-center border bg-[var(--surface)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--foreground)]">
              <Search size={17} />
            </Link>
            <NotificationBell />
            <ThemeToggle />
            <Link
              href="/profile"
              className="ml-1 hidden h-10 items-center gap-2 border bg-[var(--surface)] px-3 text-[11px] font-medium text-[var(--muted)] transition hover:text-[var(--foreground)] sm:flex"
            >
              Student profile <ArrowUpRight size={14} />
            </Link>
          </div>
        </header>
        <nav className="relative z-[2] border-b border-cyan-100/10 bg-[#0b2032]/72 backdrop-blur-xl" aria-label="Eventify workspaces">
          <div className="mx-auto flex max-w-[1440px] flex-wrap gap-1 px-page py-2 sm:px-page-wide lg:flex-nowrap lg:overflow-x-auto lg:px-page-wide-lg">
            {workspaceNavigation.map(({ href, label, icon: Icon, matches }) => {
              const active = matches(pathname);
              return <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md px-3 text-[10px] font-semibold transition-colors",
                  active ? "border border-cyan-100/10 bg-cyan-100/[0.10] text-cyan-100 shadow-[0_8px_24px_rgba(3,17,30,0.12)]" : "text-cyan-100/55 hover:bg-cyan-100/[0.06] hover:text-white",
                )}
              >
                <Icon size={14} />
                {label}
              </Link>;
            })}
          </div>
        </nav>
        <main className={cn(
          "relative z-[2] flex w-full flex-1 flex-col px-page py-workspace-block pb-[84px] sm:px-page-wide md:pb-workspace-block lg:px-page-wide-lg",
          isCommunityDetailRoute
            ? "min-h-0 max-w-none overflow-x-hidden px-0 py-0 pb-0 md:pb-0"
            : "mx-auto max-w-[1440px]",
        )}>
          {children}
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-cyan-100/10 bg-[#071827]/92 px-1 py-1.5 backdrop-blur-2xl md:hidden" aria-label="Mobile navigation">
          {[
            { href: "/events", label: "Events", icon: CalendarDays },
            { href: "/community", label: "Community", icon: UsersRound },
            { href: "/announcements", label: "News", icon: Bell },
            { href: "/teams", label: "Teams", icon: UsersRound },
            { href: "/search", label: "Search", icon: Search },
            { href: "/profile", label: "Profile", icon: UserRound },
          ].map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} className={cn("flex min-h-12 flex-col items-center justify-center gap-1 text-[9px] font-medium", active ? "text-[var(--accent)]" : "text-[var(--muted)]")} aria-current={active ? "page" : undefined}>
                <Icon size={18} strokeWidth={1.8} />
                {label}
              </Link>
            );
          })}
        </nav>
        <footer className="relative z-[2] flex flex-col gap-2 border-t border-cyan-100/10 bg-[#091c2b]/55 px-page py-card text-[10px] tracking-wide text-[var(--muted)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:px-page-wide lg:px-page-wide-lg">
          <span>{identity.name} · {identity.tagline}</span>
          <span>Built for students across Bangladesh</span>
        </footer>
      </div>
    </div>
  );
}