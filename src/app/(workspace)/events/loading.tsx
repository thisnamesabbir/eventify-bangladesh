export default function EventsLoading() {
  return (
    <section aria-label="Loading event workspace" className="mx-auto w-full max-w-[1440px] animate-pulse">
      <div className="border-b border-[var(--line)] pb-7">
        <div className="h-3 w-24 bg-[var(--surface-raised)]" />
        <div className="mt-8 h-3 w-48 bg-[var(--surface-raised)]" />
        <div className="mt-4 h-10 max-w-2xl bg-[var(--surface-raised)] sm:h-12" />
        <div className="mt-3 h-4 max-w-xl bg-[var(--surface-raised)]" />
      </div>
      <div className="flex gap-2 overflow-hidden border-b border-[var(--line)] py-4">
        {[96, 112, 88, 104, 120, 84].map((width, index) => <div key={index} className="h-9 shrink-0 bg-[var(--surface-raised)]" style={{ width }} />)}
      </div>
      <div className="mt-8 grid min-h-[300px] border-y border-[var(--line)] bg-[var(--surface)] lg:grid-cols-[1.2fr_0.8fr]">
        <div className="min-h-[240px] bg-[var(--surface-raised)]" />
        <div className="flex flex-col justify-center gap-4 p-6 sm:p-8">
          <div className="h-3 w-28 bg-[var(--surface-raised)]" />
          <div className="h-9 max-w-sm bg-[var(--surface-raised)]" />
          <div className="h-4 max-w-md bg-[var(--surface-raised)]" />
          <div className="h-4 max-w-xs bg-[var(--surface-raised)]" />
        </div>
      </div>
    </section>
  );
}
