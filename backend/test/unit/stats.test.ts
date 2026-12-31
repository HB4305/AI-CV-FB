import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "../../src/db.js";
import { MemoryTallyStore, PostgresTallyStore, Stats, type TallyStore } from "../../src/stats.js";
import { testDb } from "../helpers/testDb.js";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
  vi.setSystemTime(new Date("2026-12-31T12:30:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each<[string, () => Promise<TallyStore>]>([
  ["MemoryTallyStore", async () => new MemoryTallyStore()],
  ["PostgresTallyStore", async () => new PostgresTallyStore(await testDb())],
])("Stats with %s", (_name, createStore) => {
  let stats: Stats;
  beforeEach(async () => {
    stats = new Stats(await createStore());
  });

  it("adds up what happened on each day, newest day first", async () => {
    stats.count("upload");
    stats.count("upload");
    stats.error("NOT_PDF");
    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
    stats.count("question");

    expect(await stats.days(3)).toEqual([
      { date: "2027-01-01", question: 1 },
      { date: "2026-12-31", upload: 2, "error:NOT_PDF": 1 },
      { date: "2026-12-30" },
    ]);
  });

  it("sums up each day for the admin, without the mistakes of users", async () => {
    stats.count("upload");
    stats.count("question");
    stats.count("first_question");
    stats.count("feedback:review:yes");
    stats.count("feedback:answer:yes");
    stats.count("feedback:answer:no");
    stats.error("AI_UNAVAILABLE");
    stats.error("STORAGE_UNAVAILABLE");
    stats.error("NOT_PDF");
    stats.error("ADMIN_LOGIN_REQUIRED");
    const nothing = {
      upload: 0,
      review: 0,
      translation: 0,
      question: 0,
      asked: 0,
      helpful: 0,
      notHelpful: 0,
      serverErrors: 0,
    };

    expect(await stats.usage(2)).toEqual([
      {
        ...nothing,
        date: "2026-12-31",
        upload: 1,
        question: 1,
        asked: 1,
        helpful: 2,
        notHelpful: 1,
        serverErrors: 2,
      },
      { ...nothing, date: "2026-12-30" },
    ]);
  });

  it("reports a server error once it has happened 3 times", async () => {
    stats.error("AI_UNAVAILABLE");
    stats.error("AI_UNAVAILABLE");
    expect(await stats.problems()).toEqual([]);

    stats.error("STORAGE_UNAVAILABLE");

    expect(await stats.problems()).toEqual(["AI_UNAVAILABLE", "STORAGE_UNAVAILABLE"]);
  });

  it("never reports the mistakes of users", async () => {
    for (let i = 0; i < 9; i++) stats.error("NOT_PDF");

    expect(await stats.problems()).toEqual([]);
  });

  it("looks at this hour and the one before it", async () => {
    stats.error("INTERNAL");
    stats.error("INTERNAL");
    vi.setSystemTime(new Date("2026-12-31T13:59:00Z"));
    stats.error("INTERNAL");
    expect(await stats.problems()).toEqual(["INTERNAL"]);

    vi.setSystemTime(new Date("2026-12-31T14:00:00Z"));

    expect(await stats.problems()).toEqual([]);
  });
});

describe("Stats storage", () => {
  const down: Db = createDb(async () => {
    throw new Error("connection refused: stats upload");
  });

  it("keeps a day for 90 days and an hour for 2", async () => {
    const db = await testDb();
    new Stats(new PostgresTallyStore(db)).error("INTERNAL");

    expect(
      await db.query("select key, field, count, expires_at from app.tallies order by expires_at"),
    ).toEqual([
      {
        key: "problems:2026-12-31T12",
        field: "INTERNAL",
        count: 1,
        expires_at: new Date("2027-01-02T12:30:00Z"),
      },
      {
        key: "stats:2026-12-31",
        field: "error:INTERNAL",
        count: 1,
        expires_at: new Date("2027-03-31T12:30:00Z"),
      },
    ]);
  });

  it("does not fail or wait when the database cannot count, and keeps the work alive", async () => {
    const kept: Promise<unknown>[] = [];
    const stats = new Stats(new PostgresTallyStore(down), (work) => void kept.push(work));

    expect(() => stats.count("upload")).not.toThrow();

    await expect(Promise.all(kept)).resolves.toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith({ code: "STATS_FAILED" });
  });

  it("reports STORAGE_UNAVAILABLE when the database cannot be read", async () => {
    await expect(new Stats(new PostgresTallyStore(down)).problems()).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });
});
