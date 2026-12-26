import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderName } from "../../src/ai/types.js";
import {
  MemoryRateLimiter,
  RedisRateLimiter,
  takeDailyQuota,
  type RateLimiter,
} from "../../src/rateLimit.js";

const MINUTE = 60_000;

// A small stand-in for Redis counters. Commands run together when exec() is called.
function fakeRedis() {
  const counters = new Map<string, { count: number; expiresAt: number }>();

  function read(key: string) {
    const counter = counters.get(key);
    return counter && Date.now() < counter.expiresAt ? counter : undefined;
  }

  const commands = {
    incr(key: string): number {
      const counter = read(key) ?? { count: 0, expiresAt: Infinity };
      counter.count += 1;
      counters.set(key, counter);
      return counter.count;
    },
    // NX sets the expiry only if the key does not have one yet.
    expire(key: string, seconds: number, _option: "NX"): number {
      const counter = read(key);
      if (!counter || counter.expiresAt !== Infinity) return 0;
      counter.expiresAt = Date.now() + seconds * 1_000;
      return 1;
    },
    ttl(key: string): number {
      const counter = read(key);
      return counter ? Math.round((counter.expiresAt - Date.now()) / 1_000) : -2;
    },
  };

  const exec = vi.fn(async (queue: (() => number)[]) => queue.map((command) => command()));

  function multi() {
    const queue: (() => number)[] = [];
    const transaction = {
      incr(key: string) {
        queue.push(() => commands.incr(key));
        return transaction;
      },
      expire(key: string, seconds: number, option: "NX") {
        queue.push(() => commands.expire(key, seconds, option));
        return transaction;
      },
      ttl(key: string) {
        queue.push(() => commands.ttl(key));
        return transaction;
      },
      exec: () => exec(queue),
    };
    return transaction;
  }

  return { multi, exec, counters };
}

async function hitTimes(limiter: RateLimiter, times: number, bucket: "upload" | "ai", ip: string) {
  let last = await limiter.hit(bucket, ip);
  for (let i = 1; i < times; i++) last = await limiter.hit(bucket, ip);
  return last;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => RateLimiter]>([
  ["MemoryRateLimiter", () => new MemoryRateLimiter()],
  ["RedisRateLimiter", () => new RedisRateLimiter(fakeRedis())],
])("%s", (_name, createLimiter) => {
  let limiter: RateLimiter;
  beforeEach(() => {
    limiter = createLimiter();
  });

  it.each([
    ["upload", 10],
    ["ai", 40],
  ] as const)("limits %s to %i per hour", async (bucket, limit) => {
    expect((await hitTimes(limiter, limit, bucket, "1.1.1.1")).allowed).toBe(true);
    expect((await limiter.hit(bucket, "1.1.1.1")).allowed).toBe(false);
  });

  it("counts each IP separately", async () => {
    await hitTimes(limiter, 11, "upload", "1.1.1.1");
    expect((await limiter.hit("upload", "2.2.2.2")).allowed).toBe(true);
  });

  it("counts uploads and AI calls separately", async () => {
    await hitTimes(limiter, 11, "upload", "1.1.1.1");
    expect((await limiter.hit("ai", "1.1.1.1")).allowed).toBe(true);
  });

  it("says how many seconds are left", async () => {
    await hitTimes(limiter, 10, "upload", "1.1.1.1");
    vi.advanceTimersByTime(10 * MINUTE);

    expect(await limiter.hit("upload", "1.1.1.1")).toEqual({
      allowed: false,
      retryAfterSeconds: 3_000,
    });
  });

  it("allows uploads again one hour after the first one, even if the user kept trying", async () => {
    await hitTimes(limiter, 10, "upload", "1.1.1.1");
    vi.advanceTimersByTime(59 * MINUTE);
    expect((await limiter.hit("upload", "1.1.1.1")).allowed).toBe(false);
    vi.advanceTimersByTime(1 * MINUTE);

    expect((await limiter.hit("upload", "1.1.1.1")).allowed).toBe(true);
  });
});

describe("RedisRateLimiter storage", () => {
  it("uses one key per bucket and IP", async () => {
    const redis = fakeRedis();
    await new RedisRateLimiter(redis).hit("upload", "1.1.1.1");
    expect([...redis.counters.keys()]).toEqual(["limit:upload:1.1.1.1"]);
  });

  it("reports STORAGE_UNAVAILABLE when Redis fails", async () => {
    const redis = fakeRedis();
    redis.exec.mockRejectedValue(new Error("connection refused"));

    await expect(new RedisRateLimiter(redis).hit("upload", "1.1.1.1")).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });
});

describe("takeDailyQuota", () => {
  async function takeAll(limiter: RateLimiter, provider: ProviderName) {
    let taken = 0;
    while (await takeDailyQuota(limiter, provider)) taken++;
    return taken;
  }

  it("allows 100 requests a day to Cloudflare, for all visitors together", async () => {
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));

    expect(await takeAll(new MemoryRateLimiter(), "cloudflare")).toBe(100);
  });

  it("starts a new day for Cloudflare at midnight UTC", async () => {
    const limiter = new MemoryRateLimiter();
    vi.setSystemTime(new Date("2026-12-26T23:59:00Z"));
    await takeAll(limiter, "cloudflare");

    vi.setSystemTime(new Date("2026-12-27T00:00:00Z"));

    expect(await takeDailyQuota(limiter, "cloudflare")).toBe(true);
  });

  it("starts a new day for Gemini at midnight in California", async () => {
    const limiter = new MemoryRateLimiter();
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    await takeAll(limiter, "gemini");

    vi.setSystemTime(new Date("2026-12-27T07:59:00Z")); // 23:59 there
    expect(await takeDailyQuota(limiter, "gemini")).toBe(false);

    vi.setSystemTime(new Date("2026-12-27T08:00:00Z"));
    expect(await takeDailyQuota(limiter, "gemini")).toBe(true);
  });
});

describe("takeDailyQuota: the size and length of a day", () => {
  it("allows 500 requests a day to Gemini", async () => {
    const limiter = new MemoryRateLimiter();
    let taken = 0;
    while (await takeDailyQuota(limiter, "gemini")) taken++;

    expect(taken).toBe(500);
  });

  it("keeps the count in Redis until the day is over", async () => {
    const limiter = new RedisRateLimiter(fakeRedis());
    vi.setSystemTime(new Date("2026-12-26T00:00:00Z"));
    while (await takeDailyQuota(limiter, "cloudflare"));

    vi.setSystemTime(new Date("2026-12-26T23:59:00Z"));

    expect(await takeDailyQuota(limiter, "cloudflare")).toBe(false);
  });
});
