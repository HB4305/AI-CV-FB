import type { Config } from "../config.js";
import { createOpenAiProvider } from "./openAiProvider.js";
import { estimateTokens } from "./prompts.js";
import type { AiProvider, AiRequest, ProviderName } from "./types.js";

// Both run on Cloudflare Workers AI, which does not keep or train on what it is sent. Before adding
// a provider, check what it does with the content: the page makes a promise about it.
// `input` and `output`: neurons for a million tokens (Cloudflare's price list, 2026-12-31).
const MODELS: Record<ProviderName, { id: string; input: number; output: number }> = {
  gemma: { id: "@cf/google/gemma-4-26b-a4b-it", input: 9_091, output: 27_273 },
  llama: { id: "@cf/meta/llama-4-scout-17b-16e-instruct", input: 24_545, output: 77_273 },
};
// Tried in this order: Gemma writes the better reviews.
const ORDER: ProviderName[] = ["gemma", "llama"];

// Empty without a key. The app and the injection check both use this list, so they test the same
// settings.
export function createProviders(cloudflare: Config["cloudflare"]): AiProvider<ProviderName>[] {
  if (!cloudflare) return [];
  return ORDER.map((name) =>
    createOpenAiProvider({
      name,
      baseUrl: `https://api.cloudflare.com/client/v4/accounts/${cloudflare.accountId}/ai/v1`,
      apiKey: cloudflare.apiKey,
      model: MODELS[name].id,
      // No JSON schema: Workers AI cannot stream in JSON mode. The review is checked anyway.
      // Gemma thinks by default, which would use up the answer's tokens. Llama ignores this.
      extraBody: { chat_template_kwargs: { enable_thinking: false } },
    }),
  );
}

// The most that a request can cost. The count of the input is rough, but too high rather than low.
export function mostNeurons(name: ProviderName, { messages, maxOutputTokens }: AiRequest): number {
  const { input, output } = MODELS[name];
  const inputTokens = estimateTokens(messages.map(({ content }) => content).join(""));
  return (inputTokens * input + maxOutputTokens * output) / 1_000_000;
}
