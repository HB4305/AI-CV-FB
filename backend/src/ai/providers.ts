import type { Config } from "../config.js";
import { createOpenAiProvider } from "./openAiProvider.js";
import type { AiProvider } from "./types.js";

// Tried in this order. A provider without a key is left out.
// The app and the injection check both use this list, so they test the same settings.
export function createProviders({ gemini, groq }: Pick<Config, "gemini" | "groq">): AiProvider[] {
  return [
    gemini &&
      createOpenAiProvider({
        name: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
        jsonMode: "json_schema",
        reasoningEffort: "minimal",
        ...gemini,
      }),
    groq &&
      createOpenAiProvider({
        name: "groq",
        baseUrl: "https://api.groq.com/openai/v1",
        jsonMode: "json_object",
        ...groq,
      }),
  ].filter((provider) => provider !== null);
}
