"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { IssueWithTickets } from "@/lib/queries";
import {
  CATEGORIES,
  STATUSES,
  statusLabel,
  categoryLabel,
  wardLabel,
} from "@/lib/reference";
import { IssueCard } from "./issue-card";

const isOpenStatus = (s: string) => s !== "resolved" && s !== "closed_no_action";

export function IssuesBoard({ issues }: { issues: IssueWithTickets[] }) {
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

  // Received + In progress partition Open (numbers reconcile); Urgent is a
  // cross-cutting flag over the open set. Percentages are of the grand total.
  const stats = useMemo(() => {
    const total = issues.length || 1;
    return {
      total: issues.length,
      open: issues.filter((i) => isOpenStatus(i.status)).length,
      received: issues.filter((i) => i.status === "received").length,
      progress: issues.filter((i) => i.status === "in_progress").length,
      urgent: issues.filter(
        (i) => isOpenStatus(i.status) && i.urgency === "urgent",
      ).length,
      pct: (n: number) => Math.round((n / total) * 100),
    };
  }, [issues]);

  const activeIssues = filtered.filter((i) => isOpenStatus(i.status));
  const doneIssues = filtered.filter((i) => !isOpenStatus(i.status));

  return (
    <div>
      {/* Overview stat cards — Open + Urgent are headline totals; Received and
          In progress double as one-click filters (click again to clear). */}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Open"
          value={stats.open}
          pct={stats.pct(stats.open)}
          tone="teal"
          icon={<IconOpen />}
          active={status === "open"}
          ariaLabel="Show only open issues"
          onClick={() => setStatus((s) => (s === "open" ? "all" : "open"))}
        />
        <StatCard
          label="Received"
          value={stats.received}
          pct={stats.pct(stats.received)}
          tone="received"
          icon={<IconInbox />}
          active={status === "received"}
          ariaLabel="Filter to received issues"
          onClick={() => setStatus((s) => (s === "received" ? "all" : "received"))}
        />
        <StatCard
          label="In progress"
          value={stats.progress}
          pct={stats.pct(stats.progress)}
          tone="progress"
          icon={<IconProgress />}
          active={status === "in_progress"}
          ariaLabel="Filter to in-progress issues"
          onClick={() =>
            setStatus((s) => (s === "in_progress" ? "all" : "in_progress"))
          }
        />
        <StatCard
          label="Urgent"
          value={stats.urgent}
          pct={stats.pct(stats.urgent)}
          tone="danger"
          icon={<IconUrgent />}
          active={urgentOnly}
          ariaLabel="Show only urgent open issues"
          onClick={() => setUrgentOnly((v) => !v)}
        />
      </div>

      {/* Filter band: labelled STATUS and CATEGORY groups. */}
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border bg-surface/60 px-4 py-3.5 sm:flex-row sm:items-start sm:gap-6">
        <FilterGroup label="Status">
          {[
            { key: "all", label: "All" },
            { key: "open", label: "Open" },
            { key: "acted", label: "Acted on" },
            ...STATUSES.map((s) => ({ key: s, label: statusLabel(s).en })),
          ].map((o) => (
            <FilterPill
              key={o.key}
              label={o.label}
              active={status === o.key}
              onClick={() => setStatus(o.key)}
            />
          ))}
        </FilterGroup>

        <span className="hidden w-px self-stretch bg-border sm:block" aria-hidden />

        <FilterGroup label="Category">
          {[
            { key: "all", label: "All" },
            ...CATEGORIES.map((c) => ({ key: c.key, label: categoryLabel(c.key).en })),
          ].map((o) => (
            <FilterPill
              key={o.key}
              label={o.label}
              active={category === o.key}
              onClick={() => setCategory(o.key)}
            />
          ))}
        </FilterGroup>
      </div>

      {/* Locality drill-in chip — set when arriving from Insights (?locality=…).
          There are 130 localities, far too many for a pill row, so the active
          one shows as a single dismissable chip instead. */}
      {locality && (
        <div className="mb-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-teal/40 bg-teal-tint px-3 py-1 text-xs font-medium text-teal">
            Locality: {wardLabel(locality).en}
            <button
              type="button"
              onClick={() => setLocality(null)}
              aria-label={`Clear locality filter ${wardLabel(locality).en}`}
              className="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-teal transition-colors hover:bg-teal hover:text-[color:var(--background)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <path d="M2 2l6 6M8 2l-6 6" />
              </svg>
            </button>
          </span>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          allClear={
            status === "all" &&
            category === "all" &&
            activeIssues.length === 0 &&
            issues.length > 0
          }
        />
      ) : (
        <>
          {activeIssues.length > 0 && (
            <ul className="flex flex-col gap-3">
              {activeIssues.map((issue, idx) => (
                <li
                  key={issue.id}
                  className="animate-rise"
                  style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
                >
                  <IssueCard issue={issue} />
                </li>
              ))}
            </ul>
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
                    <IssueCard issue={issue} />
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

// --- Stat card --------------------------------------------------------------

// Solid, saturated icon tiles with a bold white glyph and a coloured glow — the
// reference look. These four accent hues live ONLY on the stat tiles (they are a
// glanceable summary chrome, not the severity rail, which stays teal/gold/grey).
// `base` also colours the meter so tile and bar read as one unit.
const TONES = {
  teal: { from: "#4f93ff", to: "#3566d6", base: "#4c8dff", glow: "rgba(76, 141, 255, 0.42)" },
  received: { from: "#2fd6c2", to: "#0e8f83", base: "#16b8a6", glow: "rgba(22, 184, 166, 0.4)" },
  progress: { from: "#a284f7", to: "#6b3fe0", base: "#8b5cf6", glow: "rgba(139, 92, 246, 0.42)" },
  danger: { from: "#f8776f", to: "#dc2626", base: "#ef4444", glow: "rgba(239, 68, 68, 0.42)" },
} as const;

function StatCard({
  label,
  value,
  pct,
  tone,
  icon,
  active,
  ariaLabel,
  onClick,
}: {
  label: string;
  value: number;
  pct: number;
  tone: keyof typeof TONES;
  icon: React.ReactNode;
  active?: boolean;
  ariaLabel?: string;
  onClick?: () => void;
}) {
  const t = TONES[tone];
  const inner = (
    <>
      <div className="flex items-center justify-between">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-[14px] text-white"
          style={{
            backgroundImage: `linear-gradient(155deg, ${t.from}, ${t.to})`,
            boxShadow: `0 8px 18px -6px ${t.glow}, inset 0 1px 0 rgba(255,255,255,0.28)`,
          }}
        >
          {icon}
        </span>
        {onClick && (
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-muted transition-transform group-hover:translate-x-0.5">
            <IconChevron />
          </span>
        )}
      </div>
      <div className="mt-3">
        <p className="font-display text-3xl font-semibold leading-none tabular-nums text-foreground">
          {value}
        </p>
        <p className="mt-1.5 text-sm font-medium text-muted">{label}</p>
      </div>
      <div className="mt-3">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${Math.max(pct, 3)}%`, backgroundColor: t.base }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-muted">{pct}% of total</p>
      </div>
    </>
  );

  const base =
    "group rounded-2xl border p-4 text-left shadow-[var(--shadow-card)] transition-colors";
  const skin = active
    ? "border-teal bg-surface ring-1 ring-teal"
    : "border-border bg-surface";

  if (!onClick) return <div className={`${base} ${skin}`}>{inner}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={ariaLabel ?? label}
      className={`${base} ${skin} cursor-pointer hover:border-teal/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]`}
    >
      {inner}
    </button>
  );
}

function FilterGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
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

function EmptyState({ allClear }: { allClear: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface/40 px-4 py-14 text-center">
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full"
        style={{
          backgroundColor: allClear ? "var(--status-resolved-tint)" : "var(--surface-2)",
          color: allClear ? "var(--status-resolved)" : "var(--muted)",
        }}
      >
        {allClear ? <IconCheck /> : <IconSearch />}
      </span>
      <div>
        <p className="text-sm font-medium text-foreground">
          {allClear ? "All caught up" : "No issues match these filters"}
        </p>
        <p className="mt-1 text-xs text-muted">
          {allClear
            ? "Nothing open right now — every grievance has a status."
            : "Try clearing a status or category filter."}
        </p>
      </div>
    </div>
  );
}

// --- Icons ------------------------------------------------------------------

// Bold filled glyphs (white on the coloured tile). Internal detail is punched in
// as translucent black so it reads over any tile hue — the solid, chunky look
// from the reference rather than thin line icons.
function IconOpen() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M7.6 2.5h5.2L18 7.7v11.8A2 2 0 0 1 16 21.5H8a2 2 0 0 1-2-2V4.5a2 2 0 0 1 1.6-2Z" />
      <path d="M12.6 2.7v3.9a1.2 1.2 0 0 0 1.2 1.2h4Z" fill="rgba(0,0,0,0.18)" />
      <rect x="8.7" y="11.3" width="6.6" height="1.6" rx="0.8" fill="rgba(0,0,0,0.2)" />
      <rect x="8.7" y="14.6" width="6.6" height="1.6" rx="0.8" fill="rgba(0,0,0,0.2)" />
    </svg>
  );
}
function IconInbox() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M6.6 4.4a1.6 1.6 0 0 1 1.5-1.1h7.8a1.6 1.6 0 0 1 1.5 1.1l2.2 7.5v4.9a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2v-4.9Z" />
      <path d="M4.6 12.2h4.1l1 2h4.6l1-2h4.1" fill="none" stroke="rgba(0,0,0,0.24)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconProgress() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 6.6V12l3.4 2.1" fill="none" stroke="rgba(0,0,0,0.32)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconUrgent() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M10.55 3.2a1.7 1.7 0 0 1 2.9 0l8.2 14.6a1.7 1.7 0 0 1-1.45 2.5H3.8a1.7 1.7 0 0 1-1.45-2.5Z" />
      <rect x="11" y="8.8" width="2" height="5.4" rx="1" fill="rgba(0,0,0,0.3)" />
      <circle cx="12" cy="16.7" r="1.2" fill="rgba(0,0,0,0.3)" />
    </svg>
  );
}
function IconChevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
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
