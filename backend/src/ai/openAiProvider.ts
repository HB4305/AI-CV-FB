import { readSse } from "./sse.js";
import { ProviderError, type AiProvider, type AiRequest, type Usage } from "./types.js";

type Options<Name extends string> = {
  name: Name;
  baseUrl: string;
  apiKey: string;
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

// Works with any API that copies OpenAI's chat completions, which Cloudflare does.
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

  return {
    name: options.name,

    async *stream(request, signal) {
      try {
        const response = await send(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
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

async function httpError(response: Response): Promise<ProviderError> {
  if (response.status === 429) {
    // Only searched for the code and never kept: the text may repeat our request.
    if (DAILY_QUOTA_USED.test(await response.text().catch(() => ""))) return new ProviderError("quota");
    const seconds = Number(response.headers.get("Retry-After") || NaN);
    return new ProviderError("rate_limit", seconds >= 0 ? seconds * 1000 : undefined);
  }
  await response.body?.cancel(); // never read, for the same reason
  return new ProviderError(response.status >= 500 ? "server" : "rejected");
}

function parseChunk(data: string): Chunk {
  try {
    return JSON.parse(data) as Chunk;
  } catch {
    throw new ProviderError("server");
  }
}
