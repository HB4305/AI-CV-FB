import type { Settle } from "../dailyBudget.js";
import { AppError } from "../errors.js";
import { ProviderError, type AiProvider, type AiRequest, type Usage } from "./types.js";

export interface AiGateway {
  streamText(request: AiRequest, signal: AbortSignal): AsyncGenerator<string>;
  generate<T>(request: AiRequest, parse: (text: string) => T, signal: AbortSignal): Promise<T>;
}

type Options<Name extends string> = {
  providers: AiProvider<Name>[]; // tried in this order
  // Asked before every request, retries included. Null: not enough is left today.
  reserve?: (provider: Name, request: AiRequest) => Promise<Settle | null>;
  timeouts?: { firstChunkMs: number; idleMs: number; totalJsonMs: number };
  // Never gets any text of the CV, the question or the answer.
  log?: (event: { provider: string; outcome: string; ms: number }) => void;
};

const TIMEOUTS = { firstChunkMs: 20_000, idleMs: 15_000, totalJsonMs: 60_000 };
const LONGEST_RATE_LIMIT_WAIT_MS = 2000;

export function createGateway<Name extends string>(options: Options<Name>): AiGateway {
  const { providers, reserve = async () => async () => {}, timeouts = TIMEOUTS, log = () => {} } = options;

  // One call to one provider, cancelled when it takes too long.
  async function* call(
    provider: AiProvider<Name>,
    request: AiRequest,
    signal: AbortSignal,
    totalMs?: number,
  ): AsyncGenerator<string> {
    const settle = await reserve(provider.name, request);
    if (!settle) throw new ProviderError("quota");
    let usage: Usage | undefined;
    const onUsage = (reported: Usage) => {
      usage = reported;
      request.onUsage?.(reported);
    };

    const timeout = new AbortController();
    const expire = () => timeout.abort();
    let timer = setTimeout(expire, timeouts.firstChunkMs);
    const totalTimer = totalMs === undefined ? undefined : setTimeout(expire, totalMs);

    let empty = true;
    try {
      // The provider stops when the user presses Stop or when our time is up.
      for await (const chunk of provider.stream(
        { ...request, onUsage },
        AbortSignal.any([signal, timeout.signal]),
      )) {
        if (!chunk) continue;
        empty = false;
        clearTimeout(timer); // the caller may be slow to take the chunk: do not count that
        yield chunk;
        timer = setTimeout(expire, timeouts.idleMs);
      }
      if (empty) throw new ProviderError("server");
    } catch (error) {
      if (timeout.signal.aborted) throw new ProviderError("timeout");
      throw error;
    } finally {
      clearTimeout(timer);
      clearTimeout(totalTimer);
      // Without a number, a request that brought some text did cost something. One without did not.
      await settle(usage ? usage.neurons : empty ? 0 : undefined);
    }
  }

  // The decisions: retry, switch to the next provider or give up.
  // Once something has been passed to the caller, there is no starting over.
  async function* withFallback<T>(
    attempt: (provider: AiProvider<Name>) => AsyncIterable<T>,
    signal: AbortSignal,
  ): AsyncGenerator<T> {
    const failures: ProviderError[] = []; // the last failure of each provider

    for (const provider of providers) {
      for (let retried = false; ; retried = true) {
        const startedAt = Date.now();
        const report = (outcome: string) =>
          log({ provider: provider.name, outcome, ms: Date.now() - startedAt });
        let sent = false;
        try {
          for await (const value of attempt(provider)) {
            sent = true;
            yield value;
          }
          report("ok");
          return;
        } catch (error) {
          signal.throwIfAborted(); // Stop: no retry and no other provider
          if (!(error instanceof ProviderError)) throw error; // a bug, not the provider

          report(error.kind);
          // Two models must never write one answer.
          if (sent) throw new AppError("AI_INTERRUPTED", { cause: error });

          const delay = retried ? undefined : retryDelay(error);
          if (delay === undefined) {
            failures.push(error);
            break;
          }
          await sleep(delay, signal);
        }
      }
    }
    throw finalError(failures);
  }

  return {
    streamText(request, signal) {
      return withFallback((provider) => call(provider, request, signal), signal);
    },

    async generate<T>(request: AiRequest, parse: (text: string) => T, signal: AbortSignal) {
      // Collects and checks the whole answer, so that a bad one can still be replaced.
      async function* parsed(provider: AiProvider<Name>) {
        let text = "";
        for await (const chunk of call(provider, request, signal, timeouts.totalJsonMs)) {
          text += chunk;
        }
        let value: T;
        try {
          value = parse(text);
        } catch {
          // Like a rejected request: no retry. The parse error is dropped, it may quote the CV.
          throw new ProviderError("rejected");
        }
        yield value;
      }

      // Exactly one value comes out. Reading to the end lets the success be logged.
      let result: T | undefined;
      for await (const value of withFallback(parsed, signal)) result = value;
      return result as T;
    },
  };
}

// How long to wait before calling the same provider again. Undefined: do not call it again.
function retryDelay({ kind, retryAfterMs }: ProviderError): number | undefined {
  if (kind === "server" || kind === "network") return 500 + Math.random() * 500;
  if (kind === "rate_limit" && retryAfterMs !== undefined) {
    return retryAfterMs <= LONGEST_RATE_LIMIT_WAIT_MS ? retryAfterMs : undefined;
  }
  return undefined; // waiting will not help after a timeout, a rejected request or an empty quota
}

function finalError(all: ProviderError[]): AppError {
  // Providers with nothing left today say nothing about why the others failed.
  const failures = all.filter((failure) => failure.kind !== "quota");
  if (all.length && !failures.length) return new AppError("DAILY_LIMIT_REACHED");
  // No failures at all means that no provider is set up.
  if (!failures.length || failures.some((failure) => failure.kind !== "rate_limit")) {
    return new AppError("AI_UNAVAILABLE");
  }
  const waits = failures.flatMap((failure) => failure.retryAfterMs ?? []);
  return new AppError("AI_RATE_LIMITED", {
    retryAfterSeconds: waits.length ? Math.ceil(Math.min(...waits) / 1000) : undefined,
  });
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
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
