import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedCmsPage } from "@/lib/cms/public";

type Props = PageProps<"/about/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await io();
  const { slug } = await params;
  const page = await getPublishedCmsPage(slug);
  return page ? { title: page.seo_title || page.title, description: page.meta_description || page.summary } : { title: "About Eventify" };
}

export default async function AboutDetailPage({ params }: Props) {
  await io();
  const { slug } = await params;
  const page = await getPublishedCmsPage(slug);
  if (!page) notFound();
  return <main className="mx-auto w-full max-w-[1000px] px-4 py-10 sm:px-7 sm:py-14 lg:px-10 lg:py-18"><Link href="/about" className="text-xs text-[var(--muted)] hover:text-[var(--accent)]">← About Eventify</Link><article className="mt-6 border-y border-[var(--line)] py-7"><h1 className="font-serif text-4xl font-normal sm:text-5xl">{page.title}</h1>{page.summary && <p className="mt-4 max-w-3xl text-lg leading-8 text-[var(--muted)]">{page.summary}</p>}{page.hero_image_url && <div role="img" aria-label="" className="mt-7 min-h-56 bg-cover bg-center sm:min-h-80" style={{ backgroundImage: `url("${page.hero_image_url}")` }} />}{page.body && <div className="mt-7 whitespace-pre-line text-sm leading-7">{page.body}</div>}</article></main>;
}
