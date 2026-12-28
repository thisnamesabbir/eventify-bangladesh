import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getPublishedCmsPage, getPublishedCmsRows } from "@/lib/cms/public";

export const metadata: Metadata = { title: "Campus ambassadors" };

async function AmbassadorsContent() {
  await io();
  const [page, ambassadors] = await Promise.all([getPublishedCmsPage("ambassadors"), getPublishedCmsRows("campus_ambassadors")]);
  return <main className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20">
    {page ? <header className="max-w-3xl border-b border-[var(--line)] pb-7"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Campus network</p><h1 className="mt-2 font-serif text-4xl font-normal sm:text-5xl">{page.title}</h1>{page.summary && <p className="mt-4 text-sm leading-6 text-[var(--muted)]">{page.summary}</p>}{page.body && <p className="mt-5 whitespace-pre-line text-sm leading-7">{page.body}</p>}</header> : <header className="max-w-3xl border-b border-[var(--line)] pb-7"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Campus network</p><h1 className="mt-2 font-serif text-4xl font-normal sm:text-5xl">Campus ambassadors</h1><p className="mt-4 text-sm leading-6 text-[var(--muted)]">Published profiles of Eventify campus ambassadors.</p></header>}
    {ambassadors.length ? <section className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{ambassadors.map((person) => <article key={person.id} className="border-b border-[var(--line)] pb-5">{person.image_url && <div role="img" aria-label="" className="mb-4 aspect-[4/3] bg-cover bg-center" style={{ backgroundImage: `url("${person.image_url}")` }} />}<h2 className="font-serif text-xl">{person.full_name}</h2><p className="mt-1 text-xs text-[var(--accent)]">{person.institution}</p>{person.biography && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[var(--muted)]">{person.biography}</p>}</article>)}</section> : <div className="mt-9 border-y border-[var(--line)] py-12 text-center"><h2 className="font-serif text-2xl">No ambassador profiles published</h2><p className="mt-2 text-sm text-[var(--muted)]">When profiles are approved for publication, they will appear here.</p></div>}
    <div className="mt-8"><Link href="/campus-ambassador" className="inline-flex min-h-11 items-center gap-2 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white">Explore the program <ArrowUpRight size={14} /></Link></div>
  </main>;
}

export default function AmbassadorsPage() {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[60vh] max-w-[1200px] animate-pulse px-4 py-16" aria-label="Loading campus ambassadors" />}>
      <AmbassadorsContent />
    </Suspense>
  );
}
