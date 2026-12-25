import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const redisVariables = {
  UPSTASH_REDIS_REST_URL: "https://example.test",
  UPSTASH_REDIS_REST_TOKEN: "secret-token",
};

describe("loadConfig", () => {
  it("runs without Redis on a developer's machine", () => {
    expect(loadConfig({})).toEqual({ port: 3001, production: false, redis: null });
  });

  it("reads the port and the Redis variables", () => {
    expect(loadConfig({ NODE_ENV: "production", PORT: "8080", ...redisVariables })).toEqual({
      port: 8080,
      production: true,
      redis: { url: "https://example.test", token: "secret-token" },
    });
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
