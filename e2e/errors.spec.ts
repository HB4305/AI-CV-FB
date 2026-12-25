// Errors and Stop, through the real server: what the page shows is also what the server keeps.
import { expect, test, type Page } from "@playwright/test";
import { ask, conversation, failingQuestion, openChat } from "./helpers.js";

async function savedTurns(page: Page): Promise<{ answer: string; stopped: boolean }[]> {
  const res = await page.request.get("/api/session");
  return (await res.json()).turns;
}

test("a failed answer shows in the chat, and Retry makes one turn of it", async ({ page }) => {
  await openChat(page);
  const question = failingQuestion("how is my summary?");
  await ask(page, question);

  const chat = conversation(page);
  await expect(chat.getByRole("alert")).toContainText("The AI service isn't responding.");
  await chat.getByRole("button", { name: "Retry" }).click();

  await expect(chat.getByText("Add numbers to each result")).toBeVisible();
  await expect(chat.getByRole("alert")).toBeHidden();
  await expect(chat.getByText(question)).toHaveCount(1);
  expect(await savedTurns(page)).toHaveLength(1);
});

test("Stop keeps the part that arrived, and no more comes", async ({ page }) => {
  await openChat(page);
  await ask(page, "[slow] tell me everything");

  const chat = conversation(page);
  await expect(chat.getByText("Part 3 of a slow answer.")).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(chat.getByText("Stopped.")).toBeVisible();

  const shown = await chat.innerText();
  await page.waitForTimeout(600); // six more parts would have arrived by now
  expect(await chat.innerText()).toBe(shown);

  // The server saved the stopped turn too, so a reload keeps it.
  await expect.poll(() => savedTurns(page)).toMatchObject([{ stopped: true }]);
  await page.reload();
  await expect(chat.getByText("Part 3 of a slow answer.")).toBeVisible();
  await expect(chat.getByText("Stopped.")).toBeVisible();
  await expect(chat.getByText("Part 40 of a slow answer.")).toBeHidden();
});
