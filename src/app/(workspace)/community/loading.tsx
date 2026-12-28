export default function CommunityLoading() {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading community"
      className="mx-auto w-full max-w-6xl animate-pulse"
    >
      <div className="h-3 w-36 rounded bg-[var(--surface-raised)]" />
      <div className="mt-4 h-10 max-w-md rounded bg-[var(--surface-raised)]" />
      <div className="mt-3 h-4 max-w-2xl rounded bg-[var(--surface-raised)]" />
      <div className="mt-6 flex gap-2 overflow-hidden">
        {[96, 128, 88].map((width) => (
          <div key={width} className="h-9 shrink-0 rounded-lg border bg-[var(--surface)]" style={{ width }} />
        ))}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div key={item} className="overflow-hidden rounded-xl border bg-[var(--surface)]">
            <div className="h-28 bg-[var(--surface-raised)]" />
            <div className="space-y-3 p-4">
              <div className="h-4 w-2/3 rounded bg-[var(--surface-raised)]" />
              <div className="h-3 rounded bg-[var(--surface-raised)]" />
              <div className="h-3 w-4/5 rounded bg-[var(--surface-raised)]" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
