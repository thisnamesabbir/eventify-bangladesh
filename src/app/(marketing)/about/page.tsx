import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { getPublishedCmsPage, getPublishedCmsRows } from "@/lib/cms/public";
import { getOrganizationIdentity } from "@/lib/organization/server";

export const metadata: Metadata = { title: "About Eventify" };

async function AboutContent() {
  await io();
  const [page, values, leaders, milestones, identity] = await Promise.all([
    getPublishedCmsPage("about"),
    getPublishedCmsRows("organization_values"),
    getPublishedCmsRows("leadership_profiles"),
    getPublishedCmsRows("organization_milestones"),
    getOrganizationIdentity(),
  ]);
  return <main className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
    <article className="mx-auto max-w-3xl">
      {page ? <>
        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">About Eventify</p>
        <h1 className="mt-3 font-serif text-4xl font-normal leading-tight sm:text-5xl">{page.title}</h1>
        {page.summary && <p className="mt-5 text-lg leading-8 text-[var(--muted)]">{page.summary}</p>}
        {page.hero_image_url && <div role="img" aria-label="" className="mt-8 min-h-56 bg-cover bg-center sm:min-h-80" style={{ backgroundImage: `url("${page.hero_image_url}")` }} />}
        {page.body && <div className="mt-8 whitespace-pre-line border-t border-[var(--line)] pt-7 text-sm leading-7">{page.body}</div>}
      </> : <div className="border-y border-[var(--line)] py-14 text-center"><h1 className="font-serif text-3xl">About Eventify</h1><p className="mt-3 text-sm text-[var(--muted)]">The organization introduction has not been published yet.</p></div>}
    </article>
    {(identity.about || identity.vision || identity.mission) && <section className="mx-auto mt-12 grid max-w-3xl gap-5 border-y border-[var(--line)] py-6 sm:grid-cols-2">{identity.about && <article className="sm:col-span-2"><h2 className="font-serif text-2xl">Our introduction</h2><p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--muted)]">{identity.about}</p></article>}{identity.vision && <article><h2 className="font-serif text-2xl">Our vision</h2><p className="mt-3 text-sm leading-7 text-[var(--muted)]">{identity.vision}</p></article>}{identity.mission && <article><h2 className="font-serif text-2xl">Our mission</h2><p className="mt-3 text-sm leading-7 text-[var(--muted)]">{identity.mission}</p></article>}</section>}
    {values.length > 0 && <section className="mt-16 border-t border-[var(--line)] pt-8"><h2 className="font-serif text-3xl">Core values</h2><div className="mt-5 grid border-l border-t border-[var(--line)] sm:grid-cols-2 lg:grid-cols-3">{values.map((row) => <article key={row.id} className="border-b border-r border-[var(--line)] p-5"><h3 className="font-serif text-xl">{row.title}</h3><p className="mt-2 text-sm leading-6 text-[var(--muted)]">{row.body}</p></article>)}</div></section>}
    {leaders.length > 0 && <section className="mt-16 border-t border-[var(--line)] pt-8"><h2 className="font-serif text-3xl">Organization team</h2><div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{leaders.map((row) => <article key={row.id} className="border-b border-[var(--line)] pb-5">{row.image_url && <div role="img" aria-label="" className="mb-4 aspect-[4/3] bg-cover bg-center" style={{ backgroundImage: `url("${row.image_url}")` }} />}<h3 className="font-serif text-xl">{row.name}</h3><p className="mt-1 text-xs font-semibold text-[var(--accent)]">{row.title}</p>{row.biography && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[var(--muted)]">{row.biography}</p>}</article>)}</div></section>}
    {milestones.length > 0 && <section className="mt-16 border-t border-[var(--line)] pt-8"><h2 className="font-serif text-3xl">Milestones</h2><ol className="mt-5 border-t border-[var(--line)]">{milestones.map((row) => <li key={row.id} className="grid gap-2 border-b border-[var(--line)] py-4 sm:grid-cols-[140px_1fr]">{row.occurred_on && <time className="text-xs text-[var(--muted)]">{row.occurred_on}</time>}<div><h3 className="font-semibold">{row.title}</h3>{row.description && <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{row.description}</p>}</div></li>)}</ol></section>}
  </main>;
}

export default function AboutPage() {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[60vh] w-full max-w-[1200px] animate-pulse px-4 py-16" aria-label="Loading about page" />}>
      <AboutContent />
    </Suspense>
  );
}
