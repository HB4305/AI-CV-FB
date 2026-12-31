// Things only a real browser can check: sizes, scrolling, safe areas and contrast.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  ask,
  CHIP,
  conversation,
  cvFile,
  failingQuestion,
  openChat,
  questionBox,
} from "./helpers.js";

// Nothing may stick out of the screen, and the page itself never scrolls.
async function expectPageFits(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      sideways: root.scrollWidth - root.clientWidth,
      down: root.scrollHeight - root.clientHeight,
    };
  });
  expect(overflow).toEqual({ sideways: 0, down: 0 });
}

async function expectBigButtons(page: Page) {
  // 43.995 and not 44: a box that is sliding into place can measure 43.99993.
  const small = await page.locator("button").evaluateAll((buttons) =>
    buttons
      .map((button) => ({ text: button.textContent, box: button.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.995 || box.height < 43.995)
      .map(({ text, box }) => `${text}: ${box.width} x ${box.height}`),
  );
  expect(small).toEqual([]);
}

// All four suggested questions are on the screen, with nothing to scroll sideways to.
async function expectAllChipsShown(page: Page, oneOfThem: string) {
  const list = page
    .getByRole("list")
    .filter({ has: page.getByRole("button", { name: oneOfThem }) });
  const chips = list.getByRole("button");
  await expect(chips).toHaveCount(4);
  for (const chip of await chips.all()) await expect(chip).toBeInViewport({ ratio: 1 });
  expect(await list.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
}

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

for (const size of SIZES) {
  test.describe(`${size.width} x ${size.height}`, () => {
    test.use({ viewport: size });

    test("the upload screen and the chat fit, with buttons big enough to tap", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByText("Choose a PDF or drop it here")).toBeVisible();
      await expectPageFits(page);

      await openChat(page);
      await expectAllChipsShown(page, CHIP);
      // A long word without spaces must wrap, not widen the page.
      await ask(page, failingQuestion("long".repeat(60)));
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();

      await expectPageFits(page);
      // The chat scrolls by itself, so it could be too wide while the page is not.
      expect(await conversation(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
      await expectBigButtons(page);
      await expect(questionBox(page)).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: "Send" })).toBeInViewport({ ratio: 1 });
      const main = await page.getByRole("main").boundingBox();
      expect(main!.width).toBeLessThanOrEqual(768);
    });
  });
}

for (const [language, name] of [
  ["en", "CV Feedback"],
  ["vi", "Nhận xét CV"],
]) {
  test(`on a narrow phone the header is one row (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openChat(page);
    if (language === "vi") {
      await page.getByRole("button", { name: "Language: English" }).click();
      await page.getByRole("button", { name: "Tiếng Việt" }).click();
    }
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    expect((await page.locator("header").boundingBox())!.height).toBeLessThanOrEqual(72);
    await expectPageFits(page);
  });
}

test.describe("on a phone held sideways", () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test("the file chooser is on the screen without scrolling", async ({ page }) => {
    await page.goto("/");
    const chooser = page.locator("label", { hasText: "Choose a PDF or drop it here" });
    await expect(chooser).toBeInViewport({ ratio: 1 });
  });

  test("the review button is on the screen once a file is chosen", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Choose a PDF or drop it here").setInputFiles(await cvFile());
    const review = page.getByRole("button", { name: "Review my CV" });
    await expect(review).toBeInViewport({ ratio: 1 });
  });

  test("the conversation keeps half of the screen", async ({ page }) => {
    await openChat(page);
    await expectAllChipsShown(page, CHIP);
    expect((await conversation(page).boundingBox())!.height).toBeGreaterThan(375 / 2);
    await expectBigButtons(page);
    await expectPageFits(page);
  });
});

test("the suggested questions leave most of a phone to the conversation", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openChat(page);
  expect((await conversation(page).boundingBox())!.height).toBeGreaterThan(320);

  await page.getByRole("button", { name: "Language: English" }).click();
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expectAllChipsShown(page, "Mục nào cần thêm số liệu?");
  await expectPageFits(page);
});

test("a wide table scrolls in its own box on a phone, not the chat", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openChat(page);
  await ask(page, "[table] before and after");

  const table = conversation(page).getByRole("region", { name: "Table" });
  await expect(table.getByRole("cell", { name: "Fixed bugs" })).toBeVisible();
  const hidden = (e: Element) => e.scrollWidth - e.clientWidth;
  expect(await table.evaluate(hidden)).toBeGreaterThan(0);
  expect(await conversation(page).evaluate(hidden)).toBe(0);
  await expectPageFits(page);
  await expectNoAxeViolations(page);
});

test("scrolling up during an answer is not undone by new text", async ({ page }) => {
  await openChat(page);
  await ask(page, "[slow] scroll test");
  const chat = conversation(page);
  await expect(chat.getByText("Part 5 of a slow answer.")).toBeAttached();

  await chat.hover();
  await page.mouse.wheel(0, -400);
  const jump = page.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toBeVisible();
  const before = await chat.evaluate((element) => element.scrollTop);

  await expect(chat.getByText("Part 40 of a slow answer.")).toBeAttached();
  expect(await chat.evaluate((element) => element.scrollTop)).toBe(before);
  await expectBigButtons(page); // Jump to latest too

  await jump.click();
  await expect(chat.getByText("Part 40 of a slow answer.")).toBeInViewport();
});

// Phones with a home bar report a "safe area" that nothing to tap may sit in.
test.describe("on a phone with a home bar", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the question box stays above it", async ({ page }) => {
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
    await openChat(page);

    // The page asked to draw under the bar, so it must keep clear of it itself.
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      "content",
      /viewport-fit=cover/,
    );
    const send = await page.getByRole("button", { name: "Send" }).boundingBox();
    expect(send!.y + send!.height).toBeLessThanOrEqual(844 - 34);
    await expectPageFits(page);
  });
});

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

test("the upload screen and the chat pass the axe scan", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Choose a PDF or drop it here")).toBeVisible();
  await expectNoAxeViolations(page);

  await openChat(page);
  await ask(page, "How is my CV?");
  await expect(conversation(page).getByText("Add numbers to each result")).toBeVisible();
  await ask(page, failingQuestion("axe"));
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expectNoAxeViolations(page);
});
