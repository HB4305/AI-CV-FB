import { readSse } from "./sse.js";
import { ProviderError, type AiProvider, type AiRequest } from "./types.js";

type Options = {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  jsonMode: "json_schema" | "json_object"; // Groq cannot stream with "json_schema"
  reasoningEffort?: "minimal" | "low"; // less thinking leaves more tokens for the answer
  fetch?: typeof fetch; // tests pass a fake one
};

// The fields we read from one streamed chunk.
type Chunk = {
  error?: unknown;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
};

// Works with any API that copies OpenAI's chat completions, which Gemini and Groq both do.
export function createOpenAiProvider(options: Options): AiProvider {
  const url = `${options.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const send = options.fetch ?? fetch;

  function requestBody({ messages, maxOutputTokens, json }: AiRequest) {
    return {
      model: options.model,
      messages,
      stream: true,
      max_completion_tokens: maxOutputTokens,
      reasoning_effort: options.reasoningEffort ?? "low",
      ...(json && {
        response_format:
          options.jsonMode === "json_schema"
            ? { type: "json_schema", json_schema: json }
            : { type: "json_object" },
      }),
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
        for await (const data of readSse(response.body)) {
          if (data === "[DONE]") return;

          const chunk = parseChunk(data);
          if (chunk.error) throw new ProviderError("server");
          const choice = chunk.choices?.[0];
          if (choice?.delta?.content) yield choice.delta.content;
          if (choice?.finish_reason) finished = true;
        }
        // The connection closed before the model said it was done: the answer is cut off.
        if (!finished) throw new ProviderError("network");
      } catch (error) {
        signal.throwIfAborted(); // the caller cancelled: that is not the provider's fault
        if (error instanceof ProviderError) throw error;
        throw new ProviderError("network");
      }
    },
  };
}

async function httpError(response: Response): Promise<ProviderError> {
  await response.body?.cancel(); // never read: the text may repeat our request

  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After") || NaN);
    return new ProviderError("rate_limit", seconds >= 0 ? seconds * 1000 : undefined);
  }
  return new ProviderError(response.status >= 500 ? "server" : "rejected");
}

function parseChunk(data: string): Chunk {
  try {
    return JSON.parse(data) as Chunk;
  } catch {
    throw new ProviderError("server");
  }
}
