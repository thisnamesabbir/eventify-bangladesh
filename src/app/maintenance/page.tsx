import type { Metadata } from "next";
import { Wrench } from "lucide-react";

export const metadata: Metadata = {
  title: "Platform maintenance",
  description: "Eventify is temporarily unavailable while maintenance is in progress.",
};

export default function MaintenancePage() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-5 text-slate-900 dark:bg-[#0a0c12] dark:text-slate-100">
      <section className="max-w-md text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300">
          <Wrench size={24} />
        </span>
        <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.2em] text-violet-600 dark:text-violet-300">Eventify maintenance</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">We’ll be right back</h1>
        <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">
          Eventify is temporarily unavailable while our team performs platform maintenance. Please check back soon.
        </p>
      </section>
    </main>
  );
}
