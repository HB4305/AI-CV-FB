import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const redisVariables = {
  UPSTASH_REDIS_REST_URL: "https://example.test",
  UPSTASH_REDIS_REST_TOKEN: "secret-token",
};

describe("loadConfig", () => {
  it("runs without Redis on a developer's machine", () => {
    expect(loadConfig({})).toMatchObject({ port: 3001, production: false, redis: null });
  });

  it("reads the port and the Redis variables", () => {
    expect(loadConfig({ NODE_ENV: "production", PORT: "8080", ...redisVariables })).toEqual({
      port: 8080,
      production: true,
      redis: { url: "https://example.test", token: "secret-token" },
      gemini: null,
      cloudflare: null,
    });
  });

  const cloudflareVariables = { CLOUDFLARE_ACCOUNT_ID: "abc123", CLOUDFLARE_API_TOKEN: " c-key " };

  it("reads the AI keys and uses the default models", () => {
    expect(loadConfig({ GEMINI_API_KEY: "g-key", ...cloudflareVariables })).toMatchObject({
      gemini: { apiKey: "g-key", model: "gemini-3.5-flash-lite" },
      cloudflare: { apiKey: "c-key", accountId: "abc123", model: "@cf/google/gemma-4-26b-a4b-it" },
    });
  });

  it("lets variables change the models, and ignores blank ones", () => {
    const env = {
      GEMINI_API_KEY: "g-key",
      GEMINI_MODEL: "another-model",
      ...cloudflareVariables,
      CLOUDFLARE_MODEL: "",
    };
    expect(loadConfig(env)).toMatchObject({
      gemini: { model: "another-model" },
      cloudflare: { model: "@cf/google/gemma-4-26b-a4b-it" },
    });
  });

  // The rest of the app must keep working, so a missing AI key does not stop the start.
  it("starts in production without AI keys and leaves those providers out", () => {
    const env = { NODE_ENV: "production", GEMINI_API_KEY: "  ", ...redisVariables };
    expect(loadConfig(env)).toMatchObject({ gemini: null, cloudflare: null });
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
    ["the values are blank", { NODE_ENV: "production", UPSTASH_REDIS_REST_URL: " " }],
  ])("names every missing variable when %s", (_case, env) => {
    expect(() => loadConfig(env)).toThrow(
      "Missing environment variables: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN",
    );
  });

  it("rejects half a Redis setup everywhere, without showing the secret", () => {
    const { UPSTASH_REDIS_REST_TOKEN } = redisVariables;
    expect(() => loadConfig({ UPSTASH_REDIS_REST_TOKEN })).toThrow(
      /^Missing environment variables: UPSTASH_REDIS_REST_URL$/,
    );
  });
});
