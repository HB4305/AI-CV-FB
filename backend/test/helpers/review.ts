import type { Review } from "../../src/ai/reviewSchema.js";

const point = (title: string) => ({ title, detail: `${title}: invented detail.` });

// An invented review that matches the schema.
export const VALID_REVIEW: Review = {
  verdict: "A clear CV. The results need more numbers.",
  strengths: [point("Clear structure"), point("Relevant stack"), point("One measured result")],
  fixes: [point("Add numbers"), point("Add a summary"), point("Group the skills")],
  rewrittenBullets: [
    {
      original: "Built internal web tools.",
      rewritten: "Built internal web tools used by [X] people.",
      reason: "Shows the impact.",
    },
    {
      original: "Wrote automated tests.",
      rewritten: "Wrote automated tests that cut bugs by [X%].",
      reason: "Shows the result.",
    },
  ],
};
