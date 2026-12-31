// A file that is not a CV: the app says so and lets the user decide.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { makePdf } from "../backend/test/helpers/makePdf.js";

// An invented text, long enough to be read.
const AGREEMENT = [
  "Service agreement between two invented companies.",
  "The first party delivers office chairs every month and the second party pays within thirty days.",
  "Either side may end this agreement with a written notice of four weeks.",
  "Both sides sign two copies of this agreement and keep one of them each.",
].join("\n");

test.use({ viewport: { width: 360, height: 740 } });

test("warns about a file that is not a CV, and reviews it when asked", async ({ page }) => {
  const buffer = Buffer.from(await makePdf({ text: AGREEMENT }));
  const file = { name: "agreement.pdf", mimeType: "application/pdf", buffer };
  await page.goto("/");
  await page.getByLabel("Choose a PDF or drop it here").setInputFiles(file);
  await page.getByRole("button", { name: "Review my CV" }).click();

  await expect(page.getByRole("alert")).toContainText("does not look like a CV");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("does not look like a CV");

  await page.getByRole("button", { name: "Review it anyway" }).click();
  await expect(page.getByRole("heading", { name: "Verdict" })).toBeVisible();
});
