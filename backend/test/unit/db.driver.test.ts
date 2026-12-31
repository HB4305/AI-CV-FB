// The driver that runs on Vercel, against a real Postgres. CI starts one and sets
// TEST_DATABASE_URL. Without it these tests are skipped: PGlite covers the SQL itself.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { beforeAll, describe, expect, it } from "vitest";
import { connectDb } from "../../src/db.js";
import { SCHEMA } from "../helpers/testDb.js";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("connectDb with a real Postgres", () => {
  beforeAll(async () => {
    const sql = postgres(url!, { max: 1, onnotice: () => {} });
    await sql.unsafe(await readFile(SCHEMA, "utf8"));
    await sql.end();
  });

  it("sends JSON and dates as the SQL expects them", async () => {
    const db = connectDb(url!);
    const when = new Date("2031-03-05T10:00:00.000Z");

    const rows = await db.query(
      "select $1::text::jsonb as data, $2::timestamptz as at, $3::int as n",
      [JSON.stringify({ words: ["xin chào"] }), when.toISOString(), 7],
    );

    expect(rows).toEqual([{ data: { words: ["xin chào"] }, at: when, n: 7 }]);
  });
});
