"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SidebarContent } from "./sidebar";

// Mobile layer for the sidebar: a hamburger (shown under lg) that opens the same
// rail content as a slide-in drawer with a backdrop. Closes on backdrop click,
// Escape, or picking a nav item. On lg+ the static <Sidebar> aside is used
// instead and this button is hidden.
export function MobileNav() {
  const [open, setOpen] = useState(false);
  // The drawer is portalled to <body> so it escapes the page header's stacking
  // context (the header is `sticky z-20`, which traps a `fixed z-50` child below
  // the dashboard content and makes the drawer render see-through). No mount gate
  // is needed: `open` is false on the server and on the first client render, so
  // the portal (and its document.body reference) only ever run after a client
  // click — hydration stays identical and document is always defined by then.

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    // Prevent the page behind the drawer from scrolling.
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation"
        aria-expanded={open}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-teal/50 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] lg:hidden"
      >
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
        </svg>
      </button>

      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-black/70 backdrop-blur-sm animate-[fadeIn_0.15s_ease-out]"
          />
          <aside
            className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-border bg-surface shadow-[var(--shadow-card)] animate-[slideIn_0.22s_cubic-bezier(0.22,1,0.36,1)]"
            onClick={(e) => {
              // Close when a nav link/item inside is activated.
              if ((e.target as HTMLElement).closest("a,[role=button]")) setOpen(false);
            }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
            <SidebarContent />
          </aside>
        </div>,
        document.body,
      )}
    </>
  );
}
