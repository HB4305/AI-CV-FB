// Steps that every browser test needs.
import { expect, type Locator, type Page } from "@playwright/test";
import { makePdf } from "../backend/test/helpers/makePdf.js";

// An invented CV, never a real one.
const CV_TEXT = [
  "Alex Example - Software Engineer",
  "Experience: built internal web tools with TypeScript, React and Node.js at Example Company.",
  "Reduced page load time by 40 percent and wrote automated tests for the checkout flow.",
  "Education: Bachelor of Computer Science, Example University.",
].join("\n");

export const CHIP = "How do I fix the most important issue?";

export async function cvFile() {
  const buffer = Buffer.from(await makePdf({ text: CV_TEXT }));
  return { name: "cv.pdf", mimeType: "application/pdf", buffer };
}

export function questionBox(page: Page): Locator {
  return page.getByRole("textbox", { name: "Ask about your CV" });
}

export function conversation(page: Page): Locator {
  return page.getByRole("region", { name: "Conversation" });
}

// Opens the app, uploads the CV and waits for the review.
export async function openChat(page: Page) {
  await page.goto("/");
  await page.getByLabel("Choose a PDF or drop it here").setInputFiles(await cvFile());
  await page.getByRole("button", { name: "Review my CV" }).click();
  await expect(page.getByRole("heading", { name: "Verdict" })).toBeVisible();
}

// A question that the fake AI fails the first time. The server outlives a test, so the text
// must be new each time.
export function failingQuestion(text: string): string {
  return `[fail] ${text} ${Date.now()}-${Math.random()}`;
}

export async function ask(page: Page, question: string) {
  await questionBox(page).fill(question);
  await page.getByRole("button", { name: "Send" }).click();
}
