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
      groq: null,
    });
  });

  it("reads the AI keys and uses the default models", () => {
    expect(loadConfig({ GEMINI_API_KEY: "g-key", GROQ_API_KEY: " q-key " })).toMatchObject({
      gemini: { apiKey: "g-key", model: "gemini-3.5-flash-lite" },
      groq: { apiKey: "q-key", model: "openai/gpt-oss-120b" },
    });
  });

  it("lets variables change the models, and ignores blank ones", () => {
    const env = {
      GEMINI_API_KEY: "g-key",
      GEMINI_MODEL: "another-model",
      GROQ_API_KEY: "q-key",
      GROQ_MODEL: "",
    };
    expect(loadConfig(env)).toMatchObject({
      gemini: { model: "another-model" },
      groq: { model: "openai/gpt-oss-120b" },
    });
  });

  // The rest of the app must keep working, so a missing AI key does not stop the start.
  it("starts in production without AI keys and leaves those providers out", () => {
    const env = { NODE_ENV: "production", GEMINI_API_KEY: "  ", ...redisVariables };
    expect(loadConfig(env)).toMatchObject({ gemini: null, groq: null });
  });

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
