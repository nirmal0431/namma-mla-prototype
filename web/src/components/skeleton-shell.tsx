// Shared loading shell for the route-level loading.tsx files (dashboard,
// insights, reports). Renders the sidebar + header skeleton; each route passes
// its own content skeleton as children. Static, no hooks — the `.skeleton`
// shimmer lives in globals.css. Kept lightweight so it paints immediately.

export function Sk({ className }: { className: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function SkeletonShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full" aria-busy="true" aria-label="Loading">
      <aside className="hidden w-60 shrink-0 flex-col gap-4 border-r border-border bg-surface/60 p-5 lg:flex">
        <div className="flex items-center gap-3">
          <Sk className="h-10 w-10 rounded-xl" />
          <div className="flex flex-col gap-1.5">
            <Sk className="h-3 w-24" />
            <Sk className="h-2 w-16" />
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-2">
          <Sk className="h-8 w-full rounded-lg" />
          <Sk className="h-8 w-full rounded-lg" />
          <Sk className="h-8 w-full rounded-lg" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-border">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
            <div className="flex flex-col gap-2">
              <Sk className="h-6 w-48" />
              <Sk className="h-3 w-28" />
            </div>
            <div className="flex items-center gap-3">
              <Sk className="h-8 w-32 rounded-full" />
              <Sk className="h-9 w-9 rounded-lg" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

// A row of N credit/ledger tile skeletons (shared by insights + reports).
export function TileRowSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border bg-surface p-4">
          <Sk className="h-12 w-12 rounded-[14px]" />
          <Sk className="mt-3 h-7 w-10" />
          <Sk className="mt-2.5 h-3 w-4/5" />
          <Sk className="mt-1.5 h-2.5 w-3/5" />
        </div>
      ))}
    </div>
  );
}
