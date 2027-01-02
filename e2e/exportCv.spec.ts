// The improved CV: made, changed on the page and exported as a PDF.
import { readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { extractLinks, extractText } from "unpdf";
import { ask, conversation, openChat } from "./helpers.js";

const sheet = (page: Page) => page.getByRole("region", { name: "CV preview" });
const line = (page: Page, text: string | RegExp) =>
  sheet(page).getByRole("button").filter({ hasText: text });
const box = (page: Page) => page.getByRole("textbox", { name: "Text of this line" });

async function openCv(page: Page) {
  await openChat(page);
  await page.getByRole("button", { name: "Export CV" }).click();
  await expect(line(page, "ALEX EXAMPLE")).toBeVisible();
}

async function exported(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export PDF" }).click(),
  ]);
  const file = await readFile(await download.path());
  const pdf = () => new Uint8Array(file);
  const { text } = await extractText(pdf(), { mergePages: true });
  return { name: download.suggestedFilename(), text, links: (await extractLinks(pdf())).links.flat() };
}

test("fills in a number, changes lines and downloads the PDF", async ({ page }) => {
  await openCv(page);
  await expect(page.getByText("1 line needs a number")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export PDF" })).toBeHidden();

  // The gap is selected, so typing replaces it.
  await page.getByRole("button", { name: "Fill in" }).click();
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("25");
  await page.keyboard.press("Enter");
  await expect(line(page, "used by 25 people.")).toBeFocused();

  // Vietnamese letters, and a line that is not wanted.
  await line(page, "ALEX EXAMPLE").click();
  await box(page).fill("NGUYỄN THỊ MẪU");
  await page.getByRole("button", { name: "Done" }).click();
  await line(page, "Da Nang").click();
  await box(page).fill("[alex@example.com](mailto:alex@example.com) | Đà Nẵng");
  await page.keyboard.press("Enter");
  await line(page, "Bachelor of Computer Science").click();
  await page.getByRole("button", { name: "Delete line" }).click();
  await expect(line(page, "Deleted line")).toBeFocused();

  const pdf = await exported(page);
  expect(pdf.name).toBe("CV - NGUYỄN THỊ MẪU.pdf");
  expect(pdf.text).toContain("NGUYỄN THỊ MẪU");
  expect(pdf.text).toContain("Đà Nẵng");
  expect(pdf.text).toContain("used by 25 people.");
  expect(pdf.text).toContain("Example University");
  expect(pdf.text).not.toContain("Bachelor");
  expect(pdf.text).not.toContain("*");
  expect(pdf.links).toEqual(["mailto:alex@example.com"]);
});

test("shows what the CV said before, and goes back to it", async ({ page }) => {
  await openCv(page);
  const changed = line(page, "internal web tools");
  await expect(changed).toContainText("Worded differently from your CV");
  await changed.click();
  await expect(page.getByText("Your CV said:")).toBeVisible();
  await page.getByRole("button", { name: "Use my old line" }).click();
  await expect(box(page)).toHaveValue(/^Experience: built internal web tools/);
  await page.getByRole("button", { name: "Use the AI's line" }).click();
  await expect(box(page)).toHaveValue(/used by \[X\] people/);
});

test("the review, the chat and the changes are still there after going back", async ({ page }) => {
  await openChat(page);
  await ask(page, "[slow] while the CV is open");
  await page.getByRole("button", { name: "Export CV" }).click();
  await line(page, "ALEX EXAMPLE").click();
  await box(page).fill("ALEX CHANGED");
  await page.keyboard.press("Enter");

  await page.getByRole("button", { name: "Back to the review" }).click();
  await expect(page.getByRole("button", { name: "Export CV" })).toBeFocused();
  await expect(conversation(page).getByText("Part 40 of a slow answer.")).toBeAttached();
  await page.getByRole("button", { name: "Export CV" }).click();
  await expect(line(page, "ALEX CHANGED")).toBeVisible();
});

test("asks before a reload that would lose changes", async ({ page }) => {
  await openCv(page);
  await line(page, "ALEX EXAMPLE").click();
  await page.keyboard.type("!");
  const asked = new Promise<string>((resolve) => {
    page.once("dialog", (dialog) => {
      resolve(dialog.type());
      void dialog.accept();
    });
  });
  await page.reload();
  expect(await asked).toBe("beforeunload");
});

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test(`fits a screen of ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openCv(page);
    const sideways = () =>
      page.evaluate(() => {
        const root = document.documentElement;
        const region = document.querySelector('[aria-label="CV preview"]')!;
        return [root.scrollWidth - root.clientWidth, region.scrollWidth - region.clientWidth];
      });
    expect(await sideways()).toEqual([0, 0]);
    await page.screenshot({ path: `test-results/cv-${size.width}.png` });

    await page.getByRole("button", { name: "Fill in" }).click();
    await expect(box(page)).toBeInViewport();
    expect(await sideways()).toEqual([0, 0]);
    await page.screenshot({ path: `test-results/cv-${size.width}-edit.png` });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  });
}
