"use client";

import { useMemo, useState } from "react";
import type { IssueWithTickets } from "@/lib/queries";
import { CATEGORIES, STATUSES, statusLabel, categoryLabel } from "@/lib/reference";
import { IssueCard } from "./issue-card";

export function IssuesBoard({ issues }: { issues: IssueWithTickets[] }) {
  const [status, setStatus] = useState<string>("all");
  const [category, setCategory] = useState<string>("all");

  const filtered = useMemo(
    () =>
      issues.filter(
        (i) =>
          (status === "all" || i.status === status) &&
          (category === "all" || i.category === category),
      ),
    [issues, status, category],
  );

  // The strip is the open workload. Received + In progress partition Open, so
  // the numbers reconcile; Urgent is a cross-cutting flag over that same set.
  const stats = useMemo(() => {
    const isOpen = (s: string) => s !== "resolved" && s !== "closed_no_action";
    return {
      open: issues.filter((i) => isOpen(i.status)).length,
      received: issues.filter((i) => i.status === "received").length,
      progress: issues.filter((i) => i.status === "in_progress").length,
      urgent: issues.filter((i) => isOpen(i.status) && i.urgency === "urgent").length,
    };
  }, [issues]);

  // Partition the filtered list: the active workload leads, resolved/closed are
  // demoted into a muted section below so the done pile never competes with the
  // work that needs a status change. Order within each is preserved (the query
  // already sorts urgent-first, oldest-first).
  const isOpen = (s: string) => s !== "resolved" && s !== "closed_no_action";
  const activeIssues = filtered.filter((i) => isOpen(i.status));
  const doneIssues = filtered.filter((i) => !isOpen(i.status));

  return (
    <div>
      {/* Compact counter strip. Open + Urgent are headline totals; Received and
          In progress double as one-click filters (click again to clear). */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatChip label="Open" value={stats.open} ink="text-teal-dark" />
        <StatChip
          label="Received"
          value={stats.received}
          ink="text-[var(--status-received)]"
          active={status === "received"}
          onClick={() => setStatus((s) => (s === "received" ? "all" : "received"))}
        />
        <StatChip
          label="In progress"
          value={stats.progress}
          ink="text-[var(--status-progress)]"
          active={status === "in_progress"}
          onClick={() =>
            setStatus((s) => (s === "in_progress" ? "all" : "in_progress"))
          }
        />
        <StatChip
          label="Urgent"
          value={stats.urgent}
          ink="text-gold-dark"
          emphasise={stats.urgent > 0}
        />
      </div>

      {/* One merged filter row: status pills, a divider, then category pills. */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {[
          { key: "all", label: "All" },
          ...STATUSES.map((s) => ({ key: s, label: statusLabel(s).en })),
        ].map((o) => (
          <FilterPill
            key={o.key}
            label={o.label}
            active={status === o.key}
            onClick={() => setStatus(o.key)}
          />
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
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
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
          No issues match these filters.
        </p>
      ) : (
        <>
          {activeIssues.length > 0 && (
            <ul className="flex flex-col gap-2.5">
              {activeIssues.map((issue) => (
                <IssueCard key={issue.id} issue={issue} />
              ))}
            </ul>
          )}
          {doneIssues.length > 0 && (
            <>
              <p className="mb-2 mt-6 text-xs font-medium uppercase tracking-wide text-muted">
                Resolved &amp; closed · {doneIssues.length}
              </p>
              <ul className="flex flex-col gap-2.5">
                {doneIssues.map((issue) => (
                  <IssueCard key={issue.id} issue={issue} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

// Compact inline counter: number then label on one line. Received / In progress
// are buttons that toggle the status filter; Open / Urgent are static totals.
function StatChip({
  label,
  value,
  ink,
  active,
  emphasise,
  onClick,
}: {
  label: string;
  value: number;
  ink: string;
  active?: boolean;
  emphasise?: boolean;
  onClick?: () => void;
}) {
  const base =
    "inline-flex items-baseline gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-left transition-colors";
  const ring = active
    ? "border-teal ring-1 ring-teal"
    : emphasise
      ? "border-gold-dark/40"
      : "border-border";
  const interactive = onClick
    ? "cursor-pointer hover:border-teal/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
    : "";
  const body = (
    <>
      <span className={"text-base font-semibold tabular-nums leading-none " + ink}>
        {value}
      </span>
      <span className="text-xs font-medium text-muted">{label}</span>
    </>
  );

  if (!onClick) {
    return <div className={`${base} ${ring}`}>{body}</div>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`${base} ${ring} ${interactive}`}
    >
      {body}
    </button>
  );
}

// A single filter pill, used for both status and category in the merged row.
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
        "min-h-[32px] cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal " +
        (active
          ? "border-teal bg-teal text-white"
          : "border-border bg-surface text-muted hover:bg-teal-tint")
      }
    >
      {label}
    </button>
  );
}
