// TN-#### reference code generation.
//
// The counter lives in the `counters` table so a demo reset can wipe all data
// without rewinding it. IDs are never reused, including after a reset. Format
// is "TN-" + at least 4 digits, quotable over a phone call.

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { counters } from "@/db/schema";

const COUNTER_NAME = "ticket_reference";
const START_AT = 2450; // first real code becomes TN-2451, matching the PRD example

// Atomically increment and return the next reference code. Safe under
// concurrency: the UPDATE ... RETURNING runs as one statement.
export async function nextReferenceCode(): Promise<string> {
  const rows = await db
    .insert(counters)
    .values({ name: COUNTER_NAME, value: START_AT + 1 })
    .onConflictDoUpdate({
      target: counters.name,
      set: { value: sql`${counters.value} + 1` },
    })
    .returning({ value: counters.value });

  const n = rows[0].value;
  return `TN-${String(n).padStart(4, "0")}`;
}

// Extract a TN-#### reference code from an inbound message so a citizen can
// check status by sending their ID back (Phase 4). Requires the "TN" marker so
// a grievance that merely mentions numbers is not mistaken for a status check.
// Tolerant of case, an optional space/dash separator, and surrounding text
// (e.g. the forwarded confirmation message). Returns the normalised code.
export function parseReferenceCode(input: string | null | undefined): string | null {
  const m = (input ?? "").match(/\bTN[\s-]?(\d{3,6})\b/i);
  if (!m) return null;
  return `TN-${m[1].padStart(4, "0")}`;
}
