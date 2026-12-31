// A real Postgres in this process (PGlite), with the app's schema. No server and no Docker.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createDb, type Db } from "../../src/db.js";

export const SCHEMA = new URL("../../db/001_schema.sql", import.meta.url);

export const TABLES = [
  "admin_sessions",
  "admins",
  "conversations",
  "neurons",
  "prompts",
  "rate_limits",
  "sessions",
  "tallies",
];

let shared: Promise<PGlite> | undefined;

async function start(): Promise<PGlite> {
  const postgres = new PGlite();
  await postgres.exec(await readFile(SCHEMA, "utf8"));
  return postgres;
}

// Starting Postgres takes a moment, so one is kept and emptied for every test.
export async function testDb(): Promise<Db> {
  const postgres = await (shared ??= start());
  await postgres.exec(`truncate ${TABLES.map((table) => `app.${table}`).join(", ")} restart identity cascade`);
  return createDb(async (text, params) => (await postgres.query(text, params)).rows);
}
