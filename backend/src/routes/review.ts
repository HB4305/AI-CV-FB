import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { buildReviewMessages } from "../ai/prompts.js";
import { currentPrompt } from "../ai/promptStore.js";
import { parseReview, REVIEW_JSON_SCHEMA } from "../ai/reviewSchema.js";
import type { AiRequest } from "../ai/types.js";
import type { AppDeps } from "../app.js";
import { AppError } from "../errors.js";
import { recordHistory } from "../history/historyStore.js";
import { languageSchema, type Language } from "../language.js";
import { limitAiCall } from "../rateLimit.js";
import { readSessionId } from "../session/cookie.js";
import type { Session } from "../session/types.js";
import { readBody } from "./readBody.js";

const Body = z.object({ language: languageSchema });

// What a model gets for one review. The injection check uses this too.
export function reviewRequest(session: Session, language: Language, base?: string): AiRequest {
  const { cvText, jobDescription, reviews } = session;
  const other = Object.values(reviews)[0];
  return {
    messages: buildReviewMessages(
      cvText,
      randomUUID(),
      language,
      other,
      jobDescription,
      base,
    ),
    maxOutputTokens: 2_000,
    json: { name: "review", schema: REVIEW_JSON_SCHEMA },
  };
}

export function reviewRoutes(deps: AppDeps): Router {
  const { store, limiter, ai, stats, prompts } = deps;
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
    await limitAiCall(limiter, id, req.ip ?? "unknown");
    const base = await currentPrompt(prompts);

    let tokens = 0; // adds up, because a rejected answer may come before the good one
    const review = await ai.generate(
      { ...reviewRequest(session, language, base), onUsage: (used) => (tokens += used.tokens) },
      parseReview,
      // Never aborted: a finished review is saved even if the browser has left.
      new AbortController().signal,
    );

    const counted = { ...review, tokens: tokens || undefined }; // 0: the provider did not say
    // False: the user deleted the session while the model was writing. Do not bring it back.
    let changed: Session | undefined;
    const saved = await store.update(id, (current) => {
      return (changed = { ...current, reviews: { ...current.reviews, [language]: counted } });
    });
    if (!saved) throw new AppError("SESSION_EXPIRED");
    recordHistory(deps, id, changed!);
    // A second language is the same review again.
    stats.count(Object.keys(session.reviews).length ? "translation" : "review");
    res.json(counted);
  });

  return router;
}
