"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck, LoaderCircle } from "lucide-react";
import { setOpportunityBookmark } from "@/app/actions/opportunities";

export function OpportunityBookmarkButton({ opportunityId, initialSaved = false }: { opportunityId: string; initialSaved?: boolean }) {
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function toggle() {
    setBusy(true);
    setMessage("");
    const result = await setOpportunityBookmark(opportunityId, !saved);
    setBusy(false);
    if (result.error) {
      setMessage(result.error);
      return;
    }
    setSaved(result.saved);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        aria-pressed={saved}
        className="inline-flex min-h-9 items-center gap-2 border border-[var(--line)] px-3 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
      >
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
        {saved ? "Saved" : "Save"}
      </button>
      {message && <p role="status" className="mt-1 max-w-48 text-[10px] text-rose-600">{message}</p>}
    </div>
  );
}
