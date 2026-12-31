import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdminStore } from "../../src/admin/adminStore.js";
import { createAdmin } from "../../src/admin/auth.js";
import { SYSTEM_PROMPT } from "../../src/ai/prompts.js";
import { MemoryPromptStore, PostgresPromptStore } from "../../src/ai/promptStore.js";
import { createDb } from "../../src/db.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, testApp, upload, type TestAgent } from "../helpers/testApp.js";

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
  const prompts = options.prompts ?? new MemoryPromptStore();
  const built = testApp({ ...options, admins, prompts });
  const admin = request.agent(built.app);
  await admin.post("/api/admin/login").send({ username: "alex", password });
  return { ...built, admin, prompts };
}

const ask = (agent: TestAgent) =>
  agent.post("/api/chat").send({ turnId: randomUUID(), question: "How?" });

describe("the admin's prompt", () => {
  it("shows the prompt in the code until one is saved", async () => {
    const { admin } = await adminApp();

    const res = await admin.get("/api/admin/prompt");

    expect(res.body).toEqual({
      prompt: SYSTEM_PROMPT,
      isDefault: true,
      defaultPrompt: SYSTEM_PROMPT,
      versions: [],
    });
  });

  it("reaches the next review and the next answer, without a restart", async () => {
    const ai = fakeProvider("fake", [REVIEW, ANSWER]);
    const { agent, admin } = await adminApp({ providers: [ai] });
    await upload(agent, pdf);

    const saved = await admin.put("/api/admin/prompt").send({ prompt: "  Be very brief.\n" });
    expect(saved.status).toBe(204);
    await agent.post("/api/review").send({});
    await ask(agent);

    for (const { messages } of ai.calls) {
      expect(messages[0]!.role).toBe("system");
      expect(messages[0]!.content.startsWith("Be very brief.\n\nToday's date is ")).toBe(true);
    }
    expect(ai.calls).toHaveLength(2);
    expect((await admin.get("/api/admin/prompt")).body).toMatchObject({
      prompt: "Be very brief.",
      isDefault: false,
      versions: [{ body: "Be very brief.", createdBy: "alex" }],
    });
  });

  it("goes back to the one in the code", async () => {
    const { admin } = await adminApp();
    await admin.put("/api/admin/prompt").send({ prompt: "Be brief." });

    expect((await admin.delete("/api/admin/prompt")).status).toBe(204);

    const res = await admin.get("/api/admin/prompt");
    expect(res.body).toMatchObject({ prompt: SYSTEM_PROMPT, isDefault: true });
    expect(res.body.versions.map((v: { body: string | null }) => v.body)).toEqual([
      null,
      "Be brief.",
    ]);
  });

  it.each([
    ["nothing", {}],
    ["only spaces", { prompt: " \n\t " }],
    ["8,001 characters", { prompt: "p".repeat(8_001) }],
  ])("refuses to save %s", async (_case, body) => {
    const { admin, prompts } = await adminApp();

    const res = await admin.put("/api/admin/prompt").send(body);

    expect(res.status).toBe(400);
    expect(await prompts.versions()).toEqual([]);
  });

  it("takes 8,000 characters", async () => {
    const { admin } = await adminApp();

    const res = await admin.put("/api/admin/prompt").send({ prompt: "p".repeat(8_000) });

    expect(res.status).toBe(204);
  });

  it.each(["get", "put", "delete"] as const)("refuses %s without a login", async (method) => {
    const { app, prompts } = await adminApp();

    const res = await request(app)[method]("/api/admin/prompt").send({ prompt: "Be evil." });

    expect(res.status).toBe(401);
    expect(await prompts.versions()).toEqual([]);
  });

  it("does not stop the chat when it cannot be read", async () => {
    const prompts = new PostgresPromptStore(
      createDb(async () => {
        throw new Error("connection refused");
      }),
    );
    const ai = fakeProvider("fake", [ANSWER]);
    const { agent } = testApp({ prompts, providers: [ai] });
    await upload(agent, pdf);

    const res = await ask(agent);

    expect(res.status).toBe(200);
    expect(ai.calls[0]!.messages[0]!.content.startsWith(SYSTEM_PROMPT)).toBe(true);
  });
});
