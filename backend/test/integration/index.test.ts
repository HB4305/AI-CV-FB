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

const answer = { choices: [{ delta: { content: "Add numbers." }, finish_reason: "stop" }] };

it("stops calling the model when the requests of the day are used up", async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const model = vi.fn(async () => new Response(`data: ${JSON.stringify(answer)}\n\n`));
  vi.stubGlobal("fetch", model);
  // Cloudflare only, data in memory, any free port.
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("PORT", "0");
  const { default: app } = await import("../../src/index.js");
  const agent = request.agent(app);
  await upload(agent, await makePdf({ text: LONG_CV }));

  // A new address every 30 questions, so that the hourly limit for one address is not reached.
  const ask = (number: number) =>
    agent
      .post("/api/chat")
      .set("X-Forwarded-For", `10.0.0.${Math.floor(number / 30)}`)
      .send({ turnId: randomUUID(), question: "How?" });
  for (let number = 0; number < 100; number++) expect((await ask(number)).status).toBe(200);
  const refused = await ask(100);

  expect(refused.body).toMatchObject({ code: "DAILY_LIMIT_REACHED" });
  expect(model).toHaveBeenCalledTimes(100);
});
