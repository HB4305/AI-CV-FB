import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectionOptions, createDb } from "../../src/db.js";
import { SCHEMA, TABLES, testDb } from "../helpers/testDb.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("the schema", () => {
  it("can be run again on a database that has it already", async () => {
    const postgres = new PGlite();
    const schema = await readFile(SCHEMA, "utf8");
    await postgres.exec(schema);
    await expect(postgres.exec(schema)).resolves.toBeDefined();
  });

  it("keeps every table out of the public schema, with row level security on", async () => {
    const db = await testDb();

    const rows = await db.query<{ schema: string; name: string; secured: boolean }>(
      `select n.nspname as schema, c.relname as name, c.relrowsecurity as secured
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind = 'r' and n.nspname in ('app', 'public')
        order by c.relname`,
    );

    expect(rows).toEqual(TABLES.map((name) => ({ schema: "app", name, secured: true })));
  });
});

describe("createDb", () => {
  it("passes the values along and returns the rows", async () => {
    const db = await testDb();

    const rows = await db.query("select $1::text::jsonb as data, $2::int + 1 as next", [
      JSON.stringify({ words: ["xin chào"] }),
      41,
    ]);

    expect(rows).toEqual([{ data: { words: ["xin chào"] }, next: 42 }]);
  });

  it("drops the database's own error, which can quote the CV or an IP address", async () => {
    const db = createDb(async () => {
      throw new Error('duplicate key "Alex Example CV"');
    });

    const error = await db.query("select 1").catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect((error as Error).cause).toBeUndefined();
    expect(String((error as Error).stack)).not.toContain("Alex Example");
  });

  it("gives up after 3 seconds, so a user never waits long for a broken database", async () => {
    vi.useFakeTimers();
    const db = createDb(() => new Promise(() => {}));

    const result = expect(db.query("select 1")).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
    await vi.advanceTimersByTimeAsync(3_000);

    await result;
  });
});

// Without TLS, the text of a CV would cross the internet as it is.
describe("connectionOptions", () => {
  it("encrypts every connection that leaves the machine", () => {
    const url = "postgres://user:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";

    expect(connectionOptions(url)).toMatchObject({ ssl: "require", prepare: false });
    expect(connectionOptions(url + "?sslmode=disable")).toMatchObject({ ssl: "require" });
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])("does without it for a database on %s", (host) => {
    expect(connectionOptions(`postgres://postgres:postgres@${host}:5432/postgres`).ssl).toBe(false);
  });

  // Behind Supabase's transaction pooler, a query sent before the previous one has answered can
  // stay unanswered for good, and its connection is then stuck.
  it("sends one query at a time on each connection", () => {
    const url = "postgres://user:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";

    expect(connectionOptions(url)).toMatchObject({ max_pipeline: 1 });
  });
});
