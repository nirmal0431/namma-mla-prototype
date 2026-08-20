import { redirect } from "next/navigation";
import { isAuthed, signOut } from "@/lib/auth";
import { listIssues, listPendingIntakes } from "@/lib/queries";
import { ageInDays } from "@/lib/reference";
import { copilotEnabled } from "@/lib/config";
import { IssuesBoard } from "@/components/issues-board";
import { PendingLocationQueue } from "@/components/pending-location-queue";
import { ConnectionBanner } from "@/components/connection-banner";
import { Sidebar } from "@/components/sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "@/components/theme-toggle";

export const dynamic = "force-dynamic";

async function logoutAction() {
  "use server";
  await signOut();
  redirect("/login");
}

export default async function DashboardPage() {
  if (!(await isAuthed())) redirect("/login");

  const issues = await listIssues();
  const pending = await listPendingIntakes();
  const open = issues.filter(
    (i) => i.status !== "resolved" && i.status !== "closed_no_action",
  );
  const oldestOpenAge = open.reduce(
    (max, i) => Math.max(max, ageInDays(i.createdAt)),
    0,
  );

  return (
    <div className="flex min-h-full">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 lg:px-8">
            <div className="flex items-center gap-3">
              <MobileNav />
              <div>
                <h1 className="font-display text-2xl font-semibold leading-none tracking-tight text-foreground">
                  Office dashboard
                </h1>
                <p className="mt-1 font-tamil text-sm text-muted">அலுவலக டாஷ்போர்டு</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2 sm:flex">
                <IconClock />
                <div className="leading-tight">
                  <p className="text-base font-semibold tabular-nums text-foreground">
                    {oldestOpenAge}
                    <span className="text-sm font-normal text-muted">d</span>
                  </p>
                  <p className="text-[11px] text-muted">oldest open</p>
                </div>
              </div>

              <ThemeToggle />

              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-1.5 text-sm text-muted transition-colors hover:border-teal/50 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <IconSignOut />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </form>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6 lg:px-8">
          <ConnectionBanner />

          <div className="animate-rise mb-5 flex items-center gap-2.5 rounded-xl border border-gold-dark/25 bg-gold-tint px-4 py-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-dark/15 text-gold-dark">
              <IconInfo />
            </span>
            <p className="text-xs text-gold-dark">
              <span className="font-semibold">Demo system</span> · seeded data only
              · nothing here is a real citizen report.
            </p>
          </div>

          <PendingLocationQueue pending={pending} />
          <IssuesBoard issues={issues} copilotEnabled={copilotEnabled()} />
        </main>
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
