import { Redis } from "@upstash/redis";
import { waitUntil } from "@vercel/functions";
import { createGateway } from "./ai/gateway.js";
import { createProviders } from "./ai/providers.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryRateLimiter, RedisRateLimiter, takeDailyQuota } from "./rateLimit.js";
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

const providers = createProviders(config);
console.log({ aiProviders: providers.map((provider) => provider.name) });

const limiter = redis ? new RedisRateLimiter(redis) : new MemoryRateLimiter();

const app = createApp({
  store: redis ? new RedisStore(redis) : new MemoryStore(),
  limiter,
  ai: createGateway({
    providers,
    allow: (provider) => takeDailyQuota(limiter, provider),
    // The log gets the provider, the outcome and the time only.
    log: (event) => console.log(event),
  }),
  cookieSecure: config.production,
  keepAlive: waitUntil, // does nothing outside Vercel
});

app.listen(config.port);

export default app;
