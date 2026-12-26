import type { Review } from "../api/types";
import type { TEXT } from "../i18n";

// The review as the text of a .md file, with its headings in the language of the page.
export function buildMarkdown(review: Review, text: (typeof TEXT)["en"]): string {
  const points = (list: Review["strengths"]) =>
    list.map(({ title, detail }) => `- **${title}**: ${detail}`);
  // Nested items, because GitHub would join plain lines into one.
  const bullets = review.rewrittenBullets.map(
    ({ original, rewritten, reason }) =>
      `- **${text.before.trim()}** ${original}\n  - **${text.after}** ${rewritten}\n  - *${reason}*`,
  );

  return [
    `# ${text.title}`,
    "",
    `## ${text.verdict}`,
    "",
    review.verdict,
    "",
    `## ${text.strengths}`,
    "",
    ...points(review.strengths),
    "",
    `## ${text.fixes}`,
    "",
    ...points(review.fixes),
    "",
    `## ${text.rewrittenBullets}`,
    "",
    ...bullets,
    "",
  ].join("\n");
}
