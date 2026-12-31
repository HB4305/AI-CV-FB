import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGateway } from "../../src/ai/gateway.js";
import { ProviderError, type AiProvider, type AiRequest } from "../../src/ai/types.js";
import { fakeProvider, type FakeStep } from "../helpers/fakeProvider.js";

const REQUEST: AiRequest = {
  messages: [{ role: "user", content: "Review my CV" }],
  maxOutputTokens: 100,
};

const OK: FakeStep = { chunks: ["Hi"] };
const SERVER: FakeStep = { error: new ProviderError("server") };
const SILENT: FakeStep = { delayMs: 60_000 };
const limited = (retryAfterMs?: number): FakeStep => ({
  error: new ProviderError("rate_limit", retryAfterMs),
});

const answersB = () => fakeProvider("b", [{ chunks: ["from B"] }]);
const unused = () => fakeProvider("b", []);

// Starts streaming. `chunks` fills up as timers advance; `result` is "done" or the error.
function stream(providers: AiProvider[], signal = new AbortController().signal) {
  const chunks: string[] = [];
  const result = (async () => {
    for await (const chunk of createGateway({ providers }).streamText(REQUEST, signal)) {
      chunks.push(chunk);
    }
  })().then(
    () => "done",
    (error: unknown) => error,
  );
  return { chunks, result };
}

// Runs a whole answer, skipping over every wait.
async function answer(providers: AiProvider[]) {
  const { chunks, result } = stream(providers);
  await vi.runAllTimersAsync();
  return { chunks, result: await result };
}

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  expect(vi.getTimerCount()).toBe(0); // every timer the gateway starts is cleared
  vi.useRealTimers();
});

