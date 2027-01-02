import { waitUntil } from "@vercel/functions";
import { MemoryAdminStore, PostgresAdminStore } from "./admin/adminStore.js";
import { createAdmin } from "./admin/auth.js";
import { createGateway } from "./ai/gateway.js";
import { MemoryPromptStore, PostgresPromptStore } from "./ai/promptStore.js";
import { createProviders, mostNeurons } from "./ai/providers.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryCounter, PostgresCounter, reserveNeurons } from "./dailyBudget.js";
import { connectDb } from "./db.js";
import { MemoryHistoryStore, PostgresHistoryStore } from "./history/historyStore.js";
import { MemoryRateLimiter, PostgresRateLimiter } from "./rateLimit.js";
import { MemoryStore } from "./session/memoryStore.js";
import { PostgresStore } from "./session/postgresStore.js";
import { MemoryTallyStore, PostgresTallyStore, Stats } from "./stats.js";

const config = loadConfig(process.env);

const db = config.databaseUrl ? connectDb(config.databaseUrl) : null;

const providers = createProviders(config);
console.log({ aiProviders: providers.map((provider) => provider.name) });

const counter = db ? new PostgresCounter(db) : new MemoryCounter();

// Without a database, on a developer's machine only, there is one admin until the app stops.
const admins = db ? new PostgresAdminStore(db) : new MemoryAdminStore();
if (!db) {
  void createAdmin(admins, "admin").then((password) => {
    console.log(`Admin login for this run: admin / ${password}`);
  });
}

const app = createApp({
  admins,
  history: db ? new PostgresHistoryStore(db) : new MemoryHistoryStore(),
  prompts: db ? new PostgresPromptStore(db) : new MemoryPromptStore(),
  store: db ? new PostgresStore(db) : new MemoryStore(),
  limiter: db ? new PostgresRateLimiter(db) : new MemoryRateLimiter(),
  ai: createGateway({
    providers,
    // Only Cloudflare counts in neurons. Vercel refuses by itself once the free credit is used up.
    reserve: async (provider, request) =>
      provider === "vercel"
        ? async () => {}
        : reserveNeurons(counter, mostNeurons(provider, request)),
    // The log gets the provider, the outcome and the time only.
    log: (event) => console.log(event),
  }),
  stats: new Stats(db ? new PostgresTallyStore(db) : new MemoryTallyStore(), waitUntil),
  cookieSecure: config.production,
  keepAlive: waitUntil, // does nothing outside Vercel
});

app.listen(config.port);

export default app;
