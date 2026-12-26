export type AiMessage = { role: "system" | "user" | "assistant"; content: string };

export type AiRequest = {
  messages: AiMessage[];
  maxOutputTokens: number;
  json?: { name: string; schema: Record<string, unknown> }; // set when the answer must be JSON
  // Gets the tokens (input and output) that the provider reports for a finished answer.
  onUsage?: (tokens: number) => void;
};

// The real providers. Each one needs a daily limit, see rateLimit.ts.
export type ProviderName = "gemini" | "cloudflare";

// Tests use other names, so any name is allowed unless the caller asks for less.
export interface AiProvider<Name extends string = string> {
  readonly name: Name;
  // Yields the answer piece by piece. Throws ProviderError, or AbortError when cancelled.
  stream(request: AiRequest, signal: AbortSignal): AsyncIterable<string>;
}

// What went wrong decides what the gateway does next: retry, switch provider or give up.
// "quota" is our own daily limit: the request was never sent.
export type ProviderErrorKind =
  | "rate_limit"
  | "server"
  | "network"
  | "timeout"
  | "rejected"
  | "quota";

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
