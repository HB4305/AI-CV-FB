import express, { type ErrorRequestHandler, type Express } from "express";
import type { AiGateway } from "./ai/gateway.js";
import { toApiError } from "./errors.js";
import type { RateLimiter } from "./rateLimit.js";
import { cvRoutes } from "./routes/cv.js";
import { reviewRoutes } from "./routes/review.js";
import { sessionRoutes } from "./routes/session.js";
import type { SessionStore } from "./session/types.js";

// External services, passed in so that tests can replace them.
export type AppDeps = {
  store: SessionStore;
  limiter: RateLimiter;
  ai: AiGateway;
  cookieSecure: boolean;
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
  app.use("/api", cvRoutes(deps));
  app.use("/api", sessionRoutes(deps));
  app.use("/api", reviewRoutes(deps));

  app.use(handleError);
  return app;
}

// Every error from every route ends up here. Express needs all four parameters.
const handleError: ErrorRequestHandler = (error, req, res, _next) => {
  const { status, body } = toApiError(error);
  // Never log the error itself: it may contain text from the CV.
  const ms = Date.now() - res.locals.startedAt;
  console.error({ code: body.code, method: req.method, path: req.path, ms });
  res.status(status).json(body);
};
