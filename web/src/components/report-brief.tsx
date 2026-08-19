// Reports — the dated MLA credit brief (see docs/ideas/reports-mla-brief.md).
//
// Server-only, no interactivity: the period is URL state (?period=this_week), so
// the preset selector is a row of <Link>s, not client state. Additive credit
// framing only — every number is work the office DID in the window; there are
// deliberately NO week-vs-week deltas (a comparison that can go negative would
// betray the credit-only, never-red ethos). Reuses the existing teal + gold +
// category tokens. There is no share/export control anywhere — private by
// structure, the reassurance the pitch turns on (see CONTEXT.md).

import Link from "next/link";
import {
  PERIOD_PRESETS,
  type PeriodPreset,
  type PeriodReport,
} from "@/lib/queries";
import { categoryLabel, wardLabel } from "@/lib/reference";

const PRESET_LABEL: Record<PeriodPreset, string> = {
  this_week: "This week",
  last_week: "Last week",
  this_month: "This month",
  last_month: "Last month",
};

// Credit-tile hues, matched to the Insights ledger so the two screens read as one
// system. Blue/teal/violet/green, tiles only — never the severity rail.
const TILE = {
  received: { from: "#4f93ff", to: "#3566d6", glow: "rgba(76,141,255,0.42)" },
  acted: { from: "#a284f7", to: "#6b3fe0", glow: "rgba(139,92,246,0.42)" },
  resolved: { from: "#4ade80", to: "#16a34a", glow: "rgba(34,197,94,0.42)" },
  folded: { from: "#2fd6c2", to: "#0e8f83", glow: "rgba(22,184,166,0.4)" },
} as const;

