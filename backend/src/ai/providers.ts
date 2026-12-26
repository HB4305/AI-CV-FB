import type { Config } from "../config.js";
import { createOpenAiProvider } from "./openAiProvider.js";
import type { AiProvider, ProviderName } from "./types.js";

// Tried in this order. A provider without a key is left out.
// The app and the injection check both use this list, so they test the same settings.
export function createProviders({
  gemini,
  cloudflare,
}: Pick<Config, "gemini" | "cloudflare">): AiProvider<ProviderName>[] {
  return [
    gemini &&
      createOpenAiProvider({
        name: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
        jsonSchema: true,
        // Less thinking leaves more tokens for the answer.
        extraBody: { reasoning_effort: "minimal" },
        ...gemini,
      }),
    cloudflare &&
      createOpenAiProvider({
        name: "cloudflare",
        baseUrl: `https://api.cloudflare.com/client/v4/accounts/${cloudflare.accountId}/ai/v1`,
        apiKey: cloudflare.apiKey,
        model: cloudflare.model,
        // No JSON schema: Workers AI cannot stream in JSON mode. The review is checked anyway.
        // Its model thinks by default, which would use up the answer's tokens.
        extraBody: { chat_template_kwargs: { enable_thinking: false } },
      }),
  ].filter((provider) => provider !== null);
}
