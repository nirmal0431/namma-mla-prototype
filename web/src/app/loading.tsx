// Instant loading state (Next App Router `loading.tsx`) — a skeleton of the
// dashboard shell shown while the server component streams in. Static, no hooks;
// the `.skeleton` shimmer lives in globals.css. Kept lightweight so it paints
// immediately on a slow phone rather than flashing a blank screen.

function Sk({ className }: { className: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export default function Loading() {
  return (
    <div className="flex min-h-full" aria-busy="true" aria-label="Loading dashboard">
      {/* sidebar */}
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
        {/* header */}
        <header className="border-b border-border">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
            <div className="flex flex-col gap-2">
              <Sk className="h-6 w-48" />
              <Sk className="h-3 w-28" />
            </div>
            <div className="flex items-center gap-3">
              <Sk className="h-10 w-24 rounded-xl" />
              <Sk className="h-9 w-9 rounded-lg" />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8">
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
        </main>
      </div>
    </div>
  );
}
