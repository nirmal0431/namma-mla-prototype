"use client";

// Route error boundary (Next App Router `error.tsx` — must be a Client
// Component). NOTE: this Next build passes `retry`, not the older `reset`.
// Restrained visual: one danger accent, no red flood — the office should read
// "something broke, nothing was lost", not alarm. `retry()` re-runs the failed
// server render.

import { useEffect } from "react";

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-full items-center justify-center px-5 py-16">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-surface px-6 py-12 text-center shadow-[var(--shadow-card)]">
        <span
          className="flex h-14 w-14 items-center justify-center rounded-full"
          style={{
            backgroundColor: "color-mix(in srgb, var(--danger) 14%, var(--surface))",
            color: "var(--danger)",
          }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9.2" />
            <path d="M12 8v5M12 16.5h.01" />
          </svg>
        </span>
        <div>
          <h2 className="font-display text-xl font-semibold text-foreground">
            Couldn&apos;t load the queue
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Something went wrong reaching the server. Your data is safe —
            nothing was lost.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-teal px-5 py-2.5 text-sm font-semibold text-[color:var(--background)] transition-colors hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5V5H11" />
            </svg>
            Try again
          </button>
          <span className="text-sm text-muted">or reload the page</span>
        </div>
        {error.digest && (
          <p className="font-mono text-[11px] text-muted/70">ref: {error.digest}</p>
        )}
      </div>
    </div>
  );
}