describe("streamText: choosing a provider", () => {
  it("reports AI_UNAVAILABLE when no provider is set up", async () => {
    expect((await answer([])).result).toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("uses the first provider when it works", async () => {
    const a = fakeProvider("a", [OK]);
    const b = unused();

    expect(await answer([a, b])).toEqual({ chunks: ["Hi"], result: "done" });
    expect(a.calls).toMatchObject([REQUEST]);
    expect(b.calls).toHaveLength(0);
  });

  it.each(["server", "network"] as const)("retries a %s error once", async (kind) => {
    const a = fakeProvider("a", [{ error: new ProviderError(kind) }, OK]);
    const b = unused();

    expect((await answer([a, b])).chunks).toEqual(["Hi"]);
    expect(a.calls).toHaveLength(2);
    expect(b.calls).toHaveLength(0);
  });

  it("waits between 500 and 1,000 ms before that retry", async () => {
    const a = fakeProvider("a", [SERVER, OK]);
    const { result } = stream([a]);

    await advance(499);
    expect(a.calls).toHaveLength(1);
    await advance(501);
    expect(a.calls).toHaveLength(2);
    expect(await result).toBe("done");
  });

  it("switches after two server errors", async () => {
    const a = fakeProvider("a", [SERVER, SERVER]);

    expect((await answer([a, answersB()])).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(2);
  });

  it("waits out a short rate limit and retries", async () => {
    const a = fakeProvider("a", [limited(2000), OK]);
    const b = unused();
    const { chunks, result } = stream([a, b]);

    await advance(1999);
    expect(a.calls).toHaveLength(1);
    await advance(1);

    expect(await result).toBe("done");
    expect(chunks).toEqual(["Hi"]);
    expect(a.calls).toHaveLength(2);
    expect(b.calls).toHaveLength(0);
  });

  it.each([2001, undefined])("switches at once on a 429 asking to wait %s ms", async (ms) => {
    const a = fakeProvider("a", [limited(ms)]);

    expect((await answer([a, answersB()])).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(1);
  });

  it("switches without retrying when nothing arrives for 20 seconds", async () => {
    const a = fakeProvider("a", [SILENT]);
    const b = answersB();
    const { chunks, result } = stream([a, b]);

    await advance(19_999);
    expect(b.calls).toHaveLength(0);
    await advance(1);

    expect(await result).toBe("done");
    expect(chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(1);
  });

  it("switches without retrying when a provider rejects the request", async () => {
    const a = fakeProvider("a", [{ error: new ProviderError("rejected") }]);

    expect((await answer([a, answersB()])).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(1);
  });

  it("treats an empty answer as a server error", async () => {
    const a = fakeProvider("a", [{ chunks: [] }, { chunks: [""] }]);

    expect((await answer([a, answersB()])).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(2);
  });

  it("does not swallow an error that is not from the provider", async () => {
    const bug = new TypeError("bug");
    const a: AiProvider = {
      name: "a",
      stream: () => {
        throw bug;
      },
    };
    const b = unused();

    expect((await answer([a, b])).result).toBe(bug);
    expect(b.calls).toHaveLength(0);
  });
});

describe("streamText: after the first chunk", () => {
  it("does not switch when the answer breaks", async () => {
    const a = fakeProvider("a", [{ chunks: ["Hel"], error: new ProviderError("server") }]);
    const b = unused();

    const { chunks, result } = await answer([a, b]);

    expect(chunks).toEqual(["Hel"]);
    expect(result).toMatchObject({ code: "AI_INTERRUPTED" });
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(0);
  });

  it("gives up when nothing more arrives for 15 seconds", async () => {
    const a = fakeProvider("a", [{ chunks: ["Hel"], delayMs: 60_000 }]);
    const b = unused();
    const { chunks, result } = stream([a, b]);
    let settled = false;
    void result.then(() => (settled = true));

    await advance(14_999);
    expect(settled).toBe(false);
    await advance(1);

    expect(await result).toMatchObject({ code: "AI_INTERRUPTED" });
    expect(chunks).toEqual(["Hel"]);
    expect(b.calls).toHaveLength(0);
  });

  it("allows long pauses as long as each is under 15 seconds", async () => {
    const a = fakeProvider("a", [{ chunks: ["Hel", "lo", "!"], delayMs: 14_999 }]);

    expect(await answer([a])).toEqual({ chunks: ["Hel", "lo", "!"], result: "done" });
  });

  it("does not count the time the caller spends on a chunk", async () => {
    const a = fakeProvider("a", [{ chunks: ["Hel", "lo"] }]);
    const answerStream = createGateway({ providers: [a] }).streamText(
      REQUEST,
      new AbortController().signal,
    );

    expect((await answerStream.next()).value).toBe("Hel");
    await advance(60_000);
    expect((await answerStream.next()).value).toBe("lo");
    expect((await answerStream.next()).done).toBe(true);
  });
});

describe("streamText: when every provider fails", () => {
  it("reports the shortest wait when both are rate limited", async () => {
    const a = fakeProvider("a", [limited(30_000)]);
    const b = fakeProvider("b", [limited(11_500)]);

    expect((await answer([a, b])).result).toMatchObject({
      code: "AI_RATE_LIMITED",
      retryAfterSeconds: 12,
    });
  });

  it("reports a rate limit without a time when neither gave one", async () => {
    const a = fakeProvider("a", [limited()]);
    const b = fakeProvider("b", [limited()]);

    const { result } = await answer([a, b]);

    expect(result).toMatchObject({ code: "AI_RATE_LIMITED", retryAfterSeconds: undefined });
  });

  it("reports the service as unavailable when they fail in different ways", async () => {
    const a = fakeProvider("a", [SERVER, SERVER]);
    const b = fakeProvider("b", [SILENT]);

    expect((await answer([a, b])).result).toMatchObject({ code: "AI_UNAVAILABLE" });
  });
});

describe("streamText: Stop", () => {
  it.each([
    ["while waiting for the answer", SILENT],
    ["while waiting to retry", SERVER],
    ["in the middle of the answer", { chunks: ["Hel"], delayMs: 60_000 }],
  ] satisfies [string, FakeStep][])("stops at once %s", async (_when, step) => {
    const controller = new AbortController();
    const a = fakeProvider("a", [step]);
    const b = unused();
    const { result } = stream([a, b], controller.signal);
    await advance(100);

    controller.abort();

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(0);
  });

  it("does not retry when the provider fails just as the user presses Stop", async () => {
    const controller = new AbortController();
    let calls = 0;
    const a: AiProvider = {
      name: "a",
      stream: () => {
        calls += 1;
        controller.abort();
        throw new ProviderError("server");
      },
    };
    const b = unused();
    const { result } = stream([a, b], controller.signal);
    await vi.runAllTimersAsync();

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(calls).toBe(1);
    expect(b.calls).toHaveLength(0);
  });
});

describe("generate", () => {
  const parse = (text: string) => JSON.parse(text) as { score: number };
  const JSON_OK: FakeStep = { chunks: ['{"sco', 're":1}'] };

  function generate(providers: AiProvider[], signal = new AbortController().signal) {
    return createGateway({ providers })
      .generate(REQUEST, parse, signal)
      .catch((error: unknown) => error);
  }

  async function generated(providers: AiProvider[]) {
    const result = generate(providers);
    await vi.runAllTimersAsync();
    return result;
  }

  it("parses the whole answer", async () => {
    const b = unused();

    expect(await generated([fakeProvider("a", [JSON_OK]), b])).toEqual({ score: 1 });
    expect(b.calls).toHaveLength(0);
  });

  it("asks the next provider when the answer cannot be parsed", async () => {
    const a = fakeProvider("a", [{ chunks: ["not json"] }]);
    const b = fakeProvider("b", [JSON_OK]);

    expect(await generated([a, b])).toEqual({ score: 1 });
    expect(a.calls).toHaveLength(1);
  });

  it("is unavailable when no answer can be parsed", async () => {
    const a = fakeProvider("a", [{ chunks: ["not json"] }]);
    const b = fakeProvider("b", [{ chunks: ["nor this"] }]);

    expect(await generated([a, b])).toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("retries an answer that broke halfway, because nothing was shown", async () => {
    const a = fakeProvider("a", [
      { chunks: ['{"sco'], error: new ProviderError("network") },
      JSON_OK,
    ]);

    expect(await generated([a])).toEqual({ score: 1 });
    expect(a.calls).toHaveLength(2);
  });

  it("switches when one call takes more than 60 seconds", async () => {
    // A chunk every 5 seconds: never silent long enough, but too slow in total.
    const a = fakeProvider("a", [{ chunks: Array<string>(20).fill(" "), delayMs: 5000 }]);
    const b = fakeProvider("b", [JSON_OK]);
    const result = generate([a, b]);

    await advance(59_999);
    expect(b.calls).toHaveLength(0);
    await advance(1);

    expect(await result).toEqual({ score: 1 });
    expect(a.calls).toHaveLength(1);
  });

  it("stops at once when cancelled", async () => {
    const controller = new AbortController();
    const b = unused();
    const result = generate([fakeProvider("a", [SILENT]), b], controller.signal);

    controller.abort();

    expect(await result).toMatchObject({ name: "AbortError" });
    expect(b.calls).toHaveLength(0);
  });
});

describe("log", () => {
  it("records the provider, outcome and time of every call, and nothing else", async () => {
    const log = vi.fn();
    const a = fakeProvider("a", [limited()]);
    const b = fakeProvider("b", [{ chunks: ["Hi"], delayMs: 300 }]);
    const result = createGateway({ providers: [a, b], log }).generate(
      REQUEST,
      (text) => text,
      new AbortController().signal,
    );

    await vi.runAllTimersAsync();
    await result;

    expect(log.mock.calls).toEqual([
      [{ provider: "a", outcome: "rate_limit", ms: 0 }],
      [{ provider: "b", outcome: "ok", ms: 300 }],
    ]);
  });

  it("records a provider that was skipped because it has nothing left today", async () => {
    const log = vi.fn();
    const reserve = async (name: string) => (name === "b" ? async () => {} : null);
    const gateway = createGateway({ providers: [fakeProvider("a", []), answersB()], reserve, log });

    await gateway.generate(REQUEST, (text) => text, new AbortController().signal);

    expect(log.mock.calls).toEqual([
      [{ provider: "a", outcome: "quota", ms: 0 }],
      [{ provider: "b", outcome: "ok", ms: 0 }],
    ]);
  });
});

describe("the daily limit", () => {
  // Runs a whole answer. `left` is how many more requests each provider may get today.
  async function run(providers: AiProvider[], left: Record<string, number>) {
    const reserve = async (name: string) =>
      (left[name] = left[name]! - 1) >= 0 ? async () => {} : null;
    const chunks: string[] = [];
    const done = (async () => {
      const gateway = createGateway({ providers, reserve });
      for await (const chunk of gateway.streamText(REQUEST, new AbortController().signal)) {
        chunks.push(chunk);
      }
    })().then(
      () => "done",
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    return { chunks, result: await done };
  }

  it("skips a provider with nothing left, without calling it", async () => {
    const a = fakeProvider("a", []);
    const b = answersB();

    expect((await run([a, b], { a: 0, b: 1 })).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(0);
  });

  it("reports DAILY_LIMIT_REACHED and calls nobody when every provider has nothing left", async () => {
    const a = fakeProvider("a", []);
    const b = unused();

    expect((await run([a, b], { a: 0, b: 0 })).result).toMatchObject({
      code: "DAILY_LIMIT_REACHED",
    });
    expect(a.calls).toHaveLength(0);
    expect(b.calls).toHaveLength(0);
  });

  it("counts a retry as one more request", async () => {
    const a = fakeProvider("a", [SERVER]);
    const b = answersB();

    expect((await run([a, b], { a: 1, b: 1 })).chunks).toEqual(["from B"]);
    expect(a.calls).toHaveLength(1);
  });

  it("says the service is busy when the one provider with requests left is busy", async () => {
    const a = fakeProvider("a", []);
    const b = fakeProvider("b", [limited()]);

    expect((await run([a, b], { a: 0, b: 1 })).result).toMatchObject({ code: "AI_RATE_LIMITED" });
  });
});

describe("what a request cost", () => {
  // Runs a whole answer and returns what was settled for each request. "unknown": no number.
  async function settled(steps: FakeStep[], stopAfterMs?: number) {
    const costs: (number | "unknown")[] = [];
    const reserve = vi.fn(async () => async (neurons?: number) => {
      costs.push(neurons ?? "unknown");
    });
    const controller = new AbortController();
    const gateway = createGateway({ providers: [fakeProvider("a", steps)], reserve });
    const done = (async () => {
      for await (const chunk of gateway.streamText(REQUEST, controller.signal)) void chunk;
    })().catch(() => {});
    if (stopAfterMs !== undefined) {
      await advance(stopAfterMs);
      controller.abort();
    }
    await vi.runAllTimersAsync();
    await done;
    expect(reserve).toHaveBeenCalledTimes(costs.length); // nothing stays open
    return { costs, reserve };
  }

  it("is the number that the provider reports", async () => {
    const { costs, reserve } = await settled([{ chunks: ["Hi"], tokens: 50, neurons: 2.5 }]);

    expect(costs).toEqual([2.5]);
    expect(reserve).toHaveBeenCalledWith("a", REQUEST);
  });

  it("is unknown when the provider reports none", async () => {
    expect((await settled([{ chunks: ["Hi"], tokens: 50 }])).costs).toEqual(["unknown"]);
  });

  it("is unknown when the user stops in the middle", async () => {
    const step = { chunks: ["Hel"], delayMs: 10_000 };
    expect((await settled([step], 100)).costs).toEqual(["unknown"]);
  });

  it("is unknown when the answer breaks", async () => {
    const step = { chunks: ["Hel"], error: new ProviderError("network") };
    expect((await settled([step])).costs).toEqual(["unknown"]);
  });

  it("is nothing for each request that brought no text", async () => {
    expect((await settled([SERVER, SERVER])).costs).toEqual([0, 0]);
  });

  it("still reaches the caller as a token count", async () => {
    const onUsage = vi.fn();
    const a = fakeProvider("a", [{ chunks: ["Hi"], tokens: 50, neurons: 2.5 }]);
    const gateway = createGateway({ providers: [a] });

    await gateway.generate({ ...REQUEST, onUsage }, String, new AbortController().signal);

    expect(onUsage.mock.calls).toEqual([[{ tokens: 50, neurons: 2.5 }]]);
  });
});
