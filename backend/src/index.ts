import { waitUntil } from "@vercel/functions";
import { createGateway } from "./ai/gateway.js";
import { createProviders, mostNeurons } from "./ai/providers.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryCounter, PostgresCounter, reserveNeurons } from "./dailyBudget.js";
import { connectDb } from "./db.js";
import { MemoryRateLimiter, PostgresRateLimiter } from "./rateLimit.js";
import { MemoryStore } from "./session/memoryStore.js";
import { PostgresStore } from "./session/postgresStore.js";
import { MemoryTallyStore, PostgresTallyStore, Stats } from "./stats.js";

const config = loadConfig(process.env);

const db = config.databaseUrl ? connectDb(config.databaseUrl) : null;

const providers = createProviders(config.cloudflare);
console.log({ aiProviders: providers.map((provider) => provider.name) });

const counter = db ? new PostgresCounter(db) : new MemoryCounter();

const app = createApp({
  store: db ? new PostgresStore(db) : new MemoryStore(),
  limiter: db ? new PostgresRateLimiter(db) : new MemoryRateLimiter(),
  ai: createGateway({
    providers,
    reserve: (provider, request) => reserveNeurons(counter, mostNeurons(provider, request)),
    // The log gets the provider, the outcome and the time only.
    log: (event) => console.log(event),
  }),
  stats: new Stats(db ? new PostgresTallyStore(db) : new MemoryTallyStore(), waitUntil),
  cookieSecure: config.production,
  keepAlive: waitUntil, // does nothing outside Vercel
});

app.listen(config.port);

export default app;
