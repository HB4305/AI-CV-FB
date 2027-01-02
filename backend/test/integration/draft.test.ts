import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryHistoryStore } from "../../src/history/historyStore.js";
import { ProviderError, type AiProvider } from "../../src/ai/types.js";
import { DRAFT_ANSWER } from "../helpers/draft.js";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload } from "../helpers/testApp.js";

const ANSWER = { chunks: [DRAFT_ANSWER] };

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

describe("POST /api/cv-draft", () => {
  it("returns the improved CV, and the same one again without another AI call", async () => {
    const ai = fakeProvider("ai", [{ ...ANSWER, tokens: 900 }]);
    const { agent } = testApp({ providers: [ai] });
    await upload(agent, pdf);

    const first = await agent.post("/api/cv-draft");
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ name: "ALEX EXAMPLE", tokens: 900 });
    // 25 people are not in the CV.
    expect(first.body.sections[0].entries[0].bullets[0]).toMatchObject({
      text: "Built **internal web tools** with TypeScript, React and Node.js, used by [X] people.",
      changed: true,
    });

    expect((await agent.post("/api/cv-draft")).body).toEqual(first.body);
    expect(ai.calls).toHaveLength(1);
    // The CV is data between tags, and the instructions come after it.
    const [system, cv, task] = ai.calls[0]!.messages;
    expect(system!.content).not.toContain("Example Company");
    expect(cv!.content).toMatch(/^<cv_[\w-]+>\n[^]*Example Company/);
    expect(task!.content).not.toContain("Example Company");
  });

  it("uses the next model when the first writes something else", async () => {
    const first = fakeProvider("first", [{ chunks: ["I can't help with that."] }]);
    const second = fakeProvider("second", [ANSWER]);
    const { agent } = testApp({ providers: [first, second] });
    await upload(agent, pdf);
    expect((await agent.post("/api/cv-draft")).body.name).toBe("ALEX EXAMPLE");
  });

  it("follows the review in the language of the page", async () => {
    const original = "Reduced page load time by 40 percent and wrote automated tests for the checkout flow.";
    const review = (rewritten: string) => ({
      chunks: [JSON.stringify({ ...VALID_REVIEW, rewrittenBullets: [{ original, rewritten, reason: "r" }, ...VALID_REVIEW.rewrittenBullets.slice(1)] })],
    });
    const ai = fakeProvider("ai", [review("Cut load time by 40 percent."), review("Made pages 40 percent faster."), ANSWER]);
    const { agent } = testApp({ providers: [ai] });
    await upload(agent, pdf);
    await agent.post("/api/review").send({ language: "en" });
    await agent.post("/api/review").send({ language: "vi" });

    const { body } = await agent.post("/api/cv-draft").send({ language: "vi" });
    expect(body.sections[0].entries[0].bullets[1]).toMatchObject({ text: "Made pages 40 percent faster.", original });
    const messages = ai.calls[2]!.messages;
    expect(messages.some(({ role, content }) => role === "assistant" && content.includes("Made pages"))).toBe(true);
    expect(messages.at(-1)!.content).toContain("rewrittenBullets");
  });

  describe("when a model loses a big part of the CV", () => {
    const WITHOUT_BULLETS = DRAFT_ANSWER.replace(/^- .*\n/gm, "");
    const IN_VIETNAMESE = DRAFT_ANSWER.replace(/^- Built.*$/m, "- Xây dựng công cụ nội bộ cho công ty.").replace(
      /^- Reduced.*$/m,
      "- Giảm thời gian tải trang và viết kiểm thử tự động.",
    );

    it.each([
      ["leaves sentences out", WITHOUT_BULLETS],
      ["writes them in another language", IN_VIETNAMESE],
    ])("uses the next model when the first %s", async (_, answer) => {
      const first = fakeProvider("first", [{ chunks: [answer], tokens: 500 }]);
      const second = fakeProvider("second", [{ ...ANSWER, tokens: 900 }]);
      const { agent } = testApp({ providers: [first, second] });
      await upload(agent, pdf);
      const { body } = await agent.post("/api/cv-draft");
      expect(body.sections[0].entries[0].bullets[0].text).toContain("internal web tools");
      expect(body).toMatchObject({ missing: [], tokens: 1400 });
    });

    it("returns the fullest one, with the lines that are gone, when no model does better", async () => {
      const worse = WITHOUT_BULLETS.replace(/## EDUCATION[^]*/, "");
      const providers = [worse, WITHOUT_BULLETS].map((text, i) => fakeProvider(`ai${i}`, [{ chunks: [text] }]));
      const { agent } = testApp({ providers });
      await upload(agent, pdf);
      const { status, body } = await agent.post("/api/cv-draft");
      expect(status).toBe(200);
      expect(body.sections).toHaveLength(2);
      expect(body.missing.length).toBeGreaterThan(0);
    });
  });

  it("can be asked for again after the AI failed", async () => {
    const ai = fakeProvider("ai", [{ error: new ProviderError("rejected") }, ANSWER]);
    const { agent } = testApp({ providers: [ai] });
    await upload(agent, pdf);
    expect((await agent.post("/api/cv-draft")).body.code).toBe("AI_UNAVAILABLE");
    expect((await agent.post("/api/cv-draft")).status).toBe(200);
  });

  it("refuses a CV of which only the start was read, and says so after a reload", async () => {
    const ai = fakeProvider("ai", []);
    const { agent } = testApp({ providers: [ai] });
    const long = Array.from({ length: 30 }, () => LONG_CV.replaceAll("\n", " ")).join("\n");
    const res = await upload(agent, await makePdf({ text: long, pages: 4 }));
    expect(res.body.truncated).toBe(true);

    expect((await agent.post("/api/cv-draft")).body.code).toBe("CV_TOO_LONG");
    expect((await agent.get("/api/session")).body.truncated).toBe(true);
    expect(ai.calls).toHaveLength(0);
  });

  it("needs a session", async () => {
    const { agent } = testApp();
    const res = await agent.post("/api/cv-draft");
    expect([res.status, res.body.code]).toEqual([410, "SESSION_EXPIRED"]);
  });

  it("is deleted with the CV and never reaches the history", async () => {
    const history = new MemoryHistoryStore();
    const save = vi.spyOn(history, "save");
    const { agent, store } = testApp({ history, providers: [fakeProvider("ai", [ANSWER])] });
    const id = sessionIdOf(await upload(agent, pdf));
    await agent.post("/api/cv-draft");
    expect((await store.get(id))?.draft?.name).toBe("ALEX EXAMPLE");
    expect(save).not.toHaveBeenCalled();

    await agent.delete("/api/session");
    expect(await store.get(id)).toBeNull();
  });

  it("does not bring a deleted CV back", async () => {
    let finish = () => {};
    const ai: AiProvider = {
      name: "ai",
      async *stream() {
        await new Promise<void>((resolve) => (finish = resolve));
        yield DRAFT_ANSWER;
      },
    };
    const { agent, store } = testApp({ providers: [ai] });
    const id = sessionIdOf(await upload(agent, pdf));
    const asked = agent.post("/api/cv-draft").then((res) => res);
    await vi.waitFor(() => expect(finish.toString()).not.toBe("() => {}"));
    await store.delete(id);
    finish();
    expect((await asked).body.code).toBe("SESSION_EXPIRED");
  });
});
