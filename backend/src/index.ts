import { Redis } from "@upstash/redis";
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

const app = createApp({
  store: redis ? new RedisStore(redis) : new MemoryStore(),
  limiter: redis ? new RedisRateLimiter(redis) : new MemoryRateLimiter(),
  cookieSecure: config.production,
});

app.listen(config.port);

export default app;
