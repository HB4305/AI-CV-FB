import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { buildDraftMessages } from "../ai/prompts.js";
import { currentPrompt } from "../ai/promptStore.js";
import type { AiRequest } from "../ai/types.js";
import type { AppDeps } from "../app.js";
import { lostShare, parseDraft, type CvDraft } from "../cv/draft.js";
import { AppError } from "../errors.js";
import { languageSchema, type Language } from "../language.js";
import { limitAiCall } from "../rateLimit.js";
import { readSessionId } from "../session/cookie.js";
import type { Session } from "../session/types.js";
import { readBody } from "./readBody.js";

// A draft that lost more of the CV than this is written again by the next model.
const MAX_LOST = 0.15;

const Body = z.object({ language: languageSchema });

// The review that the user is looking at. The one in the other language may word a line differently.
const shownReview = ({ reviews }: Session, language?: Language) =>
  (language && reviews[language]) ?? Object.values(reviews)[0];

// What a model gets for one improved CV. The injection check uses this too.
export function draftRequest(session: Session, base?: string, language?: Language): AiRequest {
  const { cvText, links = [], jobDescription } = session;
  const review = shownReview(session, language);
  return {
    messages: buildDraftMessages({ cvText, links, nonce: randomUUID(), review, jobDescription, base }),
    // The longest CV is 12,000 characters, and Vietnamese needs more tokens than English.
    maxOutputTokens: 6_000,
  };
}

export function draftRoutes(deps: AppDeps): Router {
  const { store, limiter, ai, stats, prompts } = deps;
  const router = Router();

  // The improved CV, for the page to show and change. The PDF is made in the browser.
  router.post("/cv-draft", readBody, async (req, res) => {
    const body = Body.safeParse(req.body ?? {});
    if (!body.success) throw new AppError("INVALID_REQUEST");
    const { language } = body.data;

    const id = readSessionId(req);
    const session = id ? await store.get(id) : null;
    if (!id || !session) throw new AppError("SESSION_EXPIRED");
    if (session.truncated) throw new AppError("CV_TOO_LONG");

    // Sent again without a new AI call, so it does not count for the limit.
    if (session.draft) {
      res.json(session.draft);
      return;
    }
    await limitAiCall(limiter, id, req.ip ?? "unknown");
    const base = await currentPrompt(prompts);

    let tokens = 0; // adds up, because a rejected answer may come before the good one
    const { cvText, links = [] } = session;
    const rewrites = shownReview(session, language)?.rewrittenBullets;
    let poor: { draft: CvDraft; lost: number } | undefined; // the best one that lost too much
    const written = await ai
      .generate(
        { ...draftRequest(session, base, language), onUsage: (used) => (tokens += used.tokens) },
        (answer) => {
          const draft = parseDraft(answer, { cvText, links, rewrites });
          const lost = lostShare(cvText, draft);
          if (lost <= MAX_LOST) return draft;
          if (!poor || lost < poor.lost) poor = { draft, lost };
          throw new Error("lost too much of the CV");
        },
        // Never aborted: a finished draft is saved even if the browser has left.
        new AbortController().signal,
      )
      .catch((error: unknown) => {
        // Better than nothing: the page lists the lines that are missing.
        if (poor) return poor.draft;
        throw error;
      });

    const draft = { ...written, tokens: tokens || undefined }; // 0: the provider did not say
    // False: the user deleted the session while the model was writing. Do not bring it back.
    const saved = await store.update(id, (current) => ({ ...current, draft }));
    if (!saved) throw new AppError("SESSION_EXPIRED");
    stats.count("draft");
    res.json(draft);
  });

  return router;
}
