import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo, Server } from "node:net";
import request, { type Response } from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, type AiProvider } from "../../src/ai/types.js";
import { MemoryRateLimiter } from "../../src/rateLimit.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload, type TestAgent } from "../helpers/testApp.js";

const HELLO = { chunks: ["Add ", "numbers."] };

let pdf: Uint8Array;
beforeAll(async () => {
  pdf = await makePdf({ text: LONG_CV });
});

const servers: Server[] = [];
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const server of servers.splice(0)) server.close();
});

function ask(agent: TestAgent, question: string, turnId: string = randomUUID()) {
  return agent.post("/api/chat").send({ turnId, question });
}

// The events of a finished stream.
function eventsOf(res: Response): unknown[] {
  const blocks = res.text.split("\n\n").filter(Boolean);
  return blocks.map((block) => JSON.parse(block.replace(/^data: /, "")));
}

async function turnsOf(agent: TestAgent) {
  return (await agent.get("/api/session")).body.turns;
}

describe("POST /api/chat", () => {
  it("streams the answer and saves the turn", async () => {
    const { agent } = testApp({ providers: [fakeProvider("gemini", [HELLO])] });
    await upload(agent, pdf);
    const turnId = randomUUID();

    const res = await ask(agent, "How can I improve?", turnId);

    expect(res.status).toBe(200);
    expect(res.get("Content-Type")).toContain("text/event-stream");
    expect(res.get("Cache-Control")).toBe("no-cache, no-transform");
    expect(res.get("X-Accel-Buffering")).toBe("no");
    expect(eventsOf(res)).toEqual([
      { type: "delta", text: "Add " },
      { type: "delta", text: "numbers." },
      { type: "done" },
    ]);
    expect(await turnsOf(agent)).toEqual([
      { id: turnId, question: "How can I improve?", answer: "Add numbers.", stopped: false },
    ]);
  });

  it("answers in the language of the page, with the review in that language", async () => {
    const gemini = fakeProvider("gemini", [HELLO]);
    const { agent, store } = testApp({ providers: [gemini] });
    const id = sessionIdOf(await upload(agent, pdf));
    const vietnamese = { ...VALID_REVIEW, verdict: "CV rõ ràng." };
    await store.update(id, (session) => ({
      ...session,
      reviews: { en: VALID_REVIEW, vi: vietnamese },
    }));

    await agent.post("/api/chat").send({ turnId: randomUUID(), question: "How?", language: "vi" });

    const messages = gemini.calls[0]!.messages;
    expect(messages[0]!.content).toContain("Answer in Vietnamese");
    expect(messages[2]!.content).toBe(JSON.stringify(vietnamese));
  });

  it("sends the CV and the earlier turn with the next question", async () => {
    const gemini = fakeProvider("gemini", [HELLO, HELLO]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);
    await ask(agent, "First question?");

    await ask(agent, "Second question?");

    const request = gemini.calls[1];
    expect(request?.maxOutputTokens).toBe(1_200);
    expect(request?.json).toBeUndefined();
    expect(request?.messages[1]?.content).toContain("Alex Example - Software Engineer");
    expect(request?.messages.slice(2)).toEqual([
      { role: "user", content: "First question?" },
      { role: "assistant", content: "Add numbers." },
      { role: "user", content: "Second question?" },
    ]);
  });

  it("ends with an error event and saves nothing when the answer breaks off", async () => {
    const broken = { chunks: ["Add "], error: new ProviderError("server") };
    const { agent } = testApp({ providers: [fakeProvider("gemini", [broken])] });
    await upload(agent, pdf);

    const res = await ask(agent, "How can I improve?");

    expect(eventsOf(res)).toEqual([
      { type: "delta", text: "Add " },
      { type: "error", error: expect.objectContaining({ code: "AI_INTERRUPTED" }) },
    ]);
    expect(await turnsOf(agent)).toEqual([]);
  });

  it("answers again when the same turn is retried after an error", async () => {
    const broken = { chunks: ["Add "], error: new ProviderError("server") };
    const { agent } = testApp({ providers: [fakeProvider("gemini", [broken, HELLO])] });
    await upload(agent, pdf);
    const turnId = randomUUID();
    await ask(agent, "How can I improve?", turnId);

    const res = await ask(agent, "How can I improve?", turnId);

    expect(eventsOf(res).at(-1)).toEqual({ type: "done" });
    expect(await turnsOf(agent)).toHaveLength(1);
  });

  it("sends a saved answer again without calling the AI", async () => {
    const gemini = fakeProvider("gemini", [HELLO]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);
    const turnId = randomUUID();
    await ask(agent, "How can I improve?", turnId);

    const res = await ask(agent, "How can I improve?", turnId);

    expect(eventsOf(res)).toEqual([{ type: "delta", text: "Add numbers." }, { type: "done" }]);
    expect(gemini.calls).toHaveLength(1);
  });

  it("answers a stopped turn again and replaces it", async () => {
    const gemini = fakeProvider("gemini", [HELLO]);
    const { agent, store } = testApp({ providers: [gemini] });
    const id = sessionIdOf(await upload(agent, pdf));
    const turn = { id: randomUUID(), question: "How?", answer: "Ad", stopped: true };
    await store.update(id, (session) => ({ ...session, turns: [turn] }));

    await ask(agent, "How?", turn.id);

    // The cut-off answer is not sent to the model as history.
    expect(gemini.calls[0]?.messages.slice(2)).toEqual([{ role: "user", content: "How?" }]);
    expect(await turnsOf(agent)).toEqual([{ ...turn, answer: "Add numbers.", stopped: false }]);
  });

  it("keeps one turn when the same turn is sent twice at once", async () => {
    const { agent } = testApp({ providers: [fakeProvider("gemini", [HELLO, HELLO])] });
    await upload(agent, pdf);
    const turnId = randomUUID();

    await Promise.all([ask(agent, "How?", turnId), ask(agent, "How?", turnId)]);

    expect(await turnsOf(agent)).toHaveLength(1);
  });

  it("answers with a normal HTTP error before the first word", async () => {
    const down = fakeProvider("gemini", [{ error: new ProviderError("rejected") }]);
    const { agent } = testApp({ providers: [down] });
    await upload(agent, pdf);

    const res = await ask(agent, "How can I improve?");

    expect(res.status).toBe(503);
    expect(res.get("Content-Type")).toContain("application/json");
    expect(res.body.code).toBe("AI_UNAVAILABLE");
  });

  it.each([
    ["an empty question", { turnId: randomUUID(), question: "" }],
    ["a question of spaces", { turnId: randomUUID(), question: "   " }],
    ["a turn id that is not a UUID", { turnId: "1", question: "How?" }],
    ["a missing turn id", { question: "How?" }],
    ["broken JSON", "{"],
  ])("refuses %s", async (_name, body) => {
    const gemini = fakeProvider("gemini", []);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);

    const res = await agent.post("/api/chat").type("json").send(body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_REQUEST");
    expect(gemini.calls).toHaveLength(0);
  });

  it("takes a question of 2,000 characters and refuses a longer one", async () => {
    const gemini = fakeProvider("gemini", [HELLO]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);

    const tooLong = await ask(agent, "x".repeat(2_001));
    const longest = await ask(agent, "x".repeat(2_000));

    expect(tooLong.status).toBe(400);
    expect(tooLong.body.code).toBe("QUESTION_TOO_LONG");
    expect(longest.status).toBe(200);
  });

  it("answers 410 without a session and does not call the AI", async () => {
    const gemini = fakeProvider("gemini", []);
    const { agent } = testApp({ providers: [gemini] });

    const res = await ask(agent, "How?");

    expect(res.status).toBe(410);
    expect(res.body.code).toBe("SESSION_EXPIRED");
    expect(gemini.calls).toHaveLength(0);
  });

  it("counts AI calls for the hourly limit, but not saved answers", async () => {
    const limiter = new MemoryRateLimiter();
    const gemini = fakeProvider("gemini", [HELLO]);
    const { agent } = testApp({ providers: [gemini], limiter });
    await upload(agent, pdf);
    const ip = "203.0.113.7";
    for (let i = 0; i < 199; i++) await limiter.hit("ai", ip);
    const turnId = randomUUID();
    const send = (id: string) => ask(agent, "How?", id).set("X-Forwarded-For", ip);

    expect((await send(turnId)).status).toBe(200); // the 200th call
    expect((await send(turnId)).status).toBe(200); // saved: costs nothing
    const res = await send(randomUUID()); // the 201st call

    expect(res.status).toBe(429);
    expect(res.body.code).toBe("TOO_MANY_REQUESTS");
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(gemini.calls).toHaveLength(1);
  });

  it("gives each CV 30 AI calls, so that one person cannot use up the network's hour", async () => {
    const limiter = new MemoryRateLimiter();
    const gemini = fakeProvider("gemini", Array(31).fill(HELLO)); // one for each answer
    const { app, agent } = testApp({ providers: [gemini], limiter });
    const ip = "203.0.113.7";
    for (let i = 0; i < 169; i++) await limiter.hit("ai", ip); // other people on the network
    const send = (who: typeof agent) => ask(who, "How?").set("X-Forwarded-For", ip);

    await upload(agent, pdf);
    for (let i = 0; i < 30; i++) expect((await send(agent)).status).toBe(200);
    const refused = await send(agent);
    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe("TOO_MANY_REQUESTS");
    expect(refused.body.retryAfterSeconds).toBeGreaterThan(0);

    // A classmate still gets the 200th call: the refused one did not count against the network.
    const classmate = request.agent(app);
    await upload(classmate, pdf);
    expect((await send(classmate)).status).toBe(200);
    expect(gemini.calls).toHaveLength(31);
  });

  it("does not bring back a session deleted during the answer", async () => {
    // Plays the user pressing "Start over" while the model is still writing.
    const gemini: AiProvider = {
      name: "gemini",
      async *stream() {
        yield "Add ";
        await agent.delete("/api/session");
        yield "numbers.";
      },
    };
    const { agent, store } = testApp({ providers: [gemini] });
    const id = sessionIdOf(await upload(agent, pdf));

    const res = await ask(agent, "How?");

    expect(eventsOf(res).at(-1)).toEqual({
      type: "error",
      error: expect.objectContaining({ code: "SESSION_EXPIRED" }),
    });
    expect(await store.get(id)).toBeNull();
  });
});

