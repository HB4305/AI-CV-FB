import { Router, type RequestHandler } from "express";
import multer from "multer";
import { createHash } from "node:crypto";
import type { AppDeps } from "../app.js";
import { extractText } from "../cv/extractText.js";
import { looksLikeCv } from "../cv/looksLikeCv.js";
import { AppError } from "../errors.js";
import { readSessionId, setSessionCookie, visitorId } from "../session/cookie.js";

const MAX_FILE_BYTES = 4 * 1024 * 1024;

const MAX_JOB_DESCRIPTION_CHARS = 10_000;

const readForm = multer({
  storage: multer.memoryStorage(), // the PDF is never written to disk
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1 /* the job description */ },
  defParamCharset: "utf8", // the default, latin1, breaks Vietnamese file names
}).single("cv");

// Runs multer and turns its errors into our own.
const receiveFile: RequestHandler = (req, res, next) => {
  readForm(req, res, (error: unknown) => {
    if (!error) return next();
    const tooLarge = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
    next(new AppError(tooLarge ? "FILE_TOO_LARGE" : "INVALID_REQUEST", { cause: error }));
  });
};

export function cvRoutes({ store, limiter, cookieSecure, stats }: AppDeps): Router {
  const router = Router();

  // Runs before the file is received, so a blocked user cannot make the server do that work.
  const limitUploads: RequestHandler = async (req, _res, next) => {
    const { allowed, retryAfterSeconds } = await limiter.hit("upload", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });
    next();
  };

  router.post("/cv", limitUploads, receiveFile, async (req, res) => {
    if (!req.file) throw new AppError("NO_FILE");
    const { text, truncated, links } = await extractText(req.file.buffer);

    // Optional. The page has the same limit and tells the user, so a longer text is just cut.
    const sent: unknown = req.body.jobDescription;
    const jobDescription =
      typeof sent === "string" ? sent.trim().slice(0, MAX_JOB_DESCRIPTION_CHARS) : undefined;

    // The new CV is readable, so the old session can go.
    const oldId = readSessionId(req);
    if (oldId) await store.delete(oldId);

    // Says which notice the page showed. A tab that was opened before the notice changed sends
    // the old word or none, and is only treated as that notice said.
    const notice = req.get("X-Privacy-Notice");
    const keepHistory = notice === "history" || notice === "history-visitor";
    // The history holds a hash, so reading it gives nobody a browser's cookie.
    const visitor =
      notice === "history-visitor"
        ? createHash("sha256").update(visitorId(req, res, cookieSecure)).digest("hex").slice(0, 32)
        : undefined;
    const isCv = looksLikeCv(text);
    const extra = { visitor, notCv: isCv ? undefined : true, truncated: truncated || undefined, links };
    const id = await store.create(text, jobDescription, keepHistory, extra);
    setSessionCookie(res, id, cookieSecure);
    stats.count("upload");
    res.status(201).json({ fileName: req.file.originalname, truncated, looksLikeCv: isCv });
  });

  return router;
}
