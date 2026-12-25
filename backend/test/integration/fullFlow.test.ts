import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { fakeProvider } from "../helpers/fakeProvider.js";
import { makePdf } from "../helpers/makePdf.js";
import { VALID_REVIEW } from "../helpers/review.js";
import { LONG_CV, sessionIdOf, testApp, upload } from "../helpers/testApp.js";

it("upload, review, two questions, delete", async () => {
  const gemini = fakeProvider("gemini", [
    { chunks: [JSON.stringify(VALID_REVIEW)] },
    { chunks: ["Add numbers."] },
    { chunks: ["Put them in the first line."] },
  ]);
  const { agent, store } = testApp({ providers: [gemini] });
  const ask = (question: string) =>
    agent.post("/api/chat").send({ turnId: randomUUID(), question });

  const id = sessionIdOf(await upload(agent, await makePdf({ text: LONG_CV })));
  expect((await agent.post("/api/review")).body).toEqual(VALID_REVIEW);
  expect((await ask("What should I fix first?")).text).toContain("Add numbers.");
  expect((await ask("Where?")).text).toContain("Put them in the first line.");

  // The follow-up saw the review and the first turn.
  expect(gemini.calls[2]?.messages.slice(2)).toEqual([
    { role: "assistant", content: JSON.stringify(VALID_REVIEW) },
    { role: "user", content: "What should I fix first?" },
    { role: "assistant", content: "Add numbers." },
    { role: "user", content: "Where?" },
  ]);

  expect((await agent.delete("/api/session")).status).toBe(204);
  expect(await store.get(id)).toBeNull();
  const after = await ask("Are you still there?");
  expect(after.status).toBe(410);
  expect(after.body.code).toBe("SESSION_EXPIRED");
});
