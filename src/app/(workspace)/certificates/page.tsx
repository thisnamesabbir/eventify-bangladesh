import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { CertificateWorkspace } from "@/components/certificates/certificate-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Certificates" };

async function CertificatesContent() {
  await io();
  const user = await requireUser();
  return <CertificateWorkspace userId={user.id} />;
}

export default function CertificatesPage() {
  return (
    <Suspense fallback={<div className="mx-auto min-h-[50vh] max-w-5xl animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading certificates" />}>
      <CertificatesContent />
    </Suspense>
  );
}
