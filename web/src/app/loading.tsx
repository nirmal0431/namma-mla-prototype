// Dashboard route loading skeleton (Next App Router `loading.tsx`), shown while
// the dashboard server component streams in. Uses the shared SkeletonShell with
// a dashboard-shaped content skeleton (summary strip + filter row + rows).

import { Sk, SkeletonShell } from "@/components/skeleton-shell";

export default function Loading() {
  return (
    <SkeletonShell>
      {/* summary strip */}
      <div className="mb-4 grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Sk key={i} className="h-[68px] rounded-xl" />
        ))}
      </div>
      {/* filter row */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Sk key={i} className="h-7 w-20 rounded-full" />
        ))}
      </div>
      {/* rows */}
      <div className="flex flex-col gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3.5 rounded-2xl border border-border bg-surface px-4 py-3.5 sm:px-5"
          >
            <Sk className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Sk className="h-3.5 w-2/3" />
              <Sk className="h-2.5 w-2/5" />
            </div>
            <Sk className="h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </SkeletonShell>
  );
}
