"use client";

// Locality-first ticketing: the "pending location" queue. Grievances held with no
// ticket/TN because a brand-new citizen never told us their area. Staff pick the
// locality (type-to-filter over the gazetteer) → locatePendingIntake mints the
// located ticket and the citizen finally gets their number. Almost always empty
// (most citizens answer, and reuse covers returning ones), so this whole section
// is rendered only when something is actually waiting.

import { useState, useTransition } from "react";
import type { PendingIntakeRow } from "@/lib/queries";
import { categoryLabel, ageInDays } from "@/lib/reference";
import { filterLocalities } from "@/lib/locality";
import { locatePendingIntake } from "@/lib/actions";

export function PendingLocationQueue({ pending }: { pending: PendingIntakeRow[] }) {
  if (pending.length === 0) return null;
  return (
    <section className="mb-5 rounded-2xl border border-gold-dark/30 bg-gold-tint/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gold-dark/15 text-gold-dark">
          <IconPin />
        </span>
        <h2 className="text-sm font-semibold text-foreground">
          Pending location · {pending.length}
        </h2>
        <span className="text-xs text-muted">
          waiting on an area — no ticket until located
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {pending.map((p) => (
          <PendingRow key={p.id} row={p} />
        ))}
      </ul>
    </section>
  );
}

function PendingRow({ row }: { row: PendingIntakeRow }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cat = categoryLabel(row.category);
  const results = q.trim() ? filterLocalities(q, 8) : [];

  function locate(localityId: string) {
    setError(null);
    start(async () => {
      const res = await locatePendingIntake(row.id, localityId);
      if (!res.ok) setError(res.error ?? "Could not locate.");
      // On success the row disappears (revalidate); nothing else to do.
    });
  }

  return (
    <li className="rounded-xl border border-border bg-background px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
          {cat.en}
        </span>
        {row.phoneE164 && (
          <span className="font-mono text-xs text-muted">· {row.phoneE164}</span>
        )}
        <span className="ml-auto text-[11px] text-muted">{ageInDays(row.createdAt)}d waiting</span>
      </div>
      <p className="mt-1 text-sm text-foreground">{row.text}</p>
      {row.aiSummary && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-muted">
          <span className="mt-px shrink-0 font-semibold uppercase tracking-[0.06em] text-teal">
            AI
          </span>
          <span className="min-w-0">{row.aiSummary}</span>
        </p>
      )}

      <div className="mt-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          disabled={pending}
          placeholder="Set the locality — type a village name (Tamil or English)…"
          className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground outline-none focus:border-teal disabled:opacity-50"
        />
        {q.trim() && (
          <ul className="mt-1.5 flex max-h-56 flex-col gap-1 overflow-y-auto">
            {results.map((l) => (
              <li key={l.id}>
                <button
                  disabled={pending}
                  onClick={() => locate(l.id)}
                  className="min-h-[36px] w-full cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-left text-sm transition-colors hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
                >
                  {l.ta} <span className="text-muted">· {l.en}</span>
                </button>
              </li>
            ))}
            {results.length === 0 && (
              <li className="px-1 py-1 text-xs text-muted">No matching locality.</li>
            )}
          </ul>
        )}
        {error && <p className="mt-1 text-xs text-[var(--danger)]">{error}</p>}
      </div>
    </li>
  );
}

function IconPin() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 14s5-4.2 5-8A5 5 0 0 0 3 6c0 3.8 5 8 5 8Z" />
      <circle cx="8" cy="6" r="1.6" />
    </svg>
  );
}
