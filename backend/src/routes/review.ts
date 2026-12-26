import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { buildReviewMessages } from "../ai/prompts.js";
import { parseReview, REVIEW_JSON_SCHEMA, type Review } from "../ai/reviewSchema.js";
import type { AiRequest } from "../ai/types.js";
import type { AppDeps } from "../app.js";
import { AppError } from "../errors.js";
import { languageSchema, type Language } from "../language.js";
import { readSessionId } from "../session/cookie.js";
import { readBody } from "./readBody.js";

const Body = z.object({ language: languageSchema });

// What a model gets for one CV. The injection check sends exactly the same.
export function reviewRequest(
  cvText: string,
  language?: Language,
  other?: Review,
  jobDescription?: string,
): AiRequest {
  return {
    messages: buildReviewMessages(cvText, randomUUID(), language, other, jobDescription),
    maxOutputTokens: 2_000,
    json: { name: "review", schema: REVIEW_JSON_SCHEMA },
  };
}

export function reviewRoutes({ store, limiter, ai }: AppDeps): Router {
  const router = Router();

  router.post("/review", readBody, async (req, res) => {
    const body = Body.safeParse(req.body ?? {});
    if (!body.success) throw new AppError("INVALID_REQUEST");
    const { language } = body.data;

    const id = readSessionId(req);
    const session = id ? await store.get(id) : null;
    if (!id || !session) throw new AppError("SESSION_EXPIRED");

    // A saved review is sent again without a new AI call, so it does not count for the limit.
    const known = session.reviews[language];
    if (known) {
      res.json(known);
      return;
    }
    const { allowed, retryAfterSeconds } = await limiter.hit("ai", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });

    let tokens = 0; // adds up, because a rejected answer may come before the good one
    const request = reviewRequest(
      session.cvText,
      language,
      Object.values(session.reviews)[0],
      session.jobDescription,
    );
    const review = await ai.generate(
      { ...request, onUsage: (used) => (tokens += used) },
      parseReview,
      // Never aborted: a finished review is saved even if the browser has left.
      new AbortController().signal,
    );

    const counted = { ...review, tokens: tokens || undefined }; // 0: the provider did not say
    // False: the user deleted the session while the model was writing. Do not bring it back.
    const saved = await store.update(id, (current) => ({
      ...current,
      reviews: { ...current.reviews, [language]: counted },
    }));
    if (!saved) throw new AppError("SESSION_EXPIRED");
    res.json(counted);
  });

  return router;
}
