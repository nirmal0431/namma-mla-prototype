// Hermetic Postgres for integration tests.
//
// PGlite runs a real Postgres (WASM, in-process, in-memory) — no Docker, no
// external service, and CRUCIALLY never the shared live Supabase. Each call to
// makeTestDb() is a brand-new empty database with the repo's own migrations
// applied, so tests are fully isolated from each other and from prod.
//
// The real app's `db` is hardwired to postgres-js (@/db). Integration tests
// `vi.mock("@/db")` to hand the code-under-test one of these PGlite-backed
// drizzle instances instead — same drizzle API, same schema, same SQL.

import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";

export type TestDb = ReturnType<typeof drizzle<typeof schema>>;

export interface TestDbHandle {
  db: TestDb;
  pg: PGlite;
  /** Close the in-memory database and free its memory. Call in afterEach. */
  close: () => Promise<void>;
}

// Migrations live in web/drizzle; vitest runs with cwd = web, so resolve there.
const MIGRATIONS_FOLDER = path.resolve(process.cwd(), "drizzle");

export async function makeTestDb(): Promise<TestDbHandle> {
  const pg = new PGlite(); // in-memory
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return {
    db,
    pg,
    close: () => pg.close(),
  };
}
