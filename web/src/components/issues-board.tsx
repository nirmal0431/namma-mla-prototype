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

  return (
    <div>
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
