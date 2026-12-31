import { Redis } from "@upstash/redis";
import { waitUntil } from "@vercel/functions";
import { createGateway } from "./ai/gateway.js";
import { createProviders, mostNeurons } from "./ai/providers.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryCounter, RedisCounter, reserveNeurons } from "./dailyBudget.js";
import { MemoryRateLimiter, RedisRateLimiter } from "./rateLimit.js";
import { MemoryStore } from "./session/memoryStore.js";
import { RedisStore } from "./session/redisStore.js";
import { MemoryTallyStore, RedisTallyStore, Stats } from "./stats.js";

const config = loadConfig(process.env);

// Fail fast: one retry and 3 seconds at most, so a user never waits long for a broken Redis.
const redis =
  config.redis &&
  new Redis({
    ...config.redis,
    retry: { retries: 1, backoff: () => 200 },
    signal: () => AbortSignal.timeout(3_000),
  });

const providers = createProviders(config.cloudflare);
console.log({ aiProviders: providers.map((provider) => provider.name) });

const counter = redis ? new RedisCounter(redis) : new MemoryCounter();

const app = createApp({
  store: redis ? new RedisStore(redis) : new MemoryStore(),
  limiter: redis ? new RedisRateLimiter(redis) : new MemoryRateLimiter(),
  ai: createGateway({
    providers,
    reserve: (provider, request) => reserveNeurons(counter, mostNeurons(provider, request)),
    // The log gets the provider, the outcome and the time only.
    log: (event) => console.log(event),
  }),
  stats: new Stats(redis ? new RedisTallyStore(redis) : new MemoryTallyStore(), waitUntil),
  cookieSecure: config.production,
  keepAlive: waitUntil, // does nothing outside Vercel
});

app.listen(config.port);

export default app;
