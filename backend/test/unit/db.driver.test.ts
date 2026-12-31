// The driver that runs on Vercel, against a real Postgres. CI starts one and sets
// TEST_DATABASE_URL. Without it these tests are skipped: PGlite covers the SQL itself.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { beforeAll, describe, expect, it } from "vitest";
import { PostgresAdminStore } from "../../src/admin/adminStore.js";
import { PostgresPromptStore } from "../../src/ai/promptStore.js";
import { historyIdOf, PostgresHistoryStore } from "../../src/history/historyStore.js";
import { PostgresCounter } from "../../src/dailyBudget.js";
import { connectDb } from "../../src/db.js";
import { PostgresRateLimiter } from "../../src/rateLimit.js";
import { PostgresStore } from "../../src/session/postgresStore.js";
import { PostgresTallyStore } from "../../src/stats.js";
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

  it("runs every store", async () => {
    const db = connectDb(url!);
    const store = new PostgresStore(db);
    const limiter = new PostgresRateLimiter(db);
    const counter = new PostgresCounter(db);
    const tallies = new PostgresTallyStore(db);
    const turn = { id: "t1", question: "Q", answer: "A", stopped: false };

    const id = await store.create("cv");
    expect(await store.update(id, (s) => ({ ...s, turns: [turn] }))).toBe(true);
    expect(await store.get(id)).toEqual({ cvText: "cv", reviews: {}, turns: [turn] });
    await store.delete(id);
    expect(await store.get(id)).toBeNull();

    const who = `visitor-${Date.now()}`; // a database that is used twice starts a new counter
    expect(await limiter.hit("upload", who)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    const before = await counter.add("neurons:2031-03-05", 0);
    expect(await counter.add("neurons:2031-03-05", 5)).toBe(before + 5);
    await tallies.increment(`stats:${who}`, "upload", 60);
    await tallies.increment(`stats:${who}`, "upload", 60);
    expect(await tallies.read(`stats:${who}`)).toEqual({ upload: 2 });

    const admins = new PostgresAdminStore(db);
    await admins.saveAccount({ username: who, passwordHash: "salt.hash", version: 1 });
    const token = await admins.createSession(who, 1);
    expect(await admins.getAccount(who)).toMatchObject({ passwordHash: "salt.hash", version: 1 });
    expect(await admins.getSession(token)).toEqual({ username: who, version: 1 });

    const prompts = new PostgresPromptStore(db);
    await prompts.save("Be brief.", who);
    expect(await prompts.current()).toBe("Be brief.");
    expect((await prompts.versions())[0]).toMatchObject({ body: "Be brief.", createdBy: who });

    const history = new PostgresHistoryStore(db);
    const conversation = historyIdOf(who);
    await history.save(conversation, { reviews: {}, turns: [turn], visitor: who });
    expect(await history.get(conversation)).toMatchObject({ reviews: {}, turns: [turn] });
    expect((await history.list(0)).groups).toContainEqual(
      expect.objectContaining({
        visitor: who,
        conversations: [expect.objectContaining({ id: conversation, questionCount: 1, firstQuestion: "Q" })],
      }),
    );
    await history.delete(conversation);
    expect(await history.get(conversation)).toBeNull();
  });
});
