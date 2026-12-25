import { describe, expect, it } from "vitest";
import { parseReview, REVIEW_JSON_SCHEMA } from "../../src/ai/reviewSchema.js";
import { VALID_REVIEW } from "../helpers/review.js";

const json = (changes: object = {}) => JSON.stringify({ ...VALID_REVIEW, ...changes });
const { strengths, fixes, rewrittenBullets } = VALID_REVIEW;
const bullet = rewrittenBullets[0]!;

describe("parseReview", () => {
  it("reads a correct review", () => {
    expect(parseReview(json())).toEqual(VALID_REVIEW);
  });

  it.each([
    ["```json", "```json\n" + json() + "\n```"],
    ["```", "```\n" + json() + "\n```\n"],
  ])("removes a %s code fence", (_fence, text) => {
    expect(parseReview(text)).toEqual(VALID_REVIEW);
  });

  it("drops fields that are not part of a review", () => {
    expect(parseReview(json({ score: 100 }))).toEqual(VALID_REVIEW);
  });

  it("accepts 3 rewritten bullets", () => {
    const three = [...rewrittenBullets, bullet];
    expect(parseReview(json({ rewrittenBullets: three })).rewrittenBullets).toHaveLength(3);
  });

  it.each([
    ["text that is not JSON", "HACKED"],
    ["a missing strength", json({ strengths: strengths.slice(1) })],
    ["4 fixes", json({ fixes: [...fixes, fixes[0]] })],
    ["1 bullet", json({ rewrittenBullets: [bullet] })],
    ["4 bullets", json({ rewrittenBullets: [bullet, bullet, bullet, bullet] })],
    ["no verdict", json({ verdict: undefined })],
    ["a blank verdict", json({ verdict: "  " })],
    ["a verdict of 501 characters", json({ verdict: "a".repeat(501) })],
    ["a title of 101 characters", json({ fixes: [{ ...fixes[0], title: "a".repeat(101) }, fixes[1], fixes[2]] })],
    ["a reason of 601 characters", json({ rewrittenBullets: [{ ...bullet, reason: "a".repeat(601) }, bullet] })],
  ])("rejects %s", (_case, text) => {
    expect(() => parseReview(text)).toThrow();
  });
});

describe("REVIEW_JSON_SCHEMA", () => {
  it("tells the model the exact shape", () => {
    expect(REVIEW_JSON_SCHEMA).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["verdict", "strengths", "fixes", "rewrittenBullets"],
      properties: {
        strengths: { type: "array", minItems: 3, maxItems: 3 },
        fixes: { type: "array", minItems: 3, maxItems: 3 },
        rewrittenBullets: { type: "array", minItems: 2, maxItems: 3 },
      },
    });
  });
});
