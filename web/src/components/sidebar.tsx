"use client";

// Slim, HONEST rail. We never render fake routes an MLA could dead-click in a
// live demo — only pages that actually exist are links. Dashboard, Insights and
// Reports are all real and route-aware (the active one is highlighted off the
// pathname). SOON is the (now empty) holding pen for any future not-yet-built
// nav; anything listed there renders as a visibly-disabled marker, never a fake
// route. See CONTEXT.md (no tenancy, no multi-user; nothing that lies about
// what exists).

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { key: "dashboard", label: "Dashboard", href: "/", icon: IconDashboard },
  { key: "insights", label: "Insights", href: "/insights", icon: IconInsights },
  { key: "reports", label: "Reports", href: "/reports", icon: IconReports },
] as const;

// Holding pen for any future not-yet-built nav. Anything listed here renders as
// a visibly-disabled "Soon" marker, never a fake route. Empty now that Reports
// shipped — kept so the next unbuilt page has an honest home.
const SOON: { key: string; label: string; icon: () => React.ReactElement }[] = [];

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface/60 lg:flex">
      <SidebarContent />
    </aside>
  );
}

// The rail's inner content, shared by the desktop <aside> and the mobile drawer.
export function SidebarContent() {
  const pathname = usePathname();
  return (
    <>
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-tint text-teal">
          <IconMark />
        </span>
        <div className="leading-tight">
          <p className="font-display text-[15px] font-semibold text-foreground">
            Namma MLA
          </p>
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            Office system
          </p>
        </div>
      </div>

      <nav className="flex flex-col gap-1 px-3 py-2">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors " +
                (active
                  ? "bg-teal-tint font-medium text-teal"
                  : "text-muted hover:bg-surface-2 hover:text-foreground")
              }
            >
              <item.icon />
              {item.label}
            </Link>
          );
        })}
        {SOON.map((item) => (
          <span
            key={item.key}
            aria-disabled
            className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted/70"
          >
            <item.icon />
            {item.label}
            <span className="ml-auto rounded-full border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted/70">
              Soon
            </span>
          </span>
        ))}
      </nav>

      <div className="mt-auto px-5 py-5">
        <div className="rounded-xl border border-border bg-surface-2 px-4 py-3.5">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            Prototype
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            One constituency · private by default · Tamil-first voice intake.
          </p>
        </div>
      </div>
    </>
  );
}

function IconMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 8 10 3.5 17 8M4.5 8v7M8 8v7M12 8v7M15.5 8v7M3 17h14" />
    </svg>
  );
}
function IconDashboard() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  );
}
function IconReports() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 2h5l3 3v9H4V2Z" />
      <path d="M9 2v3h3M6 8.5h4M6 11h4" />
    </svg>
  );
}
function IconInsights() {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 14V2M2 14h12M5 11l3-3 2 2 4-5" />
    </svg>
  );
}
