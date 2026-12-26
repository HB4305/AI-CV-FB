// Token counts, and the daily limit that all visitors share.
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createGateway } from "../../src/ai/gateway.js";
import type { AiProvider } from "../../src/ai/types.js";
import { MemoryRateLimiter, takeDailyQuota } from "../../src/rateLimit.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, testApp, upload, type TestAgent } from "../helpers/testApp.js";

const REVIEW = { chunks: [JSON.stringify(VALID_REVIEW)], tokens: 3210 };
const HELLO = { chunks: ["Add numbers."], tokens: 450 };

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

const ask = (agent: TestAgent) =>
  agent.post("/api/chat").send({ turnId: randomUUID(), question: "How can I improve?" });

describe("token usage", () => {
  it("sends the count with the review and keeps it in the session", async () => {
    const { agent } = testApp({ providers: [fakeProvider("gemini", [REVIEW])] });
    await upload(agent, pdf);

    const res = await agent.post("/api/review");

    expect(res.body).toEqual({ ...VALID_REVIEW, tokens: 3210 });
    expect((await agent.get("/api/session")).body.reviews.en.tokens).toBe(3210);
  });

  it("sends the count at the end of an answer and keeps it with the turn", async () => {
    const { agent } = testApp({ providers: [fakeProvider("gemini", [HELLO])] });
    await upload(agent, pdf);

    const res = await ask(agent);

    expect(res.text).toContain('data: {"type":"done","tokens":450}');
    expect((await agent.get("/api/session")).body.turns[0].tokens).toBe(450);
  });

  it("adds up the tokens when a second model has to write the review", async () => {
    const unreadable = fakeProvider("gemini", [{ chunks: ["not JSON"], tokens: 100 }]);
    const good = fakeProvider("cloudflare", [REVIEW]);
    const { agent } = testApp({ providers: [unreadable, good] });
    await upload(agent, pdf);

    const res = await agent.post("/api/review");

    expect(res.body.tokens).toBe(3310);
  });

  it("sends the count again with an answer that is sent again", async () => {
    const { agent } = testApp({ providers: [fakeProvider("gemini", [HELLO])] });
    await upload(agent, pdf);
    const turn = { turnId: randomUUID(), question: "How can I improve?" };
    await agent.post("/api/chat").send(turn);

    const again = await agent.post("/api/chat").send(turn);

    expect(again.text).toContain('data: {"type":"done","tokens":450}');
  });

  it("does not send the count of the review to the model", async () => {
    const gemini = fakeProvider("gemini", [REVIEW, HELLO, REVIEW]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);
    await agent.post("/api/review");

    await ask(agent);
    await agent.post("/api/review").send({ language: "vi" });

    for (const call of gemini.calls) {
      expect(JSON.stringify(call.messages)).not.toContain("3210");
    }
    expect(gemini.calls).toHaveLength(3);
  });
});

describe("the daily limit", () => {
  // The real gateway and counter, with the day already used up.
  async function spentApp(provider: AiProvider) {
    const limiter = new MemoryRateLimiter();
    while (await takeDailyQuota(limiter, "cloudflare"));
    const allow = (name: string) => takeDailyQuota(limiter, name);
    return testApp({ limiter, ai: createGateway({ providers: [provider], allow }) });
  }

  it.each(["/api/review", "/api/chat"])("refuses %s without calling a model", async (path) => {
    const cloudflare = fakeProvider("cloudflare", []);
    const { agent } = await spentApp(cloudflare);
    await upload(agent, pdf);

    const res = await agent.post(path).send({ turnId: randomUUID(), question: "How?" });

    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ code: "DAILY_LIMIT_REACHED", retryable: true });
    expect(cloudflare.calls).toHaveLength(0);
  });
});
