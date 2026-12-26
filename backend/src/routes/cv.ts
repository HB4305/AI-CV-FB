import { Router, type RequestHandler } from "express";
import multer from "multer";
import type { AppDeps } from "../app.js";
import { extractText } from "../cv/extractText.js";
import { AppError } from "../errors.js";
import { readSessionId, setSessionCookie } from "../session/cookie.js";

const MAX_FILE_BYTES = 4 * 1024 * 1024;

const MAX_JOB_DESCRIPTION_CHARS = 3_000;

const readForm = multer({
  storage: multer.memoryStorage(), // the PDF is never written to disk
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1 },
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

export function cvRoutes({ store, limiter, cookieSecure }: AppDeps): Router {
  const router = Router();

  // Runs before the file is received, so a blocked user cannot make the server do that work.
  const limitUploads: RequestHandler = async (req, _res, next) => {
    const { allowed, retryAfterSeconds } = await limiter.hit("upload", req.ip ?? "unknown");
    if (!allowed) throw new AppError("TOO_MANY_REQUESTS", { retryAfterSeconds });
    next();
  };

  router.post("/cv", limitUploads, receiveFile, async (req, res) => {
    if (!req.file) throw new AppError("NO_FILE");
    const { text, truncated } = await extractText(req.file.buffer);

    // Trim and store the optional job description; it is untrusted input.
    const raw = typeof req.body?.jobDescription === "string" ? req.body.jobDescription : "";
    const jobDescription = raw.trim().slice(0, MAX_JOB_DESCRIPTION_CHARS) || undefined;
    const jdTruncated = raw.trim().length > MAX_JOB_DESCRIPTION_CHARS;

    // The new CV is readable, so the old session can go.
    const oldId = readSessionId(req);
    if (oldId) await store.delete(oldId);

    setSessionCookie(res, await store.create(text, jobDescription), cookieSecure);
    res.status(201).json({ fileName: req.file.originalname, truncated, jdTruncated });
  });

  return router;
}
