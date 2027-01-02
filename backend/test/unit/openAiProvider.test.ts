import { describe, expect, it, vi } from "vitest";
import { createOpenAiProvider } from "../../src/ai/openAiProvider.js";
import { ProviderError, type AiRequest, type Usage } from "../../src/ai/types.js";

const API_KEY = "test-secret-key";

const request: AiRequest = {
  messages: [{ role: "user", content: "Hello" }],
  maxOutputTokens: 100,
};

const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`;

// A streamed answer, one event per argument.
function sse(...events: string[]): Response {
  return new Response(events.map((event) => `${event}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

const answers = (response: Response) => vi.fn<typeof fetch>(async () => response);

function providerWith(
  fetch: typeof globalThis.fetch,
  options: Partial<Parameters<typeof createOpenAiProvider>[0]> = {},
) {
  return createOpenAiProvider({
    name: "fake",
    baseUrl: "https://ai.example/v1",
    apiKey: API_KEY,
    model: "test-model",
    fetch,
    ...options,
  });
}

async function collect(values: AsyncIterable<string>): Promise<string[]> {
  const result: string[] = [];
  for await (const value of values) result.push(value);
  return result;
}

const run = (fetch: typeof globalThis.fetch, signal = new AbortController().signal) =>
  collect(providerWith(fetch).stream(request, signal));

// Returns what was thrown, so that a test can look at its fields.
async function failure(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => expect.unreachable("expected an error"),
    (error: unknown) => error,
  );
}

function sentBody(fetch: ReturnType<typeof answers>): Record<string, unknown> {
  return JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
}

describe("createOpenAiProvider: the request", () => {
  it("posts a streaming chat completion with the API key", async () => {
    const fetch = answers(sse("data: [DONE]"));

    await run(fetch);

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://ai.example/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${API_KEY}`);
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(sentBody(fetch)).toEqual({
      model: "test-model",
      messages: request.messages,
      stream: true,
      max_completion_tokens: 100,
      stream_options: { include_usage: true },
    });
  });

  it("asks for the key again for each request when the key changes", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => sse("data: [DONE]"));
    let number = 0;
    const provider = providerWith(fetch, { apiKey: async () => `key-${++number}` });

    await collect(provider.stream(request, new AbortController().signal));
    await collect(provider.stream(request, new AbortController().signal));

    const sent = fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get("Authorization"));
    expect(sent).toEqual(["Bearer key-1", "Bearer key-2"]);
  });

  it("is rejected, without a request, when there is no key to get", async () => {
    const fetch = answers(sse("data: [DONE]"));
    const provider = providerWith(fetch, {
      apiKey: () => Promise.reject(new Error("no token here")),
    });

    const error = await failure(collect(provider.stream(request, new AbortController().signal)));

    expect(error).toMatchObject({ kind: "rejected" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts a base URL that ends with a slash", async () => {
    const fetch = answers(sse("data: [DONE]"));

    await collect(
      providerWith(fetch, { baseUrl: "https://ai.example/v1/" }).stream(
        request,
        new AbortController().signal,
      ),
    );

    expect(fetch.mock.calls[0]?.[0]).toBe("https://ai.example/v1/chat/completions");
  });

  it("adds the settings that only one provider understands", async () => {
    const fetch = answers(sse("data: [DONE]"));

    await collect(
      providerWith(fetch, { extraBody: { reasoning_effort: "minimal" } }).stream(
        request,
        new AbortController().signal,
      ),
    );

    expect(sentBody(fetch).reasoning_effort).toBe("minimal");
  });

  const json = { name: "review", schema: { type: "object" } };

  it.each([
    [true, { type: "json_schema", json_schema: json }],
    [false, undefined],
  ])("sends the schema only when the provider can use it: %s", async (jsonSchema, format) => {
    const fetch = answers(sse("data: [DONE]"));

    await collect(
      providerWith(fetch, { jsonSchema }).stream({ ...request, json }, new AbortController().signal),
    );

    expect(sentBody(fetch).response_format).toEqual(format);
  });
});

