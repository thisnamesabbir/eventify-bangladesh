import type { Metadata } from "next";
import { PublicSubmissionForm } from "@/components/cms/public-submission-form";
import { getOrganizationIdentity } from "@/lib/organization/server";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage() {
  const identity = await getOrganizationIdentity();
  return <main className="mx-auto w-full max-w-[1000px] px-4 py-12 sm:px-7 sm:py-16 lg:px-10 lg:py-20"><header className="max-w-2xl border-b border-[var(--line)] pb-6"><p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Get in touch</p><h1 className="mt-2 font-serif text-4xl font-normal">Contact {identity.name}</h1><p className="mt-3 text-sm leading-6 text-[var(--muted)]">Send a message through this form. We will review the inquiry and follow up using the contact details you provide.</p></header><div className="mt-7 grid gap-8 md:grid-cols-[minmax(0,1.3fr)_minmax(220px,0.7fr)]"><PublicSubmissionForm kind="contact" /><aside className="border-t border-[var(--line)] pt-5 md:border-l md:border-t-0 md:pl-6 md:pt-0"><h2 className="text-xs font-semibold">Published contact details</h2>{identity.contactEmail ? <p className="mt-3 text-sm"><a className="text-[var(--accent)]" href={`mailto:${identity.contactEmail}`}>{identity.contactEmail}</a></p> : null}{identity.contactPhone ? <p className="mt-2 text-sm text-[var(--muted)]">{identity.contactPhone}</p> : null}{identity.contactAddress ? <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[var(--muted)]">{identity.contactAddress}</p> : null}{!identity.contactEmail && !identity.contactPhone && !identity.contactAddress && <p className="mt-3 text-xs leading-5 text-[var(--muted)]">No additional contact details have been published.</p>}</aside></div></main>;
}
