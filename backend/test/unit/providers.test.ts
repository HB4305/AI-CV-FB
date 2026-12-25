import { describe, expect, it } from "vitest";
import { createProviders } from "../../src/ai/providers.js";

const gemini = { apiKey: "test-key", model: "a" };
const groq = { apiKey: "test-key", model: "b" };
const names = (access: Parameters<typeof createProviders>[0]) =>
  createProviders(access).map((provider) => provider.name);

describe("the providers", () => {
  it("are tried in this order: Gemini, then Groq", () => {
    expect(names({ gemini, groq })).toEqual(["gemini", "groq"]);
  });

  it("leave out a provider without a key", () => {
    expect(names({ gemini: null, groq })).toEqual(["groq"]);
    expect(names({ gemini: null, groq: null })).toEqual([]);
  });
});
