export type AiMessage = { role: "system" | "user" | "assistant"; content: string };

export type AiRequest = {
  messages: AiMessage[];
  maxOutputTokens: number;
  json?: { name: string; schema: Record<string, unknown> }; // set when the answer must be JSON
};

export interface AiProvider {
  readonly name: string;
  // Yields the answer piece by piece. Throws ProviderError, or AbortError when cancelled.
  stream(request: AiRequest, signal: AbortSignal): AsyncIterable<string>;
}

// What went wrong decides what the gateway does next: retry, switch provider or give up.
export type ProviderErrorKind = "rate_limit" | "server" | "network" | "timeout" | "rejected";

// Carries no provider text and no cause: they could contain the API key or the user's CV.
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly retryAfterMs?: number;

  constructor(kind: ProviderErrorKind, retryAfterMs?: number) {
    super(`AI provider failed: ${kind}`);
    this.name = "ProviderError";
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}
