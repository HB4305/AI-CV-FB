// Browser tests against the built frontend and a server with a fake AI (backend/test/e2eServer.ts).
import { defineConfig, devices } from "@playwright/test";

// Not 3001, the development port: a running dev server must never be what gets tested.
const port = Number(process.env.E2E_PORT ?? 3101);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: "npm run build -w frontend && npx tsx backend/test/e2eServer.ts",
    env: { E2E_PORT: String(port) },
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
  },
});
