import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, testApp, upload } from "../helpers/testApp.js";

const CONTRACT = [
  "Service agreement between two invented companies.",
  "The first party delivers office chairs every month and the second party pays within thirty days.",
  "Either side may end this agreement with a written notice of four weeks.",
  "Both sides sign two copies of this agreement and keep one of them each.",
].join("\n");

let cv: Uint8Array;
let contract: Uint8Array;
beforeAll(async () => {
  cv = await makePdf({ text: LONG_CV });
  contract = await makePdf({ text: CONTRACT });
});

describe("a file that does not look like a CV", () => {
  it("is kept, and the page is told", async () => {
    const { agent } = testApp();

    const res = await upload(agent, contract);

    expect(res.status).toBe(201);
    expect(res.body.looksLikeCv).toBe(false);
  });

  it("says nothing special about a CV", async () => {
    const { agent } = testApp();

    expect((await upload(agent, cv)).body.looksLikeCv).toBe(true);
    expect((await agent.get("/api/session")).body).toEqual({ reviews: {}, turns: [] });
  });

  it("is still warned about after a reload, until the user has it reviewed", async () => {
    const ai = fakeProvider("fake", [{ chunks: [JSON.stringify(VALID_REVIEW)] }]);
    const { agent } = testApp({ providers: [ai] });
    await upload(agent, contract);

    expect((await agent.get("/api/session")).body.looksLikeCv).toBe(false);
    expect((await agent.post("/api/review").send({})).status).toBe(200);
    expect((await agent.get("/api/session")).body.looksLikeCv).toBeUndefined();
  });
});

describe("the browser's number for the history", () => {
  const send = (agent: ReturnType<typeof request.agent>, notice?: string) => {
    const req = agent.post("/api/cv").attach("cv", Buffer.from(cv), "cv.pdf");
    return notice === undefined ? req : req.set("X-Privacy-Notice", notice);
  };
  const visitorCookie = (res: request.Response) =>
    ([] as string[]).concat(res.get("Set-Cookie") ?? []).find((c) => c.startsWith("visitor_id="));

  it("is set for 30 days, hidden from scripts and sent with uploads only", async () => {
    const { agent } = testApp();

    const cookie = visitorCookie(await send(agent, "history-visitor"))!;

    expect(cookie).toMatch(/^visitor_id=[0-9a-f-]{36};/);
    expect(cookie).toContain("Max-Age=2592000");
    expect(cookie).toContain("Path=/api/cv");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
  });

  it("stays the same for one browser", async () => {
    const { agent } = testApp();

    const first = visitorCookie(await send(agent, "history-visitor"))!.split(";")[0];
    const second = visitorCookie(await send(agent, "history-visitor"))!.split(";")[0];

    expect(second).toBe(first);
  });

  it.each([[undefined], ["history"]])("is not set for a page with the notice %s", async (notice) => {
    const { agent } = testApp();

    expect(visitorCookie(await send(agent, notice))).toBeUndefined();
  });
});
