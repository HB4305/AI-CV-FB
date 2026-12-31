import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdminStore } from "../../src/admin/adminStore.js";
import { createAdmin } from "../../src/admin/auth.js";
import type { AiProvider } from "../../src/ai/types.js";
import { historyIdOf, MemoryHistoryStore } from "../../src/history/historyStore.js";
import { MemoryStore } from "../../src/session/memoryStore.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload, type TestAgent } from "../helpers/testApp.js";

const REVIEW = { chunks: [JSON.stringify(VALID_REVIEW)] };
const ANSWER = { chunks: ["Add numbers."] };

let pdf: Uint8Array;
beforeAll(async () => {
  pdf = await makePdf({ text: LONG_CV });
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function adminApp(options: Parameters<typeof testApp>[0] = {}) {
  const admins = new MemoryAdminStore();
  const password = await createAdmin(admins, "alex");
  const history = options.history ?? new MemoryHistoryStore();
  const built = testApp({ ...options, admins, history });
  const admin = request.agent(built.app);
  await admin.post("/api/admin/login").send({ username: "alex", password });
  return { ...built, admin };
}

const ask = (agent: TestAgent, question = "How?") =>
  agent.post("/api/chat").send({ turnId: randomUUID(), question });
const grouped = async (admin: TestAgent) =>
  (await admin.get("/api/admin/conversations?page=0")).body.groups as {
    visitor: string | null;
    conversations: { id: string; firstQuestion: string }[];
  }[];
const listed = async (admin: TestAgent) =>
  (await grouped(admin)).flatMap((group) => group.conversations);

describe("the chat history", () => {
  it("keeps the review and the chat, but never the CV, the job description or the session id", async () => {
    const ai = fakeProvider("fake", [REVIEW, ANSWER]);
    const { agent, admin } = await adminApp({ providers: [ai] });
    const sessionId = sessionIdOf(await upload(agent, pdf, "secret-name.pdf", "JOB-MARKER"));
    await agent.post("/api/review").send({});
    await ask(agent);
    await agent.delete("/api/session");

    const items = await listed(admin);
    expect(items).toEqual([
      {
        id: historyIdOf(sessionId),
        updatedAt: expect.any(String),
        questionCount: 1,
        firstQuestion: "How?",
      },
    ]);
    const res = await admin.get(`/api/admin/conversations/${items[0]!.id}`);
    expect(res.body).toMatchObject({
      reviews: { en: { verdict: VALID_REVIEW.verdict } },
      turns: [{ question: "How?", answer: "Add numbers.", stopped: false }],
    });
    for (const secret of [LONG_CV.slice(0, 40), "JOB-MARKER", sessionId, "secret-name"]) {
      expect(res.text).not.toContain(secret);
    }
  });

  it("shows the chats of one browser together, and never its number", async () => {
    const ai = fakeProvider("fake", [ANSWER, ANSWER, ANSWER]);
    const { app, admin } = await adminApp({ providers: [ai] });
    const first = request.agent(app);
    const second = request.agent(app);
    const send = async (agent: TestAgent, question: string) => {
      await agent
        .post("/api/cv")
        .set("X-Privacy-Notice", "history-visitor")
        .attach("cv", Buffer.from(pdf), "cv.pdf");
      const res = await ask(agent, question);
      expect(res.status).toBe(200);
    };
    await send(first, "one?");
    await send(second, "two?");
    await send(first, "three?");

    const groups = await grouped(admin);
    expect(groups.map((group) => group.conversations.map((c) => c.firstQuestion))).toEqual([
      ["three?", "one?"],
      ["two?"],
    ]);
    expect(groups[0]!.visitor).toMatch(/^[0-9a-f]{32}$/);
    expect(groups[1]!.visitor).not.toBe(groups[0]!.visitor);
  });

  // The promise of the old notice: a CV sent by a page that showed it is not kept.
  it("keeps nothing of a CV sent without the new notice", async () => {
    const { app, admin } = await adminApp({ providers: [fakeProvider("fake", [REVIEW, ANSWER])] });
    const agent = request.agent(app);
    await agent.post("/api/cv").attach("cv", Buffer.from(pdf), "cv.pdf");
    expect((await agent.post("/api/review").send({})).status).toBe(200);
    expect((await ask(agent)).status).toBe(200);

    expect(await listed(admin)).toEqual([]);
  });

  it("keeps nothing of a session from before the history existed", async () => {
    const { agent, admin, store } = await adminApp({ providers: [fakeProvider("fake", [ANSWER])] });
    const id = await store.create("cv");

    await ask(agent.set("Cookie", `sid=${id}`));

    expect(await listed(admin)).toEqual([]);
  });

  it("does not keep a turn of a session that was deleted while the AI was writing", async () => {
    const sessions = new MemoryStore();
    let id = "";
    const deletes: AiProvider = {
      name: "fake",
      async *stream() {
        await sessions.delete(id);
        yield "Too late.";
      },
    };
    const { agent, admin } = await adminApp({ store: sessions, providers: [deletes] });
    id = sessionIdOf(await upload(agent, pdf));

    await ask(agent);

    expect(await listed(admin)).toEqual([]);
  });

  it("does not spoil an answer when it cannot be saved", async () => {
    const history = new MemoryHistoryStore();
    vi.spyOn(history, "save").mockRejectedValue(new Error("could not write: How? Add numbers."));
    const { agent } = await adminApp({ history, providers: [fakeProvider("fake", [ANSWER])] });
    await upload(agent, pdf);

    const res = await ask(agent);

    expect(res.text).toContain('"type":"done"');
    expect(console.error).toHaveBeenCalledExactlyOnceWith({ code: "HISTORY_NOT_SAVED" });
  });
});

describe("the history API", () => {
  it.each([
    ["GET", "/api/admin/conversations"],
    ["GET", `/api/admin/conversations/${"a".repeat(32)}`],
    ["DELETE", `/api/admin/conversations/${"a".repeat(32)}`],
  ] as const)("refuses %s %s without a login", async (method, path) => {
    const history = new MemoryHistoryStore();
    await history.save("a".repeat(32), { reviews: {}, turns: [] });
    const { app } = await adminApp({ history });

    const res = await request(app)[method === "GET" ? "get" : "delete"](path);

    expect(res.status).toBe(401);
    expect(await history.get("a".repeat(32))).not.toBeNull();
  });

  it.each(["-1", "1.5", "x", "100001"])("refuses page %s", async (page) => {
    const { admin } = await adminApp();

    expect((await admin.get(`/api/admin/conversations?page=${page}`)).status).toBe(400);
  });

  it("starts at the first page", async () => {
    const { admin } = await adminApp();

    expect((await admin.get("/api/admin/conversations")).body).toEqual({
      groups: [],
      hasMore: false,
    });
  });

  it.each(["a".repeat(32), "not-an-id"])("has nothing under the id %s", async (id) => {
    const { admin } = await adminApp();

    const res = await admin.get(`/api/admin/conversations/${id}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });

  it("deletes a conversation", async () => {
    const history = new MemoryHistoryStore();
    await history.save("a".repeat(32), { reviews: {}, turns: [] });
    const { admin } = await adminApp({ history });

    const res = await admin.delete(`/api/admin/conversations/${"a".repeat(32)}`);

    expect(res.status).toBe(204);
    expect(await listed(admin)).toEqual([]);
  });
});
