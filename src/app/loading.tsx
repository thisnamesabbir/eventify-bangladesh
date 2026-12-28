export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-9 sm:px-7 lg:px-10" aria-label="Loading">
      <div className="h-3 w-36 animate-pulse rounded bg-[var(--surface-raised)]" />
      <div className="mt-8 h-10 max-w-md animate-pulse rounded bg-[var(--surface-raised)]" />
      <div className="mt-4 h-4 max-w-lg animate-pulse rounded bg-[var(--surface-raised)]" />
      <div className="mt-12 grid gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="h-44 animate-pulse rounded-xl border bg-[var(--surface)]" />
        ))}
      </div>
    </main>
  );
}