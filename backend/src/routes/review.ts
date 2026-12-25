import { randomUUID } from "node:crypto";
import { Router } from "express";
import { buildReviewMessages } from "../ai/prompts.js";
import { parseReview, REVIEW_JSON_SCHEMA } from "../ai/reviewSchema.js";
import type { AppDeps } from "../app.js";
import { AppError } from "../errors.js";
import { readSessionId } from "../session/cookie.js";

const MAX_OUTPUT_TOKENS = 2_000;

export function reviewRoutes({ store, limiter, ai }: AppDeps): Router {
  const router = Router();

  router.post("/review", async (req, res) => {
    const id = readSessionId(req);
    const session = id ? await store.get(id) : null;
    if (!id || !session) throw new AppError("SESSION_EXPIRED");

    // A saved review is sent again without a new AI call, so it does not count for the limit.
    if (session.review) {
      res.json(session.review);
      return;
    }
    const { allowed, retryAfterSeconds } = await limiter.hit("ai", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });

    const review = await ai.generate(
      {
        messages: buildReviewMessages(session.cvText, randomUUID()),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        json: { name: "review", schema: REVIEW_JSON_SCHEMA },
      },
      parseReview,
      // Never aborted: a finished review is saved even if the browser has left.
      new AbortController().signal,
    );

    // False: the user deleted the session while the model was writing. Do not bring it back.
    const saved = await store.update(id, (current) => ({ ...current, review }));
    if (!saved) throw new AppError("SESSION_EXPIRED");
    res.json(review);
  });

  return router;
}
