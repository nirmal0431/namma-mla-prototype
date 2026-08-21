import { redirect } from "next/navigation";
import { signOut } from "@/lib/auth";
import { Sidebar } from "./sidebar";
import { MobileNav } from "./mobile-nav";
import { ThemeToggle } from "./theme-toggle";

// Shared page frame for the three authed screens (Dashboard, Insights, Reports).
// Before this, each page hand-rolled the same shell — outer flex + Sidebar, the
// sticky header (hamburger + title + Tamil subtitle + a right-side aside slot +
// theme toggle + sign-out), the demo banner, and its own copies of the sign-out
// / info icons and the `logoutAction` server action. Extracting it here removes
// ~200 lines of duplication and guarantees the header is pixel-identical across
// all three, so a header fix (e.g. the responsive title) only has to land once.
//
//   headerAside — page-specific right-side content (the oldest-open stat, the
//                 "Private · office only" chip). Rendered before the theme
//                 toggle; hide it under `sm` inside the passed node if needed.
//   topSlot     — rendered inside <main> ABOVE the demo banner (the dashboard's
//                 ConnectionBanner lived there).

async function logoutAction() {
  "use server";
  await signOut();
  redirect("/login");
}

export function PageShell({
  title,
  titleTa,
  headerAside,
  topSlot,
  children,
}: {
  title: string;
  titleTa: string;
  headerAside?: React.ReactNode;
  topSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <MobileNav />
              {/* min-w-0 + truncate so a long title never pushes the header
                  controls off a narrow phone; the title steps down a size on
                  mobile so the hamburger + controls fit on one row. */}
              <div className="min-w-0">
                <h1 className="truncate font-display text-xl font-semibold leading-none tracking-tight text-foreground sm:text-2xl">
                  {title}
                </h1>
                <p className="mt-1 truncate font-tamil text-sm text-muted">{titleTa}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {headerAside}

              <ThemeToggle />

              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm text-muted transition-colors hover:border-teal/50 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <IconSignOut />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </form>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8">
          {topSlot}

          <div className="animate-rise mb-5 flex items-center gap-2.5 rounded-xl border border-gold-dark/25 bg-gold-tint px-4 py-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-dark/15 text-gold-dark">
              <IconInfo />
            </span>
            <p className="text-xs text-gold-dark">
              <span className="font-semibold">Demo system</span> · seeded data only
              · nothing here is a real citizen report.
            </p>
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}

// "Private · office only" chip for the Insights + Reports headers — the visible
// reassurance the pitch turns on (this view has no share/export). Hidden under
// `sm`; pass as `headerAside`.
export function PrivateChip() {
  return (
    <span className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] font-medium text-muted sm:inline-flex">
      <IconLock />
      Private · office only
    </span>
  );
}

// Dashboard-only header stat: how long the oldest open issue has waited — the
// one metric the summary strip doesn't carry. Hidden under `sm`.
export function OldestOpenStat({ days }: { days: number }) {
  return (
    <div className="hidden items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2 sm:flex">
      <IconClock />
      <div className="leading-tight">
        <p className="text-base font-semibold tabular-nums text-foreground">
          {days}
          <span className="text-sm font-normal text-muted">d</span>
        </p>
        <p className="text-[11px] text-muted">oldest open</p>
      </div>
    </div>
  );
}

function IconClock() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="var(--gold-dark)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 4.6V8l2.4 1.6" />
    </svg>
  );
}
function IconLock() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.4" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}
function IconSignOut() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 14H3V2h3M10.5 11 13.5 8 10.5 5M13.5 8H6" />
    </svg>
  );
}
function IconInfo() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 7.2v4M8 4.8h.01" />
    </svg>
  );
}
