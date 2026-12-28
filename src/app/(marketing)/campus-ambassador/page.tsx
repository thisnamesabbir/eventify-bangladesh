import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Globe2, Lightbulb, Network, Sparkles, UsersRound } from "lucide-react";
import { CampusAmbassadorApplicationForm } from "@/components/campus-ambassador/application-form";

export const metadata: Metadata = {
  title: "Campus Ambassador Program",
  description: "Join Eventify's student leadership program supporting campuses across Bangladesh.",
};

const opportunities = [
  { icon: UsersRound, title: "Promote campus events", body: "Help students discover events, competitions, and opportunities on your campus." },
  { icon: Network, title: "Coordinate across campuses", body: "Work with student organizers and campus leaders on approved Eventify activities." },
  { icon: Lightbulb, title: "Explore technology and innovation", body: "Get closer to the tools, conversations, and student-led projects shaping the next generation of ideas." },
  { icon: Sparkles, title: "Practice leadership by doing", body: "Help plan campus activities, coordinate with peers, and learn through real event-organizing experience." },
];

export default function CampusAmbassadorProgramPage() {
  return <main>
    <section className="relative overflow-hidden border-b border-[var(--line)] bg-[var(--surface)]">
      <div className="absolute inset-y-0 right-0 hidden w-[38%] border-l border-[var(--line)] lg:block" aria-hidden="true">
        <div className="grid h-full grid-cols-6 grid-rows-6 opacity-40">{Array.from({ length: 36 }, (_, index) => <span key={index} className="border-b border-r border-[var(--line)]" />)}</div>
      </div>
      <div className="relative mx-auto grid min-h-[520px] w-full max-w-[1280px] items-center gap-8 px-4 py-16 sm:px-7 lg:min-h-[590px] lg:grid-cols-[1.15fr_0.85fr] lg:px-10">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]"><Globe2 size={14} /> Nationwide student program · Bangladesh</p>
          <h1 className="mt-5 max-w-2xl font-serif text-5xl font-normal leading-[1.08] sm:text-6xl">Eventify Campus Ambassador Program</h1>
          <p className="mt-6 max-w-xl text-sm leading-7 text-[var(--muted)]">Help students discover events and opportunities, support approved campus activities, and build practical experience as an organizer and leader.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href="#apply" className="inline-flex min-h-11 items-center gap-3 bg-[var(--accent-strong)] px-5 text-xs font-semibold text-white">Apply to the program <ArrowDown size={15} /></a>
            <Link href="/login" className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--foreground)]">Ambassador sign in <ArrowUpRight size={14} /></Link>
          </div>
          <p className="mt-5 text-[10px] leading-5 text-[var(--muted)]">Applications are reviewed by Eventify. Applying does not automatically make you an ambassador.</p>
        </div>
        <div
          role="img"
          aria-label="University students learning and collaborating on campus"
          className="relative hidden aspect-[4/3] min-h-[330px] overflow-hidden border border-[var(--line)] bg-cover bg-center lg:block"
          style={{ backgroundImage: "linear-gradient(0deg, rgba(16,27,42,0.82), rgba(16,27,42,0) 58%), url('https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1400&q=85')" }}
        >
          <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
            <p className="font-serif text-3xl leading-tight">Ideas travel further together.</p>
            <p className="mt-2 text-xs leading-5 text-white/85">A student-led program across campuses in Bangladesh.</p>
          </div>
        </div>
      </div>
    </section>

    <section className="mx-auto grid w-full max-w-[1280px] gap-8 px-4 py-14 sm:px-7 lg:grid-cols-[0.7fr_1.3fr] lg:px-10 lg:py-20">
      <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">The program</p><h2 className="mt-3 max-w-sm font-serif text-3xl font-normal leading-tight">Campus leadership, shaped by students</h2></div>
      <div className="max-w-3xl space-y-4 text-sm leading-7 text-[var(--muted)]">
        <p>The Eventify Campus Ambassador Program supports motivated students at schools, colleges, and universities across Bangladesh. Ambassadors help make Eventify useful on campus by sharing relevant event and opportunity information.</p>
        <p>It is a practical, student-focused role. Ambassadors can contribute to event promotion and organizing, student outreach, peer collaboration, and approved campus activities, with program support coordinated through Eventify.</p>
      </div>
    </section>

    <section className="border-y border-[var(--line)] bg-[var(--surface)]">
      <div className="mx-auto grid w-full max-w-[1280px] gap-8 px-4 py-14 sm:px-7 lg:grid-cols-[0.7fr_1.3fr] lg:px-10 lg:py-16">
        <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Who can apply</p><h2 className="mt-3 max-w-sm font-serif text-3xl font-normal">Students with initiative</h2></div>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {["Currently studying at a school, college, or university in Bangladesh.", "Interested in student events, technology, or innovation.", "Ready to communicate respectfully and collaborate with other students.", "Able to contribute consistently alongside academic commitments."]
            .map((item, index) => <p key={item} className="flex gap-3 border-t border-[var(--line)] pt-3 text-xs leading-6"><span className="font-mono text-[var(--accent)]">0{index + 1}</span><span>{item}</span></p>)}
        </div>
      </div>
    </section>

    <section className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-7 lg:px-10 lg:py-20">
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-6 sm:flex-row sm:items-end">
        <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">The experience</p><h2 className="mt-3 font-serif text-3xl font-normal">Learn by bringing people together</h2></div>
        <p className="max-w-md text-xs leading-6 text-[var(--muted)]">The role offers opportunities to practice and contribute. Specific activities depend on program needs and your availability.</p>
      </div>
      <div className="mt-2 grid sm:grid-cols-2 lg:grid-cols-4">
        {opportunities.map(({ icon: Icon, title, body }, index) => <article key={title} className="border-b border-[var(--line)] py-6 sm:px-5 sm:odd:border-r lg:border-b-0 lg:border-r lg:first:pl-0 lg:last:border-r-0 lg:last:pr-0">
          <div className="flex items-center justify-between"><Icon size={19} strokeWidth={1.6} className="text-[var(--accent)]" /><span className="font-mono text-[10px] text-[var(--muted)]">0{index + 1}</span></div>
          <h3 className="mt-5 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-6 text-[var(--muted)]">{body}</p>
        </article>)}
      </div>
      <div className="mt-8 grid gap-6 border-t border-[var(--line)] pt-6 sm:grid-cols-2">
        <div><h3 className="text-xs font-semibold">Program responsibilities</h3><p className="mt-2 text-xs leading-6 text-[var(--muted)]">Share relevant Eventify updates, listen to campus needs, help coordinate approved activities, encourage inclusive participation, and keep the Eventify team informed about progress.</p></div>
        <div><h3 className="text-xs font-semibold">Leadership and recognition</h3><p className="mt-2 text-xs leading-6 text-[var(--muted)]">Build communication, planning, and teamwork experience through real contributions. Recognition, achievement records, and any certificates are subject to official Eventify approval; none are guaranteed by applying or participating.</p></div>
      </div>
    </section>

    <section className="border-y border-[var(--line)] bg-[var(--surface)]">
      <div className="mx-auto grid w-full max-w-[1280px] gap-8 px-4 py-14 sm:px-7 lg:grid-cols-[0.7fr_1.3fr] lg:px-10 lg:py-16">
        <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">How to join</p><h2 className="mt-3 max-w-sm font-serif text-3xl font-normal">A clear review process</h2></div>
        <ol className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {["Complete the application with your campus, interests, and availability.", "Eventify reviews applications and may follow up for more information.", "Shortlisted applicants may be invited to an interview or conversation.", "Only an authorized Eventify administrator can make a selection decision."]
            .map((item, index) => <li key={item} className="flex gap-3 border-t border-[var(--line)] pt-3 text-xs leading-6"><span className="font-mono text-[var(--accent)]">0{index + 1}</span><span>{item}</span></li>)}
        </ol>
      </div>
    </section>

    <section id="apply" className="mx-auto grid w-full max-w-[1280px] gap-8 px-4 py-14 sm:px-7 lg:grid-cols-[0.65fr_1.35fr] lg:px-10 lg:py-20">
      <header className="h-fit lg:sticky lg:top-24">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Applications</p>
        <h2 className="mt-3 max-w-sm font-serif text-3xl font-normal">Tell us what you would bring</h2>
        <p className="mt-4 max-w-sm text-xs leading-6 text-[var(--muted)]">Share your details and ideas. Your application is private and will be reviewed by authorized Eventify administrators.</p>
        <p className="mt-5 text-[10px] leading-5 text-[var(--muted)]">Fields marked * are required. Date of birth is not collected.</p>
      </header>
      <CampusAmbassadorApplicationForm />
    </section>
  </main>;
}