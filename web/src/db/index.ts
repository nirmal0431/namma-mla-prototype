// Database client. Uses postgres.js over the Supabase connection string.
// DATABASE_URL is set in .env.local (never committed). See .env.example.

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy web/.env.example to web/.env.local and paste your Supabase connection string.",
  );
}

// Single shared client. For scripts (seed/reset) we want a small pool that
// closes cleanly; prepare:false keeps it compatible with Supabase's pooler.
const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });
export { client };
