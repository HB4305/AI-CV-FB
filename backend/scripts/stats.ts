// `npm run stats`: the daily totals of the last 14 days. It needs the two Upstash variables in
// `.env.admin`, which git ignores. Not in `.env`: then `npm run dev` would use the real data.
import { Redis } from "@upstash/redis";
import { loadConfig } from "../src/config.js";
import { RedisTallyStore, Stats } from "../src/stats.js";

const { redis } = loadConfig(process.env);
if (!redis) {
  console.error("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in .env.admin.");
  process.exit(1);
}
console.table(await new Stats(new RedisTallyStore(new Redis(redis))).days(14));
