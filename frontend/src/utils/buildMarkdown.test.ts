import { describe, expect, it } from "vitest";
import type { Review } from "../api/types";
import { buildMarkdown } from "./buildMarkdown";

const review: Review = {
  verdict: "A clear CV that needs more numbers.",
  strengths: [
    { title: "Clear layout", detail: "Sections are easy to find." },
    { title: "Relevant projects", detail: "They match the role." },
    { title: "Short summary", detail: "It gets to the point." },
  ],
  fixes: [
    { title: "Add numbers", detail: "Show the size of your results." },
    { title: "Group skills", detail: "Put languages and tools apart." },
    { title: "Cut old jobs", detail: "Keep the last five years." },
  ],
  rewrittenBullets: [
    { original: "Did the website.", rewritten: "Built the website.", reason: "Stronger verb." },
    { original: "Fixed bugs.", rewritten: "Fixed [X] bugs.", reason: "Shows the amount." },
  ],
};

describe("buildMarkdown", () => {
  it("starts with a top-level heading", () => {
    const md = buildMarkdown(review);
    expect(md).toMatch(/^# /m);
  });

  it("has a Verdict section with the verdict text", () => {
    const md = buildMarkdown(review);
    expect(md).toContain("## Verdict");
    expect(md).toContain("A clear CV that needs more numbers.");
  });

  it("has a Strengths section with all three titles and details", () => {
    const md = buildMarkdown(review);
    expect(md).toContain("## Strengths");
    expect(md).toContain("Clear layout");
    expect(md).toContain("Sections are easy to find.");
    expect(md).toContain("Relevant projects");
    expect(md).toContain("Short summary");
  });

  it("has a Fixes section with all three titles and details", () => {
    const md = buildMarkdown(review);
    expect(md).toContain("## Fixes");
    expect(md).toContain("Add numbers");
    expect(md).toContain("Show the size of your results.");
    expect(md).toContain("Group skills");
    expect(md).toContain("Cut old jobs");
  });

  it("has a Rewritten Bullets section with original and rewritten text", () => {
    const md = buildMarkdown(review);
    expect(md).toContain("## Rewritten Bullets");
    expect(md).toContain("Did the website.");
    expect(md).toContain("Built the website.");
    expect(md).toContain("Stronger verb.");
    expect(md).toContain("Fixed bugs.");
    expect(md).toContain("Fixed [X] bugs.");
    expect(md).toContain("Shows the amount.");
  });

  it("uses heading and bullet syntax", () => {
    const md = buildMarkdown(review);
    // At least one bullet marker
    expect(md).toMatch(/^[-*1-9]/m);
    // Multiple level-2 headings
    const h2count = (md.match(/^## /gm) ?? []).length;
    expect(h2count).toBeGreaterThanOrEqual(4);
  });
});
