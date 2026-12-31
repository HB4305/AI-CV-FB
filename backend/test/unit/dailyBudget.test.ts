import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MemoryCounter,
  NEURONS_A_DAY,
  RedisCounter,
  reserveNeurons,
  type Counter,
} from "../../src/dailyBudget.js";

// A small stand-in for Redis. Commands run together when exec() is called.
function fakeRedis() {
  const values = new Map<string, number>();
  const expiries = new Map<string, number>();
  const exec = vi.fn(async (queue: (() => number)[]) => queue.map((command) => command()));

  function multi() {
    const queue: (() => number)[] = [];
    const transaction = {
      incrby(key: string, amount: number) {
        queue.push(() => {
          if (!Number.isInteger(amount)) throw new Error("ERR value is not an integer");
          values.set(key, (values.get(key) ?? 0) + amount);
          return values.get(key)!;
        });
        return transaction;
      },
      expire(key: string, seconds: number, _option: "NX") {
        queue.push(() => {
          if (expiries.has(key)) return 0;
          expiries.set(key, seconds);
          return 1;
        });
        return transaction;
      },
      exec: () => exec(queue),
    };
    return transaction;
  }
  return { multi, exec, values, expiries };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => Counter]>([
  ["MemoryCounter", () => new MemoryCounter()],
  ["RedisCounter", () => new RedisCounter(fakeRedis())],
])("the neurons of the day, with %s", (_name, createCounter) => {
  let counter: Counter;
  beforeEach(() => {
    counter = createCounter();
  });

  it("are 10,000, for all visitors together", async () => {
    expect(NEURONS_A_DAY).toBe(10_000);
    expect(await reserveNeurons(counter, 9_000)).not.toBeNull();
    expect(await reserveNeurons(counter, 1_000)).not.toBeNull();
    expect(await reserveNeurons(counter, 1)).toBeNull();
  });

  it("are not used by a request that was refused", async () => {
    await reserveNeurons(counter, 9_900);
    expect(await reserveNeurons(counter, 200)).toBeNull();

    expect(await reserveNeurons(counter, 100)).not.toBeNull();
  });

  it("are counted as they were really used, rounded up", async () => {
    const settle = await reserveNeurons(counter, 10_000);
    await settle!(40.2);

    expect(await reserveNeurons(counter, 9_960)).toBeNull();
    expect(await reserveNeurons(counter, 9_959)).not.toBeNull();
  });

  it("are given back when a request cost nothing", async () => {
    const settle = await reserveNeurons(counter, 10_000);
    await settle!(0);

    expect(await reserveNeurons(counter, 10_000)).not.toBeNull();
  });

  it("stay reserved when nobody knows what the request cost", async () => {
    const settle = await reserveNeurons(counter, 10_000);
    await settle!(undefined);

    expect(await reserveNeurons(counter, 1)).toBeNull();
  });

  it("start again at midnight UTC", async () => {
    await reserveNeurons(counter, 10_000);
    vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
    expect(await reserveNeurons(counter, 1)).toBeNull();

    vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));

    expect(await reserveNeurons(counter, 10_000)).not.toBeNull();
  });

  it("belong to the day on which the request started", async () => {
    vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
    const settle = await reserveNeurons(counter, 100);
    vi.setSystemTime(new Date("2027-01-01T00:00:10Z"));
    await settle!(0);

    // Given back to the old day: the new one has not gained anything.
    expect(await reserveNeurons(counter, 10_001)).toBeNull();
  });
});

describe("RedisCounter storage", () => {
  it("keeps one number a day, for two days", async () => {
    const redis = fakeRedis();
    await reserveNeurons(new RedisCounter(redis), 10.5);

    expect([...redis.values]).toEqual([["neurons:2026-12-31", 11]]);
    expect([...redis.expiries]).toEqual([["neurons:2026-12-31", 172_800]]);
  });

  it("reports STORAGE_UNAVAILABLE when Redis fails before the request", async () => {
    const redis = fakeRedis();
    redis.exec.mockRejectedValue(new Error("connection refused"));

    await expect(reserveNeurons(new RedisCounter(redis), 10)).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });

  it("does not spoil a finished answer when Redis fails after it", async () => {
    const redis = fakeRedis();
    const settle = await reserveNeurons(new RedisCounter(redis), 10);
    redis.exec.mockRejectedValue(new Error("connection refused"));

    await expect(settle!(5)).resolves.toBeUndefined();
  });
});
