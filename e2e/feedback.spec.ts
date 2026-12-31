import { expect, test } from "@playwright/test";
import { ask, conversation, openChat } from "./helpers.js";

test("a vote can be given under the review and under an answer", async ({ page }) => {
  await openChat(page);
  const chat = conversation(page);
  await ask(page, "How is my CV?");
  await expect(chat.getByRole("button", { name: "Yes" })).toHaveCount(2);

  const sent = page.waitForResponse("**/api/feedback");
  await chat.getByRole("button", { name: "Yes" }).first().click();

  expect((await sent).status()).toBe(204);
  await expect(chat.getByText("Thanks for your feedback.")).toHaveCount(1);
  await expect(chat.getByRole("button", { name: "Yes" })).toHaveCount(1);
});

test("the question about helpfulness sits on the right, under the review and an answer", async ({
  page,
}) => {
  await openChat(page);
  const chat = conversation(page);
  await ask(page, "How is my CV?");
  const groups = chat.getByRole("group", { name: "Was this helpful?" });
  await expect(groups).toHaveCount(2);

  // The room left between the last button and the right edge of what holds the line.
  for (const group of await groups.all()) {
    const gap = await group.evaluate((line) => {
      const holder = line.parentElement!;
      const style = getComputedStyle(holder);
      const edge =
        holder.getBoundingClientRect().right -
        parseFloat(style.paddingRight) -
        parseFloat(style.borderRightWidth);
      return edge - line.querySelector("button:last-of-type")!.getBoundingClientRect().right;
    });
    expect(Math.abs(gap)).toBeLessThan(1);
  }

  await groups.first().getByRole("button", { name: "Yes" }).click();
  await expect(chat.getByText("Thanks for your feedback.")).toHaveCSS("text-align", "right");
});
