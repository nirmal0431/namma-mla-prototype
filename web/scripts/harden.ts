// Enable Row Level Security on every app table.
//
// Why: Supabase can auto-expose `public` tables through its REST (Data) API to
// the anon/authenticated roles. Our app never uses that API — it connects via
// Drizzle over the Postgres pooler as the `postgres` role, which bypasses RLS —
// so enabling RLS with NO policies is deny-by-default for the Data API while
// leaving our app fully working. Defense in depth for the phone numbers in
// `citizens`, even though the prototype data is fake.
//
// Run with: npm run harden   (after db:push, before or after seed)

import "./env";
import { db, client } from "@/db";
import { sql } from "drizzle-orm";

const TABLES = [
  "citizens",
  "issues",
  "tickets",
  "status_events",
  "outbound_messages",
  "counters",
] as const;

async function main() {
  console.log("Enabling Row Level Security (deny-by-default) on all tables...");
  for (const t of TABLES) {
    // Plain ENABLE (not FORCE): the anon/authenticated Data API roles are
    // denied (no policies = zero rows), while the table owner our app connects
    // as stays exempt, so Drizzle keeps full read/write.
    await db.execute(
      sql.raw(`ALTER TABLE public."${t}" ENABLE ROW LEVEL SECURITY;`),
    );
    console.log(`  RLS on: ${t}`);
  }
  console.log(
    "Done. No policies created, so anon/authenticated get zero rows via the Data API.",
  );
  await client.end();
}

main().catch(async (err) => {
  console.error("Harden failed:", err);
  await client.end();
  process.exit(1);
});
