import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdminStore, PostgresAdminStore, type AdminStore } from "../../src/admin/adminStore.js";
import { testDb } from "../helpers/testDb.js";

const account = { username: "alex", passwordHash: "salt.hash", version: 1 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each<[string, () => Promise<AdminStore>]>([
  ["MemoryAdminStore", async () => new MemoryAdminStore()],
  ["PostgresAdminStore", async () => new PostgresAdminStore(await testDb())],
])("%s", (_name, createStore) => {
  let store: AdminStore;
  beforeEach(async () => {
    store = await createStore();
    await store.saveAccount(account);
  });

  it("keeps one account per name, the last one saved", async () => {
    expect(await store.getAccount("alex")).toEqual(account);
    await store.saveAccount({ ...account, passwordHash: "new.hash", version: 2 });

    expect(await store.getAccount("alex")).toEqual({
      username: "alex",
      passwordHash: "new.hash",
      version: 2,
    });
    expect(await store.getAccount("sam")).toBeNull();
  });

  it("knows a session by its token of 32 random bytes", async () => {
    const token = await store.createSession("alex", 1);
    const other = await store.createSession("alex", 1);

    expect(token).toMatch(/^[\w-]{43}$/);
    expect(other).not.toBe(token);
    expect(await store.getSession(token)).toEqual({ username: "alex", version: 1 });
    expect(await store.getSession("another-token")).toBeNull();
  });

  it("forgets a deleted session", async () => {
    const token = await store.createSession("alex", 1);
    await store.deleteSession(token);

    expect(await store.getSession(token)).toBeNull();
    await expect(store.deleteSession(token)).resolves.toBeUndefined();
  });

  it("ends a session after 8 hours, however often it is used", async () => {
    const token = await store.createSession("alex", 1);
    vi.advanceTimersByTime(28_799_000);
    expect(await store.getSession(token)).not.toBeNull();
    vi.advanceTimersByTime(1_000);

    expect(await store.getSession(token)).toBeNull();
  });
});

it("PostgresAdminStore never stores a session token itself", async () => {
  const db = await testDb();
  const store = new PostgresAdminStore(db);
  await store.saveAccount(account);
  const token = await store.createSession("alex", 1);

  const rows = await db.query("select * from app.admin_sessions");
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(token);
});
