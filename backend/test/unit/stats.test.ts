import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MemoryTallyStore,
  RedisTallyStore,
  Stats,
  type TallyStore,
} from "../../src/stats.js";

// A small stand-in for Redis hashes.
function fakeRedis() {
  const hashes = new Map<string, Record<string, number>>();
  const expiries = new Map<string, number>();
  const exec = vi.fn(async (queue: (() => void)[]) => queue.map((command) => command()));
  const hgetall = vi.fn(async (key: string) => hashes.get(key) ?? null);

  function multi() {
    const queue: (() => void)[] = [];
    const transaction = {
      hincrby(key: string, field: string, amount: number) {
        queue.push(() => {
          const hash = hashes.get(key) ?? {};
          hashes.set(key, { ...hash, [field]: (hash[field] ?? 0) + amount });
        });
        return transaction;
      },
      expire(key: string, seconds: number, _option: "NX") {
        queue.push(() => {
          if (!expiries.has(key)) expiries.set(key, seconds);
        });
        return transaction;
      },
      exec: () => exec(queue),
    };
    return transaction;
  }
  return { multi, hgetall, exec, hashes, expiries };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T12:30:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each<[string, () => TallyStore]>([
  ["MemoryTallyStore", () => new MemoryTallyStore()],
  ["RedisTallyStore", () => new RedisTallyStore(fakeRedis())],
])("Stats with %s", (_name, createStore) => {
  let stats: Stats;
  beforeEach(() => {
    stats = new Stats(createStore());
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
  it("keeps a day for 90 days and an hour for 2", async () => {
    const redis = fakeRedis();
    new Stats(new RedisTallyStore(redis)).error("INTERNAL");

    expect([...redis.expiries]).toEqual([
      ["stats:2026-12-31", 90 * 86_400],
      ["problems:2026-12-31T12", 2 * 86_400],
    ]);
  });

  it("does not fail or wait when Redis cannot count, and keeps the work alive", async () => {
    const redis = fakeRedis();
    redis.exec.mockRejectedValue(new Error("connection refused: stats upload"));
    const kept: Promise<unknown>[] = [];
    const stats = new Stats(new RedisTallyStore(redis), (work) => void kept.push(work));

    expect(() => stats.count("upload")).not.toThrow();

    await expect(Promise.all(kept)).resolves.toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith({ code: "STATS_FAILED" });
  });

  it("reports STORAGE_UNAVAILABLE when Redis cannot be read", async () => {
    const redis = fakeRedis();
    redis.hgetall.mockRejectedValue(new Error("connection refused"));

    await expect(new Stats(new RedisTallyStore(redis)).problems()).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });
});
