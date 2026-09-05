"use client";

import { useState, useTransition } from "react";
import type { IssueWithTickets, TicketRow } from "@/lib/queries";
import type { GrievanceFacts } from "@/db/schema";
import {
  STATUSES,
  CLOSE_REASONS,
  categoryLabel,
  wardLabel,
  statusLabel,
  closeReasonLabel,
  ageInDays,
  formatReceivedIST,
} from "@/lib/reference";
import {
  setIssueStatus,
  setIssueLocality,
  mergeIssues,
  splitTicket,
  correctTranscript,
  mergeCandidates,
  sendCannedReply,
  generateClusterBrief,
} from "@/lib/actions";
import { CANNED_REPLIES } from "@/lib/templates";
import { filterLocalities } from "@/lib/locality";
import { CategoryIcon } from "./category-icon";

// Status pill: a faint wash of the status hue with same-hue text (no leading
// dot — removed in the Coinbase re-skin). Colours come from the --status-*
// tokens in globals.css.
const TONE: Record<string, { tint: string; ink: string }> = {
  received: { tint: "bg-[var(--status-received-tint)]", ink: "text-[var(--status-received)]" },
  progress: { tint: "bg-[var(--status-progress-tint)]", ink: "text-[var(--status-progress)]" },
  resolved: { tint: "bg-[var(--status-resolved-tint)]", ink: "text-[var(--status-resolved)]" },
  closed: { tint: "bg-[var(--status-closed-tint)]", ink: "text-[var(--status-closed)]" },
};

// Category icon tile, Coinbase style: a filled primary-blue circle with a white
// glyph. The category is told apart by the GLYPH, never by hue — the reserved
// palette keeps colour for status only. Done rows drop to a muted filled circle
// so the resolved pile recedes.
function catTileStyle(done: boolean): React.CSSProperties {
  if (done) return { backgroundColor: "var(--surface-2)", color: "var(--muted)" };
  return { backgroundColor: "var(--teal)", color: "#ffffff" };
}

