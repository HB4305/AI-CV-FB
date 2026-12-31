// The server as it is really put together in index.ts. Only the network to the model is fake.
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, expect, it, vi } from "vitest";
import { makePdf } from "../helpers/makePdf.js";
import { LONG_CV, upload } from "../helpers/testApp.js";

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = {
  choices: [{ delta: { content: "Add numbers." }, finish_reason: "stop" }],
  usage: { total_tokens: 450, neurons: 2_400 },
};

it("stops calling the model when the neurons of the day are used up", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const model = vi.fn(async (_url: string) => new Response(`data: ${JSON.stringify(answer)}\n\n`));
  vi.stubGlobal("fetch", model);
  // Data in memory, any free port. The old Gemini key must do nothing.
  vi.stubEnv("GEMINI_API_KEY", "old-key");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("PORT", "0");
  const { default: app } = await import("../../src/index.js");
  const agent = request.agent(app);
  await upload(agent, await makePdf({ text: LONG_CV }));

  const ask = () => agent.post("/api/chat").send({ turnId: randomUUID(), question: "How?" });
  // Four answers cost 9,600. The 400 that are left are enough to start a fifth, and then none.
  for (let number = 0; number < 5; number++) expect((await ask()).status).toBe(200);
  const refused = await ask();

  expect(refused.body).toMatchObject({ code: "DAILY_LIMIT_REACHED" });
  expect(model).toHaveBeenCalledTimes(5);
  for (const [url] of model.mock.calls) expect(url).toContain("https://api.cloudflare.com/");
});
