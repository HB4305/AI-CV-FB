import { afterEach, describe, expect, it, vi } from "vitest";
import { createProviders } from "../../src/ai/providers.js";

const gemini = { apiKey: "test-key", model: "a" };
const cloudflare = { apiKey: "test-token", accountId: "abc123", model: "@cf/test/model" };
const names = (access: Parameters<typeof createProviders>[0]) =>
  createProviders(access).map((provider) => provider.name);

afterEach(() => {
  vi.unstubAllGlobals();
});

// What one provider sends when the answer has to be JSON.
async function requestOf(access: Parameters<typeof createProviders>[0]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("data: [DONE]\n\n"));
  vi.stubGlobal("fetch", fetch);
  const [provider] = createProviders(access);
  const request = {
    messages: [{ role: "user" as const, content: "Hi" }],
    maxOutputTokens: 100,
    json: { name: "review", schema: { type: "object" } },
  };
  for await (const chunk of provider!.stream(request, new AbortController().signal)) void chunk;

  const [url, init] = fetch.mock.calls[0]!;
  return { url, body: JSON.parse(String(init?.body)) as Record<string, unknown> };
}

describe("the providers", () => {
  it("are tried in this order: Gemini, then Cloudflare", () => {
    expect(names({ gemini, cloudflare })).toEqual(["gemini", "cloudflare"]);
  });

  it("leave out a provider without a key", () => {
    expect(names({ gemini: null, cloudflare })).toEqual(["cloudflare"]);
    expect(names({ gemini: null, cloudflare: null })).toEqual([]);
  });

  it("force Gemini to follow the schema", async () => {
    const { body } = await requestOf({ gemini, cloudflare: null });

    expect(body).toMatchObject({ reasoning_effort: "minimal" });
    expect(body.response_format).toMatchObject({ type: "json_schema" });
  });

  // Workers AI cannot stream in JSON mode, and its model thinks unless told not to.
  it("call Cloudflare in the account, without JSON mode and without thinking", async () => {
    const { url, body } = await requestOf({ gemini: null, cloudflare });

    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1/chat/completions");
    expect(body).toEqual({
      model: "@cf/test/model",
      messages: [{ role: "user", content: "Hi" }],
      stream: true,
      stream_options: { include_usage: true },
      max_completion_tokens: 100,
      chat_template_kwargs: { enable_thinking: false },
    });
  });
});
