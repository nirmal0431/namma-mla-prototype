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

// Ledger tiles — matched to the redesigned dashboard: a SOLID filled icon circle
// with a white glyph (Coinbase style), never the severity rail. Blue for the
// input/throughput numbers; Resolved keeps the proud resolved-green (already a
// status token), so the proudest number still stands out honestly.
const TILE_HUE = {
  reports: "var(--teal)",
  consolidated: "var(--teal)",
  acted: "var(--teal)",
  resolved: "var(--status-resolved)",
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
            icon={<IconForward />}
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
            headline={`${data.duplicatesFolded} report${data.duplicatesFolded === 1 ? "" : "s"} the office didn't have to handle twice`}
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
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-surface/40 px-6 py-12 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-tint text-teal [&>svg]:h-6 [&>svg]:w-6">
              <IconPin />
            </span>
            <div>
              <p className="font-display text-lg font-semibold text-foreground">
                No reports yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
                Insights build as citizens write in — locality pressure and the
                loudest problems appear once the first reports land.
              </p>
            </div>
          </div>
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
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-xs font-semibold tabular-nums text-muted">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-display text-lg font-semibold leading-tight text-foreground">
                          {ward.en}
                        </p>
                        <p className="font-tamil text-xs text-muted">{ward.ta}</p>
                      </div>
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
  tone: keyof typeof TILE_HUE;
  value: number;
  label: string;
  sub: string;
  icon: React.ReactNode;
  // When set, the tile drills into the dashboard filtered to this slice. Only
  // tiles that map cleanly to a single filter are linked (e.g. Resolved); the
  // rest are honest static readouts of an aggregate with no single filter.
  href?: string;
}) {
  const hue = TILE_HUE[tone];
  const inner = (
    <>
      <span
        className="flex h-12 w-12 items-center justify-center rounded-full [&>svg]:h-[22px] [&>svg]:w-[22px]"
        style={{ backgroundColor: hue, color: "#ffffff" }}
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
// "Acted on" = the office moved the grievance forward (off "received"). A forward
// arrow reads that progress — was an electricity bolt, which clashed with the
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
function IconPin() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
  );
}
