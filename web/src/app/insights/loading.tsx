// Insights route loading skeleton (Next App Router `loading.tsx`), shown while
// getOfficeIntelligence() streams in. Overrides the root loading shell with an
// insights-shaped content skeleton: ledger tiles + credit callouts + a locality
// row.

import { Sk, SkeletonShell, TileRowSkeleton } from "@/components/skeleton-shell";

export default function Loading() {
  return (
    <SkeletonShell>
      <Sk className="mb-4 h-11 w-full rounded-xl" />

      <Sk className="h-5 w-56" />
      <Sk className="mb-4 mt-2 h-3 w-80 max-w-full" />
      <TileRowSkeleton />

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-4">
            <Sk className="h-3.5 w-3/4" />
            <Sk className="mt-2 h-2.5 w-11/12" />
          </div>
        ))}
      </div>

      <Sk className="mt-8 h-5 w-48" />
      <div className="mt-4 rounded-2xl border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <Sk className="h-5 w-40" />
          <Sk className="h-6 w-12" />
        </div>
        <Sk className="mt-3 h-1.5 w-full rounded-full" />
        <Sk className="mt-3.5 h-10 w-full rounded-xl" />
      </div>
    </SkeletonShell>
  );
}
