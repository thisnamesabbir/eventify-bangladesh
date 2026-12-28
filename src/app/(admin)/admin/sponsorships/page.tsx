import type { Metadata } from "next";
import { connection } from "next/server";
import { SponsorshipDashboard } from "@/components/admin/sponsorship-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Sponsorship applications",
  description: "Review Eventify partnership applications.",
};

export default async function SponsorshipManagementPage() {
  await connection();
  await requireSuperAdmin();
  return <SponsorshipDashboard />;
}
