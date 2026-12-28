import type { Metadata } from "next";
import { ApplicationInboxEmailSettings } from "@/components/admin/application-inbox-email-settings";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Application email settings",
  description: "Configure official email notifications for Eventify submissions.",
};

export default async function ApplicationInboxEmailSettingsPage() {
  await requireSuperAdmin();
  return <ApplicationInboxEmailSettings />;
}
