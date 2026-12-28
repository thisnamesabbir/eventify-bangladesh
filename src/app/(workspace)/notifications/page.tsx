import type { Metadata } from "next";
import { NotificationsWorkspace } from "@/components/notifications/notification-center";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireUser();
  return <NotificationsWorkspace userId={user.id} />;
}