describe("createOpenAiProvider: the answer", () => {
  it("yields the text of each chunk and stops at [DONE]", async () => {
    const fetch = answers(sse(delta("Hel"), delta("lo"), "data: [DONE]", delta("ignored")));

    expect(await run(fetch)).toEqual(["Hel", "lo"]);
  });

  it("keeps digits that arrive as numbers, 0 too", async () => {
    const pieces = ["090", 0, " ", 4, ".", 0].map((content) =>
      `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`,
    );
    const chunks = await run(answers(sse(...pieces, "data: [DONE]")));
    expect(chunks.join("")).toBe("0900 4.0");
  });

  it("skips chunks without text", async () => {
    const fetch = answers(
      sse(
        'data: {"choices":[{"delta":{"role":"assistant"}}]}',
        'data: {"choices":[{"delta":{"reasoning":"thinking"}}]}',
        delta(""),
        delta("Hi"),
        'data: {"choices":[]}',
        "data: [DONE]",
      ),
    );

    expect(await run(fetch)).toEqual(["Hi"]);
  });

  it("accepts an answer that ends with a finish reason and no [DONE]", async () => {
    const fetch = answers(
      sse(delta("Hi"), 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}'),
    );

    expect(await run(fetch)).toEqual(["Hi"]);
  });
});

describe("createOpenAiProvider: failures", () => {
  async function failureOf(fetch: typeof globalThis.fetch) {
    const error = await failure(run(fetch));
    expect(error).toBeInstanceOf(ProviderError);
    return error as ProviderError;
  }

  const status = (code: number, headers: Record<string, string> = {}) =>
    answers(new Response("details", { status: code, headers }));

  it("reports 429 with the time to wait", async () => {
    const error = await failureOf(status(429, { "Retry-After": "2" }));

    expect(error.kind).toBe("rate_limit");
    expect(error.retryAfterMs).toBe(2000);
  });

  it.each([{}, { "Retry-After": "soon" }, { "Retry-After": "" }] as Record<string, string>[])(
    "reports 429 without a usable Retry-After (%o) with no time",
    async (headers) => {
      const error = await failureOf(status(429, headers));

      expect(error.kind).toBe("rate_limit");
      expect(error.retryAfterMs).toBeUndefined();
    },
  );

  it("reports the free quota of the day as used up, and not as a short wait", async () => {
    const body = { errors: [{ message: "you have used up your daily free allocation", code: 4006 }] };
    const response = new Response(JSON.stringify(body), { status: 429 });
    expect((await failureOf(answers(response))).kind).toBe("quota");
  });

  it("reports a 402, no credit left, as used up", async () => {
    expect((await failureOf(status(402))).kind).toBe("quota");
  });

  // Vercel gives the free credit only to an account with a card.
  it("reports credit that was never unlocked as used up", async () => {
    const body = { error: { message: "Add a card", type: "customer_verification_required" } };
    const response = new Response(JSON.stringify(body), { status: 403 });
    expect((await failureOf(answers(response))).kind).toBe("quota");
  });

  it.each([
    [500, "server"],
    [503, "server"],
    [400, "rejected"],
    [401, "rejected"],
    [403, "rejected"],
    [404, "rejected"],
  ])("reports status %i as %s", async (code, kind) => {
    expect((await failureOf(status(code))).kind).toBe(kind);
  });

  it("reports a failed request as a network error", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new TypeError("fetch failed");
    });

    expect((await failureOf(fetch)).kind).toBe("network");
  });

  it("reports a connection lost in the middle as a network error", async () => {
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) return controller.error(new TypeError("terminated"));
        sent = true;
        controller.enqueue(new TextEncoder().encode(`${delta("Hel")}\n\n`));
      },
    });

    expect((await failureOf(answers(new Response(body)))).kind).toBe("network");
  });

  it("reports a stream that just stops as a network error", async () => {
    expect((await failureOf(answers(sse(delta("Hel"))))).kind).toBe("network");
  });

  it.each([
    ["an error inside the stream", 'data: {"error":{"message":"overloaded"}}'],
    ["a chunk that is not JSON", "data: {oops"],
  ])("reports %s as a server error", async (_case, event) => {
    expect((await failureOf(answers(sse(event)))).kind).toBe("server");
  });

  it("reports an answer without a body as a server error", async () => {
    expect((await failureOf(answers(new Response(null)))).kind).toBe("server");
  });

  it("never puts the API key or the provider's text in the error", async () => {
    const leaky = `bad key ${API_KEY}`;
    const failures = [
      answers(new Response(leaky, { status: 401 })),
      answers(sse(`data: ${JSON.stringify({ error: { message: leaky } })}`)),
      vi.fn<typeof globalThis.fetch>(async () => {
        throw new TypeError(leaky);
      }),
    ];

    for (const fetch of failures) {
      const error = await failureOf(fetch);
      const everything = JSON.stringify(error, Object.getOwnPropertyNames(error));
      expect(everything).not.toContain(API_KEY);
      expect(everything).not.toContain("bad key");
      expect(error.cause).toBeUndefined();
    }
  });
});

