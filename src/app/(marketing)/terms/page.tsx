import type { Metadata } from "next";
import { io } from "next/cache";
import { getPublishedCmsPage } from "@/lib/cms/public";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default async function TermsPage() {
  await io();
  const page = await getPublishedCmsPage("terms");
  return <main className="mx-auto w-full max-w-[1000px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20"><article className="mx-auto max-w-3xl">{page ? <><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Legal information</p><h1 className="mt-3 font-serif text-4xl font-normal sm:text-5xl">{page.title}</h1>{page.summary && <p className="mt-4 text-sm leading-6 text-[var(--muted)]">{page.summary}</p>}{page.body && <div className="mt-8 whitespace-pre-line border-t border-[var(--line)] pt-7 text-sm leading-7">{page.body}</div>}</> : <div className="border-y border-[var(--line)] py-14 text-center"><h1 className="font-serif text-3xl">Terms and Conditions</h1><p className="mt-3 text-sm text-[var(--muted)]">Terms have not been published yet.</p></div>}</article></main>;
}
