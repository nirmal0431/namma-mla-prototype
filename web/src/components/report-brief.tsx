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

// Credit tiles — matched to the redesigned dashboard and Insights so the three
// screens read as one system: a SOLID filled icon circle with a white glyph.
// Blue for the throughput numbers; Resolved keeps the proud resolved-green.
// Tiles only, never the severity rail.
const TILE_HUE = {
  received: "var(--teal)",
  acted: "var(--teal)",
  resolved: "var(--status-resolved)",
  folded: "var(--teal)",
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
  const accent = quiet ? "var(--status-resolved)" : "var(--teal)";
  // The "what was loudest" cards show concentration — which locality/problem
  // dominates. With one locality or a lone report there's nothing to rank (the
  // brief sentence already says it), so each card appears only at ≥2.
  const showLocalities = topLocalities.length > 1;
  const showLoudest = !!loudestCluster && loudestCluster.reports > 1;
  const showLoudestSection = !quiet && (showLocalities || showLoudest);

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

      {/* Elevated brief card — the deterministic one-liner (no LLM, so it can
          never invent a number in front of the MLA) is the artifact the MLA
          reads first, so it gets its own card. Teal accent normally; the proud
          resolved-green on a quiet window so a slow week reads as CALM, never as
          failure — the credit-only, never-red ethos. */}
      <div
        className="rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
        style={{ borderLeftWidth: "4px", borderLeftColor: accent }}
      >
        {/* The active period pill already names the window ("This week"), so the
            card leads with the precise date range instead of repeating the label. */}
        <div className="mb-2">
          <span
            className="text-[11px] font-semibold uppercase tracking-[0.12em] tabular-nums"
            style={{ color: accent }}
          >
            {fmtDay(start)} – {fmtDay(lastDay)}
          </span>
        </div>
        <p className="font-display text-xl font-medium leading-snug text-foreground sm:text-[22px]">
          {quiet ? (
            "No new reports reached the office in this period."
          ) : (
            <>
              Your office heard{" "}
              <strong className="font-semibold">{plural(received, "report", "reports")}</strong>{" "}
              across{" "}
              <strong className="font-semibold">
                {plural(localityCount, "locality", "localities")}
              </strong>
              {resolved > 0 ? (
                <>
                  , and resolved <strong className="font-semibold">{resolved}</strong>.
                </>
              ) : (
                <>.</>
              )}
            </>
          )}
        </p>
        {quiet && (
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-muted">
            A quiet week is a good week — nothing new came in. Anything already in
            progress from earlier periods still shows on the dashboard.
          </p>
        )}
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
          icon={<IconForward />}
        />
        <CreditTile
          tone="resolved"
          value={resolved}
          label="Resolved"
          sub="closed for the citizen"
          icon={<IconCheck />}
        />
      </div>

      {/* Where the window's pressure sat — only when there's concentration to
          show (≥2 localities to rank, or a real cluster). Hidden on a quiet
          window, and when a lone report already reads off the brief sentence. */}
      {showLoudestSection && (
        <section aria-labelledby="loudest-heading" className="flex flex-col gap-3">
          <h3
            id="loudest-heading"
            className="text-xs font-semibold uppercase tracking-[0.12em] text-muted"
          >
            What was loudest this period
          </h3>

          <div className={"grid gap-3 " + (showLocalities && showLoudest ? "sm:grid-cols-2" : "")}>
            {showLocalities && (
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

            {showLoudest && loudestCluster && (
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
  tone: keyof typeof TILE_HUE;
  value: number;
  label: string;
  sub: string;
  icon: React.ReactNode;
}) {
  const hue = TILE_HUE[tone];
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full [&>svg]:h-[22px] [&>svg]:w-[22px]"
        style={{ backgroundColor: hue, color: "#ffffff" }}
      >
        {icon}
      </span>
      {/* A zero recedes (muted) so a quiet window reads calm, not empty-broken. */}
      <p
        className="mt-3 font-display text-3xl font-semibold leading-none tabular-nums"
        style={{ color: value === 0 ? "var(--muted)" : "var(--foreground)" }}
      >
        {value}
      </p>
      <p className="mt-1.5 text-sm font-medium text-foreground">{label}</p>
      <p className="mt-0.5 text-[11px] text-muted">{sub}</p>
    </div>
  );
}

// --- Icons (stroke glyphs, inherit the tile hue via currentColor) -----------

function IconInbox() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 13h4l1.5 3h5L16 13h4M5 13l2-7h10l2 7v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" />
    </svg>
  );
}
function IconLayers() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3 21 8l-9 5-9-5Z" />
      <path d="M3 12l9 5 9-5M3 16l9 5 9-5" />
    </svg>
  );
}
// "Acted on" = moved the grievance forward (off "received"). A forward arrow
// reads that progress — was an electricity bolt, which clashed with the
// electricity CATEGORY glyph.
function IconForward() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 12h13.5M12.5 6.5 18.5 12l-6 5.5" />
    </svg>
  );
}
// Bare checkmark — the tile is already a circle, so no inner ring.
function IconCheck() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5 10 17.5 19 7" />
    </svg>
  );
}
