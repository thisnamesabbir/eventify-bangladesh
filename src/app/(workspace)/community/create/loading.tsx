export default function CreateCommunityLoading() {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading community form"
      className="mx-auto w-full max-w-4xl animate-pulse"
    >
      <div className="h-3 w-36 rounded bg-[var(--surface-raised)]" />
      <div className="mt-5 h-10 w-80 max-w-full rounded bg-[var(--surface-raised)]" />
      <div className="mt-2 h-4 max-w-2xl rounded bg-[var(--surface-raised)]" />
      <div className="mt-6 grid gap-4 rounded-2xl border bg-[var(--surface)] p-4 sm:grid-cols-2 sm:p-7">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((field) => (
          <div key={field} className="h-16 rounded-lg bg-[var(--surface-raised)]" />
        ))}
      </div>
    </section>
  );
}
