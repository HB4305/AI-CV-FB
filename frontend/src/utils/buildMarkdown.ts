import type { Review } from "../api/types";

// Builds a Markdown string from a review. The result can be saved as cv-review.md.
export function buildMarkdown(review: Review): string {
  const lines: string[] = [];

  lines.push("# CV Review", "");

  lines.push("## Verdict", "", review.verdict, "");

  lines.push("## Strengths", "");
  for (const { title, detail } of review.strengths) {
    lines.push(`- **${title}**: ${detail}`);
  }
  lines.push("");

  lines.push("## Fixes", "");
  for (const { title, detail } of review.fixes) {
    lines.push(`- **${title}**: ${detail}`);
  }
  lines.push("");

  lines.push("## Rewritten Bullets", "");
  for (const { original, rewritten, reason } of review.rewrittenBullets) {
    lines.push(`- **Before:** ${original}`);
    lines.push(`  **After:** ${rewritten}`);
    lines.push(`  *${reason}*`);
    lines.push("");
  }

  return lines.join("\n");
}
