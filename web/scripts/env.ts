// Shared env loader for CLI scripts. Next.js loads .env.local automatically,
// but tsx does not, so scripts must load it explicitly. Import this FIRST,
// before any module that reads process.env (e.g. ../src/db).
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });
