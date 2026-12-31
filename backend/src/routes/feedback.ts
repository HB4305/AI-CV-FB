import { Router } from "express";
import { z } from "zod";
import type { AppDeps } from "../app.js";
import { AppError } from "../errors.js";
import { readSessionId } from "../session/cookie.js";
import { readBody } from "./readBody.js";

const Body = z.object({ target: z.enum(["review", "answer"]), helpful: z.boolean() });

// "Was this helpful?" Only the yes or no is counted, not what it was about.
export function feedbackRoutes({ store, limiter, stats }: AppDeps): Router {
  const router = Router();

  router.post("/feedback", readBody, async (req, res) => {
    const body = Body.safeParse(req.body);
    if (!body.success) throw new AppError("INVALID_REQUEST");

    const { allowed, retryAfterSeconds } = await limiter.hit("feedback", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });
    // A vote needs a CV that was uploaded, so that not everybody can add votes.
    const id = readSessionId(req);
    if (!id || !(await store.get(id))) throw new AppError("SESSION_EXPIRED");

    const { target, helpful } = body.data;
    stats.count(`feedback:${target}:${helpful ? "yes" : "no"}`);
    res.status(204).end();
  });

  return router;
}
