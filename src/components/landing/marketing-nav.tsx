"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Brand } from "@/components/landing/brand";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import type { OrganizationIdentity } from "@/lib/organization/identity";

const links = [
  { label: "About", href: "/about" },
  { label: "Opportunities", href: "/opportunities" },
  { label: "Sponsorship", href: "/sponsorship" },
  { label: "Ambassadors", href: "/ambassadors" },
];

export function MarketingNav({ identity }: { identity: OrganizationIdentity }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-cyan-100/10 bg-[#071827]/82 backdrop-blur-2xl text-white">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-5 px-page sm:px-page-wide lg:px-page-wide-lg">
        <Brand name={identity.name} logoUrl={identity.logoUrl} tagline={identity.tagline} />
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Main navigation">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="text-[13px] font-medium text-cyan-100/65 transition-colors hover:text-white">
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2.5 sm:flex">
          <ThemeToggle />
          <Link href="/login" className="px-3 py-2 text-[13px] font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]">
            Log in
          </Link>
          <Link href="/register" className="inline-flex h-10 items-center gap-2 bg-[var(--accent-strong)] px-4 text-[12px] font-semibold text-white transition hover:-translate-y-0.5 hover:brightness-110">
            Get started <ArrowUpRight size={15} />
          </Link>
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <div className="sm:hidden">
            <ThemeToggle />
          </div>
          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="grid size-10 place-items-center rounded-lg border bg-[var(--surface)] text-[var(--foreground)]"
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      <div className={cn("grid transition-[grid-template-rows] duration-200 lg:hidden", menuOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <nav className="overflow-hidden border-t border-[var(--line)] bg-[var(--background)] px-4" aria-label="Mobile navigation">
          <div className="flex flex-col py-2">
            {links.map((link) => (
              <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-sm font-medium text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--foreground)]">
                {link.label}
              </Link>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-3 pb-2 sm:hidden">
              <Link href="/login" onClick={() => setMenuOpen(false)} className="rounded-lg border py-2.5 text-center text-sm font-semibold">Log in</Link>
              <Link href="/register" onClick={() => setMenuOpen(false)} className="rounded-lg bg-[var(--accent-strong)] py-2.5 text-center text-sm font-semibold text-white">Get started</Link>
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
}