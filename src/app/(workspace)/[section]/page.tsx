import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SectionPage } from "@/components/section-page";
import { getWorkspaceSection, workspaceSections } from "@/lib/navigation";
import { requireAdmin } from "@/lib/auth/current-user";

type PageProps = { params: Promise<{ section: string }> };

export const metadata: Metadata = {
  title: "Workspace",
  description: "Your Eventify student workspace.",
};

export function generateStaticParams() {
  return workspaceSections
    .filter(({ slug }) => !["profile","admin","teams","search","leaderboards","certificates","notifications","opportunities","gaming","innovation","community"].includes(slug))
    .map(({ slug }) => ({ section: slug }));
}

async function WorkspaceSectionContent({ params }: PageProps) {
  const { section: slug } = await params;
  const section = getWorkspaceSection(slug);
  if (!section) notFound();
  if (slug === "admin") await requireAdmin();
  return <SectionPage section={section} />;
}

export default function WorkspaceSectionPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl">
          <div className="h-10 w-48 animate-pulse rounded bg-[var(--surface-raised)]" />
          <div className="mt-8 h-64 animate-pulse rounded-2xl border bg-[var(--surface)]" />
        </div>
      }
    >
      <WorkspaceSectionContent params={params} />
    </Suspense>
  );
}