import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const database = { DATABASE_URL: "postgres://app:secret-password@example.test:6543/postgres" };

describe("loadConfig", () => {
  it("runs without a database on a developer's machine", () => {
    expect(loadConfig({})).toMatchObject({ port: 3001, production: false, databaseUrl: null });
  });

  it("reads the port and the database", () => {
    expect(loadConfig({ NODE_ENV: "production", PORT: "8080", ...database })).toEqual({
      port: 8080,
      production: true,
      databaseUrl: database.DATABASE_URL,
      cloudflare: null,
      vercel: false,
    });
  });

  // Vercel gives a token to what runs there, and `vercel env pull` puts one in a file.
  it("uses the AI of Vercel only where there is a token for it", () => {
    expect(loadConfig({}).vercel).toBe(false);
    expect(loadConfig({ VERCEL: "1", ...database }).vercel).toBe(true);
    expect(loadConfig({ VERCEL_OIDC_TOKEN: "token" }).vercel).toBe(true);
  });

  const cloudflareVariables = { CLOUDFLARE_ACCOUNT_ID: "abc123", CLOUDFLARE_API_TOKEN: " c-key " };

  it("reads the Cloudflare account and key", () => {
    expect(loadConfig(cloudflareVariables).cloudflare).toEqual({
      accountId: "abc123",
      apiKey: "c-key",
    });
  });

  // The page promises that no CV goes to Google, so an old key on the server must do nothing.
  it("ignores a Gemini key", () => {
    expect(JSON.stringify(loadConfig({ GEMINI_API_KEY: "g-key" }))).not.toContain("g-key");
  });

  // The rest of the app must keep working, so a missing AI key does not stop the start.
  it("starts in production without an AI key", () => {
    const env = { NODE_ENV: "production", CLOUDFLARE_API_TOKEN: "  ", ...database };
    expect(loadConfig(env)).toMatchObject({ cloudflare: null });
  });

  it.each([["CLOUDFLARE_ACCOUNT_ID"], ["CLOUDFLARE_API_TOKEN"]] as const)(
    "leaves Cloudflare out without %s",
    (name) => {
      expect(loadConfig({ ...cloudflareVariables, [name]: " " }).cloudflare).toBeNull();
    },
  );

  it.each([
    ["NODE_ENV is production", { NODE_ENV: "production" }],
    ["the app runs on Vercel", { VERCEL: "1" }],
    ["the value is blank", { NODE_ENV: "production", DATABASE_URL: " " }],
  ])("names the missing variable when %s", (_case, env) => {
    expect(() => loadConfig(env)).toThrow(/^Missing environment variables: DATABASE_URL$/);
  });
});
