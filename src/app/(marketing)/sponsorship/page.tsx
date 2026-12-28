import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { SponsorshipApplicationForm } from "@/components/sponsorship/sponsorship-application-form";
import { getPublishedCmsPage } from "@/lib/cms/public";
import { getOrganizationIdentity } from "@/lib/organization/server";

export async function generateMetadata(): Promise<Metadata> {
  await io();
  const page = await getPublishedCmsPage("sponsorship");
  return {
    title: page?.seo_title || page?.title || "Sponsorship & partnerships",
    description: page?.meta_description || page?.summary || undefined,
  };
}

export default async function SponsorshipPage() {
  await io();
  const [identity, page] = await Promise.all([
    getOrganizationIdentity(),
    getPublishedCmsPage("sponsorship"),
  ]);

  return (
    <main>
      <section className="relative overflow-hidden border-b border-[var(--line)]">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-page py-14 sm:px-page-wide sm:py-20 lg:grid-cols-[1.05fr_.95fr] lg:items-end lg:px-page-wide-lg lg:py-24">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Sponsorship & partnerships</p>
            <h1 className="mt-4 max-w-3xl font-serif text-4xl font-normal leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">
              {page?.title ?? "Partnership information is not published yet."}
            </h1>
            {page?.summary ? <p className="mt-6 max-w-2xl text-sm leading-7 text-[var(--muted)] sm:text-base">{page.summary}</p> : !page && <p className="mt-6 max-w-2xl text-sm leading-7 text-[var(--muted)] sm:text-base">An authorized Eventify administrator has not published sponsorship and partnership information yet.</p>}
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <a href="#application" className="inline-flex min-h-11 items-center gap-2 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white transition hover:brightness-110">Submit a proposal <ArrowDown size={14} /></a>
              <Link href="/about" className="inline-flex min-h-11 items-center gap-2 border border-[var(--line)] px-4 text-xs font-semibold transition hover:border-[var(--accent)]">
                Learn about Eventify <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
          <aside className="border-l-2 border-[var(--accent)] bg-[var(--surface)] p-6 sm:p-8 lg:ml-8">
            {identity.vision && <><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Published organization identity</p><h2 className="mt-3 font-serif text-2xl font-normal">Our vision</h2><p className="mt-3 text-sm leading-6 text-[var(--muted)]">{identity.vision}</p></>}
            {identity.mission && <div className="mt-6 border-t border-[var(--line)] pt-5"><h3 className="font-serif text-xl font-normal">Our mission</h3><p className="mt-2 text-sm leading-6 text-[var(--muted)]">{identity.mission}</p></div>}
          </aside>
        </div>
      </section>

      {page?.body && <section className="mx-auto max-w-[1440px] px-page py-14 sm:px-page-wide sm:py-18 lg:px-page-wide-lg lg:py-20"><article className="max-w-4xl whitespace-pre-line border-y border-[var(--line)] py-8 text-sm leading-7">{page.body}</article></section>}

      <section className="border-y border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto grid max-w-[1440px] gap-8 px-page py-12 sm:px-page-wide sm:py-16 lg:grid-cols-[1fr_1fr] lg:px-page-wide-lg">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Application process</p>
            <h2 className="mt-3 font-serif text-3xl font-normal">Submit a sponsorship or partnership proposal.</h2>
          </div>
          <div className="space-y-4 text-sm leading-6 text-[var(--muted)]">
            <p>Submitting a proposal does not make an organization an official Eventify partner. Partner profiles and logos appear publicly only after a separate approval and publication decision by a Super Admin.</p>
            <Link href="/partners" className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent)] hover:text-[var(--foreground)]">View published partner information <ArrowUpRight size={14} /></Link>
          </div>
        </div>
      </section>

      <section id="application" className="scroll-mt-24 mx-auto max-w-[1100px] px-page py-14 sm:px-page-wide sm:py-18 lg:px-page-wide-lg lg:py-20">
        <header className="mb-8 max-w-2xl border-b border-[var(--line)] pb-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Partnership proposal</p>
          <h2 className="mt-3 font-serif text-3xl font-normal sm:text-4xl">Tell us what you have in mind.</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">Fields marked with an asterisk are required. Proposal attachments are optional and stored privately.</p>
        </header>
        <SponsorshipApplicationForm />
      </section>
    </main>
  );
}
