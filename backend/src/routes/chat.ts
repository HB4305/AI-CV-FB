import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { buildChatMessages } from "../ai/prompts.js";
import { currentPrompt } from "../ai/promptStore.js";
import type { AiRequest } from "../ai/types.js";
import type { AppDeps } from "../app.js";
import { AppError, type ApiError } from "../errors.js";
import { recordHistory } from "../history/historyStore.js";
import { languageSchema, type Language } from "../language.js";
import { limitAiCall } from "../rateLimit.js";
import { readSessionId } from "../session/cookie.js";
import type { Session, Turn } from "../session/types.js";
import { readBody } from "./readBody.js";

export type ChatEvent =
  | { type: "delta"; text: string }
  | { type: "done"; tokens?: number }
  | { type: "error"; error: ApiError };

const MAX_QUESTION_CHARS = 2_000;
const MAX_OUTPUT_TOKENS = 1_200;

// turnId is made by the browser and stays the same when it retries a question.
const Body = z.object({
  turnId: z.uuid(),
  question: z.string().trim().min(1),
  language: languageSchema,
});

const STREAM_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform", // no cache and no proxy may change the stream
  "X-Accel-Buffering": "no", // a proxy must pass every piece on at once
};

// What a model gets for one question. The injection check uses this too.
export function chatRequest(
  session: Session,
  question: string,
  language: Language,
  base?: string,
): AiRequest {
  const { cvText, jobDescription, reviews, turns } = session;
  // The review in the language of the page, or else the one there is.
  const review = reviews[language] ?? Object.values(reviews)[0] ?? null;
  const nonce = randomUUID();
  return {
    messages: buildChatMessages({
      cvText,
      jobDescription,
      review,
      turns,
      question,
      nonce,
      language,
      base,
    }),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
  };
}

// One Server-Sent Event.
export function toSseEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export function chatRoutes(deps: AppDeps): Router {
  const router = Router();

  router.post("/chat", readBody, async (req, res) => {
    // "close" before the answer has ended means the user pressed Stop or lost the connection.
    const stop = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) stop.abort();
    });

    const work = answer(deps, req, res, stop.signal);
    // Vercel may stop the function when the browser leaves. This keeps it until the turn is saved.
    // It is asked for now, because later may be too late.
    deps.keepAlive(work.catch(() => {})); // the error itself is handled below, by `await work`
    await work;
  });

  return router;
}

async function answer(
  deps: AppDeps,
  req: Request,
  res: Response,
  stop: AbortSignal,
): Promise<void> {
  const { store, limiter, ai, stats, prompts } = deps;
  const body = Body.safeParse(req.body);
  if (!body.success) throw new AppError("INVALID_REQUEST");
  const { turnId, question, language } = body.data;
  if (question.length > MAX_QUESTION_CHARS) throw new AppError("QUESTION_TOO_LONG");

  const id = readSessionId(req);
  const session = id ? await store.get(id) : null;
  if (!id || !session) throw new AppError("SESSION_EXPIRED");

  // This turn was answered in full but the browser never got it: send it again, without the AI.
  const known = session.turns.find((turn) => turn.id === turnId);
  if (known && !known.stopped) {
    res.set(STREAM_HEADERS);
    res.write(toSseEvent({ type: "delta", text: known.answer }));
    res.end(toSseEvent({ type: "done", tokens: known.tokens }));
    return;
  }

  await limitAiCall(limiter, id, req.ip ?? "unknown");

  // A question asked again must not see its own earlier turn.
  const turns = session.turns.filter((turn) => turn.id !== turnId);
  const base = await currentPrompt(prompts);
  const request = chatRequest({ ...session, turns }, question, language, base);

  let text = "";
  let tokens: number | undefined;
  try {
    const chunks = ai.streamText({ ...request, onUsage: (used) => (tokens = used.tokens) }, stop);
    for await (const chunk of chunks) {
      if (stop.aborted) break;
      // The headers wait for the first word, so an earlier error can still be a normal HTTP error.
      if (!res.headersSent) res.set(STREAM_HEADERS);
      res.write(toSseEvent({ type: "delta", text: chunk }));
      text += chunk;
    }
  } catch (error) {
    // Stop is not a failure.
    if (!stop.aborted) throw error;
  }
  if (!text) return; // stopped before the first word: there is nothing to save

  const turn: Turn = { id: turnId, question, answer: text, stopped: stop.aborted, tokens };
  let changed: Session | undefined;
  const saved = await store.update(id, (current) => {
    // A turn sent twice is kept once.
    const others = current.turns.filter((other) => other.id !== turnId);
    return (changed = { ...current, turns: [...others, turn] });
  });
  // False: the user deleted the session while the model was writing. Do not bring it back.
  if (!saved) throw new AppError("SESSION_EXPIRED");
  recordHistory(deps, id, changed!);
  if (!turn.stopped) {
    stats.count("question");
    if (!session.turns.length) stats.count("first_question");
  }
  res.end(toSseEvent({ type: "done", tokens }));
}
