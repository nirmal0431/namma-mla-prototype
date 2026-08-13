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

  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Open" value={stats.open} ink="text-teal-dark" />
        <Stat
          label="Received"
          value={stats.received}
          ink="text-[var(--status-received)]"
          active={status === "received"}
          onClick={() => setStatus((s) => (s === "received" ? "all" : "received"))}
        />
        <Stat
          label="In progress"
          value={stats.progress}
          ink="text-[var(--status-progress)]"
          active={status === "in_progress"}
          onClick={() =>
            setStatus((s) => (s === "in_progress" ? "all" : "in_progress"))
          }
        />
        <Stat
          label="Urgent"
          value={stats.urgent}
          ink="text-gold-dark"
          emphasise={stats.urgent > 0}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <FilterGroup
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { key: "all", label: "All" },
            ...STATUSES.map((s) => ({ key: s, label: statusLabel(s).en })),
          ]}
        />
        <FilterGroup
          label="Category"
          value={category}
          onChange={setCategory}
          options={[
            { key: "all", label: "All" },
            ...CATEGORIES.map((c) => ({ key: c.key, label: categoryLabel(c.key).en })),
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
          No issues match these filters.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((issue) => (
            <IssueCard key={issue.id} issue={issue} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({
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
    "flex flex-col gap-0.5 rounded-xl border bg-surface px-3.5 py-3 text-left transition-colors";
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
      <span className={"text-2xl font-semibold tabular-nums leading-none " + ink}>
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

function FilterGroup({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { key: string; label: string }[];
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </span>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => (
          <button
            key={o.key}
            onClick={() => onChange(o.key)}
            aria-pressed={value === o.key}
            className={
              "min-h-[32px] cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal " +
              (value === o.key
                ? "border-teal bg-teal text-white"
                : "border-border bg-surface text-muted hover:bg-teal-tint")
            }
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
