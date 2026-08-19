// Reports route loading skeleton (Next App Router `loading.tsx`), shown while
// getPeriodReport() streams in. Reports-shaped: period pills + the brief card +
// credit tiles + the "what was loudest" cards.

import { Sk, SkeletonShell, TileRowSkeleton } from "@/components/skeleton-shell";

export default function Loading() {
  return (
    <SkeletonShell>
      <Sk className="mb-4 h-11 w-full rounded-xl" />

      {/* period pills */}
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Sk key={i} className="h-7 w-20 rounded-full" />
        ))}
      </div>

      {/* brief card */}
      <div className="mb-4 rounded-2xl border border-border border-l-4 bg-surface p-6">
        <Sk className="h-3 w-44" />
        <Sk className="mt-3 h-5 w-11/12" />
        <Sk className="mt-2 h-5 w-2/3" />
      </div>

      <TileRowSkeleton />

      <Sk className="mt-6 h-3 w-52" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-4">
            <Sk className="h-2.5 w-2/5" />
            <Sk className="mt-3.5 h-4 w-full" />
            <Sk className="mt-2 h-4 w-4/5" />
          </div>
        ))}
      </div>
    </SkeletonShell>
  );
}
