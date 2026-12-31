// `npm run admin:create -- <name>`: a new admin, or a new password for one. The password is shown
// once. DATABASE_URL comes from .env.admin, which git ignores.
import { PostgresAdminStore } from "../src/admin/adminStore.js";
import { createAdmin } from "../src/admin/auth.js";
import { loadConfig } from "../src/config.js";
import { connectDb } from "../src/db.js";

const name = process.argv[2];
const { databaseUrl } = loadConfig(process.env);
if (!name || !databaseUrl) {
  console.error("Set DATABASE_URL in .env.admin, then run: npm run admin:create -- <name>");
  process.exit(1);
}

const password = await createAdmin(new PostgresAdminStore(connectDb(databaseUrl)), name);
console.log(`Name: ${name.trim().toLowerCase()}\nPassword: ${password}`);
console.log("Keep the password now: it is not shown again. You can change it on /admin.");
process.exit(); // without it, the open connection keeps the script waiting
