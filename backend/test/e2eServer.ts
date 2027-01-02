// The server for the browser tests: the real app and the built frontend, with a fake AI.
// Nothing leaves this machine and no key is needed.
import { fileURLToPath } from "node:url";
import express from "express";
import { MemoryAdminStore } from "../src/admin/adminStore.js";
import { hashPassword } from "../src/admin/password.js";
import { createGateway } from "../src/ai/gateway.js";
import { MemoryPromptStore } from "../src/ai/promptStore.js";
import { ProviderError, type AiProvider } from "../src/ai/types.js";
import { createApp } from "../src/app.js";
import { MemoryHistoryStore } from "../src/history/historyStore.js";
import { MemoryStore } from "../src/session/memoryStore.js";
import { MemoryTallyStore, Stats } from "../src/stats.js";
import { DRAFT_ANSWER } from "./helpers/draft.js";
import { VALID_REVIEW } from "./helpers/review.js";

const failedOnce = new Set<string>();

// The question itself says how the fake AI behaves.
const fakeAi: AiProvider = {
  name: "fake",
  async *stream(request, signal) {
    if (request.json) {
      request.onUsage?.({ tokens: 3210 });
      yield JSON.stringify(VALID_REVIEW);
      return;
    }
    const question = request.messages.at(-1)?.content ?? "";

    // The request for the improved CV, not one of the user's questions.
    if (question.startsWith("Write an improved version of the CV")) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      yield DRAFT_ANSWER;
      return;
    }

    // "rejected" is not retried by the gateway, so the user sees the error.
    if (question.includes("[fail]") && !failedOnce.has(question)) {
      failedOnce.add(question);
      throw new ProviderError("rejected");
    }

    if (question.includes("[slow]")) {
      for (let part = 1; part <= 40; part++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        signal.throwIfAborted();
        yield `Part ${part} of a slow answer.\n\n`;
      }
      return;
    }

    if (question.includes("[table]")) {
      yield "| Before | After | Reason | Where |\n| :--- | :--- | :--- | :--- |\n";
      yield "| Fixed bugs | Reduced production bugs by [X%] | Shows the result | Experience |\n";
      return;
    }

    request.onUsage?.({ tokens: 450 });
    yield "Here is what to do:\n\n";
    yield "- **Add numbers** to each result\n- Read [a guide](https://example.com)\n";
  },
};

// The one admin that e2e/admin.spec.ts logs in as. This server has no real data.
const admins = new MemoryAdminStore();
await admins.saveAccount({
  username: "e2e",
  passwordHash: await hashPassword("only for the browser tests"),
  version: 1,
});

const app = createApp({
  store: new MemoryStore(),
  // The tests upload many times from one address, so there is no hourly limit here.
  limiter: { hit: async () => ({ allowed: true, retryAfterSeconds: 0 }) },
  ai: createGateway({ providers: [fakeAi] }),
  cookieSecure: false, // plain http
  keepAlive: () => {},
  stats: new Stats(new MemoryTallyStore()),
  admins,
  prompts: new MemoryPromptStore(),
  history: new MemoryHistoryStore(),
});
app.use(express.static(fileURLToPath(new URL("../../frontend/dist", import.meta.url))));

app.listen(Number(process.env.E2E_PORT ?? 3101));
