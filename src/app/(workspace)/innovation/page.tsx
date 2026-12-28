import type { Metadata } from "next";
import { Suspense } from "react";
import { TopicWorkspace } from "@/components/discovery/topic-workspace";

export const metadata: Metadata = { title: "Innovation Hub" };

export default function InnovationPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-96 animate-pulse rounded-xl bg-[var(--surface)]" aria-label="Loading innovation hub" />}>
      <TopicWorkspace
        title="Innovation Hub"
        description="Browse upcoming student innovation, robotics, and research events."
        categories={["Robotics","AI & Machine Learning","Electronics","IoT","Software Engineering","Research","Innovation","Student Projects"]}
        emptyTitle="No innovation events found"
        emptyDescription="There are no upcoming innovation, robotics, or research events matching these filters."
        searchParams={searchParams}
      />
    </Suspense>
  );
}
