// Creates the tables and the cleanup job: `npm run db:migrate`. Safe to run again.
// DATABASE_URL comes from .env.admin at the root of the project, which git ignores.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { connectionOptions } from "../src/db.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL in .env.admin.");
  process.exit(1);
}

const sql = postgres(url, { ...connectionOptions(url), max: 1, onnotice: () => {} });
try {
  for (const file of ["001_schema.sql", "002_cron.sql"]) {
    await sql.unsafe(await readFile(new URL(`../db/${file}`, import.meta.url), "utf8"));
    console.log(`Done: ${file}`);
  }
} finally {
  await sql.end();
}
