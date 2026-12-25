import { Redis } from "@upstash/redis";
import { waitUntil } from "@vercel/functions";
import { createGateway } from "./ai/gateway.js";
import { createOpenAiProvider } from "./ai/openAiProvider.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryRateLimiter, RedisRateLimiter } from "./rateLimit.js";
import { MemoryStore } from "./session/memoryStore.js";
import { RedisStore } from "./session/redisStore.js";

const config = loadConfig(process.env);

// Fail fast: one retry and 3 seconds at most, so a user never waits long for a broken Redis.
const redis =
  config.redis &&
  new Redis({
    ...config.redis,
    retry: { retries: 1, backoff: () => 200 },
    signal: () => AbortSignal.timeout(3_000),
  });

// Tried in this order. A provider without a key is left out.
const providers = [
  config.gemini &&
    createOpenAiProvider({
      name: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
      jsonMode: "json_schema",
      reasoningEffort: "minimal",
      ...config.gemini,
    }),
  config.groq &&
    createOpenAiProvider({
      name: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      jsonMode: "json_object",
      ...config.groq,
    }),
].filter((provider) => provider !== null);
console.log({ aiProviders: providers.map((provider) => provider.name) });

const app = createApp({
  store: redis ? new RedisStore(redis) : new MemoryStore(),
  limiter: redis ? new RedisRateLimiter(redis) : new MemoryRateLimiter(),
  // The log gets the provider, the outcome and the time only.
  ai: createGateway({ providers, log: (event) => console.log(event) }),
  cookieSecure: config.production,
  keepAlive: waitUntil, // does nothing outside Vercel
});

app.listen(config.port);

export default app;
