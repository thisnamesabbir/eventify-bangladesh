import type { Metadata } from "next";
import { connection } from "next/server";
import { CampusAmbassadorAdminDashboard } from "@/components/admin/campus-ambassador-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Campus ambassador management",
  description: "Review applications and manage Eventify campus ambassadors.",
};

export default async function CampusAmbassadorManagementPage() {
  await connection();
  await requireSuperAdmin();
  return <CampusAmbassadorAdminDashboard />;
}