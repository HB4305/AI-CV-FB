import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_PROMPT } from "../../src/ai/prompts.js";
import {
  currentPrompt,
  MemoryPromptStore,
  PostgresPromptStore,
  type PromptStore,
} from "../../src/ai/promptStore.js";
import { createDb } from "../../src/db.js";
import { testDb } from "../helpers/testDb.js";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
  vi.setSystemTime(new Date("2031-03-05T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each<[string, () => Promise<PromptStore>]>([
  ["MemoryPromptStore", async () => new MemoryPromptStore()],
  ["PostgresPromptStore", async () => new PostgresPromptStore(await testDb())],
])("%s", (_name, createStore) => {
  let store: PromptStore;
  beforeEach(async () => {
    store = await createStore();
  });

  it("starts with the prompt in the code", async () => {
    expect(await store.current()).toBeNull();
    expect(await store.versions()).toEqual([]);
    expect(await currentPrompt(store)).toBe(SYSTEM_PROMPT);
  });

  it("uses the prompt saved last, and remembers who saved what and when", async () => {
    await store.save("Be brief.", "alex");
    vi.setSystemTime(new Date("2031-03-05T11:00:00Z"));
    await store.save("Be very brief.", "sam");

    expect(await currentPrompt(store)).toBe("Be very brief.");
    expect(await store.versions()).toEqual([
      { id: 2, body: "Be very brief.", createdBy: "sam", createdAt: "2031-03-05T11:00:00.000Z" },
      { id: 1, body: "Be brief.", createdBy: "alex", createdAt: "2031-03-05T10:00:00.000Z" },
    ]);
  });

  it("goes back to the prompt in the code", async () => {
    await store.save("Be brief.", "alex");
    await store.save(null, "alex");

    expect(await store.current()).toBeNull();
    expect(await currentPrompt(store)).toBe(SYSTEM_PROMPT);
    expect((await store.versions())[0]).toMatchObject({ body: null });
  });

  it("lists the 20 newest versions", async () => {
    for (let i = 1; i <= 21; i++) await store.save(`version ${i}`, "alex");

    const versions = await store.versions();
    expect(versions).toHaveLength(20);
    expect(versions[0]).toMatchObject({ body: "version 21" });
    expect(versions[19]).toMatchObject({ body: "version 2" });
  });
});

it("currentPrompt keeps the app working when the prompt cannot be read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const down = new PostgresPromptStore(
    createDb(async () => {
      throw new Error("connection refused");
    }),
  );

  expect(await currentPrompt(down)).toBe(SYSTEM_PROMPT);
  expect(log).toHaveBeenCalledExactlyOnceWith({ code: "PROMPT_UNAVAILABLE" });
});
