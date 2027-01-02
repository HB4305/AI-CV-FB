// The server as it is really put together in index.ts. Only the network to the model is fake.
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { makePdf } from "../helpers/makePdf.js";
import { LONG_CV, upload } from "../helpers/testApp.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = {
  choices: [{ delta: { content: "Add numbers." }, finish_reason: "stop" }],
  usage: { total_tokens: 450, neurons: 2_400 },
};

// Starts the app with data in memory on any free port, and uploads a CV.
async function start(model: typeof fetch, env: Record<string, string> = {}) {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", model);
  const settings = {
    GEMINI_API_KEY: "old-key", // must do nothing
    CLOUDFLARE_ACCOUNT_ID: "account",
    CLOUDFLARE_API_TOKEN: "token",
    VERCEL_OIDC_TOKEN: "",
    DATABASE_URL: "",
    PORT: "0",
    ...env,
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  vi.resetModules(); // each test gets its own counter
  const { default: app } = await import("../../src/index.js");
  const agent = request.agent(app);
  await upload(agent, await makePdf({ text: LONG_CV }));
  return () => agent.post("/api/chat").send({ turnId: randomUUID(), question: "How?" });
}

it("stops calling the model when the neurons of the day are used up", async () => {
  const model = vi.fn(async (_url: unknown) => new Response(`data: ${JSON.stringify(answer)}\n\n`));
  const ask = await start(model);

  // Four answers cost 9,600. The 400 that are left are enough to start a fifth, and then none.
  for (let number = 0; number < 5; number++) expect((await ask()).status).toBe(200);
  const refused = await ask();

  expect(refused.body).toMatchObject({ code: "DAILY_LIMIT_REACHED" });
  expect(model).toHaveBeenCalledTimes(5);
  for (const [url] of model.mock.calls) expect(url).toContain("https://api.cloudflare.com/");
});

const payload = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).toString("base64url");
const VERCEL_OIDC_TOKEN = `e30.${payload}.signature`;

// Cloudflare has no neurons left. Vercel answers with what the test gives.
const spentCloudflare = (vercel: () => Response) =>
  vi.fn(async (url: unknown) =>
    String(url).startsWith("https://ai-gateway.vercel.sh/")
      ? vercel()
      : new Response(JSON.stringify({ errors: [{ code: 4006 }] }), { status: 429 }),
  );

it("goes on with Vercel, without a limit of its own, when Cloudflare has nothing left", async () => {
  const model = spentCloudflare(() => new Response(`data: ${JSON.stringify(answer)}\n\n`));
  const ask = await start(model, { VERCEL_OIDC_TOKEN });

  for (let number = 0; number < 6; number++) expect((await ask()).text).toContain("Add numbers.");
});

it("says that the day is used up when Vercel has no card or no credit either", async () => {
  const body = { error: { type: "customer_verification_required" } };
  const model = spentCloudflare(() => new Response(JSON.stringify(body), { status: 403 }));
  const ask = await start(model, { VERCEL_OIDC_TOKEN });

  expect((await ask()).body).toMatchObject({ code: "DAILY_LIMIT_REACHED" });
});
