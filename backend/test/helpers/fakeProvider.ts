import type { AiProvider, AiRequest, ProviderError } from "../../src/ai/types.js";

// What one call does: yield `chunks`, then throw `error` if there is one.
// With `delayMs` it goes quiet for that long after every chunk (once if there are no chunks).
// `tokens` and `neurons` are what the call reports when it ends without an error.
export type FakeStep = {
  chunks?: string[];
  delayMs?: number;
  error?: ProviderError;
  tokens?: number;
  neurons?: number;
};

// A provider that follows a script: `script[n]` is what call number n does.
export function fakeProvider(
  name: string,
  script: FakeStep[],
): AiProvider & { calls: AiRequest[] } {
  const calls: AiRequest[] = [];

  return {
    name,
    calls,

    async *stream(request, signal) {
      const step = script[calls.length];
      calls.push(request);
      if (!step) throw new Error(`${name}: no script for call ${calls.length}`);
      const { chunks = [], delayMs = 0, error, tokens, neurons } = step;

      signal.throwIfAborted();
      for (const chunk of chunks) {
        yield chunk;
        if (delayMs) await wait(delayMs, signal);
      }
      if (delayMs && chunks.length === 0) await wait(delayMs, signal);
      if (error) throw error;
      if (tokens) request.onUsage?.({ tokens, neurons });
    },
  };
}

// Uses the global setTimeout, so fake timers can control it.
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
