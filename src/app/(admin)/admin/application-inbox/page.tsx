import type { Metadata } from "next";
import { ApplicationInboxDashboard } from "@/components/admin/application-inbox-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Application inbox",
  description: "Review and manage website submissions across Eventify.",
};

export default async function ApplicationInboxPage() {
  await requireSuperAdmin();
  return <ApplicationInboxDashboard />;
}
