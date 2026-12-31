import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  historyIdOf,
  MemoryHistoryStore,
  PostgresHistoryStore,
  type HistoryStore,
} from "../../src/history/historyStore.js";
import { testDb } from "../helpers/testDb.js";
import { VALID_REVIEW } from "../helpers/review.js";

const DAY = 86_400_000;
const turn = (question: string) => ({ id: question, question, answer: "A", stopped: false });
const chat = (...questions: string[]) => ({ reviews: {}, turns: questions.map(turn) });
const id = (n: number) => historyIdOf(`session-${n}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); // the test database needs real timers
  vi.setSystemTime(new Date("2031-03-05T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});
const later = (milliseconds: number) => vi.setSystemTime(new Date(Date.now() + milliseconds));

describe.each<[string, () => Promise<HistoryStore>]>([
  ["MemoryHistoryStore", async () => new MemoryHistoryStore()],
  ["PostgresHistoryStore", async () => new PostgresHistoryStore(await testDb())],
])("%s", (_name, createStore) => {
  let store: HistoryStore;
  beforeEach(async () => {
    store = await createStore();
  });

  it("keeps one entry for a session, the newest content, at the top", async () => {
    await store.save(id(1), chat("first?"));
    later(1_000);
    await store.save(id(2), chat("other?"));
    later(1_000);
    await store.save(id(1), chat("first?", "second?"));

    expect(await store.list(0)).toEqual({
      items: [
        {
          id: id(1),
          updatedAt: "2031-03-05T10:00:02.000Z",
          questionCount: 2,
          firstQuestion: "first?",
        },
        {
          id: id(2),
          updatedAt: "2031-03-05T10:00:01.000Z",
          questionCount: 1,
          firstQuestion: "other?",
        },
      ],
      hasMore: false,
    });
    expect(await store.get(id(1))).toEqual({
      id: id(1),
      updatedAt: "2031-03-05T10:00:02.000Z",
      ...chat("first?", "second?"),
    });
  });

  // Saves are not waited for, so an older one can arrive after a newer one.
  it("does not let an older save replace a newer one", async () => {
    await store.save(id(1), chat("a?", "b?"));
    later(-1_000);
    await store.save(id(1), chat("a?"));

    expect((await store.get(id(1)))?.turns).toHaveLength(2);
  });

  it("describes a review without questions, and cuts a long first question", async () => {
    await store.save(id(1), { reviews: { en: VALID_REVIEW }, turns: [] });
    later(1_000);
    await store.save(id(2), chat("😀".repeat(200)));

    const [long, review] = (await store.list(0)).items;
    expect(review).toMatchObject({ questionCount: 0, firstQuestion: "" });
    expect(long!.firstQuestion).toBe("😀".repeat(120));
    expect((await store.get(id(1)))?.reviews).toEqual({ en: VALID_REVIEW });
  });

  it("shows 20 at a time", async () => {
    for (let n = 1; n <= 21; n++) {
      later(1_000);
      await store.save(id(n), chat(`${n}?`));
    }

    const first = await store.list(0);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({ firstQuestion: "21?" });
    expect(first.hasMore).toBe(true);
    const second = await store.list(1);
    expect(second.items.map((item) => item.firstQuestion)).toEqual(["1?"]);
    expect(second.hasMore).toBe(false);
  });

  it("forgets a conversation after 30 days", async () => {
    await store.save(id(1), chat("q?"));
    later(30 * DAY - 1_000);
    expect(await store.get(id(1))).not.toBeNull();
    later(1_000);

    expect(await store.get(id(1))).toBeNull();
    expect(await store.list(0)).toEqual({ items: [], hasMore: false });
  });

  it("deletes one conversation", async () => {
    await store.save(id(1), chat("a?"));
    await store.save(id(2), chat("b?"));
    await store.delete(id(1));

    expect(await store.get(id(1))).toBeNull();
    expect((await store.list(0)).items).toHaveLength(1);
    await expect(store.delete(id(1))).resolves.toBeUndefined();
  });
});

describe("historyIdOf", () => {
  it("is always the same for a session, and does not contain its id", () => {
    expect(historyIdOf("abc")).toBe("ba7816bf8f01cfea414140de5dae2223");
    expect(historyIdOf("another")).not.toBe(historyIdOf("abc"));
  });
});
