import { describe, expect, it } from "vitest";
import type { Review } from "../api/types";
import { TEXT } from "../i18n";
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
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toMatch(/^# /m);
  });

  it("has a Verdict section with the verdict text", () => {
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toContain("## Verdict");
    expect(md).toContain("A clear CV that needs more numbers.");
  });

  it("has a Strengths section with all three titles and details", () => {
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toContain("## Strengths");
    expect(md).toContain("Clear layout");
    expect(md).toContain("Sections are easy to find.");
    expect(md).toContain("Relevant projects");
    expect(md).toContain("Short summary");
  });

  it("has a Fixes section with all three titles and details", () => {
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toContain("## Fixes");
    expect(md).toContain("Add numbers");
    expect(md).toContain("Show the size of your results.");
    expect(md).toContain("Group skills");
    expect(md).toContain("Cut old jobs");
  });

  it("has a Rewritten Bullets section with original and rewritten text", () => {
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toContain("## Rewritten bullets");
    expect(md).toContain("Did the website.");
    expect(md).toContain("Built the website.");
    expect(md).toContain("Stronger verb.");
    expect(md).toContain("Fixed bugs.");
    expect(md).toContain("Fixed [X] bugs.");
    expect(md).toContain("Shows the amount.");
  });

  it("uses heading and bullet syntax", () => {
    const md = buildMarkdown(review, TEXT.en);
    // At least one bullet marker
    expect(md).toMatch(/^[-*1-9]/m);
    // Multiple level-2 headings
    const h2count = (md.match(/^## /gm) ?? []).length;
    expect(h2count).toBeGreaterThanOrEqual(4);
  });

  // GitHub joins lines that are not list items into one, so each part needs its own item.
  it("puts Before, After and the reason on separate list items", () => {
    const md = buildMarkdown(review, TEXT.en);
    expect(md).toContain(
      "- **Before:** Did the website.\n  - **After:** Built the website.\n  - *Stronger verb.*",
    );
  });

  it("writes the headings and labels in the language of the page", () => {
    const md = buildMarkdown(review, TEXT.vi);
    expect(md).toContain("# Nhận xét CV");
    expect(md).toContain("## Đánh giá chung");
    expect(md).toContain("## Điểm mạnh");
    expect(md).toContain("## Cần sửa");
    expect(md).toContain("## Dòng viết lại");
    expect(md).toContain("**Trước:** Did the website.");
    expect(md).toContain("**Sau:** Built the website.");
  });
});
