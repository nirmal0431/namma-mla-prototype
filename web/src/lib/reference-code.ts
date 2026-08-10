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
