import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { SuperAdminDashboard } from "@/components/admin/super-admin-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Super Admin",
  description: "Eventify platform administration.",
};

const sections = [
  "overview", "users", "events", "organizers", "teams",
  "announcements", "analytics", "settings", "roles", "audit",
] as const;

async function AdminPageContent({ searchParams }: PageProps<"/admin">) {
  const user = await requireSuperAdmin();
  const { section: requestedSection } = await searchParams;
  const initialSection = sections.find((section) => section === requestedSection) ?? "overview";
  await io();
  return <SuperAdminDashboard key={initialSection} userId={user.id} initialSection={initialSection} />;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<div className="min-h-64 animate-pulse rounded-2xl bg-[var(--surface)]" aria-label="Loading administration" />}>
      <AdminPageContent {...props} />
    </Suspense>
  );
}
