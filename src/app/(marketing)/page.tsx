import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { LandingPage } from "@/components/landing/landing-page";
import { getOrganizationIdentity } from "@/lib/organization/server";
import { getPublishedCmsRows } from "@/lib/cms/public";

export async function generateMetadata(): Promise<Metadata> {
  await io();
  const identity = await getOrganizationIdentity();
  return {
    title: { absolute: `${identity.homepageHeadline} | ${identity.name}` },
    description: identity.positioning,
  };
}

async function HomeContent() {
  await io();
  const [identity, sections] = await Promise.all([
    getOrganizationIdentity(),
    getPublishedCmsRows("homepage_sections") as Promise<Array<{
      id: string;
      section_key: string;
      title: string;
      description: string;
      image_url: string | null;
      cta_label: string;
      cta_href: string;
      content: Record<string, unknown>;
      position: number;
    }>>,
  ]);
  return <LandingPage identity={identity} sections={sections} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] animate-pulse bg-[var(--surface)]" aria-label="Loading homepage" />}>
      <HomeContent />
    </Suspense>
  );
}