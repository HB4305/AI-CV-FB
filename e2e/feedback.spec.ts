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
