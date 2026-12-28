import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, UsersRound } from "lucide-react";
import { CreateCommunityForm } from "@/components/community/create-community-form";
import { CommunitySubnav } from "@/components/community/community-workspace";
import { requireUser } from "@/lib/auth/current-user";

export const metadata = { title: "Create a community" };

async function CreateCommunityContent() {
  await io();
  await requireUser();
  return <section className="rise-in mx-auto w-full max-w-4xl">
    <Link href="/community" className="inline-flex items-center gap-2 text-[10px] font-semibold text-[var(--muted)] hover:text-[var(--accent)]"><ArrowLeft size={13} />Community home</Link>
    <div className="mt-5"><CommunitySubnav current="create" /></div>
    <div className="mt-6 flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]"><UsersRound size={18} /></span><div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Start a community</p><h1 className="mt-1 font-serif text-3xl font-normal">Bring your people together.</h1><p className="mt-2 max-w-2xl text-xs leading-5 text-[var(--muted)]">Set up an organized home for a topic, learning group, team project, or student initiative. You will become its owner and administrator.</p></div></div>
    <div className="mt-5 rounded-2xl border bg-[var(--surface)] p-4 sm:p-7"><CreateCommunityForm /></div>
  </section>;
}

export default function CreateCommunityPage() {
  return (
    <Suspense fallback={<div className="mx-auto h-[620px] w-full max-w-4xl animate-pulse rounded-xl border bg-[var(--surface)]" aria-label="Loading community form" />}>
      <CreateCommunityContent />
    </Suspense>
  );
}
