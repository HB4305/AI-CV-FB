import express, { type ErrorRequestHandler, type Express } from "express";
import type { AdminStore } from "./admin/adminStore.js";
import type { AiGateway } from "./ai/gateway.js";
import type { PromptStore } from "./ai/promptStore.js";
import { toApiError } from "./errors.js";
import type { HistoryStore } from "./history/historyStore.js";
import type { RateLimiter } from "./rateLimit.js";
import { adminRoutes } from "./routes/admin.js";
import { chatRoutes, toSseEvent } from "./routes/chat.js";
import { cvRoutes } from "./routes/cv.js";
import { draftRoutes } from "./routes/draft.js";
import { feedbackRoutes } from "./routes/feedback.js";
import { reviewRoutes } from "./routes/review.js";
import { sessionRoutes } from "./routes/session.js";
import type { SessionStore } from "./session/types.js";
import type { Stats } from "./stats.js";

// External services, passed in so that tests can replace them.
export type AppDeps = {
  store: SessionStore;
  limiter: RateLimiter;
  ai: AiGateway;
  stats: Stats;
  admins: AdminStore;
  prompts: PromptStore;
  history: HistoryStore;
  cookieSecure: boolean;
  // Keeps the server running until `work` is done, even after the response has gone.
  keepAlive: (work: Promise<unknown>) => void;
};

export function createApp(deps: AppDeps): Express {
  const app = express();
  // Vercel is the one proxy in front of the app. This makes req.ip the visitor's address.
  app.set("trust proxy", 1);

  app.use((_req, res, next) => {
    res.locals.startedAt = Date.now();
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  // Read by .github/workflows/watch.yml, which emails the owner when this fails.
  app.get("/api/status", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    const problems = await deps.stats.problems();
    res.status(problems.length ? 503 : 200);
    res.json({ status: problems.length ? "problem" : "ok", problems });
  });
  app.use("/api/admin", adminRoutes(deps));
  app.use("/api", cvRoutes(deps));
  app.use("/api", feedbackRoutes(deps));
  app.use("/api", sessionRoutes(deps));
  app.use("/api", reviewRoutes(deps));
  app.use("/api", draftRoutes(deps));
  app.use("/api", chatRoutes(deps));

  app.use(handleError(deps.stats));
  return app;
}

// Every error from every route ends up here. Express needs all four parameters.
const handleError = (stats: Stats): ErrorRequestHandler => (error, req, res, _next) => {
  const { status, body } = toApiError(error);
  stats.error(body.code);
  // Never log the error itself: it may contain text from the CV.
  const ms = Date.now() - res.locals.startedAt;
  console.error({ code: body.code, method: req.method, path: req.path, ms });
  // A chat answer may have started already. Then the error is the last event of the stream.
  if (res.headersSent) res.end(toSseEvent({ type: "error", error: body }));
  else res.status(status).json(body);
};
