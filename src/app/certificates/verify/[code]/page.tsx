import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BadgeCheck, ShieldCheck, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

type PageProps = { params: Promise<{ code: string }> };
type VerifiedCertificate = {
  certificate_code: string;
  recipient_name: string;
  title: string;
  description: string;
  event_title: string;
  event_date: string;
  issued_at: string;
};

export const metadata: Metadata = { title: "Verify certificate" };

async function VerifyCertificateContent({ params }: PageProps) {
  const { code } = await params;
  const normalizedCode = code.toUpperCase();
  let certificate: VerifiedCertificate | null = null;
  let errorMessage = "";
  if (!/^EVT-[A-F0-9]{24}$/.test(normalizedCode)) {
    errorMessage = "This certificate code is not valid.";
  } else if (!getSupabaseConfig()) {
    errorMessage = "Certificate verification is temporarily unavailable.";
  } else {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("verify_event_certificate", { certificate_id: normalizedCode });
    if (error) errorMessage = "Certificate verification is temporarily unavailable.";
    else certificate = (data?.[0] as VerifiedCertificate | undefined) ?? null;
  }

  return <main className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4 py-10"><section className="w-full max-w-xl rounded-2xl border bg-[var(--surface)] p-6 shadow-xl shadow-black/5 sm:p-9">
    {certificate ? <><span className="grid size-12 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600"><BadgeCheck size={24} /></span><p className="mt-5 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-600">Verified certificate</p><h1 className="mt-2 text-2xl font-semibold">This credential is authentic.</h1><p className="mt-2 text-sm leading-6 text-[var(--muted)]">The certificate code matches an Eventify issuance record.</p><div className="mt-6 space-y-4 rounded-xl border bg-[var(--background)] p-4"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Recipient</p><p className="mt-1 text-sm font-semibold">{certificate.recipient_name}</p></div><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Certificate</p><p className="mt-1 text-sm font-semibold">{certificate.title}</p></div><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Event</p><p className="mt-1 text-sm font-semibold">{certificate.event_title}</p></div><div className="grid grid-cols-2 gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Event date</p><p className="mt-1 text-xs">{new Date(certificate.event_date).toLocaleDateString()}</p></div><div><p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">Issued</p><p className="mt-1 text-xs">{new Date(certificate.issued_at).toLocaleDateString()}</p></div></div><p className="border-t pt-3 font-mono text-[9px] text-[var(--muted)]">{certificate.certificate_code}</p><p className="text-xs leading-5 text-[var(--muted)]">{certificate.description}</p></div></>
      : <><span className="grid size-12 place-items-center rounded-xl bg-rose-500/10 text-rose-600"><XCircle size={23} /></span><p className="mt-5 text-[10px] font-bold uppercase tracking-[0.16em] text-rose-600">Not verified</p><h1 className="mt-2 text-2xl font-semibold">Certificate not found</h1><p className="mt-2 text-sm leading-6 text-[var(--muted)]">{errorMessage || "No matching certificate is present in the Eventify issuance records."}</p></>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="flex items-center gap-1.5 text-[9px] text-[var(--muted)]"><ShieldCheck size={12} /> Public Eventify verification</p><Link href="/" className="text-xs font-semibold text-[var(--accent)] hover:underline">Go to Eventify</Link></div>
  </section></main>;
}

export default function VerifyCertificatePage({ params }: PageProps) {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[var(--background)] px-4"><div className="h-72 w-full max-w-xl animate-pulse rounded-2xl border bg-[var(--surface)]" aria-label="Loading certificate verification" /></main>}>
      <VerifyCertificateContent params={params} />
    </Suspense>
  );
}
