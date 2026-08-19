"use client";

// Connection state for staff on patchy mobile networks. The dashboard renders
// server-side and refreshes on navigation/actions (no live polling), so the
// honest signals we can give are: you're OFFLINE (viewing a saved copy), and
// you're BACK ONLINE (a brief toast, then a refresh so the queue is current).
// Driven purely by the browser's online/offline events — no fake "reconnecting
// to a live feed" that the app doesn't actually have.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function ConnectionBanner() {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  const [reconnected, setReconnected] = useState(false);

  useEffect(() => {
    // Read the real connection state after mount (not in a lazy initializer —
    // that would hydration-mismatch when offline at first paint, since SSR has
    // no `navigator`). This is the sanctioned "sync from an external system" case.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOffline(!navigator.onLine);

    function goOffline() {
      setOffline(true);
      setReconnected(false);
    }
    function goOnline() {
      setOffline(false);
      setReconnected(true);
      // Pull a fresh server render so the queue isn't stale after a gap.
      router.refresh();
      window.setTimeout(() => setReconnected(false), 3200);
    }

    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, [router]);

  if (offline) {
    return (
      <div
        role="status"
        className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-surface-2 px-4 py-2.5"
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-muted opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-muted" />
        </span>
        <p className="min-w-0 text-xs leading-snug text-muted">
          <span className="font-medium text-foreground">You&apos;re offline.</span>{" "}
          Viewing a saved copy — new reports and status changes will sync when
          you&apos;re back online.
        </p>
      </div>
    );
  }

  if (reconnected) {
    return (
      <div
        role="status"
        className="animate-toast mb-4 inline-flex items-center gap-2 rounded-xl border border-teal/30 bg-teal-tint px-4 py-2.5 text-xs font-medium text-teal"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3.5 8.5 6.5 11.5 12.5 5" />
        </svg>
        Back online · refreshing the queue
      </div>
    );
  }

  return null;
}
