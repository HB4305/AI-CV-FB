import { afterEach, describe, expect, it, vi } from "vitest";
import { createProviders, mostNeurons } from "../../src/ai/providers.js";

const cloudflare = { apiKey: "test-token", accountId: "abc123" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the providers", () => {
  it("are tried in this order: Gemma, then Llama", () => {
    expect(createProviders(cloudflare).map(({ name }) => name)).toEqual(["gemma", "llama"]);
  });

  it("are left out without a key", () => {
    expect(createProviders(null)).toEqual([]);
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
    const provider = createProviders(cloudflare)[index]!;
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
