import { afterEach, describe, expect, it, vi } from "vitest";
import { createProviders, mostNeurons } from "../../src/ai/providers.js";

const cloudflare = { apiKey: "test-token", accountId: "abc123" };
const all = { cloudflare, vercel: true };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the providers", () => {
  const names = (config: Parameters<typeof createProviders>[0]) =>
    createProviders(config).map(({ name }) => name);

  it("are tried in this order: Gemma, Llama, then Vercel", () => {
    expect(names(all)).toEqual(["gemma", "llama", "vercel"]);
  });

  it("are left out when they are not set up", () => {
    expect(names({ cloudflare, vercel: false })).toEqual(["gemma", "llama"]);
    expect(names({ cloudflare: null, vercel: true })).toEqual(["vercel"]);
    expect(names({ cloudflare: null, vercel: false })).toEqual([]);
  });

  // Workers AI cannot stream in JSON mode, and Gemma thinks unless told not to.
  it.each([
    [0, "@cf/google/gemma-4-26b-a4b-it"],
    [1, "@cf/meta/llama-4-scout-17b-16e-instruct"],
  ])("call Cloudflare in the account, without JSON mode and thinking (%i)", async (index, model) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", fetch);
    const request = {
      messages: [{ role: "user" as const, content: "Hi" }],
      maxOutputTokens: 100,
      json: { name: "review", schema: { type: "object" } },
    };
    const provider = createProviders(all)[index]!;
    for await (const chunk of provider.stream(request, new AbortController().signal)) void chunk;

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1/chat/completions");
    expect(JSON.parse(String(init?.body))).toEqual({
      model,
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 100,
      chat_template_kwargs: { enable_thinking: false },
    });
  });
});

describe("Vercel", () => {
  // The privacy page names the one company that may run the model, and says that nobody trains on it.
  it("gets the token of the site, and may only use Parasail, without training", async () => {
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 3600 }));
    const token = `e30.${payload.toString("base64url")}.signature`;
    vi.stubEnv("VERCEL_OIDC_TOKEN", token);
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("data: [DONE]\n\n"));
    vi.stubGlobal("fetch", fetch);
    const provider = createProviders({ cloudflare: null, vercel: true })[0]!;
    const request = { messages: [{ role: "user" as const, content: "Hi" }], maxOutputTokens: 100 };
    for await (const chunk of provider.stream(request, new AbortController().signal)) void chunk;

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${token}`);
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "google/gemma-4-26b-a4b-it",
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 100,
      reasoning: { enabled: false },
      providerOptions: { gateway: { only: ["parasail"], disallowPromptTraining: true } },
    });
  });
});

describe("mostNeurons", () => {
  // 3,000 characters are at most 1,000 tokens by our rough count.
  const request = {
    messages: [
      { role: "system" as const, content: "a".repeat(1_000) },
      { role: "user" as const, content: "b".repeat(2_000) },
    ],
    maxOutputTokens: 1_000,
  };

  it("adds the whole input and the longest answer, at the price of the model", () => {
    expect(mostNeurons("gemma", request)).toBeCloseTo(9.091 + 27.273, 1);
    expect(mostNeurons("llama", request)).toBeCloseTo(24.545 + 77.273, 1);
  });
});
