import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { MapPin, UserRound } from "lucide-react";
import { requireUser } from "@/lib/auth/current-user";
import { createClient } from "@/lib/supabase/server";

type PageProps = { params: Promise<{ username: string }> };

export const metadata: Metadata = { title: "Member profile" };

export default async function UserProfilePage({ params }: PageProps) {
  await requireUser();
  const { username } = await params;
  const supabase = await createClient();
  const { data: profile, error } = await supabase.from("profiles")
    .select("username,full_name,avatar_url,bio,institution,location")
    .eq("username", username.toLowerCase())
    .eq("account_status", "active")
    .maybeSingle();

  if (error) throw new Error(`Could not load this profile: ${error.message}`);
  if (!profile) notFound();

  const name = profile.full_name || profile.username || "Eventify member";

  return <section className="mx-auto w-full max-w-3xl">
    <div className="flex items-center gap-4 border-b border-[var(--line)] py-6">
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--accent-soft)] text-xl font-semibold text-[var(--accent)]">
        {profile.avatar_url
          ? <Image src={profile.avatar_url} alt="" width={64} height={64} unoptimized className="size-full object-cover" />
          : name !== "Eventify member" ? name.slice(0, 1).toUpperCase() : <UserRound size={25} />}
      </span>
      <div className="min-w-0">
        <p className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent)]">Eventify member</p>
        <h1 className="mt-1 truncate text-xl font-semibold">{name}</h1>
        <p className="mt-1 text-xs text-[var(--muted)]">@{profile.username}</p>
      </div>
    </div>
    {profile.bio && <p className="whitespace-pre-wrap py-5 text-sm leading-6">{profile.bio}</p>}
    {(profile.institution || profile.location) && <div className="flex flex-wrap gap-4 border-t border-[var(--line)] py-4 text-xs text-[var(--muted)]">
      {profile.institution && <span>{profile.institution}</span>}
      {profile.location && <span className="inline-flex items-center gap-1"><MapPin size={12} />{profile.location}</span>}
    </div>}
  </section>;
}