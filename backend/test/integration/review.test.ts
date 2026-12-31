import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, type AiProvider } from "../../src/ai/types.js";
import { MemoryRateLimiter } from "../../src/rateLimit.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload } from "../helpers/testApp.js";

const ANSWER = { chunks: [JSON.stringify(VALID_REVIEW)] };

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

describe("POST /api/review", () => {
  it("returns the review and keeps it in the session", async () => {
    const gemini = fakeProvider("gemini", [ANSWER]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);

    const res = await agent.post("/api/review");

    expect(res.status).toBe(200);
    expect(res.body).toEqual(VALID_REVIEW);
    expect((await agent.get("/api/session")).body.reviews).toEqual({ en: VALID_REVIEW });
  });

  it("writes the review in the language of the page, and keeps both", async () => {
    const vietnamese = { ...VALID_REVIEW, verdict: "CV rõ ràng." };
    const gemini = fakeProvider("gemini", [ANSWER, { chunks: [JSON.stringify(vietnamese)] }]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);
    const review = (language: string) => agent.post("/api/review").send({ language });

    expect((await review("en")).body).toEqual(VALID_REVIEW);
    expect((await review("vi")).body).toEqual(vietnamese);
    // The second call got the first review, so that the advice stays the same.
    expect(gemini.calls[1]!.messages[0]!.content).toContain("Answer in Vietnamese");
    expect(gemini.calls[1]!.messages[2]).toEqual({
      role: "assistant",
      content: JSON.stringify(VALID_REVIEW),
    });

    // Neither is asked for again.
    expect((await review("en")).body).toEqual(VALID_REVIEW);
    expect((await review("vi")).body).toEqual(vietnamese);
    expect(gemini.calls).toHaveLength(2);
    expect((await agent.get("/api/session")).body.reviews).toEqual({
      en: VALID_REVIEW,
      vi: vietnamese,
    });
  });

  it("refuses a language it does not have", async () => {
    const gemini = fakeProvider("gemini", []);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);

    const res = await agent.post("/api/review").send({ language: "fr" });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_REQUEST");
    expect(gemini.calls).toHaveLength(0);
  });

  it("asks for 2,000 tokens of JSON that follows the schema", async () => {
    const gemini = fakeProvider("gemini", [ANSWER]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);

    await agent.post("/api/review");

    expect(gemini.calls[0]).toMatchObject({
      maxOutputTokens: 2_000,
      json: { name: "review", schema: { type: "object" } },
    });
  });

  it("answers 410 without a session and does not call the AI", async () => {
    const gemini = fakeProvider("gemini", []);
    const { agent } = testApp({ providers: [gemini] });

    const res = await agent.post("/api/review");

    expect(res.status).toBe(410);
    expect(res.body.code).toBe("SESSION_EXPIRED");
    expect(gemini.calls).toHaveLength(0);
  });

  it("does not call the AI a second time", async () => {
    const gemini = fakeProvider("gemini", [ANSWER]);
    const { agent } = testApp({ providers: [gemini] });
    await upload(agent, pdf);
    await agent.post("/api/review");

    const res = await agent.post("/api/review");

    expect(res.body).toEqual(VALID_REVIEW);
    expect(gemini.calls).toHaveLength(1);
  });

  it("asks Cloudflare when Gemini is rate limited", async () => {
    const gemini = fakeProvider("gemini", [{ error: new ProviderError("rate_limit") }]);
    const cloudflare = fakeProvider("cloudflare", [ANSWER]);
    const { agent } = testApp({ providers: [gemini, cloudflare] });
    await upload(agent, pdf);

    const res = await agent.post("/api/review");

    expect(res.body).toEqual(VALID_REVIEW);
    expect(cloudflare.calls).toHaveLength(1);
  });

  it("allows 200 AI calls an hour from one address", async () => {
    const limiter = new MemoryRateLimiter();
    const gemini = fakeProvider("gemini", [ANSWER]);
    const { agent } = testApp({ providers: [gemini], limiter });
    const ip = "203.0.113.7";
    for (let i = 0; i < 199; i++) await limiter.hit("ai", ip);
    const review = () => agent.post("/api/review").set("X-Forwarded-For", ip);

    await upload(agent, pdf);
    expect((await review()).status).toBe(200); // the 200th call
    expect((await review()).status).toBe(200); // a saved review costs nothing

    await upload(agent, pdf);
    const res = await review(); // the 201st call

    expect(res.status).toBe(429);
    expect(res.body.code).toBe("TOO_MANY_REQUESTS");
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(gemini.calls).toHaveLength(1);
  });

  it("does not save the review when the session is deleted during the call", async () => {
    // Plays the user pressing "Start over" while the model is still writing.
    const gemini: AiProvider = {
      name: "gemini",
      async *stream() {
        await agent.delete("/api/session");
        yield JSON.stringify(VALID_REVIEW);
      },
    };
    const { agent, store } = testApp({ providers: [gemini] });
    const id = sessionIdOf(await upload(agent, pdf));

    const res = await agent.post("/api/review");

    expect(res.status).toBe(410);
    expect(res.body.code).toBe("SESSION_EXPIRED");
    expect(await store.get(id)).toBeNull();
  });
});
