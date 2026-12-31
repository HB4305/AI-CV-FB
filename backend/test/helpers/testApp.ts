import type { Express } from "express";
import request, { type Response } from "supertest";
import { MemoryAdminStore } from "../../src/admin/adminStore.js";
import { createGateway } from "../../src/ai/gateway.js";
import { MemoryPromptStore } from "../../src/ai/promptStore.js";
import { MemoryHistoryStore } from "../../src/history/historyStore.js";
import type { AiProvider } from "../../src/ai/types.js";
import { createApp, type AppDeps } from "../../src/app.js";
import { MemoryRateLimiter } from "../../src/rateLimit.js";
import { MemoryStore } from "../../src/session/memoryStore.js";
import { MemoryTallyStore, Stats } from "../../src/stats.js";
import type { SessionStore } from "../../src/session/types.js";

// An agent sends requests like a browser: it keeps cookies between them.
export type TestAgent = ReturnType<typeof request.agent>;

// An invented CV, longer than the 200-character minimum.
export const LONG_CV = [
  "Alex Example - Software Engineer",
  "Experience: built internal web tools with TypeScript, React and Node.js at Example Company.",
  "Reduced page load time by 40 percent and wrote automated tests for the checkout flow.",
  "Education: Bachelor of Computer Science, Example University.",
].join("\n");

type Options = Partial<AppDeps> & { providers?: AiProvider[] };

// Builds the real app with in-memory dependencies. A test can replace any of them.
// Only the AI providers are fake: the gateway around them is the real one.
export function testApp(options: Options = {}): {
  app: Express;
  agent: TestAgent;
  store: SessionStore;
} {
  const store = options.store ?? new MemoryStore();
  const app = createApp({
    store,
    limiter: options.limiter ?? new MemoryRateLimiter(),
    cookieSecure: options.cookieSecure ?? false,
    ai: options.ai ?? createGateway({ providers: options.providers ?? [] }),
    keepAlive: options.keepAlive ?? (() => {}),
    stats: options.stats ?? new Stats(new MemoryTallyStore()),
    admins: options.admins ?? new MemoryAdminStore(),
    prompts: options.prompts ?? new MemoryPromptStore(),
    history: options.history ?? new MemoryHistoryStore(),
  });
  return { app, agent: request.agent(app), store };
}

export async function upload(
  agent: TestAgent,
  pdf: Uint8Array,
  fileName = "cv.pdf",
  jobDescription?: string,
): Promise<Response> {
  // As the page does: it says that it showed the notice about the history.
  const request = agent
    .post("/api/cv")
    .set("X-Privacy-Notice", "history")
    .attach("cv", Buffer.from(pdf), fileName);
  return jobDescription === undefined ? request : request.field("jobDescription", jobDescription);
}

// The session id from the cookie that an upload sets.
export function sessionIdOf(res: Response): string {
  return /^sid=([^;]+)/.exec(res.get("Set-Cookie")?.[0] ?? "")?.[1] ?? "";
}
