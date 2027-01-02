// The whole flow, with a mouse and then with the keyboard only.
import { readFile } from "node:fs/promises";
import { expect, request, test, type Locator, type Page } from "@playwright/test";
import {
  CHIP,
  conversation,
  cvFile,
  failingQuestion,
  openChat,
  questionBox,
} from "./helpers.js";

const ANSWER = "Add numbers to each result";

test("upload, review, chat, reload, start over", async ({ page, baseURL }) => {
  await openChat(page);
  await expect(page.getByText("A clear CV. The results need more numbers.")).toBeVisible();

  await page.getByRole("button", { name: CHIP }).click();
  await expect(conversation(page).getByText(ANSWER)).toBeVisible();
  // A screen reader hears that the answer has arrived.
  await expect(page.getByRole("status").filter({ hasText: "Answer ready." })).toBeAttached();
  await expect(conversation(page).getByText("3,210 tokens used")).toBeVisible();
  await expect(conversation(page).getByText("450 tokens used")).toBeVisible();

  await page.reload();
  await expect(conversation(page).getByText(ANSWER)).toBeVisible();
  await expect(conversation(page).getByText(CHIP)).toBeVisible();
  await expect(conversation(page).getByText("450 tokens used")).toBeVisible();

  const [cookie] = await page.context().cookies();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByText("Choose a PDF or drop it here")).toBeVisible();

  // Ask with the old cookie, from outside the page: the server itself must have forgotten it.
  const outside = await request.newContext({
    baseURL,
    extraHTTPHeaders: { Cookie: `${cookie!.name}=${cookie!.value}` },
  });
  expect((await outside.get("/api/session")).status()).toBe(204);
  await outside.dispose();
});

// Presses Tab (or Shift+Tab) until the element has the focus.
async function tabTo(page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab") {
  for (let presses = 0; presses < 30; presses++) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}

// A focused element shows an outline, on itself or on the box drawn around it (the file input).
async function expectVisibleFocus(page: Page) {
  const shown = await page.evaluate(() => {
    const focused = document.activeElement;
    if (!focused || focused === document.body) return "nothing has the focus";
    const box = focused.matches("input[type=file]") ? focused.closest("label")! : focused;
    const { outlineStyle, outlineWidth } = getComputedStyle(box);
    const visible = outlineStyle !== "none" && parseFloat(outlineWidth) > 0;
    return visible ? "visible" : `no outline on ${box.outerHTML.slice(0, 80)}`;
  });
  expect(shown).toBe("visible");
}

test("the whole flow works with the keyboard only, and focus is always visible", async ({
  page,
}) => {
  await page.goto("/");
  const fileInput = page.getByLabel("Choose a PDF or drop it here");
  await expect(fileInput).toBeAttached();
  await tabTo(page, fileInput);
  await expectVisibleFocus(page);

  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles(await cvFile());
  const review = page.getByRole("button", { name: "Review my CV" });
  await tabTo(page, review);
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Verdict" })).toBeVisible();

  // Every stop of the Tab key on the chat screen.
  const chip = page.getByRole("button", { name: CHIP });
  const stops = [
    page.getByRole("button", { name: "Start over" }),
    conversation(page),
    page.getByRole("button", { name: "Copy" }).first(),
    page.getByRole("button", { name: "Yes" }),
    chip,
    questionBox(page),
    page.getByRole("button", { name: "Send" }),
  ];
  for (const stop of stops) {
    await tabTo(page, stop);
    await expectVisibleFocus(page);
  }

  // A chip keeps the focus while its answer comes.
  await page.reload();
  await tabTo(page, chip);
  await page.keyboard.press("Enter");
  await expect(conversation(page).getByText(ANSWER)).toBeVisible();
  await expect(chip).toBeFocused();

  // Retry goes away once pressed. The focus stays at the answer it asked for.
  await tabTo(page, questionBox(page));
  const question = failingQuestion("keyboard");
  await page.keyboard.type(question);
  await page.keyboard.press("Enter");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await tabTo(page, retry, "Shift+Tab"); // past the chips, up into the conversation
  await expect(retry).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(retry).toBeHidden();
  await expect(page.getByRole("listitem").filter({ hasText: question })).toBeFocused();
  await expectVisibleFocus(page);

  // So does Jump to latest. A long answer comes first: tabbing onto a link near the end of the
  // chat would scroll there, and the button would be gone before Tab reached it.
  await tabTo(page, questionBox(page));
  await page.keyboard.type("[slow] keyboard");
  await page.keyboard.press("Enter");
  await expect(conversation(page).getByText("Part 40 of a slow answer.")).toBeAttached();
  // A vote under that answer. The focus moves to the thanks, which is not a stop of the Tab key:
  // a button left at the end of the chat would scroll there, like a link.
  const lastYes = page.getByRole("button", { name: "Yes" }).last();
  await tabTo(page, lastYes, "Shift+Tab");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Thanks for your feedback.")).toBeFocused();
  await expectVisibleFocus(page);
  await tabTo(page, conversation(page), "Shift+Tab");
  await page.keyboard.press("Home");
  // Home scrolls smoothly. Wait until it has arrived.
  await expect.poll(() => conversation(page).evaluate((element) => element.scrollTop)).toBe(0);
  const jump = page.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toBeVisible();
  await tabTo(page, jump);
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(jump).toBeHidden();
  await expect(conversation(page)).toBeFocused();
  await expectVisibleFocus(page);

  const startOver = page.getByRole("button", { name: "Start over" });
  await tabTo(page, startOver);
  await page.keyboard.press("Enter");
  await expect(fileInput).toBeAttached();
});

test("switches to Vietnamese on a phone and keeps the choice after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openChat(page);

  await page.getByRole("button", { name: "Language: English" }).click();
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await expect(page.getByRole("heading", { name: "Đánh giá chung" })).toBeVisible();
  await page.getByRole("button", { name: "Mục nào cần thêm số liệu?" }).click();
  await expect(page.getByText(ANSWER)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Đánh giá chung" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Hỏi về CV của bạn" })).toBeVisible();
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(sideways).toBe(false);
  await page.screenshot({ path: "test-results/vietnamese-phone.png" });
});

test("downloads the review as a Markdown file", async ({ page }) => {
  await openChat(page);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download the review" }).click(),
  ]);

  expect(download.suggestedFilename()).toBe("cv-review.md");
  const text = await readFile(await download.path(), "utf8");
  expect(text).toContain("## Verdict\n\nA clear CV. The results need more numbers.");
});

test("the language menu opens under the mouse", async ({ page }) => {
  await page.goto("/");
  const flag = page.getByRole("button", { name: "Language: English" });
  const vietnamese = page.getByRole("button", { name: "Tiếng Việt" });

  await flag.hover();
  // The mouse can travel from the flag down to the menu without losing it.
  await vietnamese.hover();
  await expect(vietnamese).toBeVisible();
  await page.mouse.move(5, 500);
  await expect(vietnamese).toBeHidden();
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  test("the language menu opens with a tap and stays on the screen", async ({ page }) => {
    await openChat(page);
    const flag = page.getByRole("button", { name: "Language: English" });
    const vietnamese = page.getByRole("button", { name: "Tiếng Việt" });

    await flag.tap();
    await expect(vietnamese).toBeInViewport({ ratio: 1 });
    await page.getByRole("heading", { name: "CV Feedback" }).tap(); // outside
    await expect(vietnamese).toBeHidden();

    await flag.tap();
    await vietnamese.tap();
    await expect(page.getByRole("heading", { name: "Đánh giá chung" })).toBeVisible();
  });
});
