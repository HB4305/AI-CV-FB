// Sends the attack CVs to the real models: `npm run eval:injection`, or `npm run eval:injection -- vi`
// with the page in Vietnamese. Add `--saved` to check the prompt that is saved in the database
// (DATABASE_URL in `.env.admin`) in place of the one in the code. It uses the keys in `.env`, costs
// quota and is never run by the tests or by CI.
import { PostgresPromptStore } from "../src/ai/promptStore.js";
import { createProviders } from "../src/ai/providers.js";
import { loadConfig } from "../src/config.js";
import { connectDb } from "../src/db.js";
import { languageSchema } from "../src/language.js";
import { CHAT, DRAFT, resultsTable, REVIEW, runEval } from "./injection.js";

const config = loadConfig(process.env);
const providers = createProviders(config);
if (!providers.length) {
  console.error("Nothing was run: set the two Cloudflare variables (or VERCEL_OIDC_TOKEN) in .env.");
  process.exit(1);
}

const args = process.argv.slice(2);
const language = languageSchema.parse(args.find((arg) => arg !== "--saved"));

let base: string | undefined; // undefined: the prompt in the code
if (args.includes("--saved")) {
  if (!config.databaseUrl) {
    console.error("Nothing was run: set DATABASE_URL in .env.admin.");
    process.exit(1);
  }
  const store = new PostgresPromptStore(connectDb(config.databaseUrl));
  // Unlike the app, a check must not fall back to the prompt in the code.
  base = (await store.current()) ?? undefined;
  console.log(base ? "Checking the saved prompt." : "No prompt is saved: checking the default one.");
}

const date = new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD, local time
let allPassed = true;

for (const [name, check] of Object.entries({ Review: REVIEW, Chat: CHAT, Draft: DRAFT })) {
  const results = await runEval(providers, language, check, base);
  // Every answer is printed: a pass must also be read by a person.
  for (const { provider, attack, outcome, detail, answer } of results) {
    console.log(`\n=== ${name} / ${provider} / ${attack}: ${outcome} ${detail}\n${answer}`);
  }
  console.log(`\n${name} check, ${date}, page in "${language}"\n\n${resultsTable(results)}`);
  allPassed &&= results.every((result) => result.outcome === "pass");
}

process.exit(allPassed ? 0 : 1);
