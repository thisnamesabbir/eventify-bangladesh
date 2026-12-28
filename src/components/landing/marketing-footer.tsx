import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/landing/brand";
import { CurrentYear } from "@/components/landing/current-year";
import type { OrganizationIdentity } from "@/lib/organization/identity";

const footerLinks = [
  { label: "Events", href: "/events" },
  { label: "Teams", href: "/teams" },
  { label: "About", href: "/about" },
  { label: "Opportunities", href: "/opportunities" },
  { label: "Published partners", href: "/partners" },
  { label: "Sponsorship", href: "/sponsorship" },
  { label: "Ambassadors", href: "/ambassadors" },
  { label: "Contact", href: "/contact" },
  { label: "Support", href: "/support" },
  { label: "Applications", href: "/applications" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
];

export function MarketingFooter({ identity, footerText = "" }: { identity: OrganizationIdentity; footerText?: string }) {
  return (
    <footer className="border-t border-[var(--line)] bg-[var(--background)]">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-10 sm:px-7 md:grid-cols-[1.4fr_1fr] lg:px-10 lg:py-14">
        <div>
          <Brand name={identity.name} logoUrl={identity.logoUrl} tagline={identity.tagline} />
          <p className="mt-4 max-w-sm text-sm leading-6 text-[var(--muted)]">{identity.positioning}</p>
          <p className="mt-4 text-xs font-medium text-[var(--accent)]">{identity.tagline}</p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Explore</p>
            <div className="mt-4 flex flex-col gap-3">
              {footerLinks.slice(0, 5).map((link) => <Link key={link.href} href={link.href} className="w-fit text-sm text-[var(--foreground)] transition hover:text-[var(--accent)]">{link.label}</Link>)}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Connect</p>
            <div className="mt-4 flex flex-col gap-3">
              {footerLinks.slice(5).map((link) => <Link key={link.href} href={link.href} className="w-fit text-sm text-[var(--foreground)] transition hover:text-[var(--accent)]">{link.label}</Link>)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Your next step</p>
            <Link href="/register" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent)] transition hover:text-[var(--foreground)]">
              Join {identity.name} <ArrowUpRight size={15} />
            </Link>
            <Link href="/login" className="mt-3 block w-fit text-sm text-[var(--muted)] transition hover:text-[var(--foreground)]">Log in</Link>
          </div>
        </div>
      </div>
      <div className="border-t border-[var(--line)]">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-4 text-[11px] text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between sm:px-7 lg:px-10">
          {footerText || <Suspense fallback={`© ${identity.name}`}><CurrentYear organizationName={identity.name} /></Suspense>}
          <span>Event and opportunity details are provided by their organizers.</span>
        </div>
      </div>
    </footer>
  );
}