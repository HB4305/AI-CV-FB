import { getVercelOidcToken } from "@vercel/oidc";
import type { Config } from "../config.js";
import { createOpenAiProvider } from "./openAiProvider.js";
import { estimateTokens } from "./prompts.js";
import type { AiProvider, AiRequest, CloudflareModel, ProviderName } from "./types.js";

// Cloudflare and Parasail do not keep or train on what they are sent, and Vercel, which passes it on
// to Parasail, does not either. Before adding a provider, or a host in `only`, check what it does with
// the content: the page makes a promise about it and names them.

// On Cloudflare Workers AI.
// `input` and `output`: neurons for a million tokens (Cloudflare's price list, 2026-12-31).
const MODELS: Record<CloudflareModel, { id: string; input: number; output: number }> = {
  gemma: { id: "@cf/google/gemma-4-26b-a4b-it", input: 9_091, output: 27_273 },
  llama: { id: "@cf/meta/llama-4-scout-17b-16e-instruct", input: 24_545, output: 77_273 },
};
// Tried in this order: Gemma writes the better reviews.
const ORDER: CloudflareModel[] = ["gemma", "llama"];

// Empty when nothing is set up. The app and the injection check both use this list, so they test the
// same settings. Vercel comes last: one company less gets the CV on a normal day.
export function createProviders({
  cloudflare,
  vercel,
}: Pick<Config, "cloudflare" | "vercel">): AiProvider<ProviderName>[] {
  return [...(cloudflare ? onCloudflare(cloudflare) : []), ...(vercel ? [onVercel()] : [])];
}

function onCloudflare(
  cloudflare: NonNullable<Config["cloudflare"]>,
): AiProvider<ProviderName>[] {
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

// The same Gemma, paid from the free credit that Vercel gives each month ($5, checked 2027-01-02).
function onVercel(): AiProvider<ProviderName> {
  return createOpenAiProvider({
    name: "vercel",
    baseUrl: "https://ai-gateway.vercel.sh/v1",
    apiKey: () => getVercelOidcToken(), // a token of this deployment, which expires: no secret to keep
    model: "google/gemma-4-26b-a4b-it",
    extraBody: {
      reasoning: { enabled: false },
      // Google runs this model too, but the page does not name it as somebody who gets the CV.
      providerOptions: { gateway: { only: ["parasail"], disallowPromptTraining: true } },
    },
  });
}

// The most neurons that a request can cost. The count of the input is rough, but too high rather than low.
export function mostNeurons(name: CloudflareModel, { messages, maxOutputTokens }: AiRequest): number {
  const { input, output } = MODELS[name];
  const inputTokens = estimateTokens(messages.map(({ content }) => content).join(""));
  return (inputTokens * input + maxOutputTokens * output) / 1_000_000;
}
