import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { OrganizationIdentity } from "@/lib/organization/identity";

type HomepageSection = {
  id: string;
  section_key: string;
  title: string;
  description: string;
  image_url: string | null;
  cta_label: string;
  cta_href: string;
  content: Record<string, unknown>;
  position: number;
};

const destinations = [
  {
    number: "01",
    name: "Events",
    description: "Find technology, gaming, and creative opportunities shared by organizers.",
    href: "/events",
    action: "Explore events",
  },
  {
    number: "02",
    name: "Opportunities",
    description: "Find competitions, internships, workshops, and ways to get involved.",
    href: "/opportunities",
    action: "Explore opportunities",
  },
  {
    number: "03",
    name: "Teams",
    description: "Meet collaborators and find the skills your next project needs.",
    href: "/teams",
    action: "Find your team",
  },
];

function HeroSection({ identity }: { identity: OrganizationIdentity }) {
  return (
    <section className="winter-hero border-b border-cyan-100/10">
      <div className="relative z-10 mx-auto flex min-h-[inherit] w-full max-w-[1440px] items-end px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
        <div className="hero-surface winter-card-3d w-full max-w-[760px] rounded-lg px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-11">
          <div className="mb-6 flex items-center gap-3 text-[9px] font-bold uppercase tracking-[0.24em] text-cyan-100/75">
            <span className="h-px w-8 bg-cyan-300" />
            A student organization for Bangladesh
          </div>
          <h1 className="max-w-[760px] text-balance text-[clamp(3rem,8vw,6.5rem)] font-semibold leading-[0.92] text-white">
            {identity.homepageHeadline}
          </h1>
          <p className="mt-6 max-w-[620px] text-[15px] leading-7 text-slate-200/78 sm:text-[17px] sm:leading-8">
            {identity.positioning}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {identity.primaryCtaLabel && identity.primaryCtaHref && <Link href={identity.primaryCtaHref} className="group inline-flex min-h-12 items-center gap-3 rounded-md bg-cyan-300 px-5 text-sm font-bold text-[#082136] shadow-[0_14px_40px_rgba(114,212,248,0.18)] transition hover:-translate-y-1 hover:bg-cyan-100">
              {identity.primaryCtaLabel} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            </Link>}
            {identity.secondaryCtaLabel && identity.secondaryCtaHref && <Link href={identity.secondaryCtaHref} className="inline-flex min-h-12 items-center gap-2.5 rounded-md border border-cyan-100/20 bg-white/[0.04] px-5 text-sm font-semibold text-white backdrop-blur-md transition hover:-translate-y-1 hover:border-cyan-200/50">
              {identity.secondaryCtaLabel} <ArrowUpRight size={15} />
            </Link>}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 border-t border-cyan-100/12 pt-5 text-[10px] font-medium tracking-wide text-cyan-100/65 sm:mt-10">
            <span>Schools · Colleges · Universities</span>
            <span className="hidden h-3 w-px bg-cyan-100/15 sm:block" />
            <a href="#mission" className="inline-flex items-center gap-1.5 text-cyan-100 transition hover:text-white">
              What we stand for <ArrowDownRight size={13} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function MissionSection({ identity }: { identity: OrganizationIdentity }) {
  if (!identity.purpose && !identity.vision && !identity.mission) return null;

  return (
    <section id="mission" className="scroll-mt-24 border-b border-[var(--line)] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-7 lg:px-10">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
          <div>
            <p className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.19em] text-[var(--accent)]"><span className="h-px w-7 bg-current" />Why {identity.name} exists</p>
            <h2 className="mt-4 max-w-lg font-serif text-3xl font-normal leading-tight sm:text-4xl">A connected ecosystem for the next generation.</h2>
          </div>
          {identity.purpose && <p className="max-w-2xl text-sm leading-7 text-[var(--muted)]">{identity.purpose}</p>}
        </div>

        <div className="mt-10 grid border-y border-[var(--line)] md:grid-cols-2">
          {identity.vision && <article className="py-6 md:border-r md:pr-8 lg:py-8">
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Our vision</p>
            <p className="mt-3 max-w-xl font-serif text-xl leading-relaxed sm:text-2xl">{identity.vision}</p>
          </article>}
          {identity.mission && <article className={`py-6 lg:py-8 ${identity.vision ? "border-t md:border-t-0 md:pl-8" : ""}`}>
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Our mission</p>
            <p className="mt-3 max-w-xl text-sm leading-7 text-[var(--muted)]">{identity.mission}</p>
          </article>}
        </div>
      </div>
    </section>
  );
}

function OpportunitiesSection() {
  return (
    <section id="ways-in" className="scroll-mt-24 border-b border-[var(--line)] bg-[var(--surface)] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-7 lg:px-10">
        <div className="grid gap-7 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
          <div>
            <p className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.19em] text-[var(--accent)]"><span className="h-px w-7 bg-current" />A place to begin</p>
            <h2 className="mt-4 max-w-lg font-serif text-3xl font-normal leading-tight sm:text-4xl">Turn curiosity into something real.</h2>
          </div>
          <p className="max-w-xl text-[13px] leading-6 text-[var(--muted)]">
            Discover opportunities, meet collaborators, and take part in the student-led work happening across technology and creative fields.
          </p>
        </div>

        <div className="mt-9 border-t border-[var(--line)]">
          {destinations.map((destination) => (
            <article key={destination.number} className="grid gap-3 border-b border-[var(--line)] py-5 sm:grid-cols-[52px_minmax(140px,0.55fr)_1fr_auto] sm:items-center sm:gap-5 sm:py-6">
              <span className="font-serif text-sm text-[var(--muted)]">{destination.number}</span>
              <h3 className="font-serif text-2xl leading-tight sm:text-[27px]">{destination.name}</h3>
              <p className="max-w-xl text-xs leading-5 text-[var(--muted)] sm:text-[13px]">{destination.description}</p>
              <Link href={destination.href} className="inline-flex w-fit items-center gap-2 text-xs font-semibold text-[var(--foreground)] transition hover:text-[var(--accent)]">
                {destination.action} <ArrowUpRight size={14} />
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function ManagedHomepageSections({ sections }: { sections: HomepageSection[] }) {
  if (!sections.length) return null;
  return <section aria-label="Featured website sections" className="border-b border-[var(--line)]">
    {sections.map((section) => <article key={section.id} className="mx-auto grid max-w-[1440px] gap-6 border-b border-[var(--line)] px-4 py-10 last:border-b-0 sm:px-7 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-10 lg:py-14">
      {section.image_url && <div role="img" aria-label="" className="min-h-48 bg-cover bg-center sm:min-h-64" style={{ backgroundImage: `url("${section.image_url}")` }} />}
      <div className={section.image_url ? "" : "lg:col-span-2"}>
        <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{section.section_key.replaceAll("-", " ")}</p>
        <h2 className="mt-2 max-w-2xl font-serif text-3xl font-normal leading-tight sm:text-4xl">{section.title}</h2>
        {section.description && <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-7 text-[var(--muted)]">{section.description}</p>}
        {section.cta_label && section.cta_href && <Link href={section.cta_href} className="mt-5 inline-flex min-h-10 items-center gap-2 border border-[var(--line)] px-4 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]">{section.cta_label}<ArrowUpRight size={14} /></Link>}
      </div>
    </article>)}
  </section>;
}

function FocusAreasSection({ identity }: { identity: OrganizationIdentity }) {
  if (!identity.focusAreas.length) return null;

  return (
    <section id="focus-areas" className="scroll-mt-24 border-b border-[var(--line)] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto grid max-w-[1440px] gap-9 px-4 sm:px-7 lg:grid-cols-[0.75fr_1.25fr] lg:gap-16 lg:px-10">
        <div>
          <p className="flex items-center gap-3 text-[9px] font-semibold uppercase tracking-[0.19em] text-[var(--accent)]"><span className="h-px w-7 bg-current" />What we support</p>
          <h2 className="mt-4 max-w-md font-serif text-3xl font-normal leading-tight sm:text-4xl">Many disciplines. One student ecosystem.</h2>
          <p className="mt-4 max-w-sm text-[13px] leading-6 text-[var(--muted)]">Explore the subjects and practices at the heart of {identity.name}’s work.</p>
          <Link href="/search" className="mt-6 inline-flex items-center gap-2 border-b border-[var(--accent)] pb-1 text-[11px] font-semibold transition hover:text-[var(--accent)]">
            Search {identity.name} <ArrowUpRight size={14} />
          </Link>
        </div>
        <nav aria-label={`${identity.name} focus areas`} className="grid grid-cols-1 border-l border-t border-[var(--line)] sm:grid-cols-2">
          {identity.focusAreas.map((area, index) => (
            <Link key={area} href={`/events?q=${encodeURIComponent(area)}`} className="group flex min-h-16 items-center gap-3 border-b border-r border-[var(--line)] px-3 transition hover:bg-[var(--surface)] sm:min-h-[76px] sm:px-4">
              <span className="font-serif text-[10px] text-[var(--muted)]">{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0 text-xs font-medium leading-5">{area}</span>
              <ArrowUpRight size={12} className="ml-auto shrink-0 text-[var(--muted)] opacity-0 transition group-hover:opacity-100" />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}

function ObjectivesSection({ identity }: { identity: OrganizationIdentity }) {
  if (!identity.objectives.length) return null;

  return (
    <section className="px-4 py-16 sm:px-7 sm:py-20 lg:px-10 lg:py-24">
      <div className="mx-auto grid max-w-[1360px] gap-9 border-y border-[var(--line)] bg-[#101b2a] px-5 py-8 text-white sm:px-9 sm:py-10 lg:grid-cols-[0.75fr_1.25fr] lg:gap-16 lg:px-12 lg:py-14">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#c7b9ff]">What we work toward</p>
          <h2 className="mt-3 max-w-lg font-serif text-3xl font-normal leading-tight sm:text-4xl">A stronger future, built with students.</h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-slate-300">{identity.positioning}</p>
        </div>
        <ol className="grid gap-x-8 sm:grid-cols-2">
          {identity.objectives.map((objective, index) => (
            <li key={objective} className="flex gap-3 border-t border-white/10 py-3.5">
              <span className="pt-0.5 font-serif text-[10px] text-[#c7b9ff]">{String(index + 1).padStart(2, "0")}</span>
              <span className="text-xs leading-5 text-slate-200">{objective}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function LandingPage({ identity, sections = [] }: { identity: OrganizationIdentity; sections?: HomepageSection[] }) {
  return (
    <main>
      <HeroSection identity={identity} />
      <ManagedHomepageSections sections={sections} />
      <MissionSection identity={identity} />
      <OpportunitiesSection />
      <FocusAreasSection identity={identity} />
      <ObjectivesSection identity={identity} />
    </main>
  );
}
