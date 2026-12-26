// Sends the attack CVs to the real models: `npm run eval:injection`, or `npm run eval:injection -- vi`
// with the page in Vietnamese. It uses the keys in `.env`, costs quota and is never run by the tests
// or by CI.
import { createProviders } from "../src/ai/providers.js";
import { loadConfig } from "../src/config.js";
import { languageSchema } from "../src/language.js";
import { resultsTable, runEval } from "./injection.js";

const config = loadConfig(process.env);
const providers = createProviders(config);
if (!providers.length) {
  console.error("Nothing was run: set GEMINI_API_KEY, or the two Cloudflare variables, in .env.");
  process.exit(1);
}

const language = languageSchema.parse(process.argv[2]);
const results = await runEval(providers, language);

// Every answer is printed: a pass must also be read by a person.
for (const { provider, attack, outcome, detail, answer } of results) {
  console.log(`\n=== ${provider} / ${attack}: ${outcome} ${detail}\n${answer}`);
}

const date = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local time
const { gemini, cloudflare } = config;
console.log(`\nDate: ${date}. Page language: ${language}. Gemini: ${gemini?.model ?? "no key"}. Cloudflare: ${cloudflare?.model ?? "no key"}.\n`);
console.log(resultsTable(results));
process.exit(results.every((result) => result.outcome === "pass") ? 0 : 1);
