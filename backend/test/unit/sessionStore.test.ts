import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "../../src/session/memoryStore.js";
import { RedisStore } from "../../src/session/redisStore.js";
import type { Session, SessionStore } from "../../src/session/types.js";

const turn = { id: "t1", question: "Q", answer: "A", stopped: false };

// A small stand-in for Redis that follows the same rules for expiry and XX.
function fakeRedis() {
  const entries = new Map<string, { json: string; expiresAt: number }>();

  function read(key: string): string | null {
    const entry = entries.get(key);
    return entry && Date.now() < entry.expiresAt ? entry.json : null;
  }

  function write(key: string, json: string, seconds: number) {
    entries.set(key, { json, expiresAt: Date.now() + seconds * 1_000 });
  }

  return {
    set: vi.fn(async (key: string, value: Session, options: { ex: number; xx?: true }) => {
      if (options.xx && read(key) === null) return null;
      write(key, JSON.stringify(value), options.ex);
      return "OK";
    }),
    getex: vi.fn(async (key: string, options: { ex: number }): Promise<Session | null> => {
      const json = read(key);
      if (json === null) return null;
      write(key, json, options.ex);
      return JSON.parse(json);
    }),
    del: vi.fn(async (key: string) => Number(entries.delete(key))),
  };
}

// Fake timers also control Date.now(), so a test can skip 30 minutes instantly.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => SessionStore]>([
  ["MemoryStore", () => new MemoryStore()],
  ["RedisStore", () => new RedisStore(fakeRedis())],
])("%s", (_name, createStore) => {
  let store: SessionStore;
  beforeEach(() => {
    store = createStore();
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

describe("RedisStore commands", () => {
  it("updates only an existing key", async () => {
    const redis = fakeRedis();
    const store = new RedisStore(redis);
    const id = await store.create("cv");
    await store.update(id, (s) => s);

    expect(redis.set).toHaveBeenLastCalledWith("session:" + id, expect.anything(), {
      xx: true,
      ex: 1800,
    });
  });

  it("reports STORAGE_UNAVAILABLE when Redis fails", async () => {
    const redis = fakeRedis();
    const store = new RedisStore(redis);
    const id = await store.create("cv");
    const down = new Error("connection refused");
    redis.set.mockRejectedValue(down);
    redis.getex.mockRejectedValue(down);
    redis.del.mockRejectedValue(down);

    const expected = { code: "STORAGE_UNAVAILABLE" };
    await expect(store.create("cv")).rejects.toMatchObject(expected);
    await expect(store.get(id)).rejects.toMatchObject(expected);
    await expect(store.update(id, (s) => s)).rejects.toMatchObject(expected);
    await expect(store.delete(id)).rejects.toMatchObject(expected);
  });

  it("does not keep the Redis error, because it can contain the CV", async () => {
    const redis = fakeRedis();
    // Upstash puts the whole rejected command, with the CV text, in its error message.
    redis.set.mockRejectedValue(new Error('ERR quota, command was: ["set","session:1","my cv"]'));

    const error: unknown = await new RedisStore(redis).create("my cv").catch((e: unknown) => e);
    expect(inspect(error)).toContain("STORAGE_UNAVAILABLE");
    expect(inspect(error)).not.toContain("my cv");
  });
});

it("reads a session saved before a review had a language", async () => {
  const old = { cvText: "cv", review: null, turns: [] };
  const store = new RedisStore({
    set: async () => "OK",
    getex: async () => old as never,
    del: async () => 1,
  });
  expect((await store.get("id"))?.reviews).toEqual({});
});
