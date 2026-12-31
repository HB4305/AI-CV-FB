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
const all = async (store: HistoryStore, page = 0) =>
  (await store.list(page)).groups.flatMap((group) => group.conversations);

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

    const summary = (n: number, second: number, questionCount: number, firstQuestion: string) => ({
      id: id(n),
      updatedAt: `2031-03-05T10:00:0${second}.000Z`,
      questionCount,
      firstQuestion,
    });
    // Without a browser number, each conversation stands alone.
    expect(await store.list(0)).toEqual({
      groups: [
        { visitor: null, updatedAt: "2031-03-05T10:00:02.000Z", conversations: [summary(1, 2, 2, "first?")] },
        { visitor: null, updatedAt: "2031-03-05T10:00:01.000Z", conversations: [summary(2, 1, 1, "other?")] },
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

    const [long, review] = await all(store);
    expect(review).toMatchObject({ questionCount: 0, firstQuestion: "" });
    expect(long!.firstQuestion).toBe("😀".repeat(120));
    expect((await store.get(id(1)))?.reviews).toEqual({ en: VALID_REVIEW });
  });

  it("puts the conversations of one browser together, the latest browser first", async () => {
    const from = (visitor: string, question: string) => ({ ...chat(question), visitor });
    await store.save(id(1), from("aaaa", "1?"));
    later(1_000);
    await store.save(id(2), from("bbbb", "2?"));
    later(1_000);
    await store.save(id(3), from("aaaa", "3?"));

    const { groups } = await store.list(0);

    expect(groups.map((g) => [g.visitor, g.updatedAt, g.conversations.map((c) => c.firstQuestion)])).toEqual([
      ["aaaa", "2031-03-05T10:00:02.000Z", ["3?", "1?"]],
      ["bbbb", "2031-03-05T10:00:01.000Z", ["2?"]],
    ]);
  });

  it("shows 20 browsers at a time, each with all its conversations", async () => {
    await store.save(id(0), { ...chat("old, same browser"), visitor: "v21" });
    for (let n = 1; n <= 21; n++) {
      later(1_000);
      await store.save(id(n), { ...chat(`${n}?`), visitor: `v${String(n).padStart(2, "0")}` });
    }

    const first = await store.list(0);
    expect(first.groups).toHaveLength(20);
    expect(first.groups[0]!.conversations.map((c) => c.firstQuestion)).toEqual(["21?", "old, same browser"]);
    expect(first.hasMore).toBe(true);
    const second = await store.list(1);
    expect((await all(store, 1)).map((c) => c.firstQuestion)).toEqual(["1?"]);
    expect(second.hasMore).toBe(false);
  });

  it("forgets a conversation after 30 days", async () => {
    await store.save(id(1), chat("q?"));
    later(30 * DAY - 1_000);
    expect(await store.get(id(1))).not.toBeNull();
    later(1_000);

    expect(await store.get(id(1))).toBeNull();
    expect(await store.list(0)).toEqual({ groups: [], hasMore: false });
  });

  it("deletes one conversation", async () => {
    await store.save(id(1), chat("a?"));
    await store.save(id(2), chat("b?"));
    await store.delete(id(1));

    expect(await store.get(id(1))).toBeNull();
    expect(await all(store)).toHaveLength(1);
    await expect(store.delete(id(1))).resolves.toBeUndefined();
  });
});

describe("historyIdOf", () => {
  it("is always the same for a session, and does not contain its id", () => {
    expect(historyIdOf("abc")).toBe("ba7816bf8f01cfea414140de5dae2223");
    expect(historyIdOf("another")).not.toBe(historyIdOf("abc"));
  });
});
