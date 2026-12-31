// `npm run stats`: the daily totals of the last 14 days. It needs DATABASE_URL in `.env.admin`,
// which git ignores. Not in `.env`: then `npm run dev` would use the real data.
import { loadConfig } from "../src/config.js";
import { connectDb } from "../src/db.js";
import { PostgresTallyStore, Stats } from "../src/stats.js";

const { databaseUrl } = loadConfig(process.env);
if (!databaseUrl) {
  console.error("Set DATABASE_URL in .env.admin.");
  process.exit(1);
}
console.table(await new Stats(new PostgresTallyStore(connectDb(databaseUrl))).days(14));
process.exit(); // without it, the open connection keeps the script waiting
