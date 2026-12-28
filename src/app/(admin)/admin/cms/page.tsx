import type { Metadata } from "next";
import { connection } from "next/server";
import { CmsDashboard } from "@/components/admin/cms-dashboard";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Website content",
  description: "Manage Eventify public website content.",
};

export default async function ContentManagementPage() {
  await connection();
  const user = await requireSuperAdmin();
  return <CmsDashboard userId={user.id} />;
}
