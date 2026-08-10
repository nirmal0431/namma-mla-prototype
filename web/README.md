# Namma MLA — web app

Next.js (TypeScript) app for the prototype: WhatsApp webhook + staff dashboard,
one project. Postgres via Supabase, Drizzle ORM.

Naming is role-neutral on purpose ("office" / "representative", not "MLA"
hardcoded) so the same code can serve councillors and panchayat leaders later.
Categories and wards are data (`src/lib/reference.ts`), not enums.

## Setup

1. Create a Supabase project. Grab the Postgres connection string
   (Project Settings -> Database -> Connection string / URI).
2. Copy the env template and paste your values:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `DATABASE_URL` and `DASHBOARD_PASSCODE`. WhatsApp/Sarvam keys come in
   Phase 3.
3. Create the tables (applies `drizzle/` migrations, non-interactive):
   ```bash
   npm run db:migrate
   ```
   (`npm run db:push` also works but needs an interactive TTY to confirm.)
4. Enable Row Level Security (deny-by-default; blocks the anon Data API):
   ```bash
   npm run harden
   ```
5. Seed demo data (~60 tickets, 4 wards, 8 categories, one 42-ticket water cluster):
   ```bash
   npm run seed
   ```
6. Verify it landed:
   ```bash
   npm run verify
   ```
7. Run the app:
   ```bash
   npm run dev
   ```

## Demo commands

- `npm run reset` — clears all data for a fresh demo. Preserves the TN-####
  counter, so reference codes are never reused.
- `npm run seed` — repopulates demo data.
- `npm run db:studio` — browse the database in Drizzle Studio.

## Data model

Five entities (see `src/db/schema.ts`, mirrors PRD section 7):

- **Citizen** — one person, by phone.
- **Ticket** — one citizen report, own TN-#### code. Audio never deleted.
- **Issue** — deduplicated real-world problem. Status is authoritative and
  propagates to linked Tickets.
- **StatusEvent** — append-only log of Issue status changes.
- **OutboundMessage** — every message sent to a citizen, logged separately.

Plus **counters**, which backs TN-#### and survives a reset.

## Migrations

SQL migrations live in `drizzle/`. Regenerate after schema edits:
```bash
npx drizzle-kit generate --name <change>
```
