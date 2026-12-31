import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "../../src/db.js";
import {
  MemoryRateLimiter,
  PostgresRateLimiter,
  type Bucket,
  type RateLimiter,
} from "../../src/rateLimit.js";
import { testDb } from "../helpers/testDb.js";

const MINUTE = 60_000;

async function hitTimes(limiter: RateLimiter, times: number, bucket: Bucket, ip: string) {
  let last = await limiter.hit(bucket, ip);
  for (let i = 1; i < times; i++) last = await limiter.hit(bucket, ip);
  return last;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => Promise<RateLimiter>]>([
  ["MemoryRateLimiter", async () => new MemoryRateLimiter()],
  ["PostgresRateLimiter", async () => new PostgresRateLimiter(await testDb())],
])("%s", (_name, createLimiter) => {
  let limiter: RateLimiter;
  beforeEach(async () => {
    limiter = await createLimiter();
  });

  it.each([
    ["upload", 60],
    ["cv", 30],
    ["feedback", 300],
    ["login", 10],
  ] as const)("limits %s to %i per hour", async (bucket, limit) => {
    expect((await hitTimes(limiter, limit, bucket, "1.1.1.1")).allowed).toBe(true);
    expect((await limiter.hit(bucket, "1.1.1.1")).allowed).toBe(false);
  });

  // One address must not be able to use up the free quota that everybody shares.
  it("limits AI calls from one address to 80 a day", async () => {
    expect((await hitTimes(limiter, 80, "ai", "1.1.1.1")).allowed).toBe(true);
    vi.advanceTimersByTime(60 * MINUTE);
    expect(await limiter.hit("ai", "1.1.1.1")).toEqual({
      allowed: false,
      retryAfterSeconds: 23 * 3_600,
    });

    vi.advanceTimersByTime(23 * 60 * MINUTE);
    expect((await limiter.hit("ai", "1.1.1.1")).allowed).toBe(true);
  });

  it("counts each IP separately", async () => {
    await hitTimes(limiter, 61, "upload", "1.1.1.1");
    expect((await limiter.hit("upload", "2.2.2.2")).allowed).toBe(true);
  });

  it("counts uploads and AI calls separately", async () => {
    await hitTimes(limiter, 61, "upload", "1.1.1.1");
    expect((await limiter.hit("ai", "1.1.1.1")).allowed).toBe(true);
  });

  it("says how many seconds are left", async () => {
    await hitTimes(limiter, 60, "upload", "1.1.1.1");
    vi.advanceTimersByTime(10 * MINUTE);

    expect(await limiter.hit("upload", "1.1.1.1")).toEqual({
      allowed: false,
      retryAfterSeconds: 3_000,
    });
  });

  it("allows uploads again one hour after the first one, even if the user kept trying", async () => {
    await hitTimes(limiter, 60, "upload", "1.1.1.1");
    vi.advanceTimersByTime(59 * MINUTE);
    expect((await limiter.hit("upload", "1.1.1.1")).allowed).toBe(false);
    vi.advanceTimersByTime(1 * MINUTE);

    expect((await limiter.hit("upload", "1.1.1.1")).allowed).toBe(true);
  });
});

describe("PostgresRateLimiter storage", () => {
  // A session id in this table would open the session to whoever can read it.
  it("keeps one row per bucket and visitor, without saying who", async () => {
    vi.setSystemTime(new Date("2031-03-05T10:00:00Z"));
    const db = await testDb();
    const limiter = new PostgresRateLimiter(db);
    await limiter.hit("upload", "1.1.1.1");
    await limiter.hit("upload", "1.1.1.1");
    await limiter.hit("cv", "secret-session-id");

    const rows = await db.query<{ key: string; count: number; expires_at: Date }>(
      "select key, count, expires_at from app.rate_limits order by count desc",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      key: expect.stringMatching(/^limit:upload:[0-9a-f]{64}$/),
      count: 2,
      expires_at: new Date("2031-03-05T11:00:00Z"),
    });
    expect(JSON.stringify(rows)).not.toContain("secret-session-id");
    expect(JSON.stringify(rows)).not.toContain("1.1.1.1");
  });

  it("reports STORAGE_UNAVAILABLE when the database fails", async () => {
    const down = createDb(async () => {
      throw new Error("connection refused");
    });

    await expect(new PostgresRateLimiter(down).hit("upload", "1.1.1.1")).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });
});