// IST wall-clock date label for the window bounds. `end` is exclusive, so the
// human-readable last day is end − 1 day.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
function fmtDay(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return ist.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function ReportBrief({ report }: { report: PeriodReport }) {
  const {
    label,
    start,
    end,
    received,
    resolved,
    actedOn,
    duplicatesFolded,
    localityCount,
    topLocalities,
    loudestCluster,
  } = report;
  const lastDay = new Date(end.getTime() - 1);
  const quiet = received === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Period selector — URL-backed <Link> pills, active off the current preset. */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Report period"
      >
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
          Period
        </span>
        {PERIOD_PRESETS.map((p) => {
          const active = p === report.preset;
          return (
            <Link
              key={p}
              href={`/reports?period=${p}`}
              aria-current={active ? "true" : undefined}
              className={
                "min-h-[30px] cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] " +
                (active
                  ? "border-teal bg-teal text-[color:var(--background)]"
                  : "border-border bg-surface text-muted hover:border-teal/40 hover:text-foreground")
              }
            >
              {PRESET_LABEL[p]}
            </Link>
          );
        })}
      </div>

      {/* Deterministic one-line brief — no LLM, so it can never invent a number
          in front of the MLA. */}
      <div>
        <h2 className="font-display text-xl font-semibold leading-tight text-foreground">
          {label}
          <span className="ml-2 text-sm font-normal text-muted">
            {fmtDay(start)} – {fmtDay(lastDay)}
          </span>
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
          {quiet ? (
            <>No new reports reached the office in this period.</>
          ) : (
            <>
              Your office heard <strong className="text-foreground">{plural(received, "report", "reports")}</strong>{" "}
              across{" "}
              <strong className="text-foreground">
                {plural(localityCount, "locality", "localities")}
              </strong>
              {resolved > 0 ? (
                <>
                  {" "}
                  and resolved{" "}
                  <strong className="text-foreground">{resolved}</strong>.
                </>
              ) : (
                <>.</>
              )}
            </>
          )}
        </p>
      </div>

      {/* Credit tiles — additive, work DONE in the window, no deltas. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CreditTile
          tone="received"
          value={received}
          label="Reports received"
          sub="citizens heard"
          icon={<IconInbox />}
        />
        <CreditTile
          tone="folded"
          value={duplicatesFolded}
          label="Duplicates folded"
          sub="not handled twice"
          icon={<IconLayers />}
        />
        <CreditTile
          tone="acted"
          value={actedOn}
          label="Acted on"
          sub="moved forward"
          icon={<IconBolt />}
        />
        <CreditTile
          tone="resolved"
          value={resolved}
          label="Resolved"
          sub="closed for the citizen"
          icon={<IconCheck />}
        />
      </div>

      {/* Where the window's pressure sat. Hidden entirely on a quiet window. */}
      {!quiet && (topLocalities.length > 0 || loudestCluster) && (
        <section aria-labelledby="loudest-heading" className="flex flex-col gap-3">
          <h3
            id="loudest-heading"
            className="text-xs font-semibold uppercase tracking-[0.12em] text-muted"
          >
            What was loudest this period
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">
            {topLocalities.length > 0 && (
              <div className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                  Most-reporting localities
                </p>
                <ul className="mt-2.5 flex flex-col gap-2">
                  {topLocalities.map((l) => {
                    const w = wardLabel(l.key);
                    return (
                      <li
                        key={l.key}
                        className="flex items-center justify-between gap-3"
                      >
                        <Link
                          href={`/?locality=${encodeURIComponent(l.key)}`}
                          className="min-w-0 truncate text-sm text-foreground underline-offset-2 hover:text-teal hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                        >
                          {w.en}
                        </Link>
                        <span className="shrink-0 rounded-full bg-teal-tint px-2 py-0.5 text-[11px] font-semibold tabular-nums text-teal">
                          {plural(l.reports, "report", "reports")}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {loudestCluster && (
              <div className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                  Single loudest problem
                </p>
                <div className="mt-2.5 flex items-start gap-2.5">
                  <span
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: `var(--cat-${loudestCluster.category})` }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                        {categoryLabel(loudestCluster.category).en}
                      </span>{" "}
                      <span className="text-muted">·</span> {loudestCluster.summary}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-teal-tint px-2 py-0.5 text-[11px] font-semibold tabular-nums text-teal">
                    ×{loudestCluster.reports}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

// --- Pieces -----------------------------------------------------------------

function CreditTile({
  tone,
  value,
  label,
  sub,
  icon,
}: {
  tone: keyof typeof TILE;
  value: number;
  label: string;
  sub: string;
  icon: React.ReactNode;
}) {
  const t = TILE[tone];
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <span
        className="flex h-12 w-12 items-center justify-center rounded-[14px] text-white"
        style={{
          backgroundImage: `linear-gradient(155deg, ${t.from}, ${t.to})`,
          boxShadow: `0 8px 18px -6px ${t.glow}, inset 0 1px 0 rgba(255,255,255,0.28)`,
        }}
      >
        {icon}
      </span>
      <p className="mt-3 font-display text-3xl font-semibold leading-none tabular-nums text-foreground">
        {value}
      </p>
      <p className="mt-1.5 text-sm font-medium text-foreground">{label}</p>
      <p className="mt-0.5 text-[11px] text-muted">{sub}</p>
    </div>
  );
}

// --- Icons (bold filled glyphs, white on the gradient tile) -----------------

function IconInbox() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M6.6 4.4a1.6 1.6 0 0 1 1.5-1.1h7.8a1.6 1.6 0 0 1 1.5 1.1l2.2 7.5v4.9a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2v-4.9Z" />
      <path d="M4.6 12.2h4.1l1 2h4.6l1-2h4.1" fill="none" stroke="rgba(0,0,0,0.24)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconLayers() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M12 3.2 21 8l-9 4.8L3 8Z" />
      <path d="M3 12.4 12 17.2l9-4.8" fill="none" stroke="rgba(0,0,0,0.26)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 16.2 12 21l9-4.8" fill="none" stroke="rgba(0,0,0,0.26)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconBolt() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M13.2 2.3 5.4 13.1a.9.9 0 0 0 .73 1.43h4.02l-1.2 7.06a.6.6 0 0 0 1.08.44l7.86-10.83a.9.9 0 0 0-.73-1.43h-4.05l1.2-6.98a.6.6 0 0 0-1.09-.42Z" />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg width="23" height="23" viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <circle cx="12" cy="12" r="9.4" />
      <path d="M7.8 12.3 10.7 15.2 16.4 8.9" fill="none" stroke="rgba(0,0,0,0.34)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
