import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getPublishedCmsRows } from "@/lib/cms/public";

export const metadata: Metadata = { title: "Partners" };

export default async function PartnersPage() {
  await io();
  const [sponsors, packages] = await Promise.all([getPublishedCmsRows("sponsors"), getPublishedCmsRows("sponsorship_packages")]);
  return <main className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
    <header className="max-w-3xl border-b border-[var(--line)] pb-7"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Partnerships</p><h1 className="mt-2 font-serif text-4xl font-normal sm:text-5xl">Work with Eventify</h1><p className="mt-4 text-sm leading-6 text-[var(--muted)]">Explore published partnership information and connect with us about supporting student opportunities.</p></header>
    {sponsors.length > 0 && <section className="mt-10"><h2 className="font-serif text-2xl">Our partners</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{sponsors.map((sponsor) => <article key={sponsor.id} className="border border-[var(--line)] p-5">{sponsor.logo_url && <div role="img" aria-label={`${sponsor.name} logo`} className="mb-4 h-16 bg-contain bg-left bg-no-repeat" style={{ backgroundImage: `url("${sponsor.logo_url}")` }} />}<h3 className="font-serif text-xl">{sponsor.name}</h3>{sponsor.description && <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{sponsor.description}</p>}{sponsor.website_url && <a href={sponsor.website_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">Visit website <ArrowUpRight size={13} /></a>}</article>)}</div></section>}
    {packages.length > 0 && <section className="mt-12 border-t border-[var(--line)] pt-7"><h2 className="font-serif text-2xl">Sponsorship packages</h2><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{packages.map((item) => <article key={item.id} className="border border-[var(--line)] p-5"><h3 className="font-serif text-xl">{item.name}</h3>{item.amount !== null && <p className="mt-2 text-sm font-semibold">{item.currency} {item.amount}</p>}{item.description && <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{item.description}</p>}{item.benefits && <p className="mt-3 whitespace-pre-line text-xs leading-5 text-[var(--muted)]">{item.benefits}</p>}</article>)}</div></section>}
    {!sponsors.length && !packages.length && <div className="mt-10 border-y border-[var(--line)] py-14 text-center"><h2 className="font-serif text-2xl">Partnership information is being prepared</h2><p className="mt-2 text-sm text-[var(--muted)]">There are no public sponsor profiles or packages yet.</p></div>}
    <div className="mt-10 border-t border-[var(--line)] pt-6"><Link href="/sponsorship" className="inline-flex min-h-11 items-center gap-2 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white">Explore sponsorship <ArrowUpRight size={14} /></Link></div>
  </main>;
}
