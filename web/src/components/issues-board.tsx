"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { IssueWithTickets } from "@/lib/queries";
import { CATEGORIES, categoryLabel, statusLabel, wardLabel } from "@/lib/reference";
import { IssueCard } from "./issue-card";

const isOpenStatus = (s: string) => s !== "resolved" && s !== "closed_no_action";

// Statuses the summary strip already represents (so they don't also spawn a
// clearable "Status: …" chip). "resolved"/"closed_no_action" arrive via Insights
// drill-throughs and are covered by the Resolved chip; anything else (e.g.
// ?status=acted) shows as a dismissable chip so a filtered view is never a dead
// end.
const CHIP_STATUSES = new Set([
  "all",
  "open",
  "received",
  "in_progress",
  "done",
  "resolved",
  "closed_no_action",
]);
const RESOLVED_CHIP_ACTIVE = new Set(["done", "resolved", "closed_no_action"]);
const OFF_STRIP_LABELS: Record<string, string> = { acted: "Acted on" };

export function IssuesBoard({
  issues,
  copilotEnabled = false,
}: {
  issues: IssueWithTickets[];
  copilotEnabled?: boolean;
}) {
  // Filters are URL-backed so they're shareable AND so the Insights page can
  // drill through into a pre-filtered dashboard (e.g. /?locality=uthiramerur).
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const [status, setStatus] = useState<string>(
    () => searchParams.get("status") ?? "all",
  );
  const [category, setCategory] = useState<string>(
    () => searchParams.get("category") ?? "all",
  );
  const [urgentOnly, setUrgentOnly] = useState<boolean>(
    () => searchParams.get("urgent") === "1",
  );
  const [locality, setLocality] = useState<string | null>(
    () => searchParams.get("locality"),
  );

  // Keep the URL mirroring the active filters (replace, never push — filtering
  // shouldn't stack history entries). Non-personal keys only; safe in the URL.
  useEffect(() => {
    const params = new URLSearchParams();
    if (status !== "all") params.set("status", status);
    if (category !== "all") params.set("category", category);
    if (urgentOnly) params.set("urgent", "1");
    if (locality) params.set("locality", locality);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [status, category, urgentOnly, locality, pathname, router]);

  const filtered = useMemo(
    () =>
      issues.filter((i) => {
        const statusMatch =
          status === "all"
            ? true
            : status === "open"
              ? isOpenStatus(i.status)
              : status === "done"
                ? !isOpenStatus(i.status)
                : status === "acted"
                  ? i.status !== "received"
                  : i.status === status;
        const catMatch = category === "all" || i.category === category;
        const urgentMatch =
          !urgentOnly || (isOpenStatus(i.status) && i.urgency === "urgent");
        const localityMatch = !locality || i.ward === locality;
        return statusMatch && catMatch && urgentMatch && localityMatch;
      }),
    [issues, status, category, urgentOnly, locality],
  );

  // Received + In progress partition Open; Urgent is a cross-cutting flag over
  // the open set; Resolved counts the whole done pile (resolved + closed).
  const stats = useMemo(
    () => ({
      open: issues.filter((i) => isOpenStatus(i.status)).length,
      received: issues.filter((i) => i.status === "received").length,
      progress: issues.filter((i) => i.status === "in_progress").length,
      urgent: issues.filter(
        (i) => isOpenStatus(i.status) && i.urgency === "urgent",
      ).length,
      done: issues.filter((i) => !isOpenStatus(i.status)).length,
    }),
    [issues],
  );

  const activeIssues = filtered.filter((i) => isOpenStatus(i.status));
  const doneIssues = filtered.filter((i) => !isOpenStatus(i.status));

  const defaultFilters =
    status === "all" && category === "all" && !urgentOnly && !locality;
  const clearAll = () => {
    setStatus("all");
    setCategory("all");
    setUrgentOnly(false);
    setLocality(null);
  };

  // Toggle a status filter — a second tap on the active one clears back to "all".
  const toggleStatus = (key: string) =>
    setStatus((s) => (s === key ? "all" : key));

  return (
    <div>
      {/* Compact summary strip. Reserved palette only — teal (open), gold
          (urgent), grey (sub-counts) — no gradients, meters, or "% of total".
          It IS the status filter, so there's a single filtering system. */}
      <div
        role="group"
        aria-label="Filter by status"
        className="mb-4 grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3"
      >
        <SummaryChip
          label="Open"
          value={stats.open}
          dot="var(--teal)"
          active={status === "open"}
          ariaLabel="Show only open issues"
          onClick={() => toggleStatus("open")}
        />
        <SummaryChip
          label="Urgent"
          value={stats.urgent}
          dot="var(--gold-dark)"
          accentValue="var(--gold)"
          active={urgentOnly}
          ariaLabel="Show only urgent open issues"
          onClick={() => setUrgentOnly((v) => !v)}
        />
        <SummaryChip
          label="Received"
          value={stats.received}
          dot="var(--status-received)"
          active={status === "received"}
          ariaLabel="Filter to received issues"
          onClick={() => toggleStatus("received")}
        />
        <SummaryChip
          label="In progress"
          value={stats.progress}
          dot="var(--status-progress)"
          active={status === "in_progress"}
          ariaLabel="Filter to in-progress issues"
          onClick={() => toggleStatus("in_progress")}
        />
        <SummaryChip
          label="Resolved"
          value={stats.done}
          dot="var(--status-closed)"
          muteValue
          active={RESOLVED_CHIP_ACTIVE.has(status)}
          ariaLabel="Show resolved and closed issues"
          onClick={() => toggleStatus("done")}
        />
      </div>

      {/* Single filter row: category only (status lives in the strip above). */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
          Category
        </span>
        <FilterPill
          label="All"
          active={category === "all"}
          onClick={() => setCategory("all")}
        />
        {CATEGORIES.map((c) => (
          <FilterPill
            key={c.key}
            label={categoryLabel(c.key).en}
            active={category === c.key}
            onClick={() => setCategory(c.key)}
          />
        ))}
      </div>

      {/* Active drill-in chips (locality, or an off-strip status like "Acted on"):
          each dismissable so a filtered view is never a dead end. */}
      {(locality || !CHIP_STATUSES.has(status)) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {!CHIP_STATUSES.has(status) && (
            <ActiveChip
              label={`Status: ${OFF_STRIP_LABELS[status] ?? statusLabel(status).en}`}
              onClear={() => setStatus("all")}
            />
          )}
          {locality && (
            <ActiveChip
              label={`Locality: ${wardLabel(locality).en}`}
              onClear={() => setLocality(null)}
            />
          )}
        </div>
      )}

      {issues.length === 0 ? (
        <DayOneEmpty />
      ) : filtered.length === 0 ? (
        defaultFilters ? (
          <AllCaughtUp resolved={stats.done} />
        ) : (
          <NoMatchEmpty onClear={clearAll} />
        )
      ) : (
        <>
          {activeIssues.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {activeIssues.map((issue, idx) => (
                <li
                  key={issue.id}
                  className="animate-rise"
                  style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
                >
                  <IssueCard issue={issue} copilotEnabled={copilotEnabled} />
                </li>
              ))}
            </ul>
          ) : (
            defaultFilters &&
            doneIssues.length > 0 && <AllCaughtUp resolved={stats.done} compact />
          )}
          {doneIssues.length > 0 && (
            <>
              <p className="mb-3 mt-8 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">
                Resolved &amp; closed
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-muted">
                  {doneIssues.length}
                </span>
              </p>
              <ul className="flex flex-col gap-3">
                {doneIssues.map((issue) => (
                  <li key={issue.id}>
                    <IssueCard issue={issue} copilotEnabled={copilotEnabled} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

// --- Summary chip -----------------------------------------------------------

// One glanceable status count that doubles as a filter. Reserved palette only:
// the leading dot carries the status hue; the number is foreground (or muted for
// a zero / for the receding Resolved pile). Active = teal ring + teal-tint wash.
function SummaryChip({
  label,
  value,
  dot,
  accentValue,
  muteValue,
  active,
  ariaLabel,
  onClick,
}: {
  label: string;
  value: number;
  dot: string;
  accentValue?: string;
  muteValue?: boolean;
  active?: boolean;
  ariaLabel?: string;
  onClick: () => void;
}) {
  const numColor =
    value === 0 || muteValue
      ? "var(--muted)"
      : accentValue ?? "var(--foreground)";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel ?? label}
      className={
        "flex min-h-[68px] flex-col rounded-xl border px-3 py-2.5 text-left shadow-[var(--shadow-card)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] " +
        (active
          ? "border-teal bg-teal-tint ring-1 ring-teal"
          : "border-border bg-surface hover:border-teal/50")
      }
    >
      {/* Label wraps to two lines instead of truncating — at 3 columns on a
          narrow phone "In progress" would otherwise clip to "IN PROGR…". The
          number is pinned to the bottom (mt-auto) so all five chips stay
          baseline-aligned whether their label is one line or two. */}
      <span className="flex items-start gap-1.5">
        <span
          className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: dot }}
          aria-hidden
        />
        <span className="min-w-0 text-[11px] font-semibold uppercase leading-tight tracking-[0.06em] text-muted">
          {label}
        </span>
      </span>
      <span
        className="mt-auto pt-1.5 font-display text-2xl font-semibold leading-none tabular-nums"
        style={{ color: numColor }}
      >
        {value}
      </span>
    </button>
  );
}

function FilterPill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={
        "min-h-[30px] cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] " +
        (active
          ? "border-teal bg-teal text-[color:var(--background)]"
          : "border-border bg-surface text-muted hover:border-teal/40 hover:text-foreground")
      }
    >
      {label}
    </button>
  );
}

function ActiveChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-teal/40 bg-teal-tint px-3 py-1 text-xs font-medium text-teal">
      {label}
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${label}`}
        className="-mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-teal transition-colors hover:bg-teal hover:text-[color:var(--background)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
          <path d="M2 2l6 6M8 2l-6 6" />
        </svg>
      </button>
    </span>
  );
}

// --- Empty states -----------------------------------------------------------

// Day one: a brand-new office with no reports yet. Distinct from "all caught up"
// (there's no past work to show) — this is the pilot's very first screen, so it
// tells staff how a report arrives and gives them the intake number to test.
function DayOneEmpty() {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-surface/40 px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-tint text-teal">
        <IconChat />
      </span>
      <div>
        <p className="font-display text-xl font-semibold text-foreground">
          No reports yet
        </p>
        <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
          When a citizen sends a WhatsApp voice note or message, it appears here
          as a ticket you can track.
        </p>
        <p className="mt-1.5 font-tamil text-[13px] text-muted">
          முதல் புகார் வந்ததும் இங்கே தெரியும்.
        </p>
      </div>
    </div>
  );
}

// The week-12 reward: nothing open, everything triaged. Ties to the success
// metric (staff still opening the dashboard). `compact` renders it as a banner
// above the resolved pile rather than a full-height panel.
function AllCaughtUp({ resolved, compact }: { resolved: number; compact?: boolean }) {
  if (compact) {
    return (
      <div className="mb-2 flex items-center gap-3 rounded-2xl border border-[color:color-mix(in_srgb,var(--status-resolved)_22%,var(--border))] bg-[color:color-mix(in_srgb,var(--status-resolved)_7%,var(--surface))] px-4 py-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color:var(--status-resolved-tint)] text-[color:var(--status-resolved)]">
          <IconCheck />
        </span>
        <p className="text-sm text-foreground">
          <span className="font-semibold">All caught up</span>
          <span className="text-muted"> — nothing open right now.</span>
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-[color:color-mix(in_srgb,var(--status-resolved)_22%,var(--border))] bg-[color:color-mix(in_srgb,var(--status-resolved)_6%,var(--surface))] px-6 py-14 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[color:var(--status-resolved-tint)] text-[color:var(--status-resolved)]">
        <IconCheck />
      </span>
      <div>
        <p className="font-display text-xl font-semibold text-foreground">
          All caught up
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Nothing open right now — every grievance has a status.
          {resolved > 0 && ` You've resolved ${resolved} so far.`}
        </p>
      </div>
    </div>
  );
}

function NoMatchEmpty({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface/40 px-4 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-muted">
        <IconSearch />
      </span>
      <div>
        <p className="text-sm font-medium text-foreground">
          No issues match these filters
        </p>
        <p className="mt-1 text-xs text-muted">
          Clear a filter to widen the view.
        </p>
      </div>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-teal transition-colors hover:border-teal/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <IconClear />
        Clear filters
      </button>
    </div>
  );
}

// --- Icons ------------------------------------------------------------------

function IconCheck() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 8.5 6.5 11.5 12.5 5" />
    </svg>
  );
}
function IconSearch() {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="7" cy="7" r="4.2" />
      <path d="m10.2 10.2 3 3" />
    </svg>
  );
}
function IconChat() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 11.5a8.4 8.4 0 0 1-11.6 7.8L3 21l1.7-6.4A8.5 8.5 0 1 1 21 11.5Z" />
      <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
    </svg>
  );
}
function IconClear() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5V5H11" />
    </svg>
  );
}
