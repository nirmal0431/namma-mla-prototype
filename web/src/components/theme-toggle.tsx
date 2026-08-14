"use client";

// Light/dark toggle. The single source of truth is
// document.documentElement.dataset.theme (stamped pre-paint by the no-flash
// script). Which icon shows is decided by pure CSS off that attribute — see the
// .theme-icon-* rules in globals.css — so there's no React state and no
// SSR/client hydration mismatch to guard against.
export function ThemeToggle() {
  function toggle() {
    const el = document.documentElement;
    const next = el.dataset.theme === "light" ? "dark" : "light";
    el.dataset.theme = next;
    try {
      localStorage.setItem("nm-theme", next);
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle light and dark theme"
      title="Toggle light and dark theme"
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-teal/50 hover:text-teal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      {/* moon — shown in dark theme */}
      <svg className="theme-icon-dark" width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M13.5 9.2A5.6 5.6 0 1 1 6.8 2.5a4.4 4.4 0 0 0 6.7 6.7Z" />
      </svg>
      {/* sun — shown in light theme */}
      <svg className="theme-icon-light" width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="8" cy="8" r="3.1" />
        <path d="M8 1.4v1.5M8 13.1v1.5M1.4 8h1.5M13.1 8h1.5M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" />
      </svg>
    </button>
  );
}
