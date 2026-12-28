import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireSuperAdmin } from "@/lib/auth/current-user";
import { getOrganizationIdentity } from "@/lib/organization/server";

export const metadata: Metadata = {
  title: {
    default: "Super Admin",
    template: "%s | Eventify Admin",
  },
};

async function ProtectedAdmin({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  await requireSuperAdmin();
  const identity = await getOrganizationIdentity();
  return <AdminShell identity={identity}>{children}</AdminShell>;
}

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<div className="min-h-screen animate-pulse bg-slate-50 dark:bg-[#0a0c12]" aria-label="Loading secure administration" />}>
      <ProtectedAdmin>{children}</ProtectedAdmin>
    </Suspense>
  );
}