export function IssueCard({
  issue,
  copilotEnabled = false,
}: {
  issue: IssueWithTickets;
  copilotEnabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cat = categoryLabel(issue.category);
  const ward = wardLabel(issue.ward);
  const st = statusLabel(issue.status);
  const age = ageInDays(issue.createdAt);
  const done = issue.status === "resolved" || issue.status === "closed_no_action";

  // Colour rail encodes severity at a glance: gold = urgent, teal = open,
  // grey = resolved/closed. The rail is the primary grouping cue so the eye can
  // triage down the left edge without reading each row.
  const rail = done
    ? "border-l-[4px] border-l-[color:var(--status-closed)]"
    : issue.urgency === "urgent"
      ? "border-l-[4px] border-l-gold-dark"
      : "border-l-[4px] border-l-teal";

  // Elevated finish: each open row is its own soft-shadow card; done rows drop
  // the shadow and sit on the muted background so they recede.
  const shell = done
    ? "bg-surface/50"
    : "bg-surface shadow-[var(--shadow-card)]";
  // Inline ticket code only when the issue is a single ticket — a cluster has
  // many TN codes, so showing one would be misleading; its report badge stands
  // in instead.
  const singleCode =
    issue.tickets.length === 1 ? issue.tickets[0]?.referenceCode ?? null : null;
  // Reporter's number, shown on the header only for a single-ticket issue — a
  // cluster has many reporters, so one number would mislead (same reasoning as
  // the TN code above); the expanded ticket rows show each reporter's number.
  const singlePhone =
    issue.tickets.length === 1 ? issue.tickets[0]?.phoneE164 ?? null : null;

  return (
    <div
      className={
        "overflow-hidden rounded-2xl border border-border transition-colors " +
        shell +
        " " +
        rail +
        (open ? " ring-1 ring-teal/30" : "")
      }
    >
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${issue.summary}. ${cat.en} in ${ward.en}, ${st.en}, ${age} days old${
          issue.urgency === "urgent" ? ", urgent" : ""
        }${singleCode ? `, ${singleCode}` : ""}. ${open ? "Collapse" : "Expand"}.`}
        className="flex w-full cursor-pointer items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-teal-tint/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal sm:px-5"
      >
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full [&>svg]:h-5 [&>svg]:w-5"
          style={catTileStyle(done)}
        >
          <CategoryIcon category={issue.category ?? "other"} />
        </span>

        <div className="min-w-0 flex-1">
          {/* Grievance sentence is the loud line — it's what staff triage by. */}
          <p
            className={
              "line-clamp-2 text-[15px] font-semibold leading-snug sm:line-clamp-1 " +
              (done ? "text-muted" : "text-foreground")
            }
          >
            {issue.summary}
          </p>
          {/* Category demoted to a quiet meta line with ward and badges. */}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
              {cat.en}
            </span>
            <span className="text-xs text-muted">· {ward.en}</span>
            {singlePhone && (
              <span className="hidden font-mono text-xs text-muted sm:inline">
                · {singlePhone}
              </span>
            )}
            {issue.urgency === "urgent" && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[color:var(--background)]"
                style={{ backgroundColor: "var(--gold-dark)" }}
              >
                Urgent
              </span>
            )}
            {issue.reportCount > 1 && (
              <span className="rounded-full bg-teal-tint px-1.5 py-0.5 text-xs font-medium text-teal">
                {issue.reportCount} reports
              </span>
            )}
            {/* Priority badge: explains why a NON-urgent issue ranks high (big /
                stale / safety-mention cluster). Urgent issues already carry the
                Urgent badge, so we don't double up. Only shows when the priority
                gate is on (issue.priority is set) and the tier isn't normal. */}
            {issue.priority &&
              issue.priority.tier !== "normal" &&
              issue.urgency !== "urgent" && (
                <span
                  title={`Priority: ${issue.priority.reasons.join(" · ")}`}
                  className={
                    issue.priority.tier === "critical"
                      ? "rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[color:var(--background)]"
                      : "rounded-full bg-teal-tint px-1.5 py-0.5 text-[10px] font-semibold uppercase text-teal"
                  }
                  style={
                    issue.priority.tier === "critical"
                      ? { backgroundColor: "var(--gold-dark)" }
                      : undefined
                  }
                >
                  Priority
                </span>
              )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <StatusPill tone={st.tone} label={st.en} />
          {singleCode && (
            <span className="hidden font-mono text-[11px] text-muted md:inline">
              {singleCode}
            </span>
          )}
          <span
            title={`Received ${formatReceivedIST(issue.createdAt)}`}
            className="w-7 text-right text-xs tabular-nums text-muted"
          >
            {age}d
          </span>
          <span
            className={
              "text-muted transition-transform duration-200 " +
              (open ? "rotate-90" : "")
            }
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M6 3.5 10.5 8 6 12.5" />
            </svg>
          </span>
        </div>
      </button>

      {open && (
        <div className="border-t border-border px-4 py-4">
          <StatusControls issue={issue} />

          {/* Secondary, lower-frequency triage actions — grouped under their own
              eyebrow and divided off from the primary status block so they read
              as "organise this issue", not as more status controls. */}
          <div className="mt-3 border-t border-border/60 pt-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              Organise
            </p>
            <LocalityControl issueId={issue.id} current={issue.ward} />
            <MergeControl issueId={issue.id} />
          </div>

          {copilotEnabled && issue.tickets.length > 1 && (
            <ClusterBrief issue={issue} />
          )}
          <div className="mt-4">
            {/* The issue→ticket nesting only earns its chrome for a real
                cluster. For a solo issue the count label + card-in-card just
                repeat the header (code, phone, message), so we drop the label
                and flatten the single ticket (see `solo` in TicketItem). */}
            {issue.tickets.length > 1 && (
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                {issue.tickets.length} constituent tickets
              </p>
            )}
            {/* Cap tall clusters (e.g. the 43-report water issue) so the
                detail scrolls within itself instead of pushing the rest of
                the queue far down the page. Short lists stay unscrolled. */}
            <ul
              className={
                "flex flex-col gap-2 " +
                (issue.tickets.length > 6
                  ? "max-h-96 overflow-y-auto pr-1"
                  : "")
              }
            >
              {issue.tickets.map((t) => (
                <TicketItem
                  key={t.id}
                  ticket={t}
                  canSplit={issue.tickets.length > 1}
                  solo={issue.tickets.length === 1}
                />
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill({ tone, label }: { tone: string; label: string }) {
  const t = TONE[tone] ?? TONE.received;
  return (
    <span
      className={
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium " +
        t.tint +
        " " +
        t.ink
      }
    >
      {label}
    </span>
  );
}

// Small inline spinner for in-flight server actions (status change, reply send).
function Spinner() {
  return (
    <svg className="animate-spin" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M8 1.5a6.5 6.5 0 1 0 6.5 6.5" strokeLinecap="round" />
    </svg>
  );
}

function StatusControls({ issue }: { issue: IssueWithTickets }) {
  const [pending, start] = useTransition();
  const [choosingReason, setChoosingReason] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function apply(status: string, reason?: string) {
    setError(null);
    setBusy(status);
    start(async () => {
      const res = await setIssueStatus(issue.id, status, reason ?? null);
      if (!res.ok) setError(res.error ?? "Failed");
      else setChoosingReason(false);
      setBusy(null);
    });
  }

  return (
    <div>
      {/* Primary action of the whole panel — announced with an eyebrow so the
          status row reads as the main control, not a floating set of buttons. */}
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        Status
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUSES.map((s) => {
          const active = issue.status === s;
          const label = statusLabel(s);
          return (
            <button
              key={s}
              disabled={pending}
              onClick={() => {
                if (s === "closed_no_action") setChoosingReason((v) => !v);
                else apply(s);
              }}
              className={
                "min-h-[36px] cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50 " +
                (active
                  ? "bg-teal text-[color:var(--background)]"
                  : "border border-border bg-surface text-foreground hover:bg-teal-tint")
              }
            >
              <span className="inline-flex items-center gap-1.5">
                {busy === s && <Spinner />}
                {label.en}
              </span>
            </button>
          );
        })}
      </div>

      {choosingReason && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-background p-2">
          <span className="text-xs text-muted">Close reason:</span>
          {CLOSE_REASONS.map((r) => (
            <button
              key={r.key}
              disabled={pending}
              onClick={() => apply("closed_no_action", r.key)}
              className="min-h-[36px] cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-xs transition-colors hover:bg-gold-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
            >
              {r.en}
            </button>
          ))}
        </div>
      )}

      {issue.status === "closed_no_action" && issue.closeReason && !choosingReason && (
        <p className="mt-1.5 text-xs text-muted">
          Reason: {closeReasonLabel(issue.closeReason)}
        </p>
      )}
      {error && <p className="mt-1.5 text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}

// Staff assign / correct the locality by typing part of the village name (Tamil
// or English) and tapping a match. Backed by the constituency gazetteer — the
// same list the bot auto-matches against, so staff and bot speak one vocabulary.
// 130 localities is far too many for a button row, hence a type-to-filter select.
function LocalityControl({ issueId, current }: { issueId: string; current: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = wardLabel(current);
  const results = q.trim() ? filterLocalities(q, 8) : [];

  function assign(id: string) {
    start(async () => {
      await setIssueLocality(issueId, id);
      setOpen(false);
      setQ("");
    });
  }

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={pending}
        className="inline-flex min-h-[32px] cursor-pointer items-center rounded text-xs font-medium text-teal transition-colors hover:text-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
      >
        {open ? "Cancel" : current ? `Locality: ${cur.en} — change…` : "Set locality…"}
      </button>
      {open && (
        <div className="mt-1.5 rounded-lg bg-background p-2">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type a village name (Tamil or English)…"
            className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground outline-none focus:border-teal"
          />
          {q.trim() && (
            <ul className="mt-1.5 flex max-h-56 flex-col gap-1 overflow-y-auto">
              {results.map((l) => (
                <li key={l.id}>
                  <button
                    disabled={pending}
                    onClick={() => assign(l.id)}
                    className="min-h-[36px] w-full cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-left text-sm transition-colors hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
                  >
                    {l.ta} <span className="text-muted">· {l.en}</span>
                  </button>
                </li>
              ))}
              {results.length === 0 && (
                <li className="px-1 py-1 text-xs text-muted">No matching locality.</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function MergeControl({ issueId }: { issueId: string }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [candidates, setCandidates] = useState<
    { id: string; summary: string; reportCount: number }[] | null
  >(null);

  function toggle() {
    if (!open && candidates === null) {
      start(async () => {
        const rows = await mergeCandidates(issueId);
        setCandidates(
          rows.map((r) => ({ id: r.id, summary: r.summary, reportCount: r.reportCount })),
        );
      });
    }
    setOpen((v) => !v);
  }

  function merge(targetId: string) {
    start(async () => {
      // This issue folds INTO the target (target is primary).
      await mergeIssues(targetId, issueId);
    });
  }

  return (
    <div className="mt-1.5">
      <button
        onClick={toggle}
        disabled={pending}
        className="inline-flex min-h-[32px] cursor-pointer items-center rounded text-xs font-medium text-teal transition-colors hover:text-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
      >
        {open ? "Cancel merge" : "Merge into another issue…"}
      </button>
      {open && (
        <div className="mt-1.5 rounded-lg bg-background p-2">
          {candidates === null ? (
            <p className="text-xs text-muted">Loading…</p>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-muted">
              No other issue in this category to merge into.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {candidates.map((c) => (
                <li key={c.id}>
                  <button
                    disabled={pending}
                    onClick={() => merge(c.id)}
                    className="min-h-[36px] w-full cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-left text-xs transition-colors hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
                  >
                    <span className="text-muted">{c.reportCount} report{c.reportCount === 1 ? "" : "s"} · </span>
                    {c.summary}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[11px] text-muted">
            This issue&apos;s tickets move into the one you pick.
          </p>
        </div>
      )}
    </div>
  );
}

// The semantic-intake read (A1). When INTAKE_LLM was on and the model succeeded,
// each ticket carries a one-line bilingual summary + extracted facts (what /
// where / since-when / severity). On the keyword-fallback path both are null, so
// this whole panel disappears — the dashboard degrades to exactly what it showed
// before A1. Never sent to a citizen (staff triage aid only); the model's own
// output, so we render it plainly and let staff judge it against the raw message
// just above.
const FACT_LABELS: { key: keyof GrievanceFacts; label: string }[] = [
  { key: "what", label: "What" },
  { key: "where", label: "Where" },
  { key: "sinceWhen", label: "Since" },
  { key: "severity", label: "Severity" },
];

// Staffer copilot (Direction B): the AI cluster brief. Renders only inside an
// expanded multi-ticket issue and only when the copilot gate is on. A cached
// brief (from a prior generate) shows instantly; if the cluster has grown or
// shrunk since it was written, it's marked stale with a one-tap refresh. It
// never sends anything to a citizen — a triage aid sitting above the raw rows.
function ClusterBrief({ issue }: { issue: IssueWithTickets }) {
  const [brief, setBrief] = useState<string | null>(issue.clusterBrief ?? null);
  // The report count the shown brief was built at — starts from the cached value
  // so we can tell a fresh cache from a stale one without re-fetching.
  const [briefCount, setBriefCount] = useState<number | null>(
    issue.clusterBriefCount ?? null,
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const stale = brief != null && briefCount !== issue.reportCount;

  function run() {
    setError(null);
    startTransition(async () => {
      const res = await generateClusterBrief(issue.id);
      if (res.ok && res.brief) {
        setBrief(res.brief);
        setBriefCount(issue.reportCount);
      } else {
        setError(res.error ?? "Could not generate the brief.");
      }
    });
  }

  return (
    <div className="mt-4 rounded-lg border border-[color:var(--teal)]/25 bg-[var(--surface-2)] px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--teal)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
            <path d="M19 15l.7 1.8L21.5 17.5l-1.8.7L19 20l-.7-1.8L16.5 17.5l1.8-.7L19 15z" />
          </svg>
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
            Cluster brief
          </span>
        </div>
        {brief && !pending && (
          <button
            onClick={run}
            className="text-[11px] font-medium text-[color:var(--teal)] hover:underline"
          >
            {stale ? `Refresh · ${issue.reportCount} reports now` : "Regenerate"}
          </button>
        )}
      </div>

      {brief ? (
        <>
          <p className="whitespace-pre-line font-tamil text-sm leading-snug text-foreground">
            {brief}
          </p>
          {stale && (
            <p className="mt-1 text-[11px] text-muted">
              Written when this cluster had {briefCount} report
              {briefCount === 1 ? "" : "s"}.
            </p>
          )}
        </>
      ) : (
        <div>
          <p className="mb-2 text-xs leading-snug text-muted">
            Summarise all {issue.reportCount} reports into one short brief.
          </p>
          <button
            onClick={run}
            disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--teal)] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--background)] disabled:opacity-60"
          >
            {pending && (
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {pending ? "Summarising…" : "Generate cluster brief"}
          </button>
        </div>
      )}

      {error && <p className="mt-1.5 text-[11px] text-[color:var(--danger)]">{error}</p>}
    </div>
  );
}

function AiRead({
  summary,
  facts,
}: {
  summary: string | null;
  facts: GrievanceFacts | null;
}) {
  const shownFacts = facts
    ? FACT_LABELS.filter((f) => {
        const v = facts[f.key];
        return typeof v === "string" && v.trim().length > 0;
      })
    : [];
  if (!summary && shownFacts.length === 0) return null;

  return (
    <div className="mt-2 rounded-lg border border-border bg-[var(--surface-2)] px-3 py-2">
      <div className="mb-1 flex items-center gap-1.5">
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--teal)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
          <path d="M19 15l.7 1.8L21.5 17.5l-1.8.7L19 20l-.7-1.8L16.5 17.5l1.8-.7L19 15z" />
        </svg>
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
          AI read
        </span>
      </div>
      {summary && (
        <p className="text-sm leading-snug text-foreground">{summary}</p>
      )}
      {shownFacts.length > 0 && (
        <dl className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1">
          {shownFacts.map((f) => (
            <div key={f.key} className="flex gap-1.5 text-xs">
              <dt className="shrink-0 font-medium uppercase tracking-[0.06em] text-muted">
                {f.label}
              </dt>
              <dd className="min-w-0 text-foreground">{facts![f.key]}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// Photos a citizen sent with (or after) the report. Only real http(s) URLs
// render as thumbnails; stub://, meta://, and seed:// are placeholders (no file
// yet, same as the audio placeholder) shown as a muted count. Thumbnails open
// the full image in a new tab. Plain <img> is intentional — these are
// arbitrary Supabase Storage URLs, not build-time assets.
function PhotoStrip({ attachments }: { attachments: TicketRow["attachments"] }) {
  const photos = attachments.filter((a) => a.kind === "image");
  if (photos.length === 0) return null;

  const viewable = photos.filter((p) => p.storageUrl.startsWith("http"));
  const placeholders = photos.length - viewable.length;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {viewable.map((p) => (
        <a
          key={p.id}
          href={p.storageUrl}
          target="_blank"
          rel="noreferrer"
          title={p.caption ?? "Citizen photo"}
          className="block h-16 w-16 overflow-hidden rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.storageUrl}
            alt={p.caption ?? "Citizen photo"}
            className="h-full w-full object-cover"
          />
        </a>
      ))}
      {placeholders > 0 && (
        <span className="inline-flex h-16 items-center rounded-md border border-dashed border-border px-2 text-[11px] text-muted">
          🖼 {placeholders} photo{placeholders === 1 ? "" : "s"} (placeholder — no file yet)
        </span>
      )}
    </div>
  );
}

function TicketItem({
  ticket,
  canSplit,
  solo = false,
}: {
  ticket: TicketRow;
  canSplit: boolean;
  // The only ticket in its issue: the card header already shows the code and
  // phone, so we flatten the nested card and hide those repeats.
  solo?: boolean;
}) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(ticket.transcript ?? ticket.rawText ?? "");
  const [error, setError] = useState<string | null>(null);
  // Only real http(s) URLs are playable. seed:// (seed data), stub:// (offline
  // intake), and meta:// (pre-Storage live) are placeholders — no file yet.
  const audioPlayable = ticket.audioUrl?.startsWith("http") ?? false;

  function save() {
    setError(null);
    start(async () => {
      const res = await correctTranscript(ticket.id, draft);
      if (!res.ok) setError(res.error ?? "Failed");
      else setEditing(false);
    });
  }

  function split() {
    start(async () => {
      await splitTicket(ticket.id);
    });
  }

  // Flatten to a borderless block when solo (the header is the card), but keep
  // the bordered/tinted treatment whenever the ticket needs review — that state
  // must stay visually distinct even for a single-ticket issue.
  const framed = !solo || ticket.needsReview;
  // The meta row carries per-ticket signals (review/edited/confidence) plus the
  // code + phone. When solo, the card header already shows the code (≥md) and
  // phone (≥sm), so the row surfaces them only at the narrower widths where the
  // header hides them — never lost on a phone, never doubled on desktop.
  const received = formatReceivedIST(ticket.createdAt);

  return (
    <li
      className={
        framed
          ? "rounded-lg border px-3 py-2 " +
            (ticket.needsReview
              ? "border-gold bg-gold-tint/50"
              : "border-border bg-background")
          : ""
      }
    >
      <div className="flex items-center gap-2">
        {solo ? (
          // Header shows the code only ≥md; surface it here below that.
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-foreground md:hidden">
            {ticket.referenceCode}
          </span>
        ) : (
          <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-foreground">
            {ticket.referenceCode}
          </span>
        )}
        {/* Exact received date + time (IST) — the "when did this come in"
            detail, shown for every query, solo or in a cluster. */}
        <span className="text-[11px] text-muted">Received {received}</span>
        {ticket.needsReview && (
          <span className="rounded-full bg-gold-dark px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[color:var(--background)]">
            Needs review
          </span>
        )}
        {ticket.transcriptEdited && (
          <span className="text-[10px] uppercase text-muted">edited</span>
        )}
        {typeof ticket.asrConfidence === "number" && (
          <span className="text-[11px] text-muted">
            {Math.round(ticket.asrConfidence * 100)}% conf
          </span>
        )}
        {solo
          ? // Header shows the phone only ≥sm; surface it here below that.
            ticket.phoneE164 && (
              <span className="ml-auto text-[11px] text-muted sm:hidden">
                {ticket.phoneE164}
              </span>
            )
          : (
              <span className="ml-auto text-[11px] text-muted">
                {ticket.phoneE164 ?? ""}
              </span>
            )}
      </div>

      {editing ? (
        <div className="mt-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-foreground outline-none focus:border-teal"
          />
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="mt-1 flex gap-2">
            <button
              onClick={save}
              disabled={pending}
              className="min-h-[36px] cursor-pointer rounded-md bg-teal px-3 py-1 text-xs font-medium text-[color:var(--background)] transition-colors hover:bg-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
            >
              Save
            </button>
            <button
              onClick={() => {
                setEditing(false);
                setDraft(ticket.transcript ?? ticket.rawText ?? "");
              }}
              className="min-h-[36px] cursor-pointer rounded-md px-2 py-1 text-xs text-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-sm text-foreground">
          {ticket.transcript || ticket.rawText || (
            <span className="text-muted">(no message text)</span>
          )}
        </p>
      )}

      <AiRead summary={ticket.aiSummary} facts={ticket.aiFacts} />

      <PhotoStrip attachments={ticket.attachments} />

      <div className="mt-2 flex items-center gap-3">
        {ticket.audioUrl ? (
          audioPlayable ? (
            <audio controls src={ticket.audioUrl} className="h-7" />
          ) : (
            <span title={ticket.audioUrl} className="text-[11px] text-muted">
              ▶ audio (placeholder — no file yet)
            </span>
          )
        ) : null}

        {!editing && (
          <button
            onClick={() => setEditing(true)}
            className="inline-flex min-h-[32px] cursor-pointer items-center rounded text-xs text-teal transition-colors hover:text-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
          >
            Correct transcript
          </button>
        )}
        {canSplit && (
          <button
            onClick={split}
            disabled={pending}
            // Destructive safety-net (a bad merge's undo) — pushed to the far
            // right so it sits apart from the routine "Correct transcript", not
            // inline at equal weight where it's easy to hit by mistake.
            className="ml-auto inline-flex min-h-[32px] cursor-pointer items-center rounded text-xs text-[var(--danger)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
          >
            Split out
          </button>
        )}
      </div>

      <CannedReplies ticketId={ticket.id} />
    </li>
  );
}

// One-tap canned replies to this ticket's citizen. Fixed Tamil messages, no
// typing — staff pick one and it's sent + logged. A short confirmation or error
// (e.g. Meta's 24h reply window closed) shows inline after sending.
function CannedReplies({ ticketId }: { ticketId: string }) {
  const [pending, start] = useTransition();
  const [sending, setSending] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function send(key: string, label: string) {
    setError(null);
    setSent(null);
    setSending(label);
    start(async () => {
      const res = await sendCannedReply(ticketId, key);
      if (res.ok) setSent(label);
      else setError(res.error ?? "Failed to send");
      setSending(null);
    });
  }

  return (
    <div className="mt-2 border-t border-border pt-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] uppercase tracking-wide text-muted">Reply:</span>
        {CANNED_REPLIES.map((r) => (
          <button
            key={r.key}
            disabled={pending}
            onClick={() => send(r.key, r.label)}
            className="min-h-[32px] cursor-pointer rounded-md border border-border bg-surface px-2 py-1 text-xs text-foreground transition-colors hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal disabled:opacity-50"
          >
            <span className="inline-flex items-center gap-1.5">
              {sending === r.label && <Spinner />}
              {r.label}
            </span>
          </button>
        ))}
      </div>
      {sending && <p className="mt-1 text-[11px] text-muted">Sending: {sending}…</p>}
      {sent && (
        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-teal-dark">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3.5 8.5 6.5 11.5 12.5 5" />
          </svg>
          Sent: {sent}
        </p>
      )}
      {error && <p className="mt-1 text-[11px] text-[var(--danger)]">{error}</p>}
    </div>
  );
}
