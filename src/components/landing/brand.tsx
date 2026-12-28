import Link from "next/link";

export function Brand({
  compact = false,
  inverse = false,
  name = "EVENTIFY",
  logoUrl = "",
  tagline = "Connect. Create. Compete. Grow.",
}: {
  compact?: boolean;
  inverse?: boolean;
  name?: string;
  logoUrl?: string;
  tagline?: string;
}) {
  return (
    <Link href="/" aria-label={`${name} home`} className="inline-flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className={`relative grid size-9 shrink-0 place-items-center overflow-hidden border font-serif text-lg font-semibold ${inverse ? "border-white/15 bg-white/[0.06] text-[#c7b9ff]" : "border-[var(--accent)]/35 bg-[var(--surface-raised)] text-[var(--accent)]"}`}
      >
        {logoUrl ? (
          <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${logoUrl}")` }} />
        ) : (
          <>
            <span>{name.slice(0, 1)}</span>
            <span className={`absolute bottom-1 right-1 h-2.5 w-px ${inverse ? "bg-[#c7b9ff]" : "bg-[var(--accent)]"}`} />
          </>
        )}
      </span>
      <span className={`truncate text-[14px] font-semibold tracking-[0.13em] ${inverse ? "text-white" : "text-[var(--foreground)]"}`}>
        {name}<span className="text-[var(--accent)]">.</span>
        {!compact && <span className="sr-only"> {tagline}</span>}
      </span>
    </Link>
  );
}