// Sends `before`, then stays quiet until it is cancelled. After that it sends `late`, like text
// that was already on its way. Without `late` it throws, like a cancelled fetch.
function slowProvider(before: string[], late?: string) {
  let started: (signal: AbortSignal) => void;
  const signal = new Promise<AbortSignal>((resolve) => (started = resolve));
  const provider: AiProvider = {
    name: "gemini",
    async *stream(_request, aiSignal) {
      started(aiSignal);
      yield* before;
      await new Promise((resolve) => aiSignal.addEventListener("abort", resolve));
      if (late === undefined) throw aiSignal.reason;
      yield late;
    },
  };
  return { provider, signal };
}

// The app on a real port, so that a request can be cut off in the middle.
async function startServer(provider: AiProvider) {
  const kept: Promise<unknown>[] = [];
  const keepAlive = (work: Promise<unknown>) => void kept.push(work);
  const { app, agent, store } = testApp({ providers: [provider], keepAlive });
  const id = sessionIdOf(await upload(agent, pdf));

  const server = app.listen(0);
  servers.push(server);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;

  const browser = new AbortController();
  const turnId = randomUUID();
  const response = fetch(`http://localhost:${port}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `sid=${id}` },
    body: JSON.stringify({ turnId, question: "How?" }),
    signal: browser.signal,
  });
  return { browser, response, turnId, kept, store, id };
}

describe("POST /api/chat when the browser leaves", () => {
  it.each([
    ["a provider that stops at once", undefined],
    ["text that arrives after Stop", "never shown"],
  ])("cancels the AI and saves only what was sent (%s)", async (_name, late) => {
    const ai = slowProvider(["Add "], late);
    const { browser, response, turnId, kept, store, id } = await startServer(ai.provider);
    const first = await (await response).body?.getReader().read();
    expect(new TextDecoder().decode(first?.value)).toContain("Add ");

    browser.abort();

    expect(kept).toHaveLength(1);
    await kept[0]; // what Vercel waits for before it stops the function
    expect((await ai.signal).aborted).toBe(true);
    expect((await store.get(id))?.turns).toEqual([
      { id: turnId, question: "How?", answer: "Add ", stopped: true },
    ]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("saves nothing when no word was sent yet", async () => {
    const ai = slowProvider([]);
    const { browser, response, kept, store, id } = await startServer(ai.provider);
    const signal = await ai.signal; // the model has been asked
    const failed = expect(response).rejects.toThrow();

    browser.abort();

    await failed;
    await kept[0];
    expect(signal.aborted).toBe(true);
    expect((await store.get(id))?.turns).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });
});
