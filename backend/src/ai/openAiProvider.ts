import { readSse } from "./sse.js";
import { ProviderError, type AiProvider, type AiRequest, type Usage } from "./types.js";

type Options<Name extends string> = {
  name: Name;
  baseUrl: string;
  apiKey: string | (() => Promise<string>); // a function when the key changes: asked each time
  model: string;
  jsonSchema?: boolean; // can be forced to follow a JSON schema while it streams
  extraBody?: Record<string, unknown>; // settings that only this provider understands
  fetch?: typeof fetch; // tests pass a fake one
};

// The fields we read from one streamed chunk.
type Chunk = {
  error?: unknown;
  choices?: { delta?: { content?: string | number | null }; finish_reason?: string | null }[];
  usage?: { total_tokens?: number; neurons?: number } | null;
};

// Works with any API that copies OpenAI's chat completions, which Cloudflare and Vercel do.
export function createOpenAiProvider<Name extends string>(
  options: Options<Name>,
): AiProvider<Name> {
  const url = `${options.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const send = options.fetch ?? fetch;

  function requestBody({ messages, maxOutputTokens, json }: AiRequest) {
    return {
      model: options.model,
      messages,
      stream: true,
      stream_options: { include_usage: true }, // some providers send no counts without it
      max_completion_tokens: maxOutputTokens,
      ...(json &&
        options.jsonSchema && { response_format: { type: "json_schema", json_schema: json } }),
      ...options.extraBody,
    };
  }

  async function askForKey(ask: () => Promise<string>): Promise<string> {
    try {
      return await ask();
    } catch {
      throw new ProviderError("rejected"); // a setting is wrong: asking again will not help
    }
  }

  return {
    name: options.name,

    async *stream(request, signal) {
      try {
        const key = options.apiKey;
        const apiKey = typeof key === "string" ? key : await askForKey(key);
        const response = await send(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody(request)),
          signal,
        });
        if (!response.ok) throw await httpError(response);
        if (!response.body) throw new ProviderError("server");

        let finished = false;
        let usage: Usage | undefined;
        for await (const data of readSse(response.body)) {
          if (data === "[DONE]") {
            finished = true;
            break;
          }

          const chunk = parseChunk(data);
          if (chunk.error) throw new ProviderError("server");
          // The last count wins: it is the total of the whole answer.
          if (chunk.usage?.total_tokens) {
            usage = { tokens: chunk.usage.total_tokens, neurons: chunk.usage.neurons };
          }
          const choice = chunk.choices?.[0];
          // Cloudflare sends some digits as a JSON number, so a 0 must not count as "no text".
          const text = String(choice?.delta?.content ?? "");
          if (text) yield text;
          if (choice?.finish_reason) finished = true;
        }
        // The connection closed before the model said it was done: the answer is cut off.
        if (!finished) throw new ProviderError("network");
        if (usage) request.onUsage?.(usage);
      } catch (error) {
        signal.throwIfAborted(); // the caller cancelled: that is not the provider's fault
        if (error instanceof ProviderError) throw error;
        throw new ProviderError("network");
      }
    },
  };
}

// Cloudflare: "you have used up your daily free allocation". It comes as a 429, like a short wait.
const DAILY_QUOTA_USED = /"code":\s*4006\b/;
// Vercel: the account has no card, so its free credit was never unlocked.
const NO_CARD = /customer_verification_required/;

async function httpError(response: Response): Promise<ProviderError> {
  // Only searched for a code and never kept: the text may repeat our request.
  const says = async (code: RegExp) => code.test(await response.text().catch(() => ""));

  if (response.status === 403 && (await says(NO_CARD))) return new ProviderError("quota");
  if (response.status === 429) {
    if (await says(DAILY_QUOTA_USED)) return new ProviderError("quota");
    const seconds = Number(response.headers.get("Retry-After") || NaN);
    return new ProviderError("rate_limit", seconds >= 0 ? seconds * 1000 : undefined);
  }
  if (!response.bodyUsed) await response.body?.cancel(); // never read, for the same reason
  if (response.status === 402) return new ProviderError("quota"); // Vercel: no credit left
  return new ProviderError(response.status >= 500 ? "server" : "rejected");
}

function parseChunk(data: string): Chunk {
  try {
    return JSON.parse(data) as Chunk;
  } catch {
    throw new ProviderError("server");
  }
}
