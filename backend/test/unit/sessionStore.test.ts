import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "../../src/db.js";
import { MemoryStore } from "../../src/session/memoryStore.js";
import { PostgresStore } from "../../src/session/postgresStore.js";
import type { SessionStore } from "../../src/session/types.js";
import { testDb } from "../helpers/testDb.js";

const turn = { id: "t1", question: "Q", answer: "A", stopped: false };

// Fake timers also control Date.now(), so a test can skip 30 minutes instantly. Only the clock is
// faked: the test database needs real timers.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => Promise<SessionStore>]>([
  ["MemoryStore", async () => new MemoryStore()],
  ["PostgresStore", async () => new PostgresStore(await testDb())],
])("%s", (_name, createStore) => {
  let store: SessionStore;
  beforeEach(async () => {
    store = await createStore();
  });

  it("creates an empty session with its own id", async () => {
    const id = await store.create("cv one");
    const otherId = await store.create("cv two");

    expect(otherId).not.toBe(id);
    expect(await store.get(id)).toEqual({ cvText: "cv one", reviews: {}, turns: [] });
  });

  it("saves an update", async () => {
    const id = await store.create("cv");

    expect(await store.update(id, (s) => ({ ...s, turns: [...s.turns, turn] }))).toBe(true);
    expect((await store.get(id))?.turns).toEqual([turn]);
  });

  it("keeps both turns when two requests save at once", async () => {
    const id = await store.create("cv");
    const add = (turnId: string) =>
      store.update(id, (s) => ({ ...s, turns: [...s.turns, { ...turn, id: turnId }] }));

    expect(await Promise.all([add("a"), add("b")])).toEqual([true, true]);
    expect((await store.get(id))!.turns.map((t) => t.id).sort()).toEqual(["a", "b"]);
  });

  it("does not change when the caller edits a session it read", async () => {
    const id = await store.create("cv");
    (await store.get(id))?.turns.push(turn);

    expect((await store.get(id))?.turns).toEqual([]);
  });

  it("does not bring a deleted session back", async () => {
    const id = await store.create("cv");
    await store.delete(id);

    expect(await store.update(id, (s) => s)).toBe(false);
    expect(await store.get(id)).toBeNull();
  });

  it("does not recreate a session deleted during an update", async () => {
    const id = await store.create("cv");
    // The store calls this function after reading the session and before writing it.
    const saved = await store.update(id, (s) => {
      void store.delete(id);
      return s;
    });

    expect(saved).toBe(false);
    expect(await store.get(id)).toBeNull();
  });

  it("can delete the same session twice", async () => {
    const id = await store.create("cv");
    await store.delete(id);
    await expect(store.delete(id)).resolves.toBeUndefined();
  });

  it("expires after 1,800 idle seconds", async () => {
    const id = await store.create("cv");
    vi.advanceTimersByTime(1_800_000);

    expect(await store.update(id, (s) => s)).toBe(false);
    expect(await store.get(id)).toBeNull();
  });

  it.each<[string, (id: string) => Promise<unknown>]>([
    ["read", (id) => store.get(id)],
    ["update", (id) => store.update(id, (s) => s)],
  ])("restarts the 1,800 seconds on every %s", async (_action, use) => {
    const id = await store.create("cv");
    vi.advanceTimersByTime(1_799_000);
    await use(id);
    vi.advanceTimersByTime(1_799_000);

    expect(await store.get(id)).not.toBeNull();
  });
});

describe("PostgresStore storage", () => {
  let db: Db;
  let store: PostgresStore;
  beforeEach(async () => {
    db = await testDb();
    store = new PostgresStore(db);
  });

  it("never stores the session id itself", async () => {
    const id = await store.create("cv");

    const rows = await db.query("select * from app.sessions");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(id);
  });

  // The CV is cut at 12,000 characters, which can split an emoji. jsonb refuses half of one, and
  // it refuses the null character.
  it("saves text that jsonb would refuse", async () => {
    const id = await store.create("a\u0000b\ud83dc", "d\udc00");
    await store.update(id, (s) => ({ ...s, turns: [{ ...turn, question: "q\u0000\ud83d" }] }));

    expect(await store.get(id)).toEqual({
      cvText: "ab\ufffdc",
      jobDescription: "d\ufffd",
      reviews: {},
      turns: [{ ...turn, question: "q\ufffd" }],
    });
  });

  it("keeps a whole emoji as it is", async () => {
    const id = await store.create("done \ud83d\ude00");

    expect((await store.get(id))?.cvText).toBe("done \ud83d\ude00");
  });

  it("reports STORAGE_UNAVAILABLE without the CV when the database fails", async () => {
    const down = new PostgresStore(
      createDb(async () => {
        throw new Error("could not write my cv");
      }),
    );

    const error: unknown = await down.create("my cv").catch((e: unknown) => e);
    expect(inspect(error)).toContain("STORAGE_UNAVAILABLE");
    expect(inspect(error)).not.toContain("my cv");
    const expected = { code: "STORAGE_UNAVAILABLE" };
    await expect(down.get("id")).rejects.toMatchObject(expected);
    await expect(down.update("id", (s) => s)).rejects.toMatchObject(expected);
    await expect(down.delete("id")).rejects.toMatchObject(expected);
  });
});
