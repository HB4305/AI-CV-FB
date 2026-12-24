import { describe, expect, it } from "vitest";
import { cleanText, extractText } from "../../src/cv/extractText.js";
import { makePdf } from "../helpers/makePdf.js";

// An invented CV, longer than the 200-character minimum.
const LONG_CV = [
  "Alex Example - Software Engineer",
  "Experience: built internal web tools with TypeScript, React and Node.js at Example Company.",
  "Reduced page load time by 40 percent and wrote automated tests for the checkout flow.",
  "Education: Bachelor of Computer Science, Example University.",
].join("\n");

describe("extractText", () => {
  it("reads text", async () => {
    expect((await extractText(await makePdf({ text: LONG_CV }))).text).toContain(
      "Software Engineer",
    );
  });

  it.each([
    ["NOT_PDF", () => new TextEncoder().encode("hello")],
    ["PDF_CORRUPT", () => new TextEncoder().encode("%PDF-1.7 garbage")],
    ["PDF_PASSWORD", () => makePdf({ text: LONG_CV, password: "x" })],
    ["TOO_MANY_PAGES", () => makePdf({ text: LONG_CV, pages: 11 })],
    ["PDF_NO_TEXT", () => makePdf({ text: "" })],
  ])("rejects %s", async (code, file) => {
    await expect(extractText(await file())).rejects.toMatchObject({ code });
  });

  it("accepts a PDF with exactly 10 pages", async () => {
    const file = await makePdf({ text: LONG_CV, pages: 10 });
    expect((await extractText(file)).text).toContain("Software Engineer");
  });

  it("accepts a PDF with extra bytes before the header", async () => {
    const pdf = await makePdf({ text: LONG_CV });
    const file = new Uint8Array(500 + pdf.length);
    file.set(pdf, 500);
    expect((await extractText(file)).text).toContain("Software Engineer");
  });

  it("leaves the caller's bytes unchanged", async () => {
    const file = await makePdf({ text: LONG_CV });
    const before = file.slice();
    await extractText(file);
    expect(file).toEqual(before);
  });
});

describe("cleanText", () => {
  it("cuts text over 12,000 characters", () => {
    expect(cleanText("a".repeat(12_001))).toEqual({ text: "a".repeat(12_000), truncated: true });
  });

  it("joins Vietnamese accents (NFC)", () => {
    expect(cleanText("e\u0302\u0301").text).toBe("ế");
  });

  it("removes control characters and extra spaces but keeps line breaks", () => {
    expect(cleanText("  Skills:\u0000  React,\t Node  \r\nEnglish\n\n\n\nHobbies ")).toEqual({
      text: "Skills: React, Node\nEnglish\n\nHobbies",
      truncated: false,
    });
  });
});
