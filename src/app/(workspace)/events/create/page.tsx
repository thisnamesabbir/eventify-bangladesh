import { io } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/current-user";

export default async function CreateEventPage() {
  await io();
  await requireSuperAdmin();
  redirect("/admin/events");
}
