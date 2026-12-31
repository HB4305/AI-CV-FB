// The admin page, against the real server: what a visitor asks shows up there.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ask, conversation, openChat } from "./helpers.js";

// The one admin of the server for the browser tests (backend/test/e2eServer.ts). Not a secret.
const ADMIN = { username: "e2e", password: "only for the browser tests" };

// Axe finds nothing, and a phone never has to scroll sideways.
async function expectAccessible(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

test.use({ viewport: { width: 360, height: 740 } });

test("an admin reads a visitor's chat and changes the prompt", async ({ page, browser }) => {
  const question = `How is my summary? ${Date.now()}`;
  const visitor = await browser.newPage();
  await openChat(visitor);
  await ask(visitor, question);
  await expect(conversation(visitor).getByText("Add numbers to each result")).toBeVisible();
  await visitor.close();

  await page.goto("/admin/");
  await expectAccessible(page);
  await page.getByLabel("Tên đăng nhập").fill(ADMIN.username);
  await page.getByLabel("Mật khẩu").fill(ADMIN.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();

  const box = page.getByRole("textbox", { name: "Prompt của AI" });
  await expect(box).toHaveValue(/experienced CV reviewer/);
  await box.fill("Be very brief. The CV is between cv_ tags.");
  await page.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã lưu." })).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(box).toHaveValue("Be very brief. The CV is between cv_ tags.");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Khôi phục mặc định" }).click();
  await expect(box).toHaveValue(/experienced CV reviewer/);

  await page.getByRole("button", { name: "Lịch sử" }).click();
  // The visitor's chats are under a short name made from the number of its browser.
  await expect(page.getByRole("heading", { name: /^Trình duyệt [0-9A-F]{6} · / }).first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Ngôn ngữ: Tiếng Việt" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: /^Browser [0-9A-F]{6} · / }).first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Language: English" }).click();
  await page.getByRole("button", { name: "Tiếng Việt" }).click();
  await page.getByRole("button", { name: question }).click();
  await expect(page.getByText(question)).toBeVisible();
  await expect(page.getByText("A clear CV. The results need more numbers.")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Số liệu" }).click();
  const totals = page.getByRole("table", { name: "Tổng cộng" });
  await expect(totals.getByRole("row", { name: /^Tải CV [1-9]/ })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Mật khẩu" }).click();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Tên đăng nhập")).toBeVisible();
});
