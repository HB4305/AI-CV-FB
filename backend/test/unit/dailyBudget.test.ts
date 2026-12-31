import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MemoryCounter,
  NEURONS_A_DAY,
  PostgresCounter,
  reserveNeurons,
  type Counter,
} from "../../src/dailyBudget.js";
import { createDb, type Db } from "../../src/db.js";
import { testDb } from "../helpers/testDb.js";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
  vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => Promise<Counter>]>([
  ["MemoryCounter", async () => new MemoryCounter()],
  ["PostgresCounter", async () => new PostgresCounter(await testDb())],
])("the neurons of the day, with %s", (_name, createCounter) => {
  let counter: Counter;
  beforeEach(async () => {
    counter = await createCounter();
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

describe("PostgresCounter storage", () => {
  // A database that can be switched off.
  async function switchable() {
    const real = await testDb();
    const state = { down: false };
    const db: Db = createDb(async (text, params) => {
      if (state.down) throw new Error("connection refused");
      return real.query(text, params);
    });
    return { db, real, state };
  }

  it("keeps one number a day", async () => {
    const db = await testDb();
    await reserveNeurons(new PostgresCounter(db), 10.5);
    await reserveNeurons(new PostgresCounter(db), 1);

    expect(await db.query("select day::text as day, used from app.neurons")).toEqual([
      { day: "2026-12-31", used: 12 },
    ]);
  });

  it("reports STORAGE_UNAVAILABLE when the database fails before the request", async () => {
    const { db, state } = await switchable();
    state.down = true;

    await expect(reserveNeurons(new PostgresCounter(db), 10)).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });

  it("does not spoil a finished answer when the database fails after it", async () => {
    const { db, state } = await switchable();
    const settle = await reserveNeurons(new PostgresCounter(db), 10);
    state.down = true;

    await expect(settle!(5)).resolves.toBeUndefined();
  });
});
