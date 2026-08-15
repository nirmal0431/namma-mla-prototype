// Demo reset — clears all data so you can run the same demo twice in one day.
//
// IMPORTANT: this deletes tickets/issues/citizens/logs but DOES NOT touch the
// `counters` table. Reference codes (TN-####) keep advancing and are never
// reused, including after a reset. That is a deliberate PRD requirement.
//
// Run with: npm run reset

import "./env";
import { db, client } from "@/db";
import {
  outboundMessages,
  statusEvents,
  ticketAttachments,
  tickets,
  issues,
  citizens,
} from "@/db/schema";

async function main() {
  console.log("Resetting demo data (counter is preserved)...");

  // Delete in FK-safe order: children before parents.
  await db.delete(outboundMessages);
  await db.delete(statusEvents);
  await db.delete(ticketAttachments);
  await db.delete(tickets);
  await db.delete(issues);
  await db.delete(citizens);

  console.log("Done. All data cleared. Reference-code counter left intact.");
  await client.end();
}

main().catch(async (err) => {
  console.error("Reset failed:", err);
  await client.end();
  process.exit(1);
});
