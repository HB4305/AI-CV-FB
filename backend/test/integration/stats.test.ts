// What is counted while somebody uses the app, the vote, and the status the watcher reads.
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdminStore } from "../../src/admin/adminStore.js";
import { createAdmin } from "../../src/admin/auth.js";
import { ProviderError } from "../../src/ai/types.js";
import { MemoryTallyStore, Stats } from "../../src/stats.js";
import { fakeProvider, type FakeStep } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, testApp, upload, type TestAgent } from "../helpers/testApp.js";

const REVIEW: FakeStep = { chunks: [JSON.stringify(VALID_REVIEW)] };
const HELLO: FakeStep = { chunks: ["Add numbers."] };
const REJECTED: FakeStep = { error: new ProviderError("rejected") };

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

function countedApp(steps: FakeStep[] = []) {
  const tallies = new MemoryTallyStore();
  const stats = new Stats(tallies);
  const app = testApp({ providers: [fakeProvider("gemma", steps)], stats });
  const counted = async () => {
    const [today] = await stats.days(1);
    return Object.fromEntries(Object.entries(today!).filter(([name]) => name !== "date"));
  };
  return { ...app, counted };
}

const ask = (agent: TestAgent, turnId: string = randomUUID()) =>
  agent.post("/api/chat").send({ turnId, question: "How can I improve?" });

describe("counting", () => {
  it("counts the way from upload to questions", async () => {
    const { agent, counted } = countedApp([REVIEW, REVIEW, HELLO, HELLO]);
    await upload(agent, pdf);
    await agent.post("/api/review");
    await agent.post("/api/review").send({ language: "vi" });
    await agent.post("/api/review"); // saved: not a new review
    const turnId = randomUUID();
    await ask(agent, turnId);
    await ask(agent, turnId); // sent again: not a new question
    await ask(agent);

    expect(await counted()).toEqual({
      upload: 1,
      review: 1,
      translation: 1,
      question: 2,
      first_question: 1,
    });
  });

  it("counts errors by their code, whether users or the server caused them", async () => {
    const { agent, counted } = countedApp([REJECTED, REJECTED]);
    await upload(agent, new TextEncoder().encode("not a PDF"));
    await upload(agent, pdf);
    await agent.post("/api/review");
    await ask(agent);

    expect(await counted()).toEqual({
      upload: 1,
      "error:NOT_PDF": 1,
      "error:AI_UNAVAILABLE": 2,
    });
  });
});

describe("POST /api/feedback", () => {
  it("counts the vote", async () => {
    const { agent, counted } = countedApp();
    await upload(agent, pdf);

    const yes = await agent.post("/api/feedback").send({ target: "review", helpful: true });
    await agent.post("/api/feedback").send({ target: "answer", helpful: false });

    expect(yes.status).toBe(204);
    expect(await counted()).toMatchObject({
      "feedback:review:yes": 1,
      "feedback:answer:no": 1,
    });
  });

  it.each([
    ["an unknown target", { target: "page", helpful: true }],
    ["no vote", { target: "review" }],
  ])("refuses %s", async (_case, body) => {
    const { agent } = countedApp();
    await upload(agent, pdf);

    expect((await agent.post("/api/feedback").send(body)).status).toBe(400);
  });

  it("needs a session, so that not everybody can add votes", async () => {
    const { agent, counted } = countedApp();

    const res = await agent.post("/api/feedback").send({ target: "review", helpful: true });

    expect(res.body.code).toBe("SESSION_EXPIRED");
    expect(await counted()).not.toHaveProperty("feedback:review:yes");
  });

  it("allows 300 votes an hour from one address", async () => {
    const { agent } = countedApp();
    await upload(agent, pdf);
    const vote = () => agent.post("/api/feedback").send({ target: "answer", helpful: true });
    for (let i = 0; i < 300; i++) expect((await vote()).status).toBe(204);

    expect((await vote()).body.code).toBe("TOO_MANY_REQUESTS");
  });
});

describe("GET /api/status", () => {
  it("says ok while nothing is wrong", async () => {
    const res = await countedApp().agent.get("/api/status");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", problems: [] });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("fails once users have seen 3 server errors, and names them", async () => {
    const { agent } = countedApp([REJECTED, REJECTED, REJECTED]);
    await upload(agent, pdf);
    for (let i = 0; i < 3; i++) await ask(agent);

    const res = await agent.get("/api/status");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "problem", problems: ["AI_UNAVAILABLE"] });
  });
});

describe("GET /api/admin/stats", () => {
  it("shows the last 14 days to an admin, and nothing to anybody else", async () => {
    const admins = new MemoryAdminStore();
    const password = await createAdmin(admins, "alex");
    const stats = new Stats(new MemoryTallyStore());
    const { app, agent } = testApp({ admins, stats });
    await upload(agent, pdf);

    const refused = await request(app).get("/api/admin/stats");
    expect(refused.status).toBe(401);
    expect(refused.body).not.toHaveProperty("days");

    const admin = request.agent(app);
    await admin.post("/api/admin/login").send({ username: "alex", password });
    const res = await admin.get("/api/admin/stats");

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.days).toHaveLength(14);
    expect(res.body.days[0]).toMatchObject({ upload: 1, review: 0 });
  });
});