describe("createOpenAiProvider: cancelling", () => {
  it("passes the signal to fetch and throws AbortError, not a network error", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new TypeError("aborted")));
        }),
    );
    const result = failure(run(fetch, controller.signal));

    controller.abort();

    expect(await result).toMatchObject({ name: "AbortError" });
  });

  it("throws AbortError when cancelled in the middle of the answer", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(`${delta("Hel")}\n\n`));
          init?.signal?.addEventListener("abort", () => stream.error(init.signal?.reason));
        },
      });
      return new Response(body);
    });
    const received: string[] = [];

    const error = await failure(
      (async () => {
        for await (const text of providerWith(fetch).stream(request, controller.signal)) {
          received.push(text);
          controller.abort();
        }
      })(),
    );

    expect(received).toEqual(["Hel"]);
    expect(error).toMatchObject({ name: "AbortError" });
  });
});

describe("createOpenAiProvider: token usage", () => {
  const event = (content: string, total_tokens: number, finish_reason: string | null = null) =>
    `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }], usage: { total_tokens } })}`;

  async function reported(...events: string[]): Promise<Usage[]> {
    const counts: Usage[] = [];
    const onUsage = (usage: Usage) => counts.push(usage);
    const provider = providerWith(answers(sse(...events)));
    const stream = provider.stream({ ...request, onUsage }, new AbortController().signal);
    await collect(stream).catch(() => {});
    return counts;
  }

  // Some providers send a running total with every piece, Cloudflare sends it in the last one.
  it("reports the last count of the answer, once", async () => {
    expect(
      await reported(event("Hi", 13), event(" there", 32, "stop"), "data: [DONE]"),
    ).toEqual([{ tokens: 32 }]);
  });

  it("keeps the count when the last piece has none", async () => {
    expect(await reported(event("Hi", 32, "stop"), delta(""), "data: [DONE]")).toEqual([
      { tokens: 32 },
    ]);
  });

  it("reports the neurons that Cloudflare counted", async () => {
    const last = { choices: [], usage: { total_tokens: 32, neurons: 2.018 } };

    expect(
      await reported(event("Hi", 13, "stop"), `data: ${JSON.stringify(last)}`, "data: [DONE]"),
    ).toEqual([{ tokens: 32, neurons: 2.018 }]);
  });

  it("reports nothing when the answer is cut off", async () => {
    expect(await reported(event("Hi", 13))).toEqual([]);
  });

  it("reports nothing when the provider sends no count", async () => {
    expect(await reported(delta("Hi"), "data: [DONE]")).toEqual([]);
  });
});
