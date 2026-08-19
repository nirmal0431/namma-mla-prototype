// The private "Office intelligence" surface: a credit ledger (work the office
// has already done) + a ward breakdown (where the pressure sits). Server-only,
// no interactivity needed — a static, glanceable, PRIVATE view. Every number is
// framed as work DONE; there is no backlog figure and no red, by design. Uses
// only the existing teal + gold + category tokens (globals.css). There is no
// share/export control anywhere — the privacy is structural, which is the whole
// reassurance the pitch turns on (see CONTEXT.md).

import Link from "next/link";
import type { OfficeIntelligence } from "@/lib/queries";
import { categoryLabel, wardLabel } from "@/lib/reference";

// Ledger tile hues. Reuse the dashboard's saturated-gradient icon-tile look, but
// these live only here and never touch the severity rail. Green for "resolved"
// is the proudest number; the rest are neutral/positive teal-family tones.
const TILE = {
  reports: { from: "#4f93ff", to: "#3566d6", base: "#4c8dff", glow: "rgba(76,141,255,0.42)" },
  consolidated: { from: "#2fd6c2", to: "#0e8f83", base: "#16b8a6", glow: "rgba(22,184,166,0.4)" },
  acted: { from: "#a284f7", to: "#6b3fe0", base: "#8b5cf6", glow: "rgba(139,92,246,0.42)" },
  resolved: { from: "#4ade80", to: "#16a34a", base: "#22c55e", glow: "rgba(34,197,94,0.42)" },
} as const;

