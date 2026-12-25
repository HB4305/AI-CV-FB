import { z } from "zod";

// min(1): an empty card would look broken.
const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

const point = z.object({ title: text(100), detail: text(600) });

// Fields that are not listed here are dropped, so they never reach the user.
const reviewSchema = z.object({
  verdict: text(500),
  strengths: z.array(point).length(3),
  fixes: z.array(point).length(3),
  rewrittenBullets: z
    .array(z.object({ original: text(600), rewritten: text(600), reason: text(600) }))
    .min(2)
    .max(3),
});

export type Review = z.infer<typeof reviewSchema>;

// The same rules as JSON Schema, for providers that can be forced to follow one.
export const REVIEW_JSON_SCHEMA = z.toJSONSchema(reviewSchema);

// Checks an answer from a model. Throws if it is not a review.
export function parseReview(answer: string): Review {
  // Some models wrap JSON in a Markdown code fence, even when told not to.
  const json = answer
    .trim()
    .replace(/^```(?:json)?/, "")
    .replace(/```$/, "");
  return reviewSchema.parse(JSON.parse(json));
}
