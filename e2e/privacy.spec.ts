import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the privacy page opens beside the app and can be read on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/");
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: /^Privacy and terms/ }).click();
  const privacy = await opened;

  await expect(privacy.getByRole("heading", { level: 1 })).toHaveText("Privacy and terms");
  const sideways = await privacy.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBe(0);
  // The contact is at the end, so the page has to scroll.
  await privacy.getByRole("link", { name: /@/ }).scrollIntoViewIfNeeded();
  await expect(privacy.getByRole("link", { name: /@/ })).toBeInViewport();
  const { violations } = await new AxeBuilder({ page: privacy }).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
});