export function OfficeIntelligenceView({ data }: { data: OfficeIntelligence }) {
  const maxReports = data.wards.reduce((m, w) => Math.max(m, w.totalReports), 0) || 1;

  return (
    <div className="flex flex-col gap-8">
      {/* --- Credit ledger --------------------------------------------------- */}
      <section aria-labelledby="ledger-heading">
        <SectionHead
          id="ledger-heading"
          en="Work your office has done"
          ta="உங்கள் அலுவலகம் செய்த வேலை"
          hint="Every figure counts work completed — reports heard, duplicates consolidated, grievances acted on and resolved."
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <LedgerTile
            tone="reports"
            value={data.reportsReceived}
            label="Reports received"
            sub="citizens heard"
            icon={<IconInbox />}
            href="/"
          />
          <LedgerTile
            tone="consolidated"
            value={data.issuesCount}
            label="Consolidated issues"
            sub={`${data.duplicatesFolded} duplicate${data.duplicatesFolded === 1 ? "" : "s"} folded`}
            icon={<IconLayers />}
            href="/"
          />
          <LedgerTile
            tone="acted"
            value={data.actedOn}
            label="Acted on"
            sub="moved past received"
            icon={<IconBolt />}
            href="/?status=acted"
          />
          <LedgerTile
            tone="resolved"
            value={data.resolved}
            label="Resolved"
            sub="closed for the citizen"
            icon={<IconCheck />}
            href="/?status=resolved"
          />
        </div>

        {/* The two credit lines the tiles can't carry on their own. */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Callout
            headline={`${data.duplicatesFolded} reports the office didn't have to handle twice`}
            body="Auto-dedup folded repeat reports of the same problem into one queue — so the same broken road is worked once, not once per caller."
          />
          <Callout
            headline={
              data.medianFirstResponseDays === null
                ? "First responses begin as soon as issues are actioned"
                : `${formatDays(data.medianFirstResponseDays)} to first response, typically`
            }
            body="Median time from a grievance arriving to the office moving it off “received” — the moment a citizen gets their first status update."
          />
        </div>
      </section>

      {/* --- Locality breakdown --------------------------------------------- */}
      <section aria-labelledby="wards-heading">
        <SectionHead
          id="wards-heading"
          en="Where the pressure is"
          ta="எங்கே அதிக அழுத்தம்"
          hint="Localities ranked by how many reports they've generated, with the single loudest problem in each — the thing being reported the most."
        />

        {data.wards.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-surface/40 px-4 py-10 text-center text-sm text-muted">
            No locality-tagged reports yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.wards.map((w, idx) => {
              const ward = wardLabel(w.key);
              const cat = w.loudest ? categoryLabel(w.loudest.category) : null;
              const pct = Math.max(6, Math.round((w.totalReports / maxReports) * 100));
              return (
                <li
                  key={w.key}
                  className="animate-rise"
                  style={{ animationDelay: `${Math.min(idx, 6) * 45}ms` }}
                >
                  {/* The row drills into the dashboard filtered to this
                      locality — "where's the pressure" → click → see the
                      actual reports behind the number. */}
                  <Link
                    href={`/?locality=${encodeURIComponent(w.key)}`}
                    aria-label={`View ${w.totalReports} report${w.totalReports === 1 ? "" : "s"} from ${ward.en} on the dashboard`}
                    className="group block rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] transition-colors hover:border-teal/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:p-5"
                  >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-display text-lg font-semibold leading-tight text-foreground">
                        {ward.en}
                      </p>
                      <p className="font-tamil text-xs text-muted">{ward.ta}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-2xl font-semibold leading-none tabular-nums text-foreground">
                        {w.totalReports}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        report{w.totalReports === 1 ? "" : "s"} · {w.openIssues} open
                      </p>
                    </div>
                  </div>

                  {/* proportional pressure bar — teal, never a warning colour */}
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: "var(--teal)" }}
                    />
                  </div>

                  {w.loudest && cat && (
                    <div className="mt-3.5 flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: `var(--cat-${w.loudest.category})` }}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-foreground">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                            {cat.en}
                          </span>{" "}
                          <span className="text-muted">·</span> {w.loudest.summary}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-teal-tint px-2 py-0.5 text-[11px] font-semibold tabular-nums text-teal">
                        ×{w.loudest.reportCount}
                      </span>
                    </div>
                  )}

                  <p className="mt-3 flex items-center gap-1 text-[11px] font-medium text-teal opacity-0 transition-opacity group-hover:opacity-100">
                    View reports
                    <span className="transition-transform group-hover:translate-x-0.5" aria-hidden>→</span>
                  </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {data.unassignedIssues > 0 && (
          <p className="mt-3 text-xs text-muted">
            {data.unassignedIssues} issue{data.unassignedIssues === 1 ? "" : "s"} not
            yet locality-tagged — assign a locality to place {data.unassignedIssues === 1 ? "it" : "them"} on this map.
          </p>
        )}
      </section>
    </div>
  );
}

// --- Pieces -----------------------------------------------------------------

function SectionHead({
  id,
  en,
  ta,
  hint,
}: {
  id: string;
  en: string;
  ta: string;
  hint: string;
}) {
  return (
    <div className="mb-4">
      <h2 id={id} className="font-display text-xl font-semibold leading-tight text-foreground">
        {en}
      </h2>
      <p className="font-tamil text-sm text-muted">{ta}</p>
      <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">{hint}</p>
    </div>
  );
}

function LedgerTile({
  tone,
  value,
  label,
  sub,
  icon,
  href,
}: {
  tone: keyof typeof TILE;
  value: number;
  label: string;
  sub: string;
  icon: React.ReactNode;
  // When set, the tile drills into the dashboard filtered to this slice. Only
  // tiles that map cleanly to a single filter are linked (e.g. Resolved); the
  // rest are honest static readouts of an aggregate with no single filter.
  href?: string;
}) {
  const t = TILE[tone];
  const inner = (
    <>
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
    </>
  );

  const box = "rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]";

  if (!href) return <div className={box}>{inner}</div>;
  return (
    <Link
      href={href}
      aria-label={`${label}: view ${value} on the dashboard`}
      className={`group block ${box} transition-colors hover:border-teal/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]`}
    >
      {inner}
      <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-teal opacity-0 transition-opacity group-hover:opacity-100">
        View reports
        <span className="transition-transform group-hover:translate-x-0.5" aria-hidden>→</span>
      </p>
    </Link>
  );
}

function Callout({ headline, body }: { headline: string; body: string }) {
  return (
    <div className="rounded-2xl border border-teal/25 bg-teal-tint/60 px-4 py-3.5">
      <p className="text-sm font-semibold leading-snug text-foreground">{headline}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">{body}</p>
    </div>
  );
}

function formatDays(days: number): string {
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${hours} hr${hours === 1 ? "" : "s"}`;
  }
  const rounded = Math.round(days * 10) / 10;
  const n = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
  return `${n} day${rounded === 1 ? "" : "s"}`;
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